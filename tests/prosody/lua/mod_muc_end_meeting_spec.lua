-- Unit tests for the room claim check of mod_muc_end_meeting.lua
-- Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/mod_muc_end_meeting_spec.lua
--
-- Stubs every Prosody dependency so no Prosody installation is needed. The signature check is the job of
-- token/util.lib.lua and of the integration spec (tests/prosody/mod_muc_end_meeting_spec.js). These tests cover
-- how the module uses the room claim check (token/room_claim.lib.lua). The tests of the check itself are in
-- token_room_claim_spec.lua.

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
-- The real library of the room claim check. The tests of the check itself are in token_room_claim_spec.lua.
local room_claim_lib;

-- ---------------------------------------------------------------------------
-- Stubs for the `require`d Prosody libs
-- ---------------------------------------------------------------------------

local stubs = {};

stubs['util.http'] = function()
    return {
        formdecode = function(query)
            local params = {};
            for pair in query:gmatch('[^&]+') do
                local k, v = pair:match('^([^=]*)=(.*)$');
                if k then params[k] = v; end
            end
            return params;
        end,
    };
end

stubs['util.jid'] = function()
    return {
        node = function(j) return j and j:match('^([^@/]+)@') end,
    };
end

-- ---------------------------------------------------------------------------
-- State that the stubs share with the tests
-- ---------------------------------------------------------------------------

-- What the token util stub does with the next token: { room = <claim>, fail_msg = <text> }.
local token;
-- The rooms that exist, by JID. Each room records the call to destroy().
local rooms;
local counters;
local logs;
local routes;

local token_util_stub = {
    set_asap_key_server = function() end,
    process_and_verify_token = function(_, session)
        if token.fail_msg then
            return false, 'not-authorized', token.fail_msg;
        end
        session.jitsi_meet_room = token.room;
        session.jitsi_meet_context_room = token.context_room;
        session.jitsi_meet_domain = token.sub or '*';
        session.jitsi_meet_auth_issuer = token.iss or 'test-issuer';
        return true;
    end,
};

