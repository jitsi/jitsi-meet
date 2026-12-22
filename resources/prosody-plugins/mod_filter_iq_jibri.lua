-- Filters Jibri recording/livestreaming IQ stanzas (http://jitsi.org/protocol/jibri)
-- on the main VirtualHost. start/stop actions are allowed only when the sender's JWT
-- token grants the required feature ('sip-outbound-call' when a sipaddress is present,
-- otherwise 'recording' for file mode and 'livestreaming' for stream mode), or, absent
-- token features, when the sender holds moderator role in the room. IQs with no action
-- are not checked against the features or the rate limits. Blocked stanzas receive an
-- auth/forbidden error reply.
-- A stop IQ has no session id, and jicofo stops its active session whatever the recording_mode of the
-- IQ is. So for a stop (with no sipaddress) the required feature follows the mode of the active session,
-- which jicofo publishes in the jibri-recording-status element of its presence in the room (status on or
-- pending). When the room has no such session, or the element has no mode that the module knows, the
-- sender needs both 'recording' and 'livestreaming'.
-- An IQ receives a modify/bad-request error reply when its action is not start or stop,
-- when its recording_mode is not file or stream (both in any ASCII case), or when its
-- sipaddress is not blank and has no visible ASCII character.
-- The jibri element can be at any depth of the IQ. An IQ with more than one jibri element
-- also receives a modify/bad-request error reply.
-- The module handles only get and set IQs. It does not check a result IQ or an error IQ, which
-- is an answer. It passes them through.
-- Rate-limited per IP and per room.
-- The log of the module has the sender, the room, the action and the mode of an IQ that it filters. It has
-- not the IQ, because a start IQ for a live stream has the stream key in its streamid attribute.
-- This module is enabled under the main virtual host.
-- On the virtual host of a visitor node (the option main_domain is set) the module refuses each get or
-- set IQ that has a jibri element, at any depth, with an auth/forbidden error reply, whatever the role
-- or the token features of the sender are. A client of a visitor node does not start a recording or a
-- live stream: this is done on the main prosody. The module has no other check there.
local cache = require 'util.cache';
local new_throttle = require 'util.throttle'.create;
local st = require "util.stanza";
local jid_bare = require "util.jid".bare;
local util = module:require 'util';
local is_feature_allowed = util.is_feature_allowed;
local find_descendants = util.find_descendants;
local get_ip = util.get_ip;
local get_room_from_jid = util.get_room_from_jid;
local get_focus_occupant = util.get_focus_occupant;
local room_jid_match_rewrite = util.room_jid_match_rewrite;

-- The values of action and recording_mode that the module accepts, compared after string.lower.
-- string.lower changes only ASCII letters. jicofo reads these attributes with its own rules,
-- which are not the same. So the module replies with bad-request to each value that is not in
-- these tables.
local ACTIONS = { start = true, stop = true };
local RECORDING_MODES = { file = true, stream = true };

-- Only the prosody of a visitor node has the option main_domain.
if module:get_option_string('main_domain') then
    local function refuse_jibri_iq(event)
        local stanza = event.stanza;

        if stanza.name == 'iq' and (stanza.attr.type == 'get' or stanza.attr.type == 'set')
            and find_descendants(stanza, 'jibri', 'http://jitsi.org/protocol/jibri')[1] then
            module:log('info', 'Refusing a jibri iq on a visitor node, from:%s to:%s',
                stanza.attr.from, stanza.attr.to);
            event.origin.send(st.error_reply(stanza, 'auth', 'forbidden'));
            return true;
        end
    end

    -- the event depends on the address type of the destination
    module:hook('pre-iq/full', refuse_jibri_iq, 1);
    module:hook('pre-iq/bare', refuse_jibri_iq, 1);
    module:hook('pre-iq/host', refuse_jibri_iq, 1);

    return;
end

-- Returns the recording mode (file or stream) of the session that jicofo reports in its presence in the
-- room, or nil when the room has no active session or its mode is not known.
local function get_active_mode(room)
    local focus = get_focus_occupant(room);
    local presence = focus and focus:get_presence();
    local status = presence and presence:get_child('jibri-recording-status', 'http://jitsi.org/protocol/jibri');
    local state = status and status.attr.status and status.attr.status:lower();

    if state ~= 'on' and state ~= 'pending' then
        return nil;
    end

    local mode = status.attr.recording_mode and status.attr.recording_mode:lower();

    return RECORDING_MODES[mode] and mode or nil;
end

local limit_jibri_reach_ip_attempts;
local limit_jibri_reach_room_attempts;
local rates_per_ip;
local function load_config()
    limit_jibri_reach_ip_attempts = module:get_option_number("max_number_ip_attempts_per_minute", 9);
    limit_jibri_reach_room_attempts = module:get_option_number("max_number_room_attempts_per_minute", 3);
    -- The size of the cache that saves state for IP addresses
    cache_size = module:get_option_number("jibri_rate_limit_cache_size", 10000);

    -- Maps an IP address to a util.throttle which keeps the rate of attempts to reach jibri events from that IP.
    rates_per_ip = cache.new(cache_size);
end
load_config();

-- filters jibri iq in case of requested from jwt authenticated session that
-- has features in the user context, but without feature for recording
module:hook("pre-iq/full", function(event)
    local stanza = event.stanza;
    -- only a request gets a reply from this module, an error IQ must not get an error reply
    if stanza.name == "iq" and (stanza.attr.type == 'get' or stanza.attr.type == 'set') then
        -- the jibri element is a direct child of the iq in a request of the client, the checks also apply
        -- to a jibri element deeper in the stanza
        local jibris = find_descendants(stanza, 'jibri', 'http://jitsi.org/protocol/jibri');
        local jibri = jibris[1];
        if jibri then
            local session = event.origin;
            local token = session.auth_token;
            local room = get_room_from_jid(room_jid_match_rewrite(jid_bare(stanza.attr.to)));
            if not room then
                session.send(st.error_reply(stanza, 'cancel', 'item-not-found'));
                return true;
            end
            -- the checks below cover one jibri element
            if #jibris > 1 then
                module:log('debug', 'Filtering jibri iq with more than one jibri element, from:%s room:%s',
                    stanza.attr.from, room.jid);
                session.send(st.error_reply(stanza, 'modify', 'bad-request'));
                return true;
            end
            local action_lower = jibri.attr.action and jibri.attr.action:lower();
            local recording_mode_lower = jibri.attr.recording_mode and jibri.attr.recording_mode:lower();
            -- A sipaddress is blank for this module when it is empty or has only ASCII white space.
            -- jicofo has its own rules for white space. A value with a visible ASCII character
            -- (! to ~) is not blank for this module and not blank for jicofo. A value that is not
            -- blank here and has no such character gets a bad-request reply.
            local sipaddress = jibri.attr.sipaddress;
            local has_sipaddress = sipaddress ~= nil and sipaddress:find('%S') ~= nil;
            if (action_lower and not ACTIONS[action_lower])
                or (recording_mode_lower and not RECORDING_MODES[recording_mode_lower])
                or (has_sipaddress and not sipaddress:find('[\33-\126]')) then
                module:log('debug', 'Filtering jibri iq with a value that is not known, from:%s room:%s',
                    stanza.attr.from, room.jid);
                session.send(st.error_reply(stanza, 'modify', 'bad-request'));
                return true;
            end

            local occupant = room:get_occupant_by_real_jid(stanza.attr.from);
            local required_features;
            -- jicofo handles any request with a non-blank sipaddress as a SIP gateway session,
            -- whatever the recording_mode, so the feature follows the sipaddress first
            if has_sipaddress then
                required_features = { 'sip-outbound-call' };
            elseif action_lower == 'stop' then
                -- jicofo stops its active session whatever the recording_mode of the iq is
                local active_mode = get_active_mode(room);

                if active_mode then
                    required_features = { active_mode == 'file' and 'recording' or 'livestreaming' };
                else
                    required_features = { 'recording', 'livestreaming' };
                end
            else
                required_features = { recording_mode_lower == 'file' and 'recording' or 'livestreaming' };
            end

            local is_moderator = occupant ~= nil and occupant.role == 'moderator';
            local is_allowed = true;
            for _, feature in ipairs(required_features) do
                if not is_feature_allowed(feature, session.jitsi_meet_context_features, is_moderator) then
                    is_allowed = false;
                    break;
                end
            end

            -- action_lower is start or stop here, each other value got a bad-request reply above
            if action_lower then
                if not is_allowed then
                    module:log('info', 'Filtering jibri %s request, from:%s room:%s mode:%s',
                        action_lower, stanza.attr.from, room.jid, recording_mode_lower or 'none');
                    session.send(st.error_reply(stanza, 'auth', 'forbidden'));
                    return true;
                end

                local ip = get_ip(session);
                if not rates_per_ip:get(ip) then
                    rates_per_ip:set(ip, new_throttle(limit_jibri_reach_ip_attempts, 60));
                end

                if not room.jibri_throttle then
                    room.jibri_throttle = new_throttle(limit_jibri_reach_room_attempts, 60);
                end

                if not rates_per_ip:get(ip):poll(1) or not room.jibri_throttle:poll(1) then
                    module:log('warn', 'Filtering jibri %s request over the limit, from:%s ip:%s room:%s mode:%s',
                        action_lower, stanza.attr.from, ip, room.jid, recording_mode_lower or 'none');
                    session.send(st.error_reply(stanza, 'wait', 'policy-violation'));
                    return true;
                end
            end
        end
    end
end);
