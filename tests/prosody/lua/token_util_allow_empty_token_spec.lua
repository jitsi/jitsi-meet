-- Unit tests for the empty token setting of token/util.lib.lua
-- Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/
--
-- Stubs every Prosody dependency so no Prosody installation is needed.
-- A token util refuses a session without a token, also when the host sets allow_empty_token = true.
-- Only a module that calls set_allow_empty_token(true) lets such a session through.

-- ---------------------------------------------------------------------------
-- Stubs for top-level `require`d libs
-- ---------------------------------------------------------------------------

-- Installed in package.preload only while the library loads, so they do not leak into the specs that
-- run after this one in the same busted process.
local stubs = {}

stubs['util.async'] = function() return {} end
stubs['util.hex'] = function() return { to = function(s) return s end } end
stubs['util.jid'] = function()
    local function split(j)
        local node, host = j:match('^([^@/]+)@([^/]+)')
        return node, host, nil
    end
    return {
        split = split,
        join = function(node, host) return node .. '@' .. host end,
        bare = function(j) return j:match('^([^/]+)') end,
        node = function(j) return (split(j)) end,
    }
end
stubs['cjson.safe'] = function() return {} end
stubs['util.paths'] = function() return { join = function(a, b) return a .. '/' .. b end } end
stubs['util.hashes'] = function() return { sha256 = function(s) return s end } end
stubs['util.timer'] = function() return { add_task = function() end } end
stubs['util.serialization'] = function() return { new = function() return tostring end } end
stubs['ssl'] = function() return {} end
stubs['util.cache'] = function()
    return {
        new = function()
            local items = {}
            return {
                get = function(_, k) return items[k] end,
                set = function(_, k, v) items[k] = v end,
            }
        end,
    }
end

-- ---------------------------------------------------------------------------
-- Module stubs
-- ---------------------------------------------------------------------------

local MUC_DOMAIN = 'conference.example.com'
local ROOM_JID = 'room@' .. MUC_DOMAIN

-- room jid -> room. A room that is not here does not exist.
local rooms
-- The warnings that the library logged.
local warnings

