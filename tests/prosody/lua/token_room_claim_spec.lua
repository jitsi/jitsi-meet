-- Unit tests for token/room_claim.lib.lua
-- Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/
--
-- The library has no Prosody dependencies except util.jid and the host module that the caller gives. dofile
-- resolves relative to CWD, so run from resources/prosody-plugins/.
--
-- The specs of the HTTP API modules (mod_muc_end_meeting_spec.lua and others) test the wiring of each module.
-- These tests cover the check itself: the modes, the results, the counters and the log line.

local MUC_DOMAIN = 'conference.example.com';
local MISSING_MESSAGE = 'room claim is missing';

-- Formats a log line like the log of Prosody does: a value that is not a string or a number is converted with
-- tostring. The string.format of Lua 5.1 and LuaJIT refuses a table or a nil for %s.
local function format_log(fmt, ...)
    local count = select('#', ...);
    local args = { ... };
    for i = 1, count do
        if type(args[i]) ~= 'string' and type(args[i]) ~= 'number' then
            args[i] = tostring(args[i]);
        end
    end
    return string.format(fmt, (table.unpack or unpack)(args, 1, count));
end

local stubs = {};
stubs['util.jid'] = function()
    return {
        node = function(j) return j and j:match('^([^@/]+)@') end,
    };
end

local function extract_subdomain(node)
    local subdomain, name = node:match('^%[([^%]]+)%](.+)$');
    if not subdomain then name = node; end
    return subdomain, name;
end

-- The counters and the logs of the last host module.
local counters;
local logs;

-- options: the options of the host module.
local function new_checker(options, opts)
    options = options or {};
    counters = {};
    logs = {};

    local host_module = {
        log = function(_, level, fmt, ...)
            table.insert(logs, { level = level, text = format_log(fmt, ...) });
        end,
        measure = function(_, name)
            return function() counters[name] = (counters[name] or 0) + 1; end
        end,
        get_option_string = function(_, key, default)
            if options[key] ~= nil then return options[key]; end
            return default;
        end,
        get_option_boolean = function(_, key, default)
            if options[key] ~= nil then return options[key]; end
            return default;
        end,
        require = function(_, name)
            if name == 'util' then return { extract_subdomain = extract_subdomain }; end
            if name == 'token/util' then return { ROOM_CLAIM_MISSING_MESSAGE = MISSING_MESSAGE }; end
            error('unexpected require ' .. name);
        end,
    };

    local saved = {};
    for name, loader in pairs(stubs) do
        saved[name] = { preload = package.preload[name], loaded = package.loaded[name] };
        package.preload[name] = loader;
        package.loaded[name] = nil;
    end
    local ok, lib = pcall(dofile, 'token/room_claim.lib.lua');
    for name, s in pairs(saved) do
        package.preload[name] = s.preload;
        package.loaded[name] = s.loaded;
    end
    assert(ok, lib);

    opts = opts or {};
    opts.option_prefix = opts.option_prefix or 'muc_test';
    opts.label = opts.label or 'test';
    -- false: the host does not know its base domain
    if opts.muc_domain_base == nil then opts.muc_domain_base = 'example.com'; end
    return lib.new(host_module, opts);
end

local function request(overrides)
    local r = {
        headers = { x_forwarded_for = '203.0.113.7', request_id = 'req-1' },
        ip = '10.0.0.1',
    };
    for k, v in pairs(overrides or {}) do r[k] = v; end
    return r;
end

local function logged(pattern)
    for _, l in ipairs(logs) do
        if l.text:find(pattern) then return l; end
    end
end

local function counter_total()
    local n = 0;
    for _, c in pairs(counters) do n = n + c; end
    return n;
end

local ROOM = 'room1@' .. MUC_DOMAIN;

