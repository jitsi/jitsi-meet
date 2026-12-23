-- Room claim check for the HTTP API modules that take a system token
-- Copyright (C) 2026-present 8x8, Inc.
--
-- A system token has a room claim. By default the HTTP API modules do not compare it with the room of the
-- request: a token with the claim "*" works for every room, and so does a token for another room. This library
-- lets each module log or require the room claim. It is switched by options of the module, and it does
-- nothing when they are not set.
--
-- Options of a module (<prefix> is the option prefix that the module gives to new()). A global module
-- (mod_muc_end_meeting) reads them from the global section of the config only. A module on a host reads them from
-- the section of its host, and from the global section when the host does not set them.
--   <prefix>_room_claim = "ignore" | "log" | "enforce"
--     "ignore" (default, also an empty value): the library does not look at the room claim. It writes no log
--       and registers no counter.
--     "log": the library compares the room claim with the room of the request. It logs the result and counts it.
--       The module handles the request as before.
--     "enforce": a request whose room claim is not for the room is refused. The module answers 403.
--     The value is not case sensitive. A value that is not known is treated as "enforce", with an error in the
--     log.
--   <prefix>_allow_wildcard_room = true (default) | false
--     Only for "enforce". When false, a request with the wildcard claim ("*") is refused too.
--
-- The results of the comparison:
--   match            the claim is the name of the room of the request
--   wildcard         the claim is "*"
--   pattern          the claim is flagged as a pattern (context.room.regex). This library does not match
--                    patterns. "enforce" refuses such a token.
--   mismatch         the claim is the name of another room
--   missing          the token util accepted the token and the session has no room claim (the host has
--                    asap_require_room_claim = false). "enforce" refuses it.
--   missing_refused  the token util refused the token, because it has no room claim and the host has
--                    asap_require_room_claim = true (the default). The module answers as it did before.
--   invalid          the claim is not a string. "enforce" refuses it.
-- Each result is counted in the measure <measure>_room_claim_<result>.
--
-- The name of the room is compared without the tenant, and the case is ignored. The tenant of the room and the
-- "sub" claim of the token are not compared in any mode. The log line has a field "tenant" with how they
-- compare (match, mismatch, wildcard, or - when it cannot be told), so that a rollout can see the callers that
-- would fail such a check later.
--
-- Use:
--   local room_claim = module:require "token/room_claim".new(module, {
--       option_prefix = "muc_end_meeting";   -- the options above, and the measures
--       label = "end-meeting";               -- the name in the log line
--       muc_domain_base = muc_domain_base;   -- the base domain of the rooms, for the field "tenant"
--   });
--   -- when the token util refused the token:
--   room_claim:token_refused(msg, room_jid, request);   -- msg is the third value of process_and_verify_token
--   -- when it accepted the token:
--   if room_claim:check(session, room_jid, request) then return { status_code = 403 }; end
-- check() does not need the room to exist. Call it before the lookup of the room, so that a refusal does not
-- tell if a room exists.
--
-- The library has no Prosody dependencies except util.jid and the module that the caller gives, so that busted
-- can load it with dofile (tests/prosody/lua).

local jid_node = require "util.jid".node;

local ROOM_CLAIM_MODES = { ignore = true; log = true; enforce = true };
local RESULTS = { "match", "wildcard", "pattern", "mismatch", "missing", "missing_refused", "invalid" };
-- A value that goes to the log is cut at this length. A room with a tenant of a customer can have 60 characters
-- before the name of the room.
local LOG_VALUE_MAX_LENGTH = 256;

local RoomClaim = {};
RoomClaim.__index = RoomClaim;

-- A value that goes to the log: no control character, no quote, at most LOG_VALUE_MAX_LENGTH characters.
-- A nil value is a dash.
local function loggable(value)
    if value == nil then
        return "-";
    end
    return (tostring(value):gsub('[%c"]', "?"):sub(1, LOG_VALUE_MAX_LENGTH));
end

local function is_regex_room_claim(session)
    local room_context = session.jitsi_meet_context_room;
    return type(room_context) == "table"
        and (room_context["regex"] == true or room_context["regex"] == "true");
end

