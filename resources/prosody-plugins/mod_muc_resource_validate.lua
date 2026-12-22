-- Validates the resourcepart of client JIDs when joining a MUC.
-- Copyright (C) 2024-present 8x8, Inc.
--
-- Hooks into muc-occupant-pre-join and rejects joins whose MUC resource is invalid.
--
-- A valid resource consists only of alphanumerics and underscores and must
-- NOT start with an underscore: ^[a-zA-Z0-9][a-zA-Z0-9_]*$
--
-- Resources listed in "reserved_resources" are rejected for every occupant of
-- the MUC components the module is enabled on, whether or not anonymous_strict
-- is on and whatever the occupant's domain. Clients treat these IDs as coming
-- from server components (e.g. the bridge sends transcriptions as
-- "transcriber"), so no occupant may use them. The match is exact and
-- case-sensitive, as the clients' comparison is. The occupant resource becomes
-- the bridge endpoint ID in breakout rooms too, so enable the module on the
-- breakout rooms component as well.
--
-- Names of the members that every JavaScript object inherits ("constructor",
-- "toString", ...) are rejected in the same way. Clients use the resource as a
-- key in plain objects, where such a key returns the inherited member instead of
-- nothing. The "reserved_resources" option does not change this list.
--
-- When "anonymous_strict" mode is enabled, users on domains whose
-- authentication provider is considered anonymous are additionally required
-- to use a MUC resource equal to the first 8 characters of their real JID
-- username (the UUID prefix assigned by the server).
-- The check is dynamic: the auth provider is read from prosody.hosts at
-- join time, so no static domain list is needed.
--
-- The module also hooks muc-occupant-pre-change and rejects MUC nick (resource)
-- changes: an occupant's resource is its stable identity for the session and
-- must never change. Legitimate display-name changes travel in the presence
-- <nick/> child, not the MUC resource, so they are unaffected.
--
-- Example configuration (place under the MUC component):
--
--   Component "conference.meet.jitsi" "muc"
--       modules_enabled = { "muc_resource_validate" }
--       -- Enable strict anonymous-user check
--       anonymous_strict = true
--       -- Optional: replace the list of auth methods treated as anonymous
--       -- (default: { "anonymous", "jitsi-anonymous", "token" })
--       anonymous_auth_methods = { "anonymous", "jitsi-anonymous", "token", "custom-anon" }
--       -- Optional: replace the list of reserved resources (default: { "transcriber" })
--       reserved_resources = { "transcriber" }

local jid_split = require "util.jid".split;
local set = require "util.set";
local st = require "util.stanza";
local util = module:require "util";
local is_healthcheck_room = util.is_healthcheck_room;

-- Valid resource: starts with alphanumeric, followed by zero-or-more alphanumerics / underscores.
local VALID_RESOURCE_PATTERN = "^[a-zA-Z0-9][a-zA-Z0-9_]*$";

-- The members of Object.prototype that match VALID_RESOURCE_PATTERN. The others start with an underscore.
local JS_OBJECT_MEMBERS = set.new({
    "constructor",
    "hasOwnProperty",
    "isPrototypeOf",
    "propertyIsEnumerable",
    "toLocaleString",
    "toString",
    "valueOf"
});

local anonymous_strict;
local anonymous_auth_methods;
local reserved_resources;

local function load_config()
    anonymous_strict = module:get_option_boolean("anonymous_strict", false);
    anonymous_auth_methods = module:get_option_set(
        "anonymous_auth_methods", { "anonymous", "jitsi-anonymous", "token" });

    reserved_resources = module:get_option_set("reserved_resources", { "transcriber" });
end
load_config();

-- Returns true when the domain's authentication provider is considered anonymous.
-- Prosody's usermanager sets host.users.name to the value of the
-- "authentication" config option.
local function is_anonymous_domain(domain)
    local host_obj = prosody.hosts[domain];
    if not host_obj or not host_obj.users then
        return false;
    end
    return anonymous_auth_methods:contains(host_obj.users.name);
end

-- Returns true (halts event processing) when the join should be rejected.
local function check_resource(event)
    local room, origin, stanza = event.room, event.origin, event.stanza;

    if is_healthcheck_room(room.jid) then
        return;
    end

    local user, domain = jid_split(stanza.attr.from);
    local _, _, muc_resource = jid_split(stanza.attr.to);

    if user == nil then
        return;
    end

    -- 1. Validate the resource part of the MUC JID (the occupant nickname).
    if not muc_resource or not muc_resource:match(VALID_RESOURCE_PATTERN) then
        module:log("warn", "Rejecting join with invalid MUC resource from %s (muc_resource: %s)",
            stanza.attr.from, tostring(muc_resource));
        origin.send(st.error_reply(stanza, "cancel", "not-allowed", "Invalid resource"));
        return true;
    end

    -- 2. Reserved resources: IDs clients attribute to server components, and names of JavaScript object members.
    if reserved_resources:contains(muc_resource) or JS_OBJECT_MEMBERS:contains(muc_resource) then
        module:log("warn", "Rejecting join with reserved MUC resource from %s (muc_resource: %s)",
            stanza.attr.from, muc_resource);
        origin.send(st.error_reply(stanza, "cancel", "not-allowed", "Reserved resource"));
        return true;
    end

    -- 3. Anonymous strict mode: MUC resource must equal the 8-char UUID prefix of the real JID username.
    if anonymous_strict and is_anonymous_domain(domain) then
        local uuid_prefix = user:sub(1, 8);
        if muc_resource ~= uuid_prefix then
            module:log("warn", "Rejecting anonymous user: MUC resource %s does not match UUID prefix %s (from %s)",
                muc_resource, uuid_prefix, stanza.attr.from);
            origin.send(st.error_reply(stanza, "cancel", "not-allowed", "Invalid anonymous user ID"));
            return true;
        end
    end
end

-- Returns true (halts event processing) when a MUC nick (resource) change should
-- be rejected. In Jitsi the occupant resource is the stable per-session identity
-- and must never change.
local function reject_nick_change(event)
    local room, origin, stanza = event.room, event.origin, event.stanza;

    if is_healthcheck_room(room.jid) then
        return;
    end

    local orig_occupant = event.orig_occupant;

    -- No original occupant means there is no rename to police here.
    if not orig_occupant then
        return;
    end

    local _, _, current_resource = jid_split(orig_occupant.nick);
    local _, _, new_resource = jid_split(stanza.attr.to);

    if new_resource ~= current_resource then
        module:log("warn", "Rejecting MUC nick change from %s (%s -> %s)",
            stanza.attr.from, tostring(current_resource), tostring(new_resource));
        origin.send(st.error_reply(stanza, "cancel", "not-allowed", "Nick changes are not allowed"));
        return true;
    end
end

module:log("info", "module loaded (anonymous_strict=%s, reserved_resources=%s)",
    tostring(anonymous_strict), tostring(reserved_resources));

module:hook("muc-occupant-pre-join", check_resource, 11);
module:hook("muc-occupant-pre-change", reject_nick_change, 11);

module:hook_global("config-reloaded", load_config);
