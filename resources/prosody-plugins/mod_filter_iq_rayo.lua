-- Filters outbound-call and transcription IQ stanzas (Rayo dial, urn:xmpp:rayo:1)
-- on the main VirtualHost. Allows a stanza through only when the sender's JWT token
-- grants the required feature ('outbound-call' or 'transcription'), or, absent token
-- features, when the sender holds owner affiliation in the room. Blocked stanzas
-- receive an auth/forbidden error reply. The dial element can be at any depth
-- of the stanza. A stanza with more than one dial element also receives an
-- auth/forbidden error reply. When max_number_outgoing_calls is
-- configured, it also limits the dials (outbound calls and transcriptions) that a
-- session sends per minute, and the concurrent Jigasi sessions of a user.
-- This module is enabled under the main virtual host.
local new_throttle = require "util.throttle".create;
local st = require "util.stanza";
local jid = require "util.jid";

local util = module:require 'util';
local is_admin = util.is_admin;
local room_jid_match_rewrite = util.room_jid_match_rewrite;
local is_feature_allowed = util.is_feature_allowed;
local is_sip_jigasi = util.is_sip_jigasi;
local get_room_from_jid = util.get_room_from_jid;
local find_descendants = util.find_descendants;
local process_host_module = util.process_host_module;
local remove_invalid_xml_chars = util.remove_invalid_xml_chars;
local jid_bare = require "util.jid".bare;

local sessions = prosody.full_sessions;

local measure_drop = module:measure('drop', 'counter');

local main_muc_component_host = module:get_option_string('main_muc');
if main_muc_component_host == nil then
    module:log('error', 'main_muc not configured. Cannot proceed.');
    return;
end
local main_muc_service;


-- this is the main virtual host of the main prosody that this vnode serves
local main_domain = module:get_option_string('main_domain');
-- only the visitor prosody has main_domain setting
local is_visitor_prosody = main_domain ~= nil;

-- this is the main virtual host of this vnode
local local_domain = module:get_option_string('muc_mapper_domain_base');

local parentCtx = module:context(local_domain);
if parentCtx == nil then
    log("error",
        "Failed to start - unable to get parent context for host: %s",
        tostring(local_domain));
    return;
end
local token_util = module:require "token/util".new(parentCtx);

-- no token configuration but required
if token_util == nil then
    module:log("error", "no token configuration but it is required");
    return;
end

-- The maximum number of simultaneous Jigasi sessions (outbound calls and transcriptions)
-- of a user, and also the maximum number of new dials per minute that a session is allowed
-- to send.
local limit_outgoing_calls;
local function load_config()
    limit_outgoing_calls = module:get_option_number("max_number_outgoing_calls", -1);
end
load_config();

-- Normalise CR and LF in values sourced outside of XML (e.g. JWT claims) to
-- spaces before inserting them into stanza attributes. Prosody's util.stanza
-- serializer does not escape raw control characters, so this keeps the
-- forwarded attribute values consistent with how expat already normalises
-- whitespace in XML-attribute-sourced values.
-- Also remove the characters that XML 1.0 does not permit. A value sourced
-- from XML does not have them.
local function sanitize_header_value(v)
    return (remove_invalid_xml_chars(tostring(v)):gsub("[\r\n]", " "));
end

-- Header names to use to push extra data extracted from token, if any
local OUT_INITIATOR_USER_ATTR_NAME = "X-outbound-call-initiator-user";
local OUT_INITIATOR_GROUP_ATTR_NAME = "X-outbound-call-initiator-group";
local OUT_ROOM_NAME_ATTR_NAME = "JvbRoomName";
local OUT_ROOM_PASS_ATTR_NAME = 'JvbRoomPassword';

local OUTGOING_CALLS_THROTTLE_INTERVAL = 60; -- if max_number_outgoing_calls is enabled it will be
                                             -- the max number of outgoing calls a user can try for a minute

-- Per-room throttle for transcription dials: at most 1 allowed per this interval (seconds).
-- Burst requests within the window after a successful dial are dropped so that
-- only one Jigasi transcriber is started per conference.
local TRANSCRIPTION_THROTTLE_INTERVAL = 10;
local transcription_room_throttles = {};

