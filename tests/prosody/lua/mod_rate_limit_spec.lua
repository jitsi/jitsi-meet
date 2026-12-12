-- Unit tests for mod_rate_limit.lua
-- Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/mod_rate_limit_spec.lua
--
-- Stubs every Prosody dependency, so no Prosody installation is needed. The clock, the
-- throttles and the timers are under the control of the test.

local TIMEOUT = 60;

-- The current time of util.time, moved forward by the tests.
local clock = 0;

-- A util.throttle that allows max units and does not refill, so a test decides exactly
-- which call goes over the rate.
local function new_throttle(max)
    local throttle = { max = max, balance = max };
    function throttle:poll(amount)
        if self.balance >= amount then
            self.balance = self.balance - amount;
            return true;
        end
        return false, self.balance, amount - self.balance;
    end
    function throttle:peek(amount)
        return self.balance >= amount;
    end
    return throttle;
end

-- A util.set with the parts the module uses: iteration, _items and contains.
local function new_set(list)
    local items = setmetatable({}, { __call = function (t, _, k) return next(t, k); end });
    for _, item in ipairs(list or {}) do
        items[item] = true;
    end
    return setmetatable({
        _items = items;
        contains = function (_, item) return items[item] == true; end;
    }, { __call = function (_, _, k) return next(items, k); end });
end

local function new_cache()
    local data, count = {}, 0;
    return {
        get = function (_, key) return data[key]; end;
        set = function (_, key, value)
            if data[key] == nil and value ~= nil then count = count + 1; end
            if data[key] ~= nil and value == nil then count = count - 1; end
            data[key] = value;
        end;
        count = function () return count; end;
    };
end

-- Loads the module against fresh stubs and returns what the tests look at.
local function load()
    clock = 1000;
    local state = { filter_hooks = {}, filters = {}, timers = {} };

    package.loaded['util.cache'] = { new = new_cache };
    package.loaded['net.http.server'] = {};
    package.loaded['util.time'] = { now = function () return clock; end };
    package.loaded['util.throttle'] = { create = new_throttle };
    package.loaded['util.timer'] = { add_task = function () end };
    package.loaded['util.ip'] = {
        new_ip = function (ip) return ip; end;
        match = function (ip, cidr) return ip == cidr; end;
        parse_cidr = function (entry) return entry; end;
    };
    package.loaded['util.filters'] = {
        add_filter_hook = function (hook) table.insert(state.filter_hooks, hook); end;
        remove_filter_hook = function () end;
        add_filter = function (session, filter_type, filter)
            state.filters[session] = state.filters[session] or {};
            state.filters[session][filter_type] = filter;
        end;
    };

    local mod = {
        set_global = function () end;
        log = function () end;
        hook_global = function () end;
        measure = function () return function () end; end;
        get_option_number = function (_, _, default) return default; end;
        get_option_set = function (_, _, default) return new_set(default); end;
        require = function (_, name)
            assert.equal('util', name);
            return { get_ip = function (session) return session.ip; end };
        end;
        add_timer = function (_, delay, callback)
            local t = { delay = delay, callback = callback, stopped = false };
            function t:stop() self.stopped = true; end
            table.insert(state.timers, t);
            return t;
        end;
    };
    _G.module = mod;
    dofile('mod_rate_limit.lua');
    mod.load();

    return state;
end