describe('token/room_claim', function()

    describe('the mode', function()
        it('is "ignore" when the option is not set', function()
            assert.equal('ignore', new_checker({}).mode);
        end)

        it('is "ignore" when the option is an empty string', function()
            assert.equal('ignore', new_checker({ muc_test_room_claim = '' }).mode);
        end)

        it('takes the three known values', function()
            assert.equal('log', new_checker({ muc_test_room_claim = 'log' }).mode);
            assert.equal('enforce', new_checker({ muc_test_room_claim = 'enforce' }).mode);
            assert.equal('ignore', new_checker({ muc_test_room_claim = 'ignore' }).mode);
        end)

        it('ignores the case and the spaces of the value', function()
            assert.equal('log', new_checker({ muc_test_room_claim = ' Log ' }).mode);
            assert.equal('ignore', new_checker({ muc_test_room_claim = 'IGNORE' }).mode);
        end)

        it('is "enforce" for a value that is not known, with an error in the log', function()
            local c = new_checker({ muc_test_room_claim = 'enforced' });
            assert.equal('enforce', c.mode);
            local l = logged('not a known value');
            assert.is_not_nil(l);
            assert.equal('error', l.level);
        end)

        it('is "enforce" for a value that is not a string', function()
            assert.equal('enforce', new_checker({ muc_test_room_claim = true }).mode);
        end)

        it('uses the option prefix of the module', function()
            local c = new_checker({ muc_other_room_claim = 'enforce' }, { option_prefix = 'muc_other' });
            assert.equal('enforce', c.mode);
        end)
    end)

    describe('mode "ignore"', function()
        it('writes no log, registers no counter and refuses nothing', function()
            local c = new_checker({});
            assert.is_false(c:check({ jitsi_meet_room = 'other' }, ROOM, request()));
            assert.is_false(c:check({}, ROOM, request()));
            c:token_refused(MISSING_MESSAGE, ROOM, request());
            assert.equal(0, #logs);
            assert.equal(0, counter_total());
        end)
    end)

    describe('the results', function()
        local c;
        before_each(function() c = new_checker({ muc_test_room_claim = 'log' }); end)

        local function result(session, room_jid)
            logs = {};
            if room_jid == nil then room_jid = ROOM; end
            c:check(session, room_jid, request());
            for _, l in ipairs(logs) do
                local r = l.text:match('result=(%S+)');
                if r then return r; end
            end
        end

        it('match: the claim is the name of the room', function()
            assert.equal('match', result({ jitsi_meet_room = 'room1' }));
        end)

        it('match: ignores the case of the claim and of the room', function()
            assert.equal('match', result({ jitsi_meet_room = 'ROOM1' }));
            assert.equal('match', result({ jitsi_meet_room = 'room1' }, 'ROOM1@' .. MUC_DOMAIN));
        end)

        it('match: compares with the room name without the tenant', function()
            assert.equal('match', result({ jitsi_meet_room = 'room1' }, '[tenant]room1@' .. MUC_DOMAIN));
        end)

        it('wildcard: the claim is "*"', function()
            assert.equal('wildcard', result({ jitsi_meet_room = '*' }));
        end)

        it('mismatch: the claim is the name of another room', function()
            assert.equal('mismatch', result({ jitsi_meet_room = 'other' }));
        end)

        it('mismatch: the claim only ends or starts with the name of the room', function()
            assert.equal('mismatch', result({ jitsi_meet_room = 'oom1' }));
            assert.equal('mismatch', result({ jitsi_meet_room = 'room' }));
        end)

        it('mismatch: the claim is for the main room and the request is for a breakout room', function()
            assert.equal('mismatch', result({ jitsi_meet_room = 'room1' }, 'room1-breakout@' .. MUC_DOMAIN));
        end)

        it('mismatch: the room is not a JID with a name', function()
            assert.equal('mismatch', result({ jitsi_meet_room = 'room1' }, 'room1'));
            assert.equal('mismatch', result({ jitsi_meet_room = 'room1' }, MUC_DOMAIN));
            assert.equal('mismatch', result({ jitsi_meet_room = 'room1' }, false));
        end)

        it('match: the JID has a resource', function()
            assert.equal('match', result({ jitsi_meet_room = 'room1' }, ROOM .. '/nick'));
        end)

        it('missing: the session has no room claim', function()
            assert.equal('missing', result({}));
        end)

        it('invalid: the claim is not a string', function()
            assert.equal('invalid', result({ jitsi_meet_room = { 'room1' } }));
            assert.equal('invalid', result({ jitsi_meet_room = 5 }));
            assert.equal('invalid', result({ jitsi_meet_room = true }));
        end)

        it('pattern: the claim is flagged as a pattern', function()
            assert.equal('pattern', result({ jitsi_meet_room = 'room.*', jitsi_meet_context_room = { regex = true } }));
            assert.equal('pattern', result({ jitsi_meet_room = 'room1', jitsi_meet_context_room = { regex = 'true' } }));
        end)

        it('pattern: not for the wildcard, and not when the flag is off', function()
            assert.equal('wildcard', result({ jitsi_meet_room = '*', jitsi_meet_context_room = { regex = true } }));
            assert.equal('match', result({ jitsi_meet_room = 'room1', jitsi_meet_context_room = { regex = false } }));
        end)

        it('counts each result in its own counter of the module', function()
            result({ jitsi_meet_room = 'room1' });
            result({ jitsi_meet_room = '*' });
            result({ jitsi_meet_room = '*' });
            result({ jitsi_meet_room = 'x' });
            result({});
            result({ jitsi_meet_room = 5 });
            result({ jitsi_meet_room = 'room.*', jitsi_meet_context_room = { regex = true } });
            assert.same({
                muc_test_room_claim_match = 1,
                muc_test_room_claim_wildcard = 2,
                muc_test_room_claim_mismatch = 1,
                muc_test_room_claim_missing = 1,
                muc_test_room_claim_invalid = 1,
                muc_test_room_claim_pattern = 1,
            }, counters);
        end)
    end)

    describe('mode "log"', function()
        local c;
        before_each(function() c = new_checker({ muc_test_room_claim = 'log' }); end)

        it('never refuses, also with the wildcard option off', function()
            c = new_checker({ muc_test_room_claim = 'log', muc_test_allow_wildcard_room = false });
            assert.is_false(c:check({ jitsi_meet_room = 'other' }, ROOM, request()));
            assert.is_false(c:check({ jitsi_meet_room = '*' }, ROOM, request()));
            assert.is_false(c:check({}, ROOM, request()));
            assert.is_false(c:check({ jitsi_meet_room = 5 }, ROOM, request()));
            assert.equal(4, counter_total());
        end)

        it('logs the outcome "allowed" at info level', function()
            c:check({ jitsi_meet_room = 'other' }, ROOM, request());
            local l = logged('result=mismatch');
            assert.is_not_nil(l);
            assert.equal('info', l.level);
            assert.truthy(l.text:find('outcome=allowed', 1, true));
            assert.truthy(l.text:find('mode=log', 1, true));
        end)

        it('logs the issuer, the subject, the claim, the room and the caller', function()
            c:check({ jitsi_meet_room = 'other', jitsi_meet_auth_issuer = 'vmms', jitsi_meet_domain = '*' },
                ROOM, request());
            local l = logged('result=mismatch');
            assert.truthy(l.text:find('iss="vmms"', 1, true));
            assert.truthy(l.text:find('sub="*"', 1, true));
            assert.truthy(l.text:find('claim="other"', 1, true));
            assert.truthy(l.text:find('room="' .. ROOM .. '"', 1, true));
            assert.truthy(l.text:find('xff="203.0.113.7"', 1, true));
            assert.truthy(l.text:find('ip="10.0.0.1"', 1, true));
            assert.truthy(l.text:find('reqid="req-1"', 1, true));
        end)

        it('names the label of the module in the line', function()
            c = new_checker({ muc_test_room_claim = 'log' }, { label = 'end-meeting' });
            c:check({ jitsi_meet_room = 'x' }, ROOM, request());
            assert.is_not_nil(logged('end%-meeting room claim'));
        end)

        it('reads the header with underscores, as Prosody gives it, and not the one with dashes', function()
            c:check({ jitsi_meet_room = 'x' }, ROOM, { headers = { ['x-forwarded-for'] = '1.1.1.1' } });
            assert.truthy(logged('result=mismatch').text:find('xff="-"', 1, true));
        end)

        it('writes a dash for a value that the token does not have', function()
            c:check({}, ROOM, { headers = {} });
            local l = logged('result=missing');
            assert.truthy(l.text:find('iss="-"', 1, true));
            assert.truthy(l.text:find('xff="-"', 1, true));
            assert.truthy(l.text:find('ip="-"', 1, true));
        end)

        it('writes no control character or quote of a value, and cuts a long value', function()
            local long = string.rep('a', 1000);
            c:check({ jitsi_meet_room = 'ro\no\rm"x', jitsi_meet_auth_issuer = long }, ROOM,
                request({ headers = { x_forwarded_for = '1.2.3.4\n5.6.7.8', request_id = 'r"q' } }));
            local l = logged('result=mismatch');
            assert.is_nil(l.text:find('[\n\r]'));
            assert.truthy(l.text:find('claim="ro?o?m?x"', 1, true));
            assert.truthy(l.text:find('xff="1.2.3.4?5.6.7.8"', 1, true));
            assert.truthy(l.text:find('reqid="r?q"', 1, true));
            assert.is_nil(l.text:find(string.rep('a', 257), 1, true));
            assert.truthy(l.text:find(string.rep('a', 256), 1, true));
        end)

        it('does not cut the name of the room when the tenant name is long', function()
            local room = '[long-tenant-name-0123456789abcdef0123456789abcdef0123456789abcdef]room1@' .. MUC_DOMAIN;
            c:check({ jitsi_meet_room = 'x' }, room, request());
            assert.truthy(logged('result=mismatch').text:find('room1@' .. MUC_DOMAIN, 1, true));
        end)

        it('logs how the subject compares with the tenant of the room, and refuses nothing', function()
            local function tenant_of(session, room_jid)
                logs = {};
                c:check(session, room_jid, request());
                return logged('result=').text:match('tenant=(%S+)');
            end
            local tenant_room = '[tenanta]room1@' .. MUC_DOMAIN;
            assert.equal('match', tenant_of({ jitsi_meet_room = 'room1', jitsi_meet_domain = 'tenanta' }, tenant_room));
            assert.equal('match', tenant_of({ jitsi_meet_room = 'room1', jitsi_meet_domain = 'TenantA' }, tenant_room));
            assert.equal('mismatch', tenant_of({ jitsi_meet_room = 'room1', jitsi_meet_domain = 'tenantb' }, tenant_room));
            assert.equal('wildcard', tenant_of({ jitsi_meet_room = 'room1', jitsi_meet_domain = '*' }, tenant_room));
            assert.equal('-', tenant_of({ jitsi_meet_room = 'room1' }, tenant_room));
            -- a room with no tenant belongs to the base domain
            assert.equal('match', tenant_of({ jitsi_meet_room = 'room1', jitsi_meet_domain = 'example.com' }, ROOM));
            assert.equal('mismatch', tenant_of({ jitsi_meet_room = 'room1', jitsi_meet_domain = 'tenanta' }, ROOM));
            assert.equal('-', tenant_of({ jitsi_meet_room = 'room1', jitsi_meet_domain = 'tenanta' }, 'room1'));
        end)

        it('does not compare a room with no tenant when the base domain is not known', function()
            c = new_checker({ muc_test_room_claim = 'log' }, { muc_domain_base = false });
            c:check({ jitsi_meet_room = 'room1', jitsi_meet_domain = 'tenanta' }, ROOM, request());
            assert.truthy(logged('result=').text:find('tenant=-', 1, true));
        end)
    end)

    describe('mode "log": a token that the token util refused', function()
        local c;
        before_each(function() c = new_checker({ muc_test_room_claim = 'log' }); end)

        it('counts and logs a token with no room claim as "missing_refused"', function()
            c:token_refused(MISSING_MESSAGE, ROOM, request());
            assert.equal(1, counters['muc_test_room_claim_missing_refused']);
            assert.equal(1, counter_total());
            local l = logged('result=missing_refused');
            assert.is_not_nil(l);
            assert.truthy(l.text:find('outcome=token-refused', 1, true));
            assert.truthy(l.text:find('iss="-"', 1, true));
        end)

        it('logs a request with no known room', function()
            c:token_refused(MISSING_MESSAGE, nil, request());
            assert.truthy(logged('result=missing_refused').text:find('room="-"', 1, true));
        end)

        it('does not count a token that was refused for another reason', function()
            logs = {};
            c:token_refused('Invalid token', ROOM, request());
            c:token_refused(nil, ROOM, request());
            assert.equal(0, counter_total());
            assert.equal(0, #logs);
        end)
    end)

    describe('mode "enforce"', function()
        local c;
        before_each(function() c = new_checker({ muc_test_room_claim = 'enforce' }); end)

        it('allows a claim for the room', function()
            assert.is_false(c:check({ jitsi_meet_room = 'room1' }, ROOM, request()));
            assert.equal(1, counters['muc_test_room_claim_match']);
        end)

        it('allows the wildcard by default', function()
            assert.is_false(c:check({ jitsi_meet_room = '*' }, ROOM, request()));
        end)

        it('refuses a mismatch, a missing claim, an invalid claim and a pattern', function()
            assert.is_true(c:check({ jitsi_meet_room = 'other' }, ROOM, request()));
            assert.is_true(c:check({}, ROOM, request()));
            assert.is_true(c:check({ jitsi_meet_room = { 'room1' } }, ROOM, request()));
            assert.is_true(c:check({ jitsi_meet_room = 'room.*', jitsi_meet_context_room = { regex = true } },
                ROOM, request()));
        end)

        it('logs a refusal at warn level with the outcome "refused"', function()
            c:check({ jitsi_meet_room = 'other' }, ROOM, request());
            local l = logged('result=mismatch');
            assert.equal('warn', l.level);
            assert.truthy(l.text:find('outcome=refused', 1, true));
            assert.truthy(l.text:find('mode=enforce', 1, true));
        end)

        it('logs an allowed request at info level', function()
            c:check({ jitsi_meet_room = 'room1' }, ROOM, request());
            local l = logged('result=match');
            assert.equal('info', l.level);
            assert.truthy(l.text:find('outcome=allowed', 1, true));
        end)

        it('refuses the wildcard when the option is false', function()
            c = new_checker({ muc_test_room_claim = 'enforce', muc_test_allow_wildcard_room = false });
            assert.is_true(c:check({ jitsi_meet_room = '*' }, ROOM, request()));
            assert.equal(1, counters['muc_test_room_claim_wildcard']);
            assert.is_false(c:check({ jitsi_meet_room = 'room1' }, ROOM, request()));
        end)

        it('does not decide for a token that the token util refused', function()
            c:token_refused(MISSING_MESSAGE, ROOM, request());
            assert.equal(1, counters['muc_test_room_claim_missing_refused']);
            assert.truthy(logged('result=missing_refused').text:find('outcome=token-refused', 1, true));
        end)
    end)

    describe('at load', function()
        it('registers no counter and writes no log in mode "ignore"', function()
            new_checker({});
            assert.equal(0, #logs);
            assert.equal(0, counter_total());
            assert.same({}, counters);
        end)

        it('logs the mode and the wildcard setting in the other modes', function()
            new_checker({ muc_test_room_claim = 'enforce', muc_test_allow_wildcard_room = false });
            local l = logged('mode enforce');
            assert.is_not_nil(l);
            assert.truthy(l.text:find('wildcard room allowed false', 1, true));
        end)
    end)
end)

describe('token/util.lib.lua', function()
    -- The library compares the message of the token util with the constant. The util must give the constant
    -- for a token with no room claim, so this test reads the source of the util.
    local source;
    setup(function()
        local f = assert(io.open('token/util.lib.lua', 'r'));
        source = f:read('*a');
        f:close();
    end)

    it('defines the message of the refusal for a token with no room claim once', function()
        local _, count = source:gsub('Util%.ROOM_CLAIM_MISSING_MESSAGE = "room claim is missing";', '');
        assert.equal(1, count);
    end)

    it('gives that message when it refuses a token with no room claim', function()
        assert.truthy(source:find('return false, "not-authorized", Util.ROOM_CLAIM_MISSING_MESSAGE;', 1, true));
        assert.is_nil(source:find('"not-authorized", "room claim is missing"', 1, true));
    end)
end)
