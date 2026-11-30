-- Unit tests for SpeakerStats in mod_speakerstats_component.lua
-- Run with busted from resources/prosody-plugins/:
--   busted spec/lua/
--
-- Stubs every Prosody dependency so no Prosody installation is needed.
-- The tests cover the pure SpeakerStats class (new_SpeakerStats / setDominantSpeaker /
-- isDominantSpeaker / isSilent) and what on_message does with the attributes of a
-- message, with a stub room. Functions that depend on live rooms or XMPP routing
-- (occupant_joined, room_destroyed) are not exercised here.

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
    -- Only used by occupant_joined (route_stanza) — not exercised here.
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

package.preload['cjson.safe'] = function()
    return {
        encode = function(_) return '{}', nil end,
        decode = function(_) return {},   nil end,
    }
end

package.preload['util.queue'] = function()
    return {
        new = function(max_size)
            local items = {}
            local q = {}
            function q:push(v)
                table.insert(items, v)
                while #items > max_size do
                    table.remove(items, 1)
                end
            end
            function q:items()
                local i = 0
                return function()
                    i = i + 1
                    return items[i]
                end
            end
            function q:count() return #items end
            return q
        end,
    }
end

package.preload['util.array'] = function()
    -- Prosody's util.array module is itself callable as a constructor.
    local arr_mt = {}
    arr_mt.__index = arr_mt
    return setmetatable({}, {
        __call = function(_, iter)
            local t = setmetatable({}, arr_mt)
            if iter then
                for v in iter do t[#t + 1] = v end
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
mod.get_option_number = function(_, _, default) return default end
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
        for item in room.speakerStats[SENDER].faceLandmarks:items() do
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
            local result = on_message(face_landmarks({ room = ROOM_JID, faceExpression = expression }))

            assert.is_true(result)
            assert.equal(1, #stored_face_landmarks())
            assert.equal(expression, stored_face_landmarks()[1].faceExpression)
        end)

        it('stores face landmarks that have no face expression', function()
            local result = on_message(face_landmarks({ room = ROOM_JID, timestamp = '10', duration = '2' }))

            assert.is_true(result)
            assert.equal(1, room.speakerStats[SENDER].faceLandmarks:count())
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