-- Creates a client session from the given IP address and runs the filter hook of the module on it.
-- With setlimit false the connection has no setlimit, as with a network backend that lacks it.
local function connect(state, ip, setlimit)
    local session = {
        id = 'c2s' .. tostring(#state.timers) .. tostring(clock);
        ip = ip;
        base_type = 'c2s';
        limits = {};
        log = function () end;
        close = function (self) self.closed = true; end;
    };
    session.conn = {
        pause = function () end;
        resume = function () end;
    };
    if setlimit ~= false then
        session.conn.setlimit = function (_, rate) table.insert(session.limits, rate); end;
    end
    for _, hook in ipairs(state.filter_hooks) do
        hook(session);
    end
    return session;
end

-- Opens one more session from the IP address than the login rate (3) allows, so the IP is limited.
local function exceed_login_rate(state, ip, setlimit)
    local sessions = {};
    for i = 1, 4 do
        sessions[i] = connect(state, ip, setlimit);
    end
    return sessions;
end

describe('mod_rate_limit', function ()

    describe('a session from an IP address over the login rate', function ()
        it('is limited to ip_rate', function ()
            local state = load();
            local sessions = exceed_login_rate(state, '198.51.100.7');

            assert.same({}, sessions[3].limits);
            assert.same({ 2000 }, sessions[4].limits);

            local next_session = connect(state, '198.51.100.7');
            assert.same({ 2000 }, next_session.limits);
        end)

        it('gets the limit lifted after rate_limit_timeout', function ()
            local state = load();
            local session = exceed_login_rate(state, '198.51.100.7')[4];

            assert.equal(1, #state.timers);
            assert.equal(TIMEOUT, state.timers[1].delay);

            state.timers[1].callback();
            assert.same({ 2000, 0 }, session.limits);
            assert.is_nil(session.jitsi_throttle_setlimit);
        end)

        it('can be limited again by its own stanza rate once the limit is lifted', function ()
            local state = load();
            local session = exceed_login_rate(state, '198.51.100.7')[4];
            state.timers[1].callback();

            local filter_stanza = state.filters[session]['stanzas/in'];
            local message = { name = 'message' };
            for _ = 1, 4 do
                filter_stanza(message, session);
            end

            assert.same({ 2000, 0, 1000 }, session.limits);
            assert.equal(0, session.jitsi_throttle_violations);
        end)

        it('keeps the limit for a full timeout after a later stanza violation', function ()
            local state = load();
            local session = exceed_login_rate(state, '198.51.100.7')[4];
            local filter_stanza = state.filters[session]['stanzas/in'];
            local message = { name = 'message' };

            -- shortly before the timeout the session goes over message_rate once
            for _ = 1, 4 do
                filter_stanza(message, session);
            end
            assert.equal(1, session.jitsi_throttle_violations);

            -- the first timer is replaced by a new one, so it does not lift the limit
            assert.equal(2, #state.timers);
            assert.is_true(state.timers[1].stopped);
            assert.equal(TIMEOUT, state.timers[2].delay);
            assert.same({ 2000 }, session.limits);
            assert.is_true(session.jitsi_throttle_setlimit);

            state.timers[2].callback();
            assert.same({ 2000, 0 }, session.limits);
            assert.equal(0, session.jitsi_throttle_violations);
        end)

        it('is not limited by its connection forever when the connection has no setlimit', function ()
            local state = load();
            local session = exceed_login_rate(state, '198.51.100.7', false)[4];
            local bytes_in = state.filters[session]['bytes/in'];

            assert.is_not_nil(session.jitsi_throttle);

            clock = clock + TIMEOUT + 1;
            assert.equal('<presence/>', bytes_in('<presence/>', session));
            assert.is_nil(session.jitsi_throttle);
        end)
    end)

    describe('the violations of a throttled session', function ()
        it('start again from 0 when the throttle of the session filter ends', function ()
            local state = load();
            local session = connect(state, '203.0.113.9', false);
            local filter_stanza = state.filters[session]['stanzas/in'];
            local message = { name = 'message' };

            -- 3 messages are within the rate, the 4th throttles the session, the 5th is a violation
            for _ = 1, 5 do
                filter_stanza(message, session);
            end
            assert.is_not_nil(session.jitsi_throttle);
            assert.equal(1, session.jitsi_throttle_violations);

            clock = clock + TIMEOUT + 1;
            state.filters[session]['bytes/in']('<message/>', session);

            assert.is_nil(session.jitsi_throttle);
            assert.equal(0, session.jitsi_throttle_violations);
        end)

        it('start again from 0 when the setlimit throttle ends', function ()
            local state = load();
            local session = connect(state, '203.0.113.9');
            local filter_stanza = state.filters[session]['stanzas/in'];
            local message = { name = 'message' };

            for _ = 1, 5 do
                filter_stanza(message, session);
            end
            assert.equal(1, session.jitsi_throttle_violations);

            state.timers[1].callback();
            assert.equal(0, session.jitsi_throttle_violations);
        end)
    end)
end)
