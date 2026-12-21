--- activate under the main muc component

local MIN = module:get_option_number("conference_max_minutes", 5)
local TIMEOUT = MIN * 60

-- Gratis time granted past the limit so people can say their goodbyes and
-- leave on their own instead of being cut off mid-sentence. Clients still see
-- their countdown end at TIMEOUT - they spend the grace period in the visible
-- over-schedule state, which is the cue to wrap up - the room is simply not
-- torn down until it elapses. 0 (the default) destroys the room the moment the
-- limit is reached.
local GRACE = module:get_option_number("conference_grace_seconds", 0)
local DESTROY_AT = TIMEOUT + GRACE

-- Hours after which a room that reached the limit can be created again. 0 (the
-- default) keeps the room name blocked until prosody restarts.
local BLOCKED_CLEANUP_HOURS = module:get_option_number("conference_blocked_cleanup_hours", 0)
local BLOCKED_CLEANUP_SECONDS = BLOCKED_CLEANUP_HOURS * 3600

-- How often expired room names are dropped from the blocked list.
local BLOCKED_SWEEP_INTERVAL = 300

local util = module:require "util";
local is_healthcheck_room = util.is_healthcheck_room
local get_room_from_jid = util.get_room_from_jid
local process_host_module = util.process_host_module
local jid_host = require "util.jid".host
local st = require "util.stanza"
local json = require "cjson.safe"
local array = require "util.array";
module:log('info', "loaded")

-- Room JID -> the time the room was destroyed for reaching the limit.
local restricted_rooms = array{};

local function is_blocked(room_jid)
    local blocked_at = restricted_rooms[room_jid];

    if not blocked_at then
        return false;
    end

    if BLOCKED_CLEANUP_SECONDS > 0 and os.time() - blocked_at >= BLOCKED_CLEANUP_SECONDS then
        restricted_rooms[room_jid] = nil;
        module:log('info', "the conference id unblocked %s", room_jid);
        return false;
    end

    return true;
end

if BLOCKED_CLEANUP_SECONDS > 0 then
    module:add_timer(BLOCKED_SWEEP_INTERVAL, function()
        for room_jid in pairs(restricted_rooms) do
            is_blocked(room_jid);
        end

        return BLOCKED_SWEEP_INTERVAL;
    end)
end

-- The `type` the time-timer feature in jitsi-meet matches on. Sent as a
-- json-message from the room JID so lib-jitsi-meet surfaces it as a
-- NON_PARTICIPANT_MESSAGE_RECEIVED (a server-originated, non-participant
-- message) rather than a participant endpoint message.
local TIME_RESTRICTED_MESSAGE_TYPE = 'time_restricted';

-- Sends the time-timer json-message to a single occupant. `durationSeconds` is
-- the full meeting length and `elapsedSeconds` how far in we are, so every
-- client - first joiner or last - lands on the same countdown.
-- `room` is the room whose clock counts. An occupant of a breakout room gets
-- its main room's clock, sent from `from_room_jid` (the breakout room) by
-- `sender` (the module on the breakout rooms component).
local function send_time_timer(room, to_jid, from_room_jid, sender)
    local elapsed = os.time() - (room.time_restricted_created or os.time());
    local body, error = json.encode({
        type = TIME_RESTRICTED_MESSAGE_TYPE;
        durationSeconds = TIMEOUT;
        elapsedSeconds = elapsed;
    });

    if not body then
        module:log('error', 'failed to encode time-timer message room:%s error:%s', room.jid, error);
        return;
    end

    -- from = the JID of the occupant's room so the stanza routes through ChatRoom.onMessage in
    -- lib-jitsi-meet (which only processes messages whose bare from matches the
    -- room) and is emitted as JSON_MESSAGE_RECEIVED -> NON_PARTICIPANT_MESSAGE_RECEIVED.
    local stanza = st.message({ from = from_room_jid or room.jid; to = to_jid; })
        :tag('json-message', { xmlns = 'http://jitsi.org/jitmeet' }):text(body):up();
    (sender or module):send(stanza);
end

-- Starts (or restarts) the meeting's clock: stamps the start time and arms the
-- destroy timer, replacing a timer that is already running.
local function start_limit_timer(room)
    if room.destroy_timer then
        room.destroy_timer:stop();
    end

    room.time_restricted_created = os.time();

    room.destroy_timer = module:add_timer(DESTROY_AT, function()
        if is_healthcheck_room(room.jid) then
            return
        end

        -- The host never came, so no meeting took place. Close the room to cap
        -- how long guests can wait, but do not block its name: the host must
        -- still be able to start the meeting later.
        if room.time_restricted_waiting_for_host then
            -- The persistent lobby made the room persistent, and Prosody keeps
            -- a tombstone for a destroyed persistent room, which would refuse
            -- the room name as "gone". mod_room_destroy does the same.
            room:set_persistent(false);
            room:destroy(nil, 'The host did not join in time and the meeting was closed.');

            module:log('info', "the conference closed while waiting for host %s", room.jid);
            return
        end

        restricted_rooms[room.jid] = os.time();
        -- %g (not %d) so a fractional conference_max_minutes does not crash the
        -- timer; for the usual whole-minute configs it renders identically.
        room:destroy(nil, string.format('This meeting reached its %g-minute time limit and has ended.', MIN));

        module:log('info', "the conference terminated %s", room.jid);
    end)
