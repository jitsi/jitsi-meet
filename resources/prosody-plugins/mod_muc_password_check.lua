-- USAGE / DEPLOYMENT
--   This is a server-to-server endpoint used by the Jigasi dial-in IVR
--   (dialplan) to check whether a room is passcode protected and to validate
--   the passcode entered by the caller. The dialplan runs outside the shard,
--   so the endpoint is reachable through the web server (/_api/room-info in
--   the example nginx config), which routes the request to the shard hosting
--   the room.
--
--   The module must be enabled on a dedicated VirtualHost with its own token
--   configuration, not on the main virtual host, see jaas.cfg.lua
--   (VirtualHost "jigasi.meet.jitsi"): tokens are verified with that host's
--   asap_key_server / asap_accepted_issuers / asap_accepted_audiences, so
--   login tokens of the main virtual host are not accepted. Only the dial-in
--   service holds the private key for those tokens. A valid token authorizes
--   the caller for every room on the deployment. In the default mode it is not
--   bound to a room: the room claim must exist, but the module does not
--   compare it with the room of the request.
--
--   The options muc_password_check_room_claim ("ignore" by default, "log" or "enforce") and
--   muc_password_check_allow_wildcard_room (true by default) let the module log or
--   require the room claim of the token. They are described in
--   token/room_claim.lib.lua, with the results and the counters. In "enforce"
--   mode a request whose token has no room claim for the requested room is
--   refused with 403. The claim is compared with the room name only: the
--   tenant of the room and the "sub" claim are not compared. When
--   enable_password_token_verification is false there is no token, and the
--   module does not look at the room claim.
--
--   Enabling the module on the main virtual host, or disabling
--   enable_password_token_verification, makes the endpoint accept any
--   login token (or no token), so it must not then be publicly accessible.
--
-- HTTP module that exposes GET and PUT endpoints at /room-info for querying
-- and validating MUC room password information.
--
-- Endpoints:
--   GET  /room-info?room=<name>[&prefix=<subdomain>]
--     Returns a JSON object: { conference, passcodeProtected, lobbyEnabled }
--     where conference is the full room JID, passcodeProtected is true when the
--     room has a password set, and lobbyEnabled is true when a lobby room is
--     attached.
--
--   PUT  /room-info?room=<name>[&prefix=<subdomain>]
--     Body: application/json  { passcode: "<value>" }
--     Returns: { valid: true|false } indicating whether the submitted passcode
--     matches the room password.
--
-- Authentication:
--   Both endpoints require a valid ASAP Bearer token (RS256) in the
--   Authorization header.  Token verification is controlled by the
--   enable_password_token_verification option (default: true).
--
-- Error responses:
--   400  Missing or invalid parameters (no room param, wrong Content-Type,
--        empty body, missing passcode key).
--   403  Missing or invalid Bearer token.
--   404  Room not found.
--
-- The HTTP routes are registered on the MUC base domain (muc_mapper_domain_base,
-- default "localhost") because the HTTP server runs on port 5280 on that host.
-- The room query parameter is decoded using the muc_mapper_domain_prefix option
-- (default "conference") to build the full internal MUC JID.
--
-- Copyright (C) 2023-present 8x8, Inc.

local formdecode = require "util.http".formdecode;
local urlencode = require "util.http".urlencode;
local jid = require "util.jid";
local json = require 'cjson.safe';
local util = module:require "util";
local async_handler_wrapper = util.async_handler_wrapper;
local starts_with = util.starts_with;
local process_host_module = util.process_host_module;
local token_util = module:require "token/util".new(module);

-- option to enable/disable room API token verifications
local enableTokenVerification
= module:get_option_boolean("enable_password_token_verification", true);

local muc_domain_base = module:get_option_string("muc_mapper_domain_base");
if not muc_domain_base then
    module:log("warn", "No 'muc_domain_base' option set, disabling password check endpoint.");
    return ;
end
local muc_domain_prefix = module:get_option_string("muc_mapper_domain_prefix", "conference");

local json_content_type = "application/json";

local room_claim = module:require "token/room_claim".new(module, {
    option_prefix = "muc_password_check";
    label = "room-info";
    muc_domain_base = muc_domain_base;
});

