-- Unit tests for http_get_with_retry() in util.lib.lua
-- Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/util_http_get_with_retry_spec.lua

local Set_mt = {}
Set_mt.__index = Set_mt
Set_mt.__div = function()
    return setmetatable({}, Set_mt)
end
function Set_mt:contains() return false end
function Set_mt:empty() return true end
function Set_mt:items() return pairs({}) end

local function new_set()
    return setmetatable({}, Set_mt)
end

describe("util.lib http_get_with_retry", function()
    local saved_loaded = {}
    local saved_preload = {}
    local saved_globals = {}

    local M
    local requests
    local destroyed_requests
    local timers
    local done_calls
    local on_wait

    local preload_keys = {
        'core.usermanager',
        'net.http',
        'net.http.server',
        'util.array',
        'util.async',
        'util.cache',
        'util.jid',
        'util.set',
        'util.stanza',
        'util.timer',
    }

    setup(function()
        for _, k in ipairs(preload_keys) do
            saved_loaded[k] = package.loaded[k]
            saved_preload[k] = package.preload[k]
            package.loaded[k] = nil
        end

        saved_globals.prosody = _G.prosody
        saved_globals.hosts = _G.hosts
        saved_globals.module = _G.module

        package.preload['util.set'] = function()
            return {
                is_set = function() return false end,
                new = new_set,
            }
        end
        package.preload['util.jid'] = function()
            return {
                bare = function(j) return j end,
                join = function(n, h) return (n and (n .. '@') or '') .. (h or '') end,
                node = function() return nil end,
                prep = function(j) return j end,
                split = function() return nil, nil, nil end,
            }
        end
        package.preload['util.cache'] = function()
            return {
                new = function()
                    local t = {}
                    return {
                        get = function(_, k) return t[k] end,
                        set = function(_, k, v) t[k] = v end,
                    }
                end,
            }
        end
        package.preload['util.array'] = function()
            return function() return {} end
        end
        package.preload['util.stanza'] = function() return {} end
        package.preload['net.http.server'] = function() return {} end
        package.preload['core.usermanager'] = function() return {} end

        package.preload['net.http'] = function()
            return {
                destroy_request = function(req)
                    destroyed_requests[#destroyed_requests + 1] = req
                end,
                request = function(url, opts, cb)
                    local req = {
                        cb = cb,
                        id = #requests + 1,
                        opts = opts,
                        url = url,
                    }
                    requests[#requests + 1] = req
                    return req
                end,
            }
        end

        package.preload['util.timer'] = function()
            return {
                add_task = function(delay, fn)
                    timers[#timers + 1] = { delay = delay, fn = fn }
                end,
            }
        end

        package.preload['util.async'] = function()
            return {
                waiter = function()
                    local function wait()
                        if on_wait then
                            on_wait()
                        end
                    end
                    local function done()
                        done_calls = done_calls + 1
                    end
                    return wait, done
                end,
            }
        end

        _G.prosody = { platform = "posix", version = "test" }
        _G.hosts = {}
        _G.module = {
            context = function()
                return {
                    get_option_set = function() return new_set() end,
                }
            end,
            get_option_inherited_set = function() return new_set() end,
            get_option_number = function(_, _, default) return default end,
            get_option_set = function() return new_set() end,
            get_option_string = function(_, _, default) return default end,
            host = "test.example.com",
            log = function() end,
        }

        M = dofile("util.lib.lua")
    end)

    teardown(function()
        for _, k in ipairs(preload_keys) do
            package.loaded[k] = saved_loaded[k]
            package.preload[k] = saved_preload[k]
        end
        _G.prosody = saved_globals.prosody
        _G.hosts = saved_globals.hosts
        _G.module = saved_globals.module
    end)

    before_each(function()
        requests = {}
        destroyed_requests = {}
        timers = {}
        done_calls = 0
        on_wait = nil
    end)

    it("returns body, status code, and cache-control max-age on first-attempt 200", function()
        on_wait = function()
            requests[1].cb("ok-body", 200, { headers = { ['cache-control'] = 'public, max-age=120' } }, requests[1])
            -- Firing the timer after completion must be a no-op.
            assert.is_nil(timers[1].fn())
        end

        local content, code, cache_for = M.http_get_with_retry("https://keys.example/jwks", 2)

        assert.equal(1, #requests)
        assert.equal(1, done_calls)
        assert.equal("ok-body", content)
        assert.equal(200, code)
        assert.equal("120", cache_for)
    end)

    it("accepts a retried HTTP 200 response after an initial attempt times out", function()
        on_wait = function()
            -- Attempt 1 times out; cancel() schedules a retry and returns the next timeout interval.
            local next_delay = timers[1].fn()
            assert.is_number(next_delay)
            assert.equal(2, #requests)

            -- Attempt 2 succeeds with HTTP 200.
            requests[2].cb("retry-body", 200, { headers = { ['cache-control'] = 'max-age=60' } }, requests[2])

            -- Subsequent timer firing must be a no-op (must not call done() a second time).
            assert.is_nil(timers[1].fn())
        end

        local content, code, cache_for = M.http_get_with_retry("https://keys.example/jwks", 2)

        assert.equal(2, #requests)
        assert.equal(1, #destroyed_requests)
        assert.equal(1, done_calls)
        assert.equal("retry-body", content)
        assert.equal(200, code)
        assert.equal("60", cache_for)
    end)

    it("ignores a late reply from a timed-out attempt while a retry is in flight", function()
        on_wait = function()
            -- Attempt 1 times out and triggers Attempt 2.
            local next_delay = timers[1].fn()
            assert.is_number(next_delay)
            assert.equal(2, #requests)

            -- Stale late failure arrives from Attempt 1 (e.g. Prosody 0.11+ without destroy_request).
            requests[1].cb("stale-error", 503, {}, requests[1])
            assert.equal(0, done_calls)

            -- Attempt 2 then succeeds with HTTP 200.
            requests[2].cb("fresh-body", 200, {}, requests[2])
        end

        local content, code, cache_for = M.http_get_with_retry("https://keys.example/jwks", 2)

        assert.equal(2, #requests)
        assert.equal(1, done_calls)
        assert.equal("fresh-body", content)
        assert.equal(200, code)
        assert.is_nil(cache_for)
    end)

    it("returns nil after all retries time out and calls done once", function()
        on_wait = function()
            -- Attempt 1 times out -> triggers Attempt 2 (retry 1 -> 0).
            assert.is_number(timers[1].fn())
            assert.equal(2, #requests)
            assert.equal(0, done_calls)

            -- Attempt 2 times out -> retries exhausted -> calls done().
            assert.is_nil(timers[1].fn())
            assert.equal(1, done_calls)

            -- Late replies after exhaustion must not call done() again.
            requests[1].cb("late-1", 200, {}, requests[1])
            requests[2].cb("late-2", 200, {}, requests[2])
        end

        local content, code, cache_for = M.http_get_with_retry("https://keys.example/jwks", 1)

        assert.equal(2, #requests)
        assert.equal(1, done_calls)
        assert.is_nil(content)
        assert.is_nil(code)
        assert.is_nil(cache_for)
    end)

    it("returns non-200 status without retrying", function()
        on_wait = function()
            requests[1].cb("not-found", 404, {}, requests[1])
            assert.is_nil(timers[1].fn())
        end

        local content, code, cache_for = M.http_get_with_retry("https://keys.example/jwks", 2)

        assert.equal(1, #requests)
        assert.equal(1, done_calls)
        assert.is_nil(content)
        assert.equal(404, code)
        assert.is_nil(cache_for)
    end)
end)