end

module:hook("muc-room-created", function (event)
    local room = event.room

    if is_healthcheck_room(room.jid) then
        return
    end

    start_limit_timer(room);
end)

-- mod_muc_wait_for_host creates the room when the first guest arrives and
-- holds the guests in a lobby until a host joins. That waiting time is not
-- part of the meeting, so the clock is restarted when the host arrives.
module:hook_global('create-persistent-lobby-room', function (event)
    local room = event.room;

    if event.reason ~= 'waiting-for-host' or not room or room.time_restricted_host_arrived
        or not room.time_restricted_created then
        return;
    end

    room.time_restricted_waiting_for_host = true;
end);

-- Fired by mod_muc_wait_for_host with the room JID as the only event data.
module:hook('room_host_arrived', function (room_jid)
    local room = get_room_from_jid(room_jid);

    -- Restart only once per room: a host who leaves and comes back must not
    -- extend the meeting.
    if not room or not room.time_restricted_waiting_for_host then
        return;
    end

    room.time_restricted_waiting_for_host = nil;
    room.time_restricted_host_arrived = true;

    start_limit_timer(room);

    module:log('info', "the conference clock started on host arrival %s", room.jid);
end);

-- Every occupant is told the meeting's limit as soon as they join, so the
-- client holds the full picture from the start and decides for itself when to
-- surface it (`timeTimer.suppressForSeconds` in jitsi-meet delays the visible
-- countdown by a configurable number of seconds). `elapsedSeconds` keeps late
-- joiners in sync with everyone else.
module:hook("muc-occupant-joined", function (event)
    local room, occupant = event.room, event.occupant;

    if is_healthcheck_room(room.jid) then
        return
    end

    -- Only for rooms this module saw created: without a creation stamp we
    -- cannot say how far in the meeting is, and reporting elapsed = 0 for a
    -- room that has been running for a while would be worse than saying
    -- nothing.
    if room.time_restricted_created then
        send_time_timer(room, occupant.jid);
    end
end);

-- Breakout rooms live on their own MUC component, where this module is not
-- loaded, but they end with their main room: mod_muc_breakout_rooms destroys
-- them when the main room is destroyed. So an occupant joining a breakout room
-- is told the main room's limit, or their countdown would disappear and the
-- room would close without warning.
local muc_domain_base = module:get_option_string('muc_mapper_domain_base');

if muc_domain_base then
    -- mod_muc_breakout_rooms and its options are on the main virtual host.
    local breakout_rooms_muc = module:context(muc_domain_base)
        :get_option_string('breakout_rooms_muc', 'breakout.'..muc_domain_base);

    process_host_module(breakout_rooms_muc, function(host_module)
        host_module:hook('muc-occupant-joined', function (event)
            local room, occupant = event.room, event.occupant;
            local main_host = prosody.hosts[muc_domain_base];
            local breakout_rooms_module = main_host and main_host.modules.muc_breakout_rooms;
            local main_room_jid = breakout_rooms_module and breakout_rooms_module.get_main_room_jid(room.jid);

            -- Only main rooms of this component: the module may be loaded on
            -- other MUC components too.
            if not main_room_jid or jid_host(main_room_jid) ~= module.host or is_healthcheck_room(main_room_jid) then
                return;
            end

            local main_room = get_room_from_jid(main_room_jid);

            if main_room and main_room.time_restricted_created then
                send_time_timer(main_room, occupant.jid, room.jid, host_module);
            end
        end);
    end);
end

module:hook("muc-room-pre-create", function(event)
    local origin, stanza, room = event.origin, event.stanza, event.room;

    if is_healthcheck_room(room.jid) then
        return
    end

    if is_blocked(room.jid) then
        module:log('info', "the conference id blocked %s", room.jid);
        origin.send(st.error_reply(stanza, "cancel", "resource-constraint", nil, module.host));
        return true;
    end
end, 200);

module:hook('muc-room-destroyed',function(event)
    local room = event.room;
    if room.destroy_timer then
        room.destroy_timer:stop();
        room.destroy_timer = nil;
    end
end, 1); -- prosody handles it at 0