--- Verifies the token
-- @param token the token we received
-- @param room_address the full room address jid
-- @return true and the session with the claims of the token (nil when the verification is off), or false and the
-- message of the token util when the token util refused the token
function verify_token(token, room_address)
    if not enableTokenVerification then
        return true;
    end

    -- A request without a token is refused. The token util refuses it too, as
    -- this module does not call set_allow_empty_token, but this gives a clear log line.
    if token == nil then
        module:log("warn", "no token provided for %s", room_address);
        return false;
    end

    local session = {};
    session.auth_token = token;
    local verified, reason, msg = token_util:process_and_verify_token(session);
    if not verified then
        module:log("warn", "not a valid token %s %s for %s", tostring(reason), tostring(msg), room_address);
        return false, msg;
    end

    return true, session;
end

-- Validates the request by checking for required url param room and
-- validates the token provided with the request
-- @param request - The request to validate.
-- @return [error_code, room]
local function validate_and_get_room(request)
    if not request.url.query then
        module:log("warn", "No query");
        return 400, nil;
    end

    local params = formdecode(request.url.query);
    local room_name = urlencode(params.room) or "";
    local subdomain = urlencode(params.prefix) or "";

    if not room_name or room_name == "" then
        module:log("warn", "Missing room param for %s", room_name);
        return 400, nil;
    end

    local room_address = jid.join(room_name, muc_domain_prefix.."."..muc_domain_base);

    if subdomain and subdomain ~= "" then
        room_address = "["..subdomain.."]"..room_address;
    end

    -- verify access
    local token = request.headers["authorization"]

    if token and starts_with(token,'Bearer ') then
        token = token:sub(8,#token)
    end

    local verified, session_or_msg = verify_token(token, room_address);
    if not verified then
        room_claim:token_refused(session_or_msg, room_address, request);
        return 403, nil;
    end

    -- there is no session when the verification of the token is off
    if enableTokenVerification and room_claim:check(session_or_msg, room_address, request) then
        return 403, nil;
    end

    local room = get_room_from_jid(room_address);

    if not room then
        module:log("warn", "No room found for %s", room_address);
        return 404, nil;
    else
        return 200, room;
    end
end

function handle_validate_room_password (event)
    local request = event.request;

    if request.headers.content_type ~= json_content_type
            or (not request.body or #request.body == 0) then
        module:log("warn", "Wrong content type: %s", request.headers.content_type);
        return { status_code = 400; }
    end

    local params, error = json.decode(request.body);
    if not params then
        module:log("warn", "Missing params error:%s", error);
        return { status_code = 400; }
    end

    local passcode = params["passcode"];

    if not passcode then
        module:log("warn", "Missing passcode param");
        return { status_code = 400; };
    end

    local error_code, room = validate_and_get_room(request);

    if not room then
        return { status_code = error_code; }
    end

    local json_msg_str, error_encode = json.encode({ valid = (room:get_password() == passcode) });
    if not json_msg_str then
        module:log('error', 'Cannot encode json room:%s error:%s', room.jid, error_encode);
        return { status_code = 400; };
    end

    local PUT_response = {
        headers = { content_type = "application/json"; };
        body = json_msg_str;
    };

    return PUT_response;
end

--- Handles request for retrieving the room participants details
-- @param event the http event, holds the request query
-- @return GET response, containing a json with participants details
function handle_get_room_password (event)
    local error_code, room = validate_and_get_room(event.request);

    if not room then
        return { status_code = error_code; }
    end

    room_details = {};
    room_details["conference"] = room.jid;
    room_details["passcodeProtected"] = room:get_password() ~= nil;
    room_details["lobbyEnabled"] = room._data ~= nil and room._data.lobbyroom ~= nil;

    local json_msg_str, error = json.encode(room_details);
    if not json_msg_str then
        module:log('error', 'Cannot encode json room:%s error:%s', room.jid, error);
        return { status_code = 400; };
    end

    local GET_response = {
        headers = {
            content_type = "application/json";
        };
        body = json_msg_str;
    };

    return GET_response;
end

process_host_module(muc_domain_base, function(host_module, host)
    module:log("info","Adding http handler for /room-info on %s", host_module.host);
    host_module:depends("http");
    host_module:provides("http", {
        default_path = "/";
        route = {
            ["GET room-info"] = function (event) return async_handler_wrapper(event, handle_get_room_password) end;
            ["PUT room-info"] = function (event) return async_handler_wrapper(event, handle_validate_room_password) end;
        };
    });
end);