-- filters rayo iq in case of requested from not jwt authenticated sessions
-- or if the session has features in user context and it doesn't mention
-- feature "outbound-call" to be enabled
module:hook("pre-iq/full", function(event)
    local stanza = event.stanza;
    if stanza.name == "iq" then
        -- the dial element is a direct child of the iq in a request of the client, the checks also apply
        -- to a dial element deeper in the stanza
        local dials = find_descendants(stanza, 'dial', 'urn:xmpp:rayo:1');
        local dial = dials[1];
        if dial then
            local session = event.origin;
            local token = session.auth_token;

            -- find header with attr name 'JvbRoomName' or 'JvbRoomPassword' and extract the values
            local roomName;
            local roomPassword;
            -- Remove any 'header' element if it already exists, so it cannot be spoofed by a client
            dial:maptags(function(tag)
                if tag.name == 'header' then
                    if tag.attr.name == OUT_ROOM_NAME_ATTR_NAME then
                        roomName = tag.attr.value;
                    elseif tag.attr.name == OUT_ROOM_PASS_ATTR_NAME then
                        roomPassword = tag.attr.value;
                    end
                    return nil;
                end
                return tag;
            end);

            local room_jid = jid.bare(stanza.attr.to);
            local room_real_jid = room_jid_match_rewrite(room_jid);
            local room = main_muc_service.get_room_from_jid(room_real_jid);
            -- jicofo and jigasi compare 'to' with this name exactly. Any other value is an address to dial for them.
            local feature = dial.attr.to == 'jitsi_meet_transcribe' and 'transcription' or 'outbound-call';
            local error_message = nil;

            if #dials > 1 then
                -- the checks below cover one dial element
                error_message = "more than one dial element";
            elseif not room or room:get_occupant_jid(stanza.attr.from) == nil then
                error_message = "not in room";
            elseif roomName == nil then
                error_message = OUT_ROOM_NAME_ATTR_NAME.." header missing";
            elseif roomName ~= room_jid then
                error_message = OUT_ROOM_NAME_ATTR_NAME.." header mismatch";
            elseif (token ~= nil and not token_util:verify_room(session, room_real_jid)) then
                error_message = "no token or token room mismatch";
            elseif not is_feature_allowed(
                feature,
                session.jitsi_meet_context_features,
                room:get_affiliation(stanza.attr.from) == 'owner') then

                error_message = "feature not allowed";
            end

            if error_message then
                module:log("warn", "Filtering stanza dial, %s, from:%s room:%s feature:%s",
                    error_message, stanza.attr.from, room_jid, feature);
                session.send(st.error_reply(stanza, "auth", "forbidden"));
                return true;
            end

            -- we get current user_id or group, or the one from the granted one
            -- so guests and the user that granted rights are sharing same limit, as guest can be without token
            local user_id, group_id = nil, session.jitsi_meet_context_group;
            if session.jitsi_meet_context_user then
                user_id = session.jitsi_meet_context_user["id"];
            else
                user_id = session.granted_jitsi_meet_context_user_id;
                group_id = session.granted_jitsi_meet_context_group_id;
            end

            -- now lets check any limits for dials if configured. This applies to both
            -- outbound calls and transcriptions: each one starts a Jigasi session, and
            -- get_concurrent_outgoing_count counts both through the initiator headers.
            if limit_outgoing_calls > 0 then
                if not session.dial_out_throttle then
                    -- module:log("debug", "Enabling dial-out throttle session=%s.", session);
                    session.dial_out_throttle = new_throttle(limit_outgoing_calls, OUTGOING_CALLS_THROTTLE_INTERVAL);
                end

                if not session.dial_out_throttle:poll(1) -- we first check the throttle so we can mark one incoming dial for the balance
                    or get_concurrent_outgoing_count(user_id, group_id) >= limit_outgoing_calls
                then
                    module:log("warn",
                        "Filtering stanza dial, from:%s room:%s, %s limit reached", stanza.attr.from, room_jid, feature);
                    measure_drop(1);
                    session.send(st.error_reply(stanza, "cancel", "resource-constraint"));
                    return true;
                end
            end

            -- Per-room throttle for transcription: drop burst dials so only one
            -- Jigasi transcriber is dispatched per conference per interval.
            if feature == 'transcription' then
                if not transcription_room_throttles[room_real_jid] then
                    transcription_room_throttles[room_real_jid] = new_throttle(1, TRANSCRIPTION_THROTTLE_INTERVAL);
                end
                if not transcription_room_throttles[room_real_jid]:poll(1) then
                    module:log("warn",
                        "Filtering transcription dial for room %s - per-room throttle hit (limit: 1 per %ds)",
                        room_real_jid, TRANSCRIPTION_THROTTLE_INTERVAL);
                    measure_drop(1);
                    session.send(st.error_reply(stanza, "cancel", "resource-constraint"));
                    return true;
                end
            end

            -- now lets insert token information if any
            if session and user_id then
                -- adds initiator user id from token
                dial:tag("header", {
                    xmlns = "urn:xmpp:rayo:1",
                    name = OUT_INITIATOR_USER_ATTR_NAME,
                    value = sanitize_header_value(user_id)});
                dial:up();

                -- Add the initiator group information if it is present
                if session.jitsi_meet_context_group then
                    dial:tag("header", {
                        xmlns = "urn:xmpp:rayo:1",
                        name = OUT_INITIATOR_GROUP_ATTR_NAME,
                        value = sanitize_header_value(session.jitsi_meet_context_group) });
                    dial:up();
                end
            end

            -- we want to instruct jigasi to enter the main room, so send the correct main room jid
            if is_visitor_prosody then
                roomName = string.gsub(roomName, local_domain, main_domain);
            end
            dial:tag("header", {
                xmlns = "urn:xmpp:rayo:1",
                name = OUT_ROOM_NAME_ATTR_NAME,
                value = sanitize_header_value(roomName)
            });
            dial:up();
            if roomPassword then
                dial:tag("header", {
                    xmlns = "urn:xmpp:rayo:1",
                    name = OUT_ROOM_PASS_ATTR_NAME,
                    value = sanitize_header_value(roomPassword)
                });
                dial:up();
            end
        end
    end
end, 1); -- make sure we run before domain mapper

