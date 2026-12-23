-- Unit tests for the use of the room claim check (token/room_claim.lib.lua) in the HTTP API modules:
-- mod_muc_kick_participant, mod_system_chat_message, mod_muc_jigasi_invite and mod_muc_password_check.
-- (mod_muc_end_meeting has its own spec.) Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/http_api_room_claim_spec.lua
--
-- Stubs every Prosody dependency so no Prosody installation is needed. Each module has its own option, and each
-- module keeps the status code that it had for a token that the token util refuses. The tests of the check itself
-- are in token_room_claim_spec.lua, and the signature check is covered by the integration specs
-- (tests/prosody/mod_*_spec.js).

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
local ROOM = 'room1@' .. MUC_DOMAIN;

-- The real library of the room claim check
local room_claim_lib;

-- ---------------------------------------------------------------------------
-- Stubs for the `require`d Prosody libs
-- ---------------------------------------------------------------------------

-- A request body is a key of this table, the decoded JSON is the value.
local bodies;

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
        urlencode = function(s) return s; end,
    };
end

stubs['util.jid'] = function()
    return {
        node = function(j) return j and j:match('^([^@/]+)@') end,
        join = function(node, host) return node and (node .. '@' .. host) or host; end,
        split = function() return nil; end,
    };
end

stubs['cjson.safe'] = function()
    return {
        decode = function(body) return bodies[body]; end,
        encode = function() return '{}'; end,
    };
end

stubs['util.stanza'] = function() return {}; end
stubs['util.hashes'] = function() return { sha256 = function(s) return s; end }; end
stubs['util.random'] = function() return { bytes = function() return 'x'; end }; end

-- ---------------------------------------------------------------------------
-- State that the stubs share with the tests
-- ---------------------------------------------------------------------------

-- What the token util stub does with the next token: { room = <claim>, fail_msg = <text> }.
local token;
local rooms;
local counters;
local logs;
local routes;
-- How many times the token util stub verified a token
local verifications;

local token_util_stub = {
    set_asap_key_server = function() end,
    process_and_verify_token = function(_, session)
        verifications = verifications + 1;
        if token.fail_msg then
            return false, 'not-authorized', token.fail_msg;
        end
        session.jitsi_meet_room = token.room;
        session.jitsi_meet_domain = token.sub or '*';
        session.jitsi_meet_auth_issuer = 'test-issuer';
        return true;
    end,
};

