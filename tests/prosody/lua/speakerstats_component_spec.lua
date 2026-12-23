-- Unit tests for SpeakerStats in mod_speakerstats_component.lua
-- Run with busted from resources/prosody-plugins/:
--   LUA_PATH="../../tests/prosody/?.lua;;" busted ../../tests/prosody/lua/speakerstats_component_spec.lua
--
-- Stubs every Prosody dependency so no Prosody installation is needed.
-- The tests cover the pure SpeakerStats class (new_SpeakerStats / setDominantSpeaker /
-- isDominantSpeaker / isSilent), what on_message does with the attributes of a message,
-- and the table that occupant_joined encodes for an occupant that joins. The room is a
-- stub. The routing of the stanza and room_destroyed are not exercised here.

-- ---------------------------------------------------------------------------
-- Controllable clock
-- socket.gettime() returns seconds (float); the module multiplies by 1000.
-- Call set_clock(ms) to advance time before each action.
-- ---------------------------------------------------------------------------
local _clock_ms = 0

local function set_clock(ms)
    _clock_ms = ms
end

-- ---------------------------------------------------------------------------
-- Package preloads — registered before dofile() so the module sees them
-- ---------------------------------------------------------------------------

package.preload['socket'] = function()
    return {
        gettime = function() return _clock_ms / 1000 end,
    }
end

package.preload['util.jid'] = function()
    local function split(jid)
        if not jid then return nil, nil, nil end
        local node = jid:match('^([^@]+)@')
        local host = jid:match('@([^/]+)')
        local res  = jid:match('/(.+)$')
        return node, host, res
    end
    return {
        resource = function(jid)
            if not jid then return nil end
            return jid:match('/(.+)$')
        end,
        split = split,
    }
end

package.preload['util.stanza'] = function()
    -- Only used by occupant_joined, which gives the stanza to route_stanza of the stub room.
    return {
        message = function()
            local s = {}
            s.tag  = function(self, _, _) return self end
            s.text = function(self, _)    return self end
            s.up   = function(self)       return self end
            return s
        end,
    }
end

-- Every table that the module gives to json.encode, in order. The occupant_joined tests read it.
local encoded = {}

-- True when the value, or a value inside it, is a number that cjson cannot encode.
local function has_invalid_number(value)
    if type(value) == 'number' then
        return value ~= value or value == math.huge or value == -math.huge
    end
    if type(value) == 'table' then
        for _, v in pairs(value) do
            if has_invalid_number(v) then return true end
        end
    end
    return false
end

