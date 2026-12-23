-- Unit tests for mod_auth_token.lua
-- Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/
--
-- Stubs every Prosody dependency so no Prosody installation is needed.
-- These cover the allow_empty_token option: the module gives its value to the token util, and a
-- host that does not set it gives false.

-- ---------------------------------------------------------------------------
-- Stubs for top-level `require`d Prosody libs
-- ---------------------------------------------------------------------------

-- Installed in package.preload only while the module loads, so they do not leak into the specs that
-- run after this one in the same busted process.
local stubs = {}

stubs['util.http'] = function() return { formdecode = function() return {} end } end
stubs['util.uuid'] = function() return { generate = function() return 'uuid' end } end
stubs['util.sasl'] = function()
    return {
        new = function() return {} end,
        registerMechanism = function() end,
    }
end

-- ---------------------------------------------------------------------------
-- Module stub, reloaded per configuration
-- ---------------------------------------------------------------------------

-- The value that the module gave to token_util:set_allow_empty_token, nil if it did not call it.
local allow_empty_token

local token_util_stub = {
    set_allow_empty_token = function(_, allow)
        allow_empty_token = allow
    end,
}

local function load_module(options)
    allow_empty_token = nil

    _G.prosody = { full_sessions = {}, events = { fire_event = function() end } }
    _G.module = {
        host = 'example.com',
        log = function() end,
        measure = function() return function() end end,
        get_option_boolean = function(_, key, default)
            if options[key] ~= nil then return options[key] end
            return default
        end,
        require = function(_, name)
            if name == 'token/util' then
                return { new = function() return token_util_stub end }
            end
            return {}
        end,
        depends = function() end,
        provides = function() end,
        hook = function() end,
        hook_global = function() end,
    }

    local saved = {}
    for name, loader in pairs(stubs) do
        saved[name] = { preload = package.preload[name], loaded = package.loaded[name] }
        package.preload[name] = loader
        package.loaded[name] = nil
    end

    local ok, err = pcall(dofile, 'mod_auth_token.lua')

    for name, previous in pairs(saved) do
        package.preload[name] = previous.preload
        package.loaded[name] = previous.loaded
    end
    assert(ok, err)
end

-- ---------------------------------------------------------------------------
-- Tests
-- ---------------------------------------------------------------------------

describe('mod_auth_token', function()
    it('lets a client without a token through when the host sets allow_empty_token = true', function()
        load_module({ allow_empty_token = true })

        assert.is_true(allow_empty_token)
    end)

    it('refuses a client without a token when the host sets allow_empty_token = false', function()
        load_module({ allow_empty_token = false })

        assert.is_false(allow_empty_token)
    end)

    it('refuses a client without a token when the host does not set allow_empty_token', function()
        load_module({})

        assert.is_false(allow_empty_token)
    end)
end)