local util_stub = {
    starts_with = function(str, start) return str:sub(1, #start) == start end,
    ends_with = function(str, ending) return ending == '' or str:sub(-#ending) == ending end,
    extract_subdomain = function() return nil, nil end,
    get_room_from_jid = function(room_jid) return rooms[room_jid] end,
}

-- The host of this module sets allow_empty_token = true, as a main prosody with guest access does.
-- enable_domain_verification and asap_require_room_claim keep their defaults (true). With either one
-- false, verify_room handles a session without a token as a token with no room claim and lets it through.
local options = {
    app_id = 'jitsi',
    app_secret = 'secret',
    allow_empty_token = true,
    muc_mapper_domain_base = 'example.com',
}

local function get_option(_, key, default)
    if options[key] ~= nil then return options[key] end
    return default
end

local module_stub = {
    log = function(_, level, fmt, ...)
        if level == 'warn' then
            table.insert(warnings, string.format(fmt, ...))
        end
    end,
    measure = function() return function() end end,
    get_option_string = get_option,
    get_option_number = get_option,
    get_option_boolean = get_option,
    get_option_array = get_option,
    require = function(_, name)
        if name == 'util' then return util_stub end
        return {}
    end,
}

local function load_library()
    _G.module = module_stub

    local saved = {}
    for name, loader in pairs(stubs) do
        saved[name] = { preload = package.preload[name], loaded = package.loaded[name] }
        package.preload[name] = loader
        package.loaded[name] = nil
    end

    local ok, result = pcall(dofile, 'token/util.lib.lua')

    for name, previous in pairs(saved) do
        package.preload[name] = previous.preload
        package.loaded[name] = previous.loaded
    end
    assert(ok, result)

    return result
end

-- ---------------------------------------------------------------------------
-- Tests
-- ---------------------------------------------------------------------------

describe('token/util empty token', function()
    local Util

    -- Util.new calls require "util.cache" at run time, so the cache stub stays installed for all the
    -- tests here and is removed after them.
    local saved_cache

    setup(function()
        saved_cache = { preload = package.preload['util.cache'], loaded = package.loaded['util.cache'] }
        Util = load_library()
        package.preload['util.cache'] = stubs['util.cache']
        package.loaded['util.cache'] = nil
    end)

    teardown(function()
        package.preload['util.cache'] = saved_cache.preload
        package.loaded['util.cache'] = saved_cache.loaded
    end)

    before_each(function()
        warnings = {}
        rooms = { [ROOM_JID] = { _data = {} } }
    end)

    local function new_util()
        local token_util = Util.new(module_stub)
        assert(token_util, 'Util.new returned nil')
        return token_util
    end

    local function has_empty_token_warning()
        for _, w in ipairs(warnings) do
            if w:find('empty tokens allowed', 1, true) then return true end
        end
        return false
    end

    describe('by default', function()
        it('does not take allow_empty_token from the host options', function()
            assert.is_false(new_util().allowEmptyToken)
        end)

        it('does not log that empty tokens are allowed', function()
            new_util()

            assert.is_false(has_empty_token_warning())
        end)

        it('refuses a session without a token in process_and_verify_token', function()
            local ok, err = new_util():process_and_verify_token({})

            assert.is_false(ok)
            assert.are.equal('not-allowed', err)
        end)

        it('refuses a session without a token in verify_room', function()
            local ok, err = new_util():verify_room({}, ROOM_JID)

            assert.is_false(ok)
            assert.are.equal('room-name-does-not-match', err)
        end)
    end)

    describe('after set_allow_empty_token(true)', function()
        local token_util

        before_each(function()
            token_util = new_util()
            token_util:set_allow_empty_token(true)
        end)

        it('logs that empty tokens are allowed', function()
            assert.is_true(has_empty_token_warning())
        end)

        it('lets a session without a token through process_and_verify_token', function()
            assert.is_true(token_util:process_and_verify_token({}))
        end)

        it('lets a session without a token join a room', function()
            assert.is_true(token_util:verify_room({}, ROOM_JID))
        end)

        it('refuses a session without a token for a room that needs authentication', function()
            rooms[ROOM_JID]._data.allowUnauthenticatedAccess = false

            local ok, err = token_util:verify_room({}, ROOM_JID)

            assert.is_false(ok)
            assert.are.equal('authentication-required', err)
        end)
    end)

    -- A session without a token has no room claim. When the host makes the room claim optional, or turns
    -- the domain check off, verify_room lets such a session join. A room that needs authentication
    -- (allowUnauthenticatedAccess = false) must still refuse it.
    for _, case in ipairs({
        { name = 'the room claim is optional', option = 'asap_require_room_claim' },
        { name = 'the domain check is off', option = 'enable_domain_verification' },
    }) do
        describe('by default, when ' .. case.name, function()
            before_each(function()
                options[case.option] = false
            end)

            after_each(function()
                options[case.option] = nil
            end)

            it('refuses a session without a token for a room that needs authentication', function()
                rooms[ROOM_JID]._data.allowUnauthenticatedAccess = false

                local ok, err = new_util():verify_room({}, ROOM_JID)

                assert.is_false(ok)
                assert.are.equal('authentication-required', err)
            end)

            it('lets a session without a token join a room that does not set the access', function()
                assert.is_true(new_util():verify_room({}, ROOM_JID))
            end)

            it('lets a session without a token join a room that allows unauthenticated access', function()
                rooms[ROOM_JID]._data.allowUnauthenticatedAccess = true

                assert.is_true(new_util():verify_room({}, ROOM_JID))
            end)

            it('lets a session with a token and no room claim join a room that needs authentication', function()
                rooms[ROOM_JID]._data.allowUnauthenticatedAccess = false

                assert.is_true(new_util():verify_room({ auth_token = 'token' }, ROOM_JID))
            end)
        end)
    end

    describe('after set_allow_empty_token(false)', function()
        it('refuses a session without a token and logs nothing', function()
            local token_util = new_util()
            token_util:set_allow_empty_token(false)

            assert.is_false(token_util:process_and_verify_token({}))
            assert.is_false(has_empty_token_warning())
        end)
    end)

    describe('after set_allow_empty_token(nil)', function()
        it('refuses a session without a token', function()
            local token_util = new_util()
            token_util:set_allow_empty_token(nil)

            assert.is_false(token_util.allowEmptyToken)
            assert.is_false(token_util:process_and_verify_token({}))
        end)
    end)
end)