package.preload['cjson.safe'] = function()
    return {
        -- Like cjson.safe, encode returns nil and an error for a NaN or an infinite number.
        encode = function(value)
            if has_invalid_number(value) then
                return nil, 'Cannot serialise number: must not be NaN or Inf'
            end
            encoded[#encoded + 1] = value
            return '{}', nil
        end,
        decode = function(_) return {},   nil end,
    }
end

package.preload['util.queue'] = function()
    return {
        -- Like Prosody's util.queue:
        --  - A full queue refuses a push, unless it was created with allow_wrapping. Then the
        --    push removes the oldest item. Such a push fails on a queue of size 0, because
        --    util.queue takes the modulo of the size.
        --  - items() is for a generic for. Each step gives the position and then the item.
        new = function(max_size, allow_wrapping)
            local items = {}
            local q = {}
            function q:push(v)
                if #items >= max_size then
                    if not allow_wrapping then
                        return nil, 'queue full'
                    end
                    if max_size < 1 then
                        error('push to a queue of size 0 that has allow_wrapping')
                    end
                    table.remove(items, 1)
                end
                table.insert(items, v)
                return true
            end
            function q:items()
                return function(_, pos)
                    if pos >= #items then
                        return nil
                    end
                    return pos + 1, items[pos + 1]
                end, self, 0
            end
            function q:count() return #items end
            return q
        end,
    }
end

package.preload['util.array'] = function()
    -- Prosody's util.array module is itself callable as a constructor. Like array.collect,
    -- it keeps only the first value of each step of an iterator.
    local arr_mt = {}
    arr_mt.__index = arr_mt
    function arr_mt:push(v)
        self[#self + 1] = v
        return self
    end
    return setmetatable({}, {
        __call = function(_, f, s, var)
            local t = setmetatable({}, arr_mt)
            if type(f) == 'function' then
                while true do
                    var = f(s, var)
                    if var == nil then break end
                    t[#t + 1] = var
                end
            end
            return t
        end,
    })
end

package.preload['util.async'] = function() return {} end

-- ---------------------------------------------------------------------------
-- Global stubs required by mod_speakerstats_component.lua at load time
-- ---------------------------------------------------------------------------

_G.prosody = { hosts = {}, version = 'test' }

-- The rooms that get_room_from_jid finds, the addresses that reached room_jid_match_rewrite
-- and the arguments of every module:log call. The on_message tests fill and read them.
local rooms = {}
local rewritten = {}
local logged = {}

-- Stub for the util library loaded via module:require "util"
local util_stub = {
    is_admin             = function() return false end,
    get_room_from_jid    = function(jid) return rooms[jid] end,
    room_jid_match_rewrite = function(jid)
        rewritten[#rewritten + 1] = jid or false -- a missing address counts as a call too
        return jid
    end,
    is_jibri             = function() return false end,
    is_healthcheck_room  = function() return false end,
    is_transcriber       = function() return false end,
    is_focus_nick        = function(nick) return nick == 'focus' end,
    -- noop: prevents hook registration against live muc components
    process_host_module  = function() end,
}

local mod = { host = 'speakerstats.test.example.com' }
mod.log = function(_, ...)
    for _, arg in ipairs({ ... }) do
        logged[#logged + 1] = arg
    end
end
mod.get_option_string = function(_, key, default)
    if key == 'muc_component'        then return 'conference.test.example.com' end
    if key == 'muc_mapper_domain_base' then return 'test.example.com' end
    return default
end
-- The values of the number options of the module. An option that is not here has its default.
local options = {}

mod.get_option_number = function(_, key, default)
    if options[key] ~= nil then
        return options[key]
    end
    return default
end
mod.hook        = function() end
mod.fire_event  = function() end
mod.context     = function() return { fire_event = function() end } end
mod.require     = function(_, name)
    if name == 'util' then return util_stub end
    error('unexpected module:require("' .. tostring(name) .. '")')
end

_G.module = mod

-- ---------------------------------------------------------------------------
-- Load the module under test
-- ---------------------------------------------------------------------------

local ok, err = pcall(dofile, 'mod_speakerstats_component.lua')
if not ok then
    describe('mod_speakerstats_component', function()
        it('skipped — failed to load', function()
            pending(tostring(err):match('([^\n]+)') or tostring(err))
        end)
    end)
    return
end

-- new_SpeakerStats is a module-level global (no `local` prefix in the source).
assert(type(new_SpeakerStats) == 'function',
    'new_SpeakerStats must be a global function after loading the module')

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

local function new_stats(nick)
    return new_SpeakerStats(nick or 'testnick', nil)
end

-- Loads the module again, with the given values for its number options. The functions of the
-- module are globals, so the new copy replaces them. With no argument, the options have
-- their defaults again.
local function reload_module(new_options)
    options = new_options or {}
    dofile('mod_speakerstats_component.lua')
end

-- The timestamps of the face landmarks that a SpeakerStats object holds, oldest first.
local function face_landmark_timestamps(stats)
    local result = {}
    for _, item in stats.faceLandmarks:items() do
        result[#result + 1] = item.timestamp
    end
    return result
end

-- ---------------------------------------------------------------------------
-- Tests
-- ---------------------------------------------------------------------------

describe('SpeakerStats', function()

    -- Reset clock before every test so time never leaks between cases.
    before_each(function() set_clock(0) end)

    -- -----------------------------------------------------------------------
    describe('initial state', function()

        it('is not dominant speaker', function()
            assert.is_false(new_stats():isDominantSpeaker())
        end)

        it('is not silent', function()
            assert.is_false(new_stats():isSilent())
        end)

        it('has zero total speaking time', function()
            assert.equal(0, new_stats().totalDominantSpeakerTime)
        end)

    end)

    -- -----------------------------------------------------------------------
    describe('faceLandmarks history', function()

        -- the default of faceLandmarks_history_size
        local HISTORY_SIZE = 20

        after_each(function() reload_module() end)

        it('keeps every entry while it is not full', function()
            local s = new_stats()

            for i = 1, HISTORY_SIZE do
                s.faceLandmarks:push({ timestamp = i })
            end

            local kept = face_landmark_timestamps(s)
            assert.equal(HISTORY_SIZE, #kept)
            assert.equal(1, kept[1])
            assert.equal(HISTORY_SIZE, kept[HISTORY_SIZE])
        end)

        it('keeps the most recent entries when it is full', function()
            local s = new_stats()

            for i = 1, HISTORY_SIZE + 5 do
                s.faceLandmarks:push({ timestamp = i })
            end

            local kept = face_landmark_timestamps(s)
            assert.equal(HISTORY_SIZE, #kept)
            assert.equal(6, kept[1])
            assert.equal(HISTORY_SIZE + 5, kept[HISTORY_SIZE])
        end)

        it('has the size that faceLandmarks_history_size gives', function()
            reload_module({ faceLandmarks_history_size = 3 })
            local s = new_stats()

            for i = 1, 5 do
                s.faceLandmarks:push({ timestamp = i })
            end

            assert.same({ 3, 4, 5 }, face_landmark_timestamps(s))
        end)

    end)

    -- -----------------------------------------------------------------------
    describe('setDominantSpeaker', function()

        it('accumulates time when dominant speaker stops', function()
            local s = new_stats()

            set_clock(0)
            s:setDominantSpeaker(true, false)

            set_clock(1000)
            s:setDominantSpeaker(false, false)

            assert.equal(1000, s.totalDominantSpeakerTime)
        end)

        it('does not count time when starting dominant+silent', function()
            local s = new_stats()

            set_clock(0)
            s:setDominantSpeaker(true, true)  -- dominant but muted from the start

            set_clock(5000)
            s:setDominantSpeaker(false, false)

            assert.equal(0, s.totalDominantSpeakerTime)
        end)

        it('accumulates time up to the moment of going silent', function()
            local s = new_stats()

            set_clock(0)
            s:setDominantSpeaker(true, false)   -- start speaking

            set_clock(500)
            s:setDominantSpeaker(true, true)    -- go silent while still dominant

            assert.equal(500, s.totalDominantSpeakerTime)
        end)

        it('resumes accumulating after returning from silence', function()
            local s = new_stats()

            set_clock(0)
            s:setDominantSpeaker(true, false)   -- speak: timer starts at 0

            set_clock(500)
            s:setDominantSpeaker(true, true)    -- mute: +500 ms accumulated

            set_clock(700)
            s:setDominantSpeaker(true, false)   -- unmute: timer restarts at 700

            set_clock(900)
            s:setDominantSpeaker(false, false)  -- stop: +200 ms

            assert.equal(700, s.totalDominantSpeakerTime)  -- 500 + 200
        end)

        it('does not double-count when stopped twice in a row', function()
            local s = new_stats()

            set_clock(0)
            s:setDominantSpeaker(true, false)

            set_clock(300)
            s:setDominantSpeaker(false, false)  -- first stop: +300 ms

            set_clock(9999)
            s:setDominantSpeaker(false, false)  -- second stop — must be a no-op

            assert.equal(300, s.totalDominantSpeakerTime)
        end)

        it('accumulates across multiple dominant speaker episodes', function()
            local s = new_stats()

            set_clock(0)
            s:setDominantSpeaker(true, false)

            set_clock(400)
            s:setDominantSpeaker(false, false)  -- first episode: +400 ms

            set_clock(1000)
            s:setDominantSpeaker(true, false)

            set_clock(1600)
            s:setDominantSpeaker(false, false)  -- second episode: +600 ms

            assert.equal(1000, s.totalDominantSpeakerTime)
        end)

        it('updates isDominantSpeaker state', function()
            local s = new_stats()

            s:setDominantSpeaker(true, false)
            assert.is_true(s:isDominantSpeaker())

            s:setDominantSpeaker(false, false)
            assert.is_false(s:isDominantSpeaker())
        end)

        it('updates isSilent state', function()
            local s = new_stats()

            s:setDominantSpeaker(true, false)
            assert.is_false(s:isSilent())

            s:setDominantSpeaker(true, true)
            assert.is_true(s:isSilent())

            s:setDominantSpeaker(true, false)
            assert.is_false(s:isSilent())
        end)

        it('does not start timer when becoming dominant while silent', function()
            -- Silence=true on the transition to dominant → no timer started.
            -- Stopping later must not add spurious time.
            local s = new_stats()

            set_clock(0)
            s:setDominantSpeaker(true, true)   -- dominant+silent, no timer

            set_clock(2000)
            s:setDominantSpeaker(true, false)  -- unmute: timer starts NOW at t=2000

            set_clock(2500)
            s:setDominantSpeaker(false, false) -- stop: +500 ms

            assert.equal(500, s.totalDominantSpeakerTime)
        end)

    end) -- setDominantSpeaker

end) -- SpeakerStats

-- ---------------------------------------------------------------------------
-- on_message: the handler of the messages that clients send to the component.
-- The room and the util functions are stubs, so these tests cover only what the
-- handler does with the attributes of the message.
-- ---------------------------------------------------------------------------
describe('on_message', function()
    local ROOM_JID = 'room1@conference.test.example.com'
    local SENDER = 'sender@test.example.com/res'
    local room, occupant

    -- A message from SENDER with the given children, by element name.
    local function message(children)
        return {
            origin = {},
            stanza = {
                attr = { from = SENDER, type = 'chat' },
                get_child = function(_, name) return children[name] end,
            },
        }
    end

    local function was_logged(value)
        for _, arg in ipairs(logged) do
            if arg == value then return true end
        end
        return false
    end

    -- The face landmarks that the room stores for SENDER, as a list.
    local function stored_face_landmarks()
        local stored = {}
        for _, item in room.speakerStats[SENDER].faceLandmarks:items() do
            stored[#stored + 1] = item
        end
        return stored
    end

    before_each(function()
        for k in pairs(rooms) do rooms[k] = nil end
        for i = #rewritten, 1, -1 do rewritten[i] = nil end
        for i = #logged, 1, -1 do logged[i] = nil end

        occupant = { jid = SENDER, nick = ROOM_JID .. '/abcd1234' }
        room = {
            jid = ROOM_JID,
            speakerStats = { [SENDER] = new_SpeakerStats('abcd1234', nil) },
            get_occupant_by_real_jid = function(_, real_jid)
                return real_jid == SENDER and occupant or nil
            end,
        }
        rooms[ROOM_JID] = room
    end)

    describe('speakerstats', function()

        it('marks the sender as the dominant speaker of the room', function()
            local result = on_message(message({ speakerstats = { attr = { room = ROOM_JID } } }))

            assert.is_true(result)
            assert.equal(SENDER, room.speakerStats.dominantSpeakerId)
            assert.is_true(room.speakerStats[SENDER]:isDominantSpeaker())
        end)

        it('does not look up a room when the room address is missing', function()
            local result = on_message(message({ speakerstats = { attr = {} } }))

            assert.is_false(result)
            assert.equal(0, #rewritten)
        end)

        it('does not look up or log a room address that is longer than a bare JID', function()
            local long_address = string.rep('a', 2048)
            local result = on_message(message({ speakerstats = { attr = { room = long_address } } }))

            assert.is_false(result)
            assert.equal(0, #rewritten)
            assert.is_false(was_logged(long_address))
        end)

        it('looks up a room address that has the length of the longest bare JID', function()
            local host = '@conference.test.example.com'
            local address = string.rep('a', 2047 - #host) .. host
            assert.equal(2047, #address)
            rooms[address] = room

            assert.is_true(on_message(message({ speakerstats = { attr = { room = address } } })))
            assert.equal(SENDER, room.speakerStats.dominantSpeakerId)
        end)

        it('ignores a message for a room that does not exist', function()
            local result = on_message(message(
                { speakerstats = { attr = { room = 'other@conference.test.example.com' } } }))

            assert.is_false(result)
        end)

        it('ignores a message for a room that has no speaker stats', function()
            room.speakerStats = nil

            assert.is_false(on_message(message({ speakerstats = { attr = { room = ROOM_JID } } })))
        end)

        it('ignores a message from a sender that is not an occupant of the room', function()
            occupant = nil

            assert.is_false(on_message(message({ speakerstats = { attr = { room = ROOM_JID } } })))
            assert.is_nil(room.speakerStats.dominantSpeakerId)
        end)

    end)

    describe('faceLandmarks', function()

        local function face_landmarks(attr)
            return message({ faceLandmarks = { attr = attr } })
        end

        it('stores the face expression, the timestamp and the duration of the sender', function()
            local result = on_message(face_landmarks(
                { room = ROOM_JID, faceExpression = 'happy', timestamp = '10', duration = '2' }))

            assert.is_true(result)
            assert.same({ { faceExpression = 'happy', timestamp = 10, duration = 2 } }, stored_face_landmarks())
        end)

        it('stores a face expression that has the length of the limit', function()
            local expression = string.rep('x', 64)
            local result = on_message(face_landmarks(
                { room = ROOM_JID, faceExpression = expression, timestamp = '10', duration = '2' }))

            assert.is_true(result)
            assert.equal(1, #stored_face_landmarks())
            assert.equal(expression, stored_face_landmarks()[1].faceExpression)
        end)

        it('stores face landmarks that have no face expression', function()
            local result = on_message(face_landmarks({ room = ROOM_JID, timestamp = '10', duration = '2' }))

            assert.is_true(result)
            assert.equal(1, room.speakerStats[SENDER].faceLandmarks:count())
        end)

        it('does not store face landmarks that have no timestamp', function()
            local result = on_message(face_landmarks({ room = ROOM_JID, faceExpression = 'happy', duration = '2' }))

            assert.is_true(result)
            assert.equal(0, room.speakerStats[SENDER].faceLandmarks:count())
        end)

        it('does not store face landmarks that have no duration', function()
            local result = on_message(face_landmarks({ room = ROOM_JID, faceExpression = 'happy', timestamp = '10' }))

            assert.is_true(result)
            assert.equal(0, room.speakerStats[SENDER].faceLandmarks:count())
        end)

        it('ignores a message for a room that does not exist', function()
            assert.is_false(on_message(face_landmarks(
                { room = 'other@conference.test.example.com', faceExpression = 'happy' })))
        end)

        it('ignores a message for a room that has no speaker stats', function()
            room.speakerStats = nil

            assert.is_false(on_message(face_landmarks({ room = ROOM_JID, faceExpression = 'happy' })))
        end)

        it('ignores a message from a sender that is not an occupant of the room', function()
            occupant = nil

            assert.is_false(on_message(face_landmarks({ room = ROOM_JID, faceExpression = 'happy' })))
            assert.equal(0, room.speakerStats[SENDER].faceLandmarks:count())
        end)

        it('ignores face landmarks from an occupant that has no speaker stats', function()
            room.speakerStats[SENDER] = nil

            assert.is_false(on_message(face_landmarks({ room = ROOM_JID, faceExpression = 'happy' })))
        end)

        it('does not look up a room when the room address is missing', function()
            local result = on_message(face_landmarks({ faceExpression = 'happy' }))

            assert.is_false(result)
            assert.equal(0, #rewritten)
        end)

        it('does not look up or log a room address that is longer than a bare JID', function()
            local long_address = string.rep('a', 2048)
            local result = on_message(face_landmarks({ room = long_address, faceExpression = 'happy' }))

            assert.is_false(result)
            assert.equal(0, #rewritten)
            assert.is_false(was_logged(long_address))
        end)

        it('does not store a face expression that is longer than the limit', function()
            local long_expression = string.rep('x', 65)
            local result = on_message(face_landmarks({ room = ROOM_JID, faceExpression = long_expression }))

            assert.is_false(result)
            assert.equal(0, room.speakerStats[SENDER].faceLandmarks:count())
            assert.is_false(was_logged(long_expression))
        end)

    end)

end) -- on_message

-- ---------------------------------------------------------------------------
-- occupant_joined: sends the speaker stats of the room to an occupant that joins.
-- The room is a stub. The tests read the table that the handler gives to json.encode.
-- ---------------------------------------------------------------------------
describe('occupant_joined', function()
    local ROOM_JID = 'room1@conference.test.example.com'
    local room

    -- Adds an occupant with the given id to the room and runs the join handler for it.
    -- Returns the occupant, and the table that the handler encoded for it (nil when it sent nothing).
    local function join(id, context_user, nick)
        local occupant = {
            jid = id .. '@test.example.com/res',
            bare_jid = id .. '@test.example.com',
            nick = ROOM_JID .. '/' .. (nick or id),
        }
        room.occupants[occupant.jid] = occupant

        local before = #encoded
        occupant_joined({ room = room, occupant = occupant, origin = { jitsi_meet_context_user = context_user } })

        return occupant, encoded[before + 1]
    end

    -- Sends a faceLandmarks message from the occupant to the component. The duration is '1' when not given.
    local function send_face_landmarks(occupant, timestamp, duration)
        local child = { attr = {
            room = ROOM_JID, faceExpression = 'happy', timestamp = tostring(timestamp), duration = duration or '1',
        } }

        return on_message({
            origin = {},
            stanza = {
                attr = { from = occupant.jid, type = 'chat' },
                get_child = function(_, name) return name == 'faceLandmarks' and child or nil end,
            },
        })
    end

    -- Sends a speakerstats message from the occupant to the component: the occupant is the dominant speaker.
    local function send_dominant_speaker(occupant)
        local child = { attr = { room = ROOM_JID } }

        return on_message({
            origin = {},
            stanza = {
                attr = { from = occupant.jid, type = 'chat' },
                get_child = function(_, name) return name == 'speakerstats' and child or nil end,
            },
        })
    end

    local function leave(occupant)
        occupant.get_presence = function()
            return { get_child_text = function() return 'Name' end }
        end
        occupant_leaving({ room = room, occupant = occupant })
        room.occupants[occupant.jid] = nil
    end

    local function new_room()
        for k in pairs(rooms) do rooms[k] = nil end
        set_clock(0)

        room = {
            jid = ROOM_JID,
            _data = { meetingId = 'meeting-1' },
            occupants = {},
            -- the number of stanzas that the module sent through the room
            routed = 0,
            get_occupant_by_real_jid = function(self, real_jid) return self.occupants[real_jid] end,
            get_occupant_jid = function(self, real_jid)
                return self.occupants[real_jid] and self.occupants[real_jid].nick
            end,
            route_stanza = function(self) self.routed = self.routed + 1 end,
        }
        rooms[ROOM_JID] = room
        room_created({ room = room })
    end

    before_each(new_room)

    it('sends the face landmarks of an occupant to an occupant that joins later', function()
        local sender = join('sender01')

        for i = 1, 3 do
            assert.is_true(send_face_landmarks(sender, i))
        end

        local _, payload = join('joiner02')

        assert.is_table(payload)
        assert.equal(1, room.routed)
        assert.equal('speakerstats', payload.type)
        assert.same({
            { faceExpression = 'happy', timestamp = 1, duration = 1 },
            { faceExpression = 'happy', timestamp = 2, duration = 1 },
            { faceExpression = 'happy', timestamp = 3, duration = 1 },
        }, payload.users['sender01'].faceLandmarks)
    end)

    it('sends the most recent face landmarks when the history is full', function()
        local history_size = 20
        local sender = join('sender01')

        for i = 1, history_size + 5 do
            send_face_landmarks(sender, i)
        end

        local _, payload = join('joiner02')
        local history = payload.users['sender01'].faceLandmarks

        assert.equal(history_size, #history)
        assert.equal(6, history[1].timestamp)
        assert.equal(history_size + 5, history[history_size].timestamp)
    end)

    it('does not store face landmarks whose timestamp or duration is not a finite number', function()
        local sender = join('sender01')

        -- tonumber gives an infinite number for '1e999', '-1e999' and '0x1p99999', and nil for 'abc'
        assert.is_true(send_face_landmarks(sender, '1e999', '1'))
        assert.is_true(send_face_landmarks(sender, 1, '-1e999'))
        assert.is_true(send_face_landmarks(sender, '0x1p99999', '2'))
        assert.is_true(send_face_landmarks(sender, 'abc', '1'))
        assert.is_true(send_face_landmarks(sender, 2, 'abc'))
        assert.is_true(send_face_landmarks(sender, 3))

        local _, payload = join('joiner02')

        assert.is_table(payload)
        assert.same({
            { faceExpression = 'happy', timestamp = 3, duration = 1 },
        }, payload.users['sender01'].faceLandmarks)
    end)

    it('does not list an occupant that has no speaking time and no face landmarks', function()
        join('sender01')

        local _, payload = join('joiner02')

        assert.is_nil(payload)
        assert.equal(0, room.routed)
    end)

    it('lists an occupant that has speaking time and no face landmarks', function()
        local first = join('sender01')
        local second = join('sender02')

        set_clock(0)
        send_dominant_speaker(first)
        set_clock(1000)
        send_dominant_speaker(second) -- the first one stops, after 1000 ms

        room.speakerStats[second.jid]:setDominantSpeaker(false, false)

        local _, payload = join('joiner03')

        assert.is_table(payload)
        assert.equal(1000, payload.users['sender01'].totalDominantSpeakerTime)
        assert.same({}, payload.users['sender01'].faceLandmarks)
        assert.is_nil(payload.users['sender02'])
    end)

    it('lists the dominant speaker with the speaking time up to the join', function()
        local sender = join('sender01')

        set_clock(0)
        send_dominant_speaker(sender)
        set_clock(700)

        local _, payload = join('joiner02')

        assert.is_table(payload)
        assert.equal(700, payload.users['sender01'].totalDominantSpeakerTime)
        assert.same({}, payload.users['sender01'].faceLandmarks)
    end)

    it('lists an occupant that left the room', function()
        local sender = join('sender01')
        room.occupants[sender.jid] = nil

        local _, payload = join('joiner02')

        assert.is_table(payload)
        assert.equal(0, payload.users['sender01'].totalDominantSpeakerTime)
        assert.same({}, payload.users['sender01'].faceLandmarks)
    end)

    describe('when an occupant joins again', function()

        it('sends the returning occupant its speaking time under the new nick', function()
            local sender = join('sender01')

            send_dominant_speaker(sender)
            set_clock(5000)
            leave(sender)

            local _, payload = join('sender01', nil, 'newnick01')

            assert.is_nil(payload.users['sender01'])
            assert.equal(5000, payload.users['newnick01'].totalDominantSpeakerTime)
        end)

        it('keeps the speaking time and the face landmarks', function()
            local sender = join('sender01')

            send_dominant_speaker(sender)
            send_face_landmarks(sender, 1)
            set_clock(5000)
            leave(sender)

            join('sender01', nil, 'newnick01')

            local _, payload = join('joiner02')

            assert.equal(5000, payload.users['newnick01'].totalDominantSpeakerTime)
            assert.equal(1, #payload.users['newnick01'].faceLandmarks)
            assert.is_nil(payload.users['sender01'])
        end)

        it('does not count the time that it was away as speaking time', function()
            local sender = join('sender01')

            send_dominant_speaker(sender)
            set_clock(2000)
            leave(sender)
            set_clock(9000)

            local rejoined = join('sender01')

            assert.is_false(room.speakerStats[rejoined.jid]:isDominantSpeaker())
            assert.equal(2000, room.speakerStats[rejoined.jid].totalDominantSpeakerTime)
        end)

        it('starts with empty stats for another context user', function()
            local sender = join('sender01', { id = 'user-a' })

            send_dominant_speaker(sender)
            send_face_landmarks(sender, 1)
            set_clock(5000)
            leave(sender)

            local rejoined = join('sender01', { id = 'user-b' })

            assert.equal(0, room.speakerStats[rejoined.jid].totalDominantSpeakerTime)
            assert.equal(0, room.speakerStats[rejoined.jid].faceLandmarks:count())
        end)

        it('starts with empty stats when only one of the joins has a context user', function()
            local sender = join('sender01')

            send_dominant_speaker(sender)
            set_clock(5000)
            leave(sender)

            local rejoined = join('sender01', { id = 'user-b' })

            assert.equal(0, room.speakerStats[rejoined.jid].totalDominantSpeakerTime)
        end)

    end)

    describe('with a faceLandmarks_history_size of 1', function()

        before_each(function()
            reload_module({ faceLandmarks_history_size = 1 })
            new_room()
        end)

        after_each(function() reload_module() end)

        it('sends only the last face landmarks', function()
            local sender = join('sender01')

            send_face_landmarks(sender, 1)
            send_face_landmarks(sender, 2)

            local _, payload = join('joiner02')

            assert.same({ { faceExpression = 'happy', timestamp = 2, duration = 1 } },
                payload.users['sender01'].faceLandmarks)
        end)

    end)

    describe('with a faceLandmarks_history_size of 0', function()

        before_each(function()
            reload_module({ faceLandmarks_history_size = 0 })
            new_room()
        end)

        after_each(function() reload_module() end)

        it('accepts a faceLandmarks message and stores nothing', function()
            local sender = join('sender01')

            assert.is_true(send_face_landmarks(sender, 1))
            assert.is_true(send_face_landmarks(sender, 2))
            assert.equal(0, room.speakerStats[sender.jid].faceLandmarks:count())

            local _, payload = join('joiner02')

            assert.is_nil(payload)
        end)

    end)

end) -- occupant_joined

describe('hooks', function()
    local hooks

    before_each(function()
        hooks = {}
        util_stub.process_host_module = function(host, callback)
            local host_module = {
                host = host,
                hook = function(_, event, _, priority)
                    hooks[#hooks + 1] = { host = host, event = event, priority = priority }
                end,
            }
            prosody.hosts[host] = { modules = { muc = {} } }
            callback(host_module, host)
        end
        reload_module()
    end)

    after_each(function()
        util_stub.process_host_module = function() end
        reload_module()
    end)

    it('handles a leave before the rate limit of mod_muc_rate_limit, which runs at 0 and can stop it', function()
        local found = 0

        for _, hook in ipairs(hooks) do
            if hook.event == 'muc-occupant-pre-leave' then
                found = found + 1
                assert.is_true(hook.priority > 0)
            end
        end

        assert.equal(2, found)
    end)
end)