local util_stub = {
    async_handler_wrapper = function(event, handler) return handler(event); end,
    is_focus = function() return false; end,
    remove_invalid_xml_chars = function(s) return s; end,
    -- like the real one: room1@conference.tenant.example.com -> [tenant]room1@conference.example.com
    room_jid_match_rewrite = function(j)
        local node, tenant = j:match('^([^@]+)@conference%.([^.]+)%.example%.com$');
        if node then return '[' .. tenant .. ']' .. node .. '@' .. MUC_DOMAIN; end
        return j;
    end,
    get_room_from_jid = function(room_jid) return rooms[room_jid]; end,
    starts_with = function(str, prefix) return str:sub(1, #prefix) == prefix; end,
    extract_subdomain = function(node)
        local subdomain, name = node:match('^%[([^%]]+)%](.+)$');
        if not subdomain then name = node; end
        return subdomain, name;
    end,
    process_host_module = function(name, callback)
        callback({
            host = name,
            depends = function() end,
            provides = function(_, _, def) routes = def.route; end,
        }, name);
    end,
};

-- options: the options of the module.
local function load_module(file, options)
    options = options or {};
    options.muc_mapper_domain_base = 'example.com';
    options.prosody_password_public_key_repo_url = 'http://keys.example.com';

    token = { room = '*' };
    rooms = {};
    counters = {};
    logs = {};
    routes = nil;
    bodies = {};
    verifications = 0;

    _G.get_room_from_jid = util_stub.get_room_from_jid;
    _G.prosody = {
        hosts = {
            ['internal.auth.example.com'] = {
                modules = { muc = { get_room_from_jid = function() return nil; end } },
                events = { add_handler = function() end },
            },
        },
    };
    _G.module = {
        host = 'example.com',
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
    local ok, err = pcall(function() assert(loadfile(file))(); end);

    for name, s in pairs(saved) do
        package.preload[name] = s.preload;
        package.loaded[name] = s.loaded;
    end
    assert(ok, err);
    assert(routes, 'the module has no route');
end

local function counter_total()
    local n = 0;
    for name, c in pairs(counters) do
        if name:find('room_claim', 1, true) then n = n + c; end
    end
    return n;
end

local function logged(pattern)
    for _, l in ipairs(logs) do
        if l.text:find(pattern) then return l; end
    end
end

local function add_room(room_jid)
    local room = {
        jid = room_jid,
        each_occupant = function() return function() return nil; end; end,
        get_password = function() return nil; end,
        _data = {},
    };
    rooms[room_jid] = room;
    return room;
end

-- ---------------------------------------------------------------------------
-- The modules. call() sends a request for a room and returns the status code. The ok_status is the status of a
-- request that the room claim check lets through, with the stubs of these tests.
-- ---------------------------------------------------------------------------

local function request_for(room_jid, extra)
    local body = {};
    local request = {
        headers = { authorization = 'Bearer a.b.c', request_id = 'req-1', content_type = 'application/json',
            x_forwarded_for = '203.0.113.7' },
        ip = '10.0.0.1',
        body = 'body-' .. room_jid,
        url = { query = 'room=' .. (room_jid:match('^([^@]+)@') or room_jid) },
    };
    for k, v in pairs(extra or {}) do body[k] = v; end
    bodies[request.body] = body;
    return request;
end

local MODULES = {
    {
        name = 'mod_muc_kick_participant',
        file = 'mod_muc_kick_participant.lua',
        option = 'muc_kick_participant_room_claim',
        wildcard_option = 'muc_kick_participant_allow_wildcard_room',
        counter = 'muc_kick_participant_room_claim_',
        route = 'PUT kick-participant',
        -- the room has no occupant to kick
        ok_status = 404,
        refused_status = 403,
        token_refused_status = 403,
        request = function(room_jid) return request_for(room_jid, { participantId = 'p1' }); end,
        room_jid = ROOM,
    },
    {
        name = 'mod_system_chat_message',
        file = 'mod_system_chat_message.lua',
        option = 'system_chat_message_room_claim',
        wildcard_option = 'system_chat_message_allow_wildcard_room',
        counter = 'system_chat_message_room_claim_',
        route = 'POST send-system-chat-message',
        ok_status = 200,
        refused_status = 403,
        token_refused_status = 401,
        request = function(room_jid)
            return request_for(room_jid, { message = 'hello', connectionJIDs = {}, room = room_jid });
        end,
        room_jid = ROOM,
    },
    {
        name = 'mod_muc_jigasi_invite',
        file = 'mod_muc_jigasi_invite.lua',
        option = 'muc_jigasi_invite_room_claim',
        wildcard_option = 'muc_jigasi_invite_allow_wildcard_room',
        counter = 'muc_jigasi_invite_room_claim_',
        route = 'POST invite-jigasi',
        -- the stub has no brewery room
        ok_status = 404,
        refused_status = 403,
        token_refused_status = 401,
        request = function(room_jid) return request_for(room_jid, { conference = room_jid, phoneNo = '123' }); end,
        room_jid = ROOM,
        no_room_needed = true,
    },
    {
        name = 'mod_muc_password_check',
        file = 'mod_muc_password_check.lua',
        option = 'muc_password_check_room_claim',
        wildcard_option = 'muc_password_check_allow_wildcard_room',
        counter = 'muc_password_check_room_claim_',
        route = 'GET room-info',
        ok_status = 200,
        refused_status = 403,
        token_refused_status = 403,
        request = function(room_jid) return request_for(room_jid); end,
        room_jid = ROOM,
    },
};

for _, m in ipairs(MODULES) do
    describe(m.name .. ' room claim', function()
        local function call(room_jid)
            local result = routes[m.route]({ request = m.request(room_jid or m.room_jid) });
            -- a response with no status code is a 200
            return result.status_code or 200;
        end

        local function load(options)
            load_module(m.file, options);
            if not m.no_room_needed then add_room(m.room_jid); end
        end

        it('does not look at the room claim by default', function()
            load({});
            token.room = 'other';
            assert.equal(m.ok_status, call());
            token.room = nil;
            assert.equal(m.ok_status, call());
            token.room = '*';
            assert.equal(m.ok_status, call());
            assert.equal(0, counter_total());
            assert.is_nil(logged('room claim'));
        end)

        it('does not change the status for a token that the token util refused, in the default mode', function()
            load({});
            token.fail_msg = MISSING_MESSAGE;
            assert.equal(m.token_refused_status, call());
            assert.equal(0, counter_total());
        end)

        it('is not switched by the option of another module', function()
            load({ muc_end_meeting_room_claim = 'enforce', muc_other_room_claim = 'enforce' });
            token.room = 'other';
            assert.equal(m.ok_status, call());
            assert.equal(0, counter_total());
        end)

        it('in mode "log" counts a claim for another room and handles the request as before', function()
            load({ [m.option] = 'log' });
            token.room = 'other';
            assert.equal(m.ok_status, call());
            assert.equal(1, counters[m.counter .. 'mismatch']);
            assert.is_not_nil(logged('room claim: result=mismatch'));
        end)

        it('logs the X-Forwarded-For header that Prosody gives with underscores', function()
            load({ [m.option] = 'log' });
            call();
            assert.truthy(logged('result=wildcard').text:find('xff="203.0.113.7"', 1, true));
        end)

        it('in mode "log" counts a token that the token util refused for a missing room claim', function()
            load({ [m.option] = 'log' });
            token.fail_msg = MISSING_MESSAGE;
            assert.equal(m.token_refused_status, call());
            assert.equal(1, counters[m.counter .. 'missing_refused']);
        end)

        it('in mode "enforce" refuses a claim for another room', function()
            load({ [m.option] = 'enforce' });
            token.room = 'other';
            assert.equal(m.refused_status, call());
            assert.equal(1, counters[m.counter .. 'mismatch']);
        end)

        it('in mode "enforce" refuses a token that the token util accepted and that has no room claim', function()
            load({ [m.option] = 'enforce' });
            token.room = nil;
            assert.equal(m.refused_status, call());
            assert.equal(1, counters[m.counter .. 'missing']);
        end)

        it('in mode "enforce" lets through a claim for the room', function()
            load({ [m.option] = 'enforce' });
            token.room = 'room1';
            assert.equal(m.ok_status, call());
            assert.equal(1, counters[m.counter .. 'match']);
        end)

        it('in mode "enforce" lets through the wildcard claim, and refuses it when the option is false', function()
            load({ [m.option] = 'enforce' });
            assert.equal(m.ok_status, call());
            assert.equal(1, counters[m.counter .. 'wildcard']);

            load({ [m.option] = 'enforce', [m.wildcard_option] = false });
            assert.equal(m.refused_status, call());
        end)

        it('in mode "enforce" keeps the status for a token that the token util refused', function()
            load({ [m.option] = 'enforce' });
            token.fail_msg = MISSING_MESSAGE;
            assert.equal(m.token_refused_status, call());
            assert.equal(1, counters[m.counter .. 'missing_refused']);
        end)

        it('in mode "enforce" compares the claim with the name of a tenant room', function()
            load({ [m.option] = 'enforce' });
            local tenant_room = '[tenant]room1@' .. MUC_DOMAIN;
            add_room(tenant_room);
            token.room = 'room1';
            assert.equal(m.ok_status, call(tenant_room));
            token.room = 'room2';
            assert.equal(m.refused_status, call(tenant_room));
        end)
    end)
end

describe('mod_muc_password_check room claim, without the verification of the token', function()
    it('does not look at the room claim when enable_password_token_verification is false', function()
        load_module('mod_muc_password_check.lua', {
            muc_password_check_room_claim = 'enforce',
            enable_password_token_verification = false,
        });
        add_room(ROOM);
        token.room = 'other';
        local result = routes['GET room-info']({ request = request_for(ROOM) });
        assert.equal(200, result.status_code or 200);
        assert.equal(0, verifications);
        assert.equal(0, counter_total());
    end)
end)

describe('mod_system_chat_message room claim', function()
    local function send(room_jid)
        return routes['POST send-system-chat-message']({ request = request_for(room_jid,
            { message = 'hello', connectionJIDs = {}, room = room_jid }) }).status_code;
    end

    it('checks the claim before it looks for the room, so a room that does not exist is 403 before 404', function()
        load_module('mod_system_chat_message.lua', { system_chat_message_room_claim = 'enforce' });
        token.room = 'other';
        assert.equal(403, send(ROOM));
    end)

    it('answers 404 for a room that does not exist when the claim is for it', function()
        load_module('mod_system_chat_message.lua', { system_chat_message_room_claim = 'enforce' });
        token.room = 'room1';
        assert.equal(404, send(ROOM));
    end)

    it('counts a request for a room that does not exist, in mode "log"', function()
        load_module('mod_system_chat_message.lua', { system_chat_message_room_claim = 'log' });
        token.room = 'other';
        assert.equal(404, send(ROOM));
        assert.equal(1, counters['system_chat_message_room_claim_mismatch']);
    end)

    it('answers 401 for a token that the token util refused, also for a room that does not exist', function()
        load_module('mod_system_chat_message.lua', {});
        token.fail_msg = MISSING_MESSAGE;
        assert.equal(401, send(ROOM));
    end)
end)

describe('mod_muc_jigasi_invite room claim', function()
    it('answers 400 before 403 when the body has no phone number', function()
        load_module('mod_muc_jigasi_invite.lua', { muc_jigasi_invite_room_claim = 'enforce' });
        token.room = 'other';
        local result = routes['POST invite-jigasi']({ request = request_for(ROOM, { conference = ROOM }) });
        assert.equal(400, result.status_code);
    end)

    it('refuses a conference that is not a string, for a claim for a room', function()
        load_module('mod_muc_jigasi_invite.lua', { muc_jigasi_invite_room_claim = 'enforce' });
        token.room = 'room1';
        local result = routes['POST invite-jigasi']({ request = request_for(ROOM,
            { conference = { ROOM }, phoneNo = '123' }) });
        assert.equal(403, result.status_code);
    end)

    it('counts a token that the token util refused for a missing room claim, with no room in the line', function()
        load_module('mod_muc_jigasi_invite.lua', { muc_jigasi_invite_room_claim = 'log' });
        token.fail_msg = MISSING_MESSAGE;
        local result = routes['POST invite-jigasi']({ request = request_for(ROOM,
            { conference = ROOM, phoneNo = '123' }) });
        assert.equal(401, result.status_code);
        assert.truthy(logged('result=missing_refused').text:find('room="-"', 1, true));
    end)
end)