--- Creates the check for a module.
-- @param host_module the module that uses the check (it gives the options, the log and the measures)
-- @param opts option_prefix, label and muc_domain_base, see the header
-- @return the check. Its field "mode" is ignore, log or enforce.
function RoomClaim.new(host_module, opts)
    local self = setmetatable({}, RoomClaim);
    local prefix = opts.option_prefix;

    local mode = host_module:get_option_string(prefix .. "_room_claim", "ignore");
    mode = tostring(mode):lower():match("^%s*(.-)%s*$");
    if mode == "" then
        mode = "ignore";
    elseif not ROOM_CLAIM_MODES[mode] then
        host_module:log("error", "%s_room_claim is not a known value (ignore, log, enforce), using 'enforce'", prefix);
        mode = "enforce";
    end

    self.host_module = host_module;
    self.mode = mode;
    self.label = opts.label or prefix;
    self.allow_wildcard_room = host_module:get_option_boolean(prefix .. "_allow_wildcard_room", true);
    self.muc_domain_base = opts.muc_domain_base or nil;

    if mode == "ignore" then
        return self;
    end

    self.extract_subdomain = host_module:require("util").extract_subdomain;
    self.missing_message = host_module:require("token/util").ROOM_CLAIM_MISSING_MESSAGE;
    self.counters = {};
    for _, result in ipairs(RESULTS) do
        self.counters[result] = host_module:measure(prefix .. "_room_claim_" .. result, "rate");
    end

    host_module:log("info", "%s room claim check: mode %s, wildcard room allowed %s",
        self.label, mode, tostring(self.allow_wildcard_room));
    return self;
end

-- Compares the room claim of a session with the room of the request.
-- @return match, wildcard, pattern, mismatch, missing or invalid
function RoomClaim:classify(session, room_jid)
    local claim = session.jitsi_meet_room;
    if claim == nil then
        return "missing";
    end
    if type(claim) ~= "string" then
        return "invalid";
    end
    if claim == "*" then
        return "wildcard";
    end
    if is_regex_room_claim(session) then
        return "pattern";
    end

    local node = room_jid and jid_node(room_jid);
    if node then
        local _, room_name = self.extract_subdomain(node);
        if room_name and claim:lower() == room_name:lower() then
            return "match";
        end
    end
    return "mismatch";
end

-- Tells how the "sub" claim of the session compares with the tenant of the room. For the log only.
-- A room with no tenant belongs to the base domain.
-- @return match, mismatch, wildcard, invalid, or - when it cannot be told
function RoomClaim:compare_tenant(session, room_jid)
    local sub = session.jitsi_meet_domain;
    if sub == nil then
        return "-";
    end
    if type(sub) ~= "string" then
        return "invalid";
    end
    if sub == "*" then
        return "wildcard";
    end

    local node = room_jid and jid_node(room_jid);
    if not node then
        return "-";
    end
    local expected = self.extract_subdomain(node) or self.muc_domain_base;
    if not expected then
        return "-";
    end
    return sub:lower() == expected:lower() and "match" or "mismatch";
end

-- Counts and logs a result.
function RoomClaim:record(result, outcome, session, room_jid, request)
    self.counters[result]();

    -- Prosody replaces each "-" in the name of a request header with "_" before it calls the handler
    local headers = request.headers or {};
    self.host_module:log(outcome == "refused" and "warn" or "info",
        '%s room claim: result=%s tenant=%s outcome=%s mode=%s iss="%s" sub="%s" claim="%s" room="%s" '
        .. 'xff="%s" ip="%s" reqid="%s"',
        self.label, result, session and self:compare_tenant(session, room_jid) or "-", outcome, self.mode,
        loggable(session and session.jitsi_meet_auth_issuer), loggable(session and session.jitsi_meet_domain),
        loggable(session and session.jitsi_meet_room), loggable(room_jid), loggable(headers["x_forwarded_for"]),
        loggable(request.ip), loggable(headers["request_id"]));
end

--- Checks the room claim of a token that the token util accepted.
-- @param session the session that process_and_verify_token filled
-- @param room_jid the room of the request, as [tenant]room@muc.domain or room@muc.domain
-- @param request the HTTP request
-- @return true if the request must be refused. This is only so in mode "enforce".
function RoomClaim:check(session, room_jid, request)
    if self.mode == "ignore" then
        return false;
    end

    local result = self:classify(session, room_jid);
    local refuse = self.mode == "enforce"
        and (result == "mismatch" or result == "missing" or result == "invalid" or result == "pattern"
            or (result == "wildcard" and not self.allow_wildcard_room));

    self:record(result, refuse and "refused" or "allowed", session, room_jid, request);
    return refuse;
end

--- Counts a token that the token util refused because it has no room claim.
-- The token util refuses such a token when asap_require_room_claim is true (the default). The module answers as
-- it did before. The claims of the token are not available, so the line has no issuer.
-- @param message the message that process_and_verify_token gave (its third value)
-- @param room_jid the room of the request, nil if the module does not know it yet
-- @param request the HTTP request
function RoomClaim:token_refused(message, room_jid, request)
    if self.mode == "ignore" or message == nil or message ~= self.missing_message then
        return;
    end
    self:record("missing_refused", "token-refused", nil, room_jid, request);
end

return RoomClaim;