--- Finds and returns the number of concurrent outgoing calls for a user
-- @param context_user the user id extracted from the token
-- @param context_group the group id extracted from the token
-- @return returns the count of concurrent calls
function get_concurrent_outgoing_count(context_user, context_group)
    local count = 0;
    local rooms = main_muc_service.live_rooms();

    -- now lets iterate over rooms and occupants and search for
    -- call initiated by the user
    for room in rooms do
        for _, occupant in room:each_occupant() do
            for _, presence in occupant:each_session() do

                local initiator = is_sip_jigasi(presence);

                local found_user = false;
                local found_group = false;

                if initiator then
                    initiator:maptags(function (tag)
                        if tag.name == "header"
                            and tag.attr.name == OUT_INITIATOR_USER_ATTR_NAME then
                            found_user = tag.attr.value == context_user;
                        elseif tag.name == "header"
                            and tag.attr.name == OUT_INITIATOR_GROUP_ATTR_NAME then
                            found_group = tag.attr.value == context_group;
                        end

                        return tag;
                    end );
                    -- if found a jigasi participant initiated by the concurrent
                    -- participant, count it
                    if found_user
                        and (context_group == nil or found_group) then
                        count = count + 1;
                    end
                end
            end
        end
    end

    return count;
end

module:hook_global('config-reloaded', load_config);

function process_main_muc_loaded(main_muc, host_module)
    module:log('debug', 'Main muc loaded');

    main_muc_service = main_muc;

    -- Clean up the per-room throttle entry when a room is destroyed so the
    -- table does not grow without bound across many short-lived conferences.
    host_module:hook('muc-room-destroyed', function(event)
        transcription_room_throttles[event.room.jid] = nil;
    end);
end

process_host_module(main_muc_component_host, function(host_module, host)
    local muc_module = prosody.hosts[host].modules.muc;

    if muc_module then
        process_main_muc_loaded(muc_module, host_module);
    else
        module:log('debug', 'Will wait for muc to be available');
        prosody.hosts[host].events.add_handler('module-loaded', function(event)
            if (event.module == 'muc') then
                process_main_muc_loaded(prosody.hosts[host].modules.muc, host_module);
            end
        end);
    end
end);

-- when recording participants may enable and backend transcriptions
-- it is possible that participant is not moderator, but has the features enabled for
-- transcribing, we need to allow that operation
module:hook('jitsi-metadata-allow-moderation', function (event)
    local data, key, occupant, session = event.data, event.key, event.actor, event.session;

    if key == 'recording' and data and (data.isTranscribingEnabled ~= nil or data.isRecordingRequested ~= nil) then
        -- if it is recording we want to allow setting in metadata if not moderator but features
        -- are present
        if session.jitsi_meet_context_features
            and is_feature_allowed('transcription', session.jitsi_meet_context_features) then
                local res = {};
                res.isTranscribingEnabled = data.isTranscribingEnabled;
                res.isRecordingRequested = data.isRecordingRequested;
                return res;
        elseif not session.jitsi_meet_context_features and occupant.role == 'moderator' then
            return data;
        else
            return false;
        end
    end

    return nil;
end);

