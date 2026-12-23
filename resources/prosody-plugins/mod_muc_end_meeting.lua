-- USAGE / DEPLOYMENT
--   This is a server-to-server endpoint. It is meant to be called only by
--   trusted backend services over a controlled network path (e.g. Prosody's
--   HTTP port reachable only from internal hosts). It is NOT safe to make it
--   publicly accessible: do not proxy it from the public web server (nginx)
--   and do not expose Prosody's HTTP ports (5280/5281) to the internet.
--
--   The Bearer token is a system token signed with a dedicated key pair whose
--   public keys are served from prosody_password_public_key_repo_url. That
--   option must be set; the private key must only be available to the calling
--   services. A valid system token authorizes the caller for every room on
--   the deployment. In the default mode the token has no room binding: the
--   room claim must exist, but the module does not compare it with the room of
--   the request. The calling service decides which room it ends.
--
--   The options below let the module log or require the room claim. They are
--   described in token/room_claim.lib.lua, with the results and the counters.
--   Options: muc_end_meeting_room_claim ("ignore" by default, "log" or
--   "enforce") and muc_end_meeting_allow_wildcard_room (true by default).
--   This is a global module, so it reads these two options from the global
--   section of the config only. A setting in a VirtualHost section is not read.
--   The other modules that have these options read them from their own host.
--   - "ignore": the module does not look at the room claim.
--   - "log": the module compares the claim with the room name and logs and
--     counts the result. It handles the request as before.
--   - "enforce": a request whose token has no room claim for the room is
--     refused with 403. The wildcard claim "*" is allowed, unless the second
--     option is false.
--   The claim is compared with the room name only. The tenant of the room and
--   the "sub" claim are not compared (the log line shows how they compare). A
--   claim that is flagged as a pattern (context.room.regex) is refused in
--   "enforce" mode. A breakout room has its own name, so a token for the main
--   room is not for its breakout rooms.
--
-- Global HTTP module that exposes a POST /end-meeting endpoint for terminating
-- MUC rooms via an authenticated API call.  Intended for internal system use
-- (e.g. by a backend service), not for end-user clients.
--
-- Authentication uses a SEPARATE ASAP key pair from the one used for login
-- tokens (mod_auth_token).  The key server URL is read from
-- prosody_password_public_key_repo_url (not asap_key_server), so login tokens
-- are not accepted.
--
-- Request format:
--   POST /end-meeting?conference=<room-jid>[&silent-reconnect=true]
--   Authorization: Bearer <system-token>
--
-- Responses:
--   200  Room destroyed.
--   400  Missing or invalid query parameters.
--   401  Missing, malformed, or unverifiable token. This includes a token that
--        has no room claim, when the host requires it (asap_require_room_claim
--        is true, the default).
--   403  The room claim of the token is for another room, or it is missing,
--        not a string, or a pattern (only in "enforce" mode, or for the
--        wildcard when it is not allowed).
--   404  Room not found.
--
-- When silent-reconnect=true the room is destroyed with an alternate-venue JID
-- so clients silently reconnect rather than showing a "meeting ended" screen.
--
-- Copyright (C) 2023-present 8x8, Inc.

module:set_global();

local util = module:require "util";
local async_handler_wrapper = util.async_handler_wrapper;
local internal_room_jid_match_rewrite = util.internal_room_jid_match_rewrite;
local room_jid_match_rewrite = util.room_jid_match_rewrite;
local get_room_from_jid = util.get_room_from_jid;
local starts_with = util.starts_with;

local parse = require "util.http".formdecode;

-- will be initialized once the main virtual host module is initialized
local token_util;

local muc_domain_base = module:get_option_string("muc_mapper_domain_base");
local muc_domain_prefix = module:get_option_string('muc_mapper_domain_prefix', 'conference');
local muc_domain = muc_domain_prefix..'.'..muc_domain_base;

local asapKeyServer = module:get_option_string("prosody_password_public_key_repo_url", "");
if asapKeyServer == "" then
    module:log("warn", "No 'prosody_password_public_key_repo_url' option set, disabling end-meeting endpoint.");
    return;
end

local event_count = module:measure("muc_end_meeting_rate", "rate")
local event_count_success = module:measure("muc_end_meeting_success", "rate")

local room_claim = module:require "token/room_claim".new(module, {
    option_prefix = "muc_end_meeting";
    label = "end-meeting";
    muc_domain_base = muc_domain_base;
});

-- Verifies the token.
-- @param token the token from the Authorization header
-- @return true and the session with the claims of the token, or false and the message of the token util
function verify_token(token)
    if token == nil then
        module:log("warn", "no token provided");
        return false;
    end

    local session = {};
    session.auth_token = token;
    local verified, reason, msg = token_util:process_and_verify_token(session);
    if not verified then
        module:log("warn", "not a valid token %s %s", tostring(reason), tostring(msg));
        return false, msg;
    end
    return true, session;
end

function handle_terminate_meeting (event)
    module:log("info", "Request for terminate meeting received: reqid %s", event.request.headers["request_id"])
    event_count()
    if not event.request.url.query then
        return { status_code = 400 };
    end
    local params = parse(event.request.url.query);
    local conference = params["conference"];
    local silent_reconnect = params['silent-reconnect'];
    local room_jid;

    if conference then
        room_jid = room_jid_match_rewrite(conference)
    else
        module:log('warn', "conference param was not provided")
        return { status_code = 400 };
    end

    -- verify access
    local token = event.request.headers["authorization"]
    if not token then
        module:log("error", "Authorization header was not provided for conference %s", conference)
        return { status_code = 401 };
    end
    if starts_with(token, 'Bearer ') then
        token = token:sub(8, #token)
    else
        module:log("error", "Authorization header is invalid")
        return { status_code = 401 };
    end

    local verified, session_or_msg = verify_token(token);
    if not verified then
        room_claim:token_refused(session_or_msg, room_jid, event.request);
        return { status_code = 401 };
    end

    if room_claim:check(session_or_msg, room_jid, event.request) then
        return { status_code = 403 };
    end

    local room = get_room_from_jid(room_jid);
    if not room then
        module:log("warn", "Room not found")
        return { status_code = 404 };
    else
        if silent_reconnect == 'true' then
            module:log('info', 'Setting silent_reconnect on room %s', room.jid);
            room:destroy(internal_room_jid_match_rewrite(room.jid), 'The meeting has been terminated silently')
        else
            module:log("info", "Destroy room jid %s", room.jid)
            room:destroy(nil, "The meeting has been terminated")
        end
    end
    event_count_success()
    return { status_code = 200 };
end


-- module API called on virtual host added, passing the host module
function module.add_host(host_module)
    if host_module.host == muc_domain_base then
        -- the main virtual host
        module:log("info", "Initialize token_util using %s", host_module.host)

        token_util = module:require "token/util".new(host_module);

        -- init token util with our asap keyserver
        token_util:set_asap_key_server(asapKeyServer)

        module:log("info", "Adding http handler for /end-meeting on %s", host_module.host);
        host_module:depends("http");
        host_module:provides("http", {
            default_path = "/";
            route = {
                ["POST end-meeting"] = function(event)
                    return async_handler_wrapper(event, handle_terminate_meeting)
                end;
            };
        });
    end
end