local util_stub = {
    async_handler_wrapper = function(event, handler) return handler(event) end,
    internal_room_jid_match_rewrite = function(j) return j end,
    -- like the real one: room1@conference.tenant.example.com -> [tenant]room1@conference.example.com
    room_jid_match_rewrite = function(j)
        local node, tenant = j:match('^([^@]+)@conference%.([^.]+)%.example%.com$');
        if node then return '[' .. tenant .. ']' .. node .. '@' .. MUC_DOMAIN; end
        return j;
    end,
    get_room_from_jid = function(room_jid) return rooms[room_jid] end,
    starts_with = function(str, prefix) return str:sub(1, #prefix) == prefix end,
    extract_subdomain = function(node)
        local subdomain, name = node:match('^%[([^%]]+)%](.+)$');
        if not subdomain then name = node; end
        return subdomain, name;
    end,
};

-- options: the options of the global module.
local function load_module(options)
    options = options or {};
    options.muc_mapper_domain_base = 'example.com';
    options.prosody_password_public_key_repo_url = 'http://keys.example.com';

    token = { room = '*' };
    rooms = {};
    counters = {};
    logs = {};
    routes = nil;

    _G.module = {
        set_global = function() end,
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
            if name == 'util' then return util_stub; end
            if name == 'token/room_claim' then return room_claim_lib; end
            return { new = function() return token_util_stub; end, ROOM_CLAIM_MISSING_MESSAGE = MISSING_MESSAGE };
        end,
        depends = function() end,
        provides = function(_, _, def) routes = def.route; end,
    };

    local saved = {};
    for name, loader in pairs(stubs) do
        saved[name] = { preload = package.preload[name], loaded = package.loaded[name] };
        package.preload[name] = loader;
        package.loaded[name] = nil;
    end

    room_claim_lib = dofile('token/room_claim.lib.lua');
    local chunk = assert(loadfile('mod_muc_end_meeting.lua'));
    chunk();
    -- The module creates the token util and the route when the main host is added.
    _G.module.add_host({
        host = 'example.com',
        depends = function() end,
        provides = function(_, _, def) routes = def.route; end,
    });

    for name, s in pairs(saved) do
        package.preload[name] = s.preload;
        package.loaded[name] = s.loaded;
    end
end

-- Adds a live room and returns it.
local function add_room(room_jid)
    local room = { jid = room_jid, destroyed = false };
    function room:destroy() self.destroyed = true; end
    rooms[room_jid] = room;
    return room;
end

-- Sends POST /end-meeting for the conference and returns the status code.
local function end_meeting(conference)
    local result = routes['POST end-meeting']({
        request = {
            headers = {
                authorization = 'Bearer a.b.c',
                request_id = 'req-1',
                ['x-forwarded-for'] = '203.0.113.7',
            },
            ip = '10.0.0.1',
            url = { query = 'conference=' .. conference },
        },
    });
    return result.status_code;
end

local function logged(pattern)
    for _, l in ipairs(logs) do
        if l.text:find(pattern) then return l; end
    end
end

-- The sum of the room claim counters. The counters of the request rate are not part of it.
local function counter_total()
    local n = 0;
    for name, c in pairs(counters) do
        if name:find('room_claim', 1, true) then n = n + c; end
    end
    return n;
end


local CONFERENCE = 'room1@' .. MUC_DOMAIN;
local TENANT_CONFERENCE = '[tenant]room1@' .. MUC_DOMAIN;

-- The result field of the last log line of the room claim check.
local function logged_result()
    for i = #logs, 1, -1 do
        local r = logs[i].text:match('result=(%S+)');
        if r then return r, logs[i]; end
    end
end

describe('mod_muc_end_meeting room claim', function()

    -- In the modes "ignore" (the default) the module handles a request as it did before the option existed.
    for _, options in ipairs({ {}, { muc_end_meeting_room_claim = 'ignore' }, { muc_end_meeting_room_claim = '' },
        { muc_end_meeting_room_claim = 'ignore', muc_end_meeting_allow_wildcard_room = false } }) do

        describe('mode "ignore" (' .. tostring(options.muc_end_meeting_room_claim) .. ')', function()
            before_each(function() load_module(options); end)

            it('ends the room for a token with the wildcard claim', function()
                local room = add_room(CONFERENCE);
                assert.equal(200, end_meeting(CONFERENCE));
                assert.is_true(room.destroyed);
            end)

            it('ends the room for a token for another room', function()
                token.room = 'other';
                local room = add_room(CONFERENCE);
                assert.equal(200, end_meeting(CONFERENCE));
                assert.is_true(room.destroyed);
            end)

            it('ends the room for a token with no room claim that the token util accepted', function()
                token.room = nil;
                local room = add_room(CONFERENCE);
                assert.equal(200, end_meeting(CONFERENCE));
                assert.is_true(room.destroyed);
            end)

            it('answers 401 for a token that the token util refused, and counts nothing', function()
                token.fail_msg = MISSING_MESSAGE;
                local room = add_room(CONFERENCE);
                assert.equal(401, end_meeting(CONFERENCE));
                assert.is_false(room.destroyed);
                assert.equal(0, counter_total());
                assert.is_nil(logged('room claim: result'));
            end)

            it('writes no log and registers no counter of the room claim', function()
                token.room = 'other';
                add_room(CONFERENCE);
                end_meeting(CONFERENCE);
                assert.equal(0, counter_total());
                assert.is_nil(logged('room claim: result'));
                assert.is_nil(logged('room claim check'));
            end)
        end)
    end

    describe('mode "log"', function()
        before_each(function() load_module({ muc_end_meeting_room_claim = 'log' }); end)

        it('counts a wildcard claim and ends the room', function()
            local room = add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.is_true(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_wildcard']);
            local result, l = logged_result();
            assert.equal('wildcard', result);
            assert.truthy(l.text:find('end-meeting room claim', 1, true));
            assert.truthy(l.text:find('iss="test-issuer"', 1, true));
            assert.truthy(l.text:find('xff="203.0.113.7"', 1, true));
            assert.truthy(l.text:find('outcome=allowed', 1, true));
        end)

        it('counts a claim for the room as a match', function()
            token.room = 'room1';
            add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.equal(1, counters['muc_end_meeting_room_claim_match']);
        end)

        it('counts a claim for another room as a mismatch, and ends the room', function()
            token.room = 'other';
            local room = add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.is_true(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_mismatch']);
        end)

        it('counts a token with no room claim that the token util accepted, and ends the room', function()
            token.room = nil;
            local room = add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.is_true(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_missing']);
        end)

        it('counts a token that the token util refused for a missing room claim as "missing_refused"', function()
            token.fail_msg = MISSING_MESSAGE;
            local room = add_room(CONFERENCE);
            assert.equal(401, end_meeting(CONFERENCE));
            assert.is_false(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_missing_refused']);
            assert.equal(0, counters['muc_end_meeting_room_claim_missing'] or 0);
            local result, l = logged_result();
            assert.equal('missing_refused', result);
            assert.truthy(l.text:find('outcome=token-refused', 1, true));
        end)

        it('does not count a token that the token util refused for another reason', function()
            token.fail_msg = 'Invalid token';
            add_room(CONFERENCE);
            assert.equal(401, end_meeting(CONFERENCE));
            assert.equal(0, counter_total());
        end)

        it('counts a claim that is not a string', function()
            token.room = { 'room1' };
            add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.equal(1, counters['muc_end_meeting_room_claim_invalid']);
        end)

        it('does not refuse the wildcard when the option is false', function()
            load_module({ muc_end_meeting_room_claim = 'log', muc_end_meeting_allow_wildcard_room = false });
            local room = add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.is_true(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_wildcard']);
        end)

        it('compares the room that the request names with the virtual form of a tenant room', function()
            token.room = 'room1';
            add_room(TENANT_CONFERENCE);
            assert.equal(200, end_meeting('room1@conference.tenant.example.com'));
            assert.equal(1, counters['muc_end_meeting_room_claim_match']);
        end)

        it('logs how the subject of the token compares with the tenant, and does not refuse', function()
            token.room = 'room1';
            token.sub = 'tenantb';
            add_room(TENANT_CONFERENCE);
            assert.equal(200, end_meeting(TENANT_CONFERENCE));
            local _, l = logged_result();
            assert.truthy(l.text:find('tenant=mismatch', 1, true));
            assert.equal(1, counters['muc_end_meeting_room_claim_match']);
        end)
    end)

    describe('mode "enforce"', function()
        before_each(function() load_module({ muc_end_meeting_room_claim = 'enforce' }); end)

        it('ends the room for a claim for the room', function()
            token.room = 'room1';
            local room = add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.is_true(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_match']);
        end)

        it('compares the claim with the room name without the tenant', function()
            token.room = 'room1';
            local room = add_room(TENANT_CONFERENCE);
            assert.equal(200, end_meeting(TENANT_CONFERENCE));
            assert.is_true(room.destroyed);
        end)

        it('ends the room that the virtual form of a tenant room names, for a claim for the room', function()
            token.room = 'room1';
            local room = add_room(TENANT_CONFERENCE);
            assert.equal(200, end_meeting('room1@conference.tenant.example.com'));
            assert.is_true(room.destroyed);
        end)

        it('refuses the virtual form of a tenant room for a claim for another room', function()
            token.room = 'room2';
            local room = add_room(TENANT_CONFERENCE);
            assert.equal(403, end_meeting('room1@conference.tenant.example.com'));
            assert.is_false(room.destroyed);
        end)

        it('ignores the case of the claim', function()
            token.room = 'ROOM1';
            local room = add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.is_true(room.destroyed);
        end)

        it('refuses a claim for another room and keeps the room', function()
            token.room = 'other';
            local room = add_room(CONFERENCE);
            assert.equal(403, end_meeting(CONFERENCE));
            assert.is_false(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_mismatch']);
            local _, l = logged_result();
            assert.equal('warn', l.level);
            assert.truthy(l.text:find('outcome=refused', 1, true));
        end)

        it('refuses a claim that only ends with the name of the room', function()
            token.room = 'oom1';
            local room = add_room(CONFERENCE);
            assert.equal(403, end_meeting(CONFERENCE));
            assert.is_false(room.destroyed);
        end)

        it('ends the room of another tenant for the same room name, as the tenant is not compared', function()
            token.room = 'room1';
            token.sub = 'tenanta';
            local room = add_room('[tenantb]room1@' .. MUC_DOMAIN);
            assert.equal(200, end_meeting('[tenantb]room1@' .. MUC_DOMAIN));
            assert.is_true(room.destroyed);
            local _, l = logged_result();
            assert.truthy(l.text:find('tenant=mismatch', 1, true));
        end)

        it('refuses a claim for another room name in a tenant room', function()
            token.room = 'room1';
            local room = add_room('[tenant]room2@' .. MUC_DOMAIN);
            assert.equal(403, end_meeting('[tenant]room2@' .. MUC_DOMAIN));
            assert.is_false(room.destroyed);
        end)

        it('allows the wildcard claim by default', function()
            local room = add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.is_true(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_wildcard']);
        end)

        it('refuses a token with no room claim that the token util accepted', function()
            token.room = nil;
            local room = add_room(CONFERENCE);
            assert.equal(403, end_meeting(CONFERENCE));
            assert.is_false(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_missing']);
        end)

        it('answers 401, not 403, for a token that the token util refused for a missing room claim', function()
            token.fail_msg = MISSING_MESSAGE;
            local room = add_room(CONFERENCE);
            assert.equal(401, end_meeting(CONFERENCE));
            assert.is_false(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_missing_refused']);
        end)

        it('refuses a claim that is not a string', function()
            token.room = { 'room1' };
            local room = add_room(CONFERENCE);
            assert.equal(403, end_meeting(CONFERENCE));
            assert.is_false(room.destroyed);
        end)

        it('refuses a claim that is flagged as a pattern', function()
            token.room = 'room.*';
            token.context_room = { regex = true };
            local room = add_room(CONFERENCE);
            assert.equal(403, end_meeting(CONFERENCE));
            assert.is_false(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_pattern']);
        end)

        it('answers 403 before 404 for a claim for another room, so that it does not tell if a room exists', function()
            token.room = 'other';
            assert.equal(403, end_meeting(CONFERENCE));
        end)

        it('answers 404 for a room that does not exist when the claim is for it', function()
            token.room = 'room1';
            assert.equal(404, end_meeting(CONFERENCE));
        end)

        it('does not change the handling of silent-reconnect', function()
            token.room = 'room1';
            local room = add_room(CONFERENCE);
            local result = routes['POST end-meeting']({
                request = {
                    headers = { authorization = 'Bearer a.b.c', request_id = 'req-1' },
                    ip = '10.0.0.1',
                    url = { query = 'conference=' .. CONFERENCE .. '&silent-reconnect=true' },
                },
            });
            assert.equal(200, result.status_code);
            assert.is_true(room.destroyed);
        end)
    end)

    describe('mode "enforce" without the wildcard', function()
        before_each(function()
            load_module({ muc_end_meeting_room_claim = 'enforce', muc_end_meeting_allow_wildcard_room = false });
        end)

        it('refuses the wildcard claim and keeps the room', function()
            local room = add_room(CONFERENCE);
            assert.equal(403, end_meeting(CONFERENCE));
            assert.is_false(room.destroyed);
            assert.equal(1, counters['muc_end_meeting_room_claim_wildcard']);
        end)

        it('ends the room for a claim for the room', function()
            token.room = 'room1';
            local room = add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.is_true(room.destroyed);
        end)
    end)

    describe('a value of the option that is not known', function()
        it('is treated as "enforce"', function()
            load_module({ muc_end_meeting_room_claim = 'enforced' });
            token.room = 'other';
            local room = add_room(CONFERENCE);
            assert.equal(403, end_meeting(CONFERENCE));
            assert.is_false(room.destroyed);
        end)

        it('is not case sensitive for a known value', function()
            load_module({ muc_end_meeting_room_claim = 'Ignore' });
            token.room = 'other';
            local room = add_room(CONFERENCE);
            assert.equal(200, end_meeting(CONFERENCE));
            assert.is_true(room.destroyed);
        end)
    end)
end)
