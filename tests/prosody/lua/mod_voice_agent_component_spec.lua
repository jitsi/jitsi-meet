-- Unit tests for mod_voice_agent_component.lua
-- Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/
--
-- Stubs every Prosody dependency so no Prosody installation is needed. These focus on the
-- security-relevant validation at the provisioning boundary: ASAP auth, agentId namespacing (the
-- reserved "agent-" prefix that makes an agent id un-collidable with a real 8-hex endpoint id),
-- prototype-pollution key rejection, string-map bounds, prosody-only dial-config segregation — and the
-- v1 contract additions: idempotent invite, get, the state lifecycle, and signed webhooks.
-- End-to-end behaviour against a real Prosody is covered by the integration specs.

-- ---------------------------------------------------------------------------
-- Stubs for top-level `require`d Prosody libs (no Prosody install under busted)
-- ---------------------------------------------------------------------------

package.preload['util.hashes'] = function()
    return {
        -- Generated agent ids hash the random bytes; anything else (a token) hashes to its own key.
        sha256 = function(data)
            if data == 'xxxxxxxx' then return 'deadbeefcafef00d'; end
            return (tostring(data):gsub('.', function(c) return string.format('%02x', c:byte()); end));
        end,
        hmac_sha256 = function(_key, data, _hex) return 'h:' .. data end
    };
end
-- util.cache: a plain map per cache, every one registered so each test starts empty.
local caches = {};
package.preload['util.cache'] = function()
    return { new = function()
        local entries = {};
        table.insert(caches, entries);
        return { get = function(_, k) return entries[k]; end, set = function(_, k, v) entries[k] = v; end };
    end };
end
package.preload['util.random'] = function()
    return { bytes = function() return 'xxxxxxxx' end };
end
package.preload['util.http'] = function()
    return {
        formdecode = function(query)
            local params = {};
            for k, v in (query or ''):gmatch('([^&=]+)=([^&]*)') do params[k] = v; end
            return params;
        end
    };
end
-- util.id and util.time: the id and the time the module stamps a chat message with.
local next_message_id = 'server-id';
package.preload['util.id'] = function()
    return { medium = function() return next_message_id; end };
end
local clock = 1797951600.25;
package.preload['util.time'] = function()
    return { now = function() return clock; end };
end

-- util.stanza: enough of a stanza to build one (tag, text, up) and to read one (attr, get_child, get_child_text).
-- As in Prosody, a child without an xmlns of its own is in its parent's namespace.
local function new_stanza(name, attr)
    local stanza = { name = name; attr = attr or {}; children = {} };
    local open = { stanza };
    function stanza:tag(child_name, child_attr)
        local child = { name = child_name; attr = child_attr or {}; children = {} };
        table.insert(open[#open].children, child);
        table.insert(open, child);
        return self;
    end
    function stanza:text(text)
        open[#open].text = (open[#open].text or '') .. text;
        return self;
    end
    function stanza:up()
        if #open > 1 then table.remove(open); end
        return self;
    end
    function stanza:get_child(child_name, xmlns)
        for _, child in ipairs(self.children) do
            if child.name == child_name and child.attr.xmlns == (xmlns or self.attr.xmlns) then
                return child;
            end
        end
        return nil;
    end
    function stanza:get_child_text(child_name, xmlns)
        local child = self:get_child(child_name, xmlns);
        return child and (child.text or '') or nil;
    end
    return stanza;
end
package.preload['util.stanza'] = function()
    return {
        message = function(attr, body)
            local stanza = new_stanza('message', attr);
            if body then stanza:tag('body'):text(body):up(); end
            return stanza;
        end
    };
end

-- net.http: captures outbound webhook requests; `http_next_code` is the status the stub reports back.
local http_requests = {};
local metadata_events = 0;
local http_next_code = 200;
package.preload['net.http'] = function()
    return {
        request = function(url, ex, callback)
            table.insert(http_requests, { url = url, ex = ex });
            if callback then callback('', http_next_code, {}); end
            return true;
        end
    };
end

-- cjson.safe: decode returns the per-test `next_decoded` table; encode records every table it is
-- given so tests can inspect response and webhook payloads without a real JSON parser.
local next_decoded;
-- What a given text decodes to instead, when a test sets it; `false` stands for text that is not JSON.
local decoded_texts = {};
-- How many texts the module has decoded.
local decodes = 0;
local encoded = {};
package.preload['cjson.safe'] = function()
    return {
        decode = function(s)
            decodes = decodes + 1;
            if s == nil or s == '' then
                return nil, 'empty';
            end
            if decoded_texts[s] == false then
                return nil, 'invalid';
            end
            if decoded_texts[s] ~= nil then
                return decoded_texts[s];
            end
            return next_decoded;
        end,
        encode = function(t)
            if type(t) == 'string' then return '"' .. t .. '"'; end
            table.insert(encoded, t);
            return '{}';
        end
    };
end

-- ---------------------------------------------------------------------------
-- Controllable stub state
-- ---------------------------------------------------------------------------

local token_valid = true;
-- The claims a verified token carries, as token/util puts them on the session, and what verify_room answers.
local token_room, token_sub = '*', '*';
-- context.tenant on the token, if any.
local token_tenant = nil;
-- true/false, or a function(session, room_address) answering allowed, reason.
local verify_room_ok = true;
local verify_room_calls = {};
-- What the module asked of set_asap_require_room_claim, in load order.
local require_room_claim_calls = {};
-- The key servers the module gave set_asap_key_server, in load order.
local key_server_calls = {};
-- The key server each verified token was checked against, in request order.
local token_key_servers = {};
-- A breakout room the room lookups return for its JID, when a test sets one.
local breakout_room = nil;
-- Room JIDs the lookups no longer find, as after a room is destroyed.
local gone_rooms = {};
local mock_room;
local timers = {};
local host_hooks = {};
-- The same hooks keyed by the host they were installed on (the module hooks the main and breakout MUC hosts).
local host_hooks_by_host = {};
-- The priority each hook was installed with, by host and event name.
local host_hook_priorities = {};
-- module:log calls, as { level, text }.
local logs = {};
-- How often each module:measure was called, by its name.
local counts = {};
-- Module events the module fires (module:fire_event); `fire_event_error` makes the next hook fail.
local module_events = {};
local fire_event_error = false;
-- module:shared() tables by path, kept across loads of the file so two loads act as two host instances.
local shared_store = {};

-- Public room-name lookups ({ name, subdomain }) seen by the util stub.
local name_lookups = {};

local util_stub = {
    async_handler_wrapper = function(event, handler) return handler(event); end,
    extract_subdomain = function(node)
        local subdomain, room = node:match('^%[([^%]]+)%](.+)$');
        return subdomain, room or node;
    end,
    get_room_by_name_and_subdomain = function(name, subdomain)
        table.insert(name_lookups, { name = name, subdomain = subdomain });
        if name == 'missing' then return nil; end
        return mock_room;
    end,
    get_room_from_jid = function(jid)
        if jid == 'missing' or gone_rooms[jid] then return nil; end
        if breakout_room and jid == breakout_room.jid then return breakout_room; end
        return mock_room;
    end,
    is_healthcheck_room = function(_) return false; end,
    -- Control characters and U+FFFE stand in for everything XML 1.0 does not permit.
    has_invalid_xml_chars = function(s)
        return type(s) == 'string' and (s:find('[\1-\8\11\12\14-\31]') or s:find('\239\191\190', 1, true)) ~= nil;
    end,
    remove_invalid_xml_chars = function(s)
        return type(s) == 'string' and (s:gsub('[\1-\8\11\12\14-\31]', ''):gsub('\239\191\190', '')) or s;
    end,
    process_host_module = function(host, cb)
        host_hooks_by_host[host] = host_hooks_by_host[host] or {};
        host_hook_priorities[host] = host_hook_priorities[host] or {};
        cb({ hook = function(_, name, fn, priority)
            host_hooks[name] = fn;
            host_hooks_by_host[host][name] = fn;
            host_hook_priorities[host][name] = priority;
        end; fire_event = function(_, name)
            if name == 'room-metadata-changed' then metadata_events = metadata_events + 1; end
        end });
    end,
    room_jid_match_rewrite = function(jid) return jid; end,
    starts_with = function(s, prefix) return type(s) == 'string' and s:sub(1, #prefix) == prefix; end,
    table_shallow_copy = function(t)
        local c = {};
        for k, v in pairs(t or {}) do c[k] = v; end
        return c;
    end
};

-- util.async: a runner that, like Prosody's, calls its function only for input given to run(), and a waiter that,
-- like Prosody's, fails outside a runner.
local in_runner = false;
package.preload['util.async'] = function()
    return {
        runner = function(fn)
            return {
                run = function(_, input)
                    if input == nil then
                        return;
                    end
                    in_runner = true;
                    local ok, err = pcall(fn, input);
                    in_runner = false;
                    if not ok then error(err, 0); end
                end
            };
        end,
        waiter = function()
            if not in_runner then
                error('Not running in an async context');
            end
            return function() end, function() end;
        end
    };
end

-- Whether the token's signing key is in the key cache; when not, verifying it fetches the key, which waits.
local key_cached = true;

local token_util_stub = {
    new = function()
        -- The key server of this instance, as the real token/util keeps one per instance.
        local instance_key_server;
        return {
            enableDomainVerification = true,
            requireRoomClaim = false,
            set_asap_key_server = function(_, key_server)
                instance_key_server = key_server;
                table.insert(key_server_calls, key_server);
            end,
            set_asap_require_room_claim = function(_, required)
                table.insert(require_room_claim_calls, required);
            end,
            process_and_verify_token = function(_, session)
                token_key_servers[#token_key_servers + 1] = instance_key_server;
                if not key_cached then
                    require('util.async').waiter();
                end
                session.jitsi_meet_room = token_room;
                session.jitsi_meet_domain = token_sub;
                session.jitsi_meet_str_tenant = token_tenant;
                return token_valid, 'reason', 'msg';
            end,
            verify_room = function(_, session, room_address)
                table.insert(verify_room_calls, {
                    room = room_address; token_room = session.jitsi_meet_room; prefix = session.jitsi_web_query_prefix });
                if type(verify_room_ok) == 'function' then return verify_room_ok(session, room_address); end
                if verify_room_ok then return true; end
                return false, 'room-mismatch', 'Room does not match the room from token';
            end
        };
    end
};

-- Captured HTTP route handlers, filled by the module:provides stub below.
local routes = {};

-- Option values the module is loaded with; a test may reload it with overrides (see "alternate configurations").
local option_overrides = {};
local function option(key, default)
    if option_overrides[key] ~= nil then return option_overrides[key]; end
    if key == 'muc_component' then return 'conference.localhost'; end
    if key == 'breakout_rooms_component' then return 'breakout.localhost'; end
    if key == 'voice_agent_webhook_secret' then return 'shh'; end
    if key == 'voice_agent_status_secret' then return 'jicofo-secret'; end
    if key == 'voice_agent_dial_secret' then return 'relay-secret'; end
    if key == 'prosody_password_public_key_repo_url' then return 'https://keys.example.com/'; end
    if key == 'muc_mapper_domain_base' then return 'localhost'; end
    if key == 'voice_agent_callback_allowed_hosts' then return { 'app.example.com' }; end
    return default;
end

-- The main MUC service the module searches for a breakout room's main room: it holds the current mock room.
_G.prosody = { hosts = { ['conference.localhost'] = { modules = { muc = {
    each_room = function()
        local done = false;
        return function()
            if done then return nil; end
            done = true;
            return mock_room;
        end;
    end
} } } } };

_G.module = {
    host = 'voiceagent.localhost',
    fire_event = function(_, name, event)
        table.insert(module_events, { name = name, event = event });
        if fire_event_error then error('hook failed'); end
    end,
    shared = function(_, path)
        shared_store[path] = shared_store[path] or {};
        return shared_store[path];
    end,
    log = function(_, level, fmt, ...)
        local ok, text = pcall(string.format, fmt, ...);
        table.insert(logs, { level = level, text = ok and text or fmt });
    end,
    get_option_string = function(_, key, default) return option(key, default); end,
    get_option_number = function(_, key, default) return option(key, default); end,
    get_option_boolean = function(_, key, default) return option(key, default); end,
    get_option_array = function(_, key, default) return option(key, default or {}); end,
    measure = function(_, name)
        return function() counts[name] = (counts[name] or 0) + 1; end;
    end,
    depends = function() end,
    add_timer = function(_, delay, fn) table.insert(timers, { delay = delay, fn = fn }); end,
    require = function(_, name)
        if name == 'util' then return util_stub; end
        if name == 'token/util' then return token_util_stub; end
        return {};
    end,
    provides = function(_, _kind, def)
        for name, handler in pairs(def.route) do routes[name] = handler; end
    end
};

-- ---------------------------------------------------------------------------
-- Load the module under test
-- ---------------------------------------------------------------------------

local ok, load_err = pcall(dofile, 'mod_voice_agent_component.lua');
if not ok then
    describe('mod_voice_agent_component', function()
        it('skipped — failed to load module', function()
            pending(tostring(load_err):match('([^\n]+)') or tostring(load_err));
        end)
    end)
    return;
end

for _, route in ipairs({ 'POST voice-agent/invite', 'POST voice-agent/dismiss', 'GET voice-agent/list',
                         'GET voice-agent/get', 'POST voice-agent/status', 'GET voice-agent/dial',
                         'GET voice-agent/events' }) do
    assert(routes[route], route .. ' route not registered');
end

-- ---------------------------------------------------------------------------
-- Test helpers
-- ---------------------------------------------------------------------------

local function fresh_room()
    return {
        jid = 'room1@conference.localhost';
        jitsiMetadata = {};
        _data = {};
        occupants = {};
        each_occupant = function(self)
            local i = 0;
            return function()
                i = i + 1;
                local occupant = self.occupants[i];
                if occupant then
                    return occupant.nick, occupant;
                end
            end;
        end;
        get_occupant_by_nick = function(self, nick)
            for _, occupant in ipairs(self.occupants) do
                if occupant.nick == nick then return occupant; end
            end
            return nil;
        end;
        -- The messages the room delivered. As in Prosody, the hooks see a message first, and one that returns a
        -- value keeps it from the room.
        broadcasts = {};
        broadcast_message = function(self, stanza)
            local hook = host_hooks['muc-broadcast-message'];
            if hook and hook({ room = self; stanza = stanza }) then
                return true;
            end
            table.insert(self.broadcasts, stanza);
            return true;
        end;
    };
end

-- An occupant whose presence carries the given jitsi_participant_* properties.
local function occupant(props)
    return {
        nick = 'room1@conference.localhost/p' .. tostring(math.random(1e6));
        get_presence = function()
            return { get_child_text = function(_, name) return props[name]; end };
        end;
    };
end

local function post(route, payload, opts)
    opts = opts or {};
    next_decoded = payload;
    local headers = { content_type = 'application/json' };
    if not opts.omitAuth then
        headers.authorization = opts.token or 'Bearer sometoken';
    end
    return routes[route]({ request = { headers = headers; body = 'x' } });
end

local DEFAULT_ENDPOINT = { url = 'wss://agents.example.com/s' };

-- Every invite needs an endpoint; tests that do not care get the default one.
local function invite(payload, opts)
    opts = opts or {};
    if payload.endpoint == nil and not opts.noEndpoint then
        payload.endpoint = DEFAULT_ENDPOINT;
    end
    return post('POST voice-agent/invite', payload, opts);
end
local function dismiss(payload, opts) return post('POST voice-agent/dismiss', payload, opts); end
local function status(payload, opts) return post('POST voice-agent/status', payload, opts); end

local function get(query, opts)
    opts = opts or {};
    return routes['GET voice-agent/get']({
        request = { headers = { authorization = opts.token or 'Bearer t' }; url = { query = query } } });
end

local function list(query, opts)
    opts = opts or {};
    return routes['GET voice-agent/list']({
        request = { headers = { authorization = opts.token or 'Bearer t' }; url = { query = query } } });
end

local function dial(query, opts)
    opts = opts or {};
    local headers = {};
    if not opts.omitAuth then
        headers.authorization = opts.token or 'Bearer t';
    end
    return routes['GET voice-agent/dial']({ request = { headers = headers; url = { query = query } } });
end

local function agent_ids(room)
    local ids = {};
    for id in pairs(room.jitsiMetadata.agents or {}) do table.insert(ids, id); end
    return ids;
end

-- Every recorded webhook payload of the given event type, in emission order.
local function webhook_payloads(event_name)
    local out = {};
    for _, t in ipairs(encoded) do
        if type(t) == 'table' and t.event == event_name then table.insert(out, t); end
    end
    return out;
end

local CALLBACK = 'https://app.example.com/agent-events';

-- A Prosody-shaped response object for the event stream: records every write and behaves like
-- net.http.server on done()/on_destroy().
local function sse_response()
    local response = { status_code = 200; headers = {}; finished = false; writes = {} };
    response.conn = { write = function(_, data) table.insert(response.writes, data); end };
    response.write_headers = function(self) self.headers_written = true; end;
    response.done = function(self)
        self.finished = true;
        if self.on_destroy then self:on_destroy(); self.on_destroy = nil; end
    end;
    -- A plain response, as a refused request gets.
    response.send = function(self, body)
        self.sent = body or '';
        self.finished = true;
    end;
    -- What net.http.server does when the client goes away.
    response.disconnect = function(self)
        self.finished = true;
        if self.on_destroy then self:on_destroy(); end
    end;
    return response;
end

-- Streams opened by the current test, disconnected before the next one so module state does not leak.
local open_streams = {};

-- Opens an event stream; returns the handler's result and the response it wrote to.
local function events(query, opts)
    opts = opts or {};
    local headers = {};
    if not opts.omitAuth then headers.authorization = opts.token or 'Bearer t'; end
    if opts.lastEventId then headers.last_event_id = opts.lastEventId; end
    local response = sse_response();
    table.insert(open_streams, response);
    local result = routes['GET voice-agent/events']({
        request = { headers = headers; url = { query = query } }; response = response });
    -- The route takes every request over; a refusal is sent on the response.
    if response.sent ~= nil then
        return { status_code = response.status_code; body = response.sent }, response;
    end
    return result, response;
end

-- The SSE events a stream received, in order, as { id, event }; keepalive comments as { comment = true }.
local function stream_events(response)
    local out = {};
    for _, w in ipairs(response.writes) do
        local text = w:match('^%x+\r\n(.*)\r\n$');
        if text and text:sub(1, 1) == ':' then
            table.insert(out, { comment = true });
        elseif text then
            table.insert(out, { id = text:match('id: ([^\n]+)'); event = text:match('event: ([^\n]+)') });
        end
    end
    return out;
end

-- The data line of the last snapshot frame a stream received (every table in it encodes as {} under the stub).
local function snapshot_data(response)
    local data;
    for _, w in ipairs(response.writes) do
        local text = w:match('^%x+\r\n(.*)\r\n$');
        if text and text:find('event: snapshot', 1, true) then
            data = text:match('data: ([^\n]*)');
        end
    end
    return data;
end

-- The agents the module encoded for snapshots (client fields plus `conference`), in order.
local function snapshot_agents()
    local out = {};
    for _, t in ipairs(encoded) do
        if type(t) == 'table' and t.agentId and t.conference and t.displayName and not t.event then
            table.insert(out, t);
        end
    end
    return out;
end

-- ---------------------------------------------------------------------------
-- Tests
-- ---------------------------------------------------------------------------

describe('mod_voice_agent_component', function()
    before_each(function()
        for _, response in ipairs(open_streams) do response:disconnect(); end
        open_streams = {};
        -- With every stream gone, a pending keepalive tick disarms itself, so the next test gets a fresh timer.
        for _, timer in ipairs(timers) do
            if timer.delay == 15 then pcall(timer.fn); end
        end
        token_valid = true;
        token_room, token_sub = '*', '*';
        token_tenant = nil;
        verify_room_ok = true;
        verify_room_calls = {};
        breakout_room = nil;
        gone_rooms = {};
        for _, entries in ipairs(caches) do
            for k in pairs(entries) do entries[k] = nil; end
        end
        mock_room = fresh_room();
        http_requests = {};
        metadata_events = 0;
        http_next_code = 200;
        timers = {};
        name_lookups = {};
        logs = {};
        counts = {};
        module_events = {};
        fire_event_error = false;
        key_cached = true;
        in_runner = false;
        decoded_texts = {};
        decodes = 0;
        next_message_id = 'server-id';
        clock = 1797951600.25;
        for i = #encoded, 1, -1 do encoded[i] = nil; end
        -- The module remembers rooms with agents by weak key: collect the previous test's room.
        collectgarbage('collect');
    end)

    describe('public room names (no MUC JIDs for customers)', function()
        it('resolves <tenant>/<room>, lower-cased, through the tenant', function()
            assert.are.equal(200, invite({ conference = 'Acme/Support-Room'; displayName = 'Bot' }).status_code);
            assert.are.same({ name = 'support-room', subdomain = 'acme' }, name_lookups[1]);
        end)

        it('resolves a bare <room> outside any tenant', function()
            assert.are.equal(200, invite({ conference = 'lobby'; displayName = 'Bot' }).status_code);
            assert.are.same({ name = 'lobby' }, name_lookups[1]);
        end)

        it('also takes a room JID, without a name lookup', function()
            assert.are.equal(200, invite({ conference = 'room1@conference.localhost'; displayName = 'Bot';
                agentId = 'support' }).status_code);
            assert.are.equal(200, dismiss({ conference = 'room1@conference.localhost'; agentId = 'agent-support' }).status_code);
            assert.are.equal(0, #name_lookups);
        end)

        it('takes conference and breakout room JIDs, not a lobby room\'s', function()
            assert.are.equal(200, invite({ conference = 'abc@breakout.localhost'; displayName = 'Bot';
                agentId = 'support' }).status_code);
            assert.are.equal(200, dial('conference=abc@breakout.localhost&agentId=agent-support').status_code);
            assert.are.equal(404, invite({ conference = 'room1@lobby.conference.localhost'; displayName = 'Bot' }).status_code);
            assert.are.equal(404, dial('conference=room1@lobby.conference.localhost&agentId=agent-support').status_code);
        end)

        it('spells names as the client stores them, from the plain or the encoded form', function()
            local cases = {
                { 'Sales Standup', 'sales%20standup' },
                { 'sales%20STANDUP', 'sales%20standup' },
                { 'Caf\195\169', 'caf%c3%a9' },
                { 'caf%C3%A9', 'caf%c3%a9' },
                { 'a+b', 'a%2bb' },
                { '100%', '100%25' },
                { '[t]room', '%5bt%5droom' },
            };
            for i, case in ipairs(cases) do
                invite({ conference = case[1]; displayName = 'Bot' });
                assert.are.equal(case[2], name_lookups[i].name, case[1]);
            end
        end)

        it('rejects names with more than one tenant segment or an empty one', function()
            for _, bad in ipairs({ 'a/b/c', '/room', 'tenant/' }) do
                assert.are.equal(404, invite({ conference = bad; displayName = 'Bot' }).status_code, bad);
            end
        end)

        it('masks internal addresses in a failure reason before it reaches the webhook', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed';
                reason = 'bridge allocation failed: Session no longer active (bridge=jvbbrewery@internal.auth.localhost/jvb-1)' },
                { token = 'Bearer jicofo-secret' });
            assert.are.equal('bridge allocation failed: Session no longer active <internal>',
                webhook_payloads('agent.failed')[1].reason);
        end)

        it('names the room <tenant>/<room> in webhooks and the dial response, never by JID', function()
            mock_room.jid = '[acme]support@conference.localhost';
            invite({ conference = 'acme/support'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            status({ conference = '[acme]support@conference.localhost'; agentId = 'agent-support'; state = 'active' },
                { token = 'Bearer jicofo-secret' });
            assert.are.equal('acme/support', webhook_payloads('agent.connected')[1].conference);
            dial('conference=[acme]support@conference.localhost&agentId=agent-support');
            assert.are.equal('acme/support', encoded[#encoded].conference);
        end)

        it('names a room outside any tenant by its bare name', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            assert.are.equal('room1', webhook_payloads('agent.ended')[1].conference);
        end)
    end)

    describe('authentication', function()
        it('returns 401 when the Authorization header is absent', function()
            local res = invite({ conference = 'r'; displayName = 'Bot' }, { omitAuth = true });
            assert.are.equal(401, res.status_code);
        end)

        it('returns 401 when the token does not verify', function()
            token_valid = false;
            local res = invite({ conference = 'r'; displayName = 'Bot' });
            assert.are.equal(401, res.status_code);
        end)
    end)

    describe('agentId namespacing (collision prevention)', function()
        it('generates an agent- prefixed id when none is provided', function()
            local res = invite({ conference = 'r'; displayName = 'Bot' });
            assert.are.equal(200, res.status_code);
            local ids = agent_ids(mock_room);
            assert.are.equal(1, #ids);
            assert.is_truthy(ids[1]:match('^agent%-'), 'generated id must be agent- prefixed: ' .. ids[1]);
        end)

        it('normalizes a bare (endpoint-id-shaped) agentId into the agent- namespace', function()
            -- '1a2b3c4d' is exactly the shape of a real participant endpoint id.
            invite({ conference = 'r'; displayName = 'Bot'; agentId = '1a2b3c4d' });
            assert.is_truthy(mock_room.jitsiMetadata.agents['agent-1a2b3c4d'],
                'a bare id must be namespaced so it cannot collide with a real endpoint id');
            assert.is_nil(mock_room.jitsiMetadata.agents['1a2b3c4d']);
        end)

        it('is idempotent when the agentId already carries the prefix', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'agent-support' });
            assert.is_truthy(mock_room.jitsiMetadata.agents['agent-support']);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-agent-support']);
        end)

        it('derives the source name from the namespaced id', function()
            local res = invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal('agent-support-a0', mock_room.jitsiMetadata.agents['agent-support'].sourceName);
            -- The 200 body echoes the same source name (encode is stubbed, so just assert success).
            assert.are.equal(200, res.status_code);
        end)
    end)

    describe('prototype-pollution key rejection', function()
        for _, bad in ipairs({ '__proto__', 'constructor', 'prototype' }) do
            it('rejects agentId "' .. bad .. '"', function()
                local res = invite({ conference = 'r'; displayName = 'Bot'; agentId = bad });
                assert.are.equal(400, res.status_code);
                assert.are.equal(0, #agent_ids(mock_room));
            end)
        end
    end)

    describe('agentId charset and length', function()
        it('rejects an agentId with disallowed characters', function()
            assert.are.equal(400, invite({ conference = 'r'; displayName = 'B'; agentId = 'a b/c' }).status_code);
        end)

        it('rejects an over-long agentId suffix', function()
            assert.are.equal(400,
                invite({ conference = 'r'; displayName = 'B'; agentId = string.rep('a', 49) }).status_code);
        end)
    end)

    describe('required fields and limits', function()
        it('returns 400 when displayName is missing', function()
            assert.are.equal(400, invite({ conference = 'r' }).status_code);
        end)

        it('returns 404 when the room does not exist', function()
            assert.are.equal(404, invite({ conference = 'missing'; displayName = 'B' }).status_code);
        end)

        it('returns 400 for a JSON body that is not an object', function()
            for _, body in ipairs({ 7, true, 'text' }) do
                assert.are.equal(400, post('POST voice-agent/invite', body).status_code, tostring(body));
                assert.are.equal(400, post('POST voice-agent/dismiss', body).status_code, tostring(body));
            end
        end)

        it('enforces the per-room agent cap', function()
            for i = 1, 5 do
                assert.are.equal(200, invite({ conference = 'r'; displayName = 'B'; agentId = 'a' .. i }).status_code);
            end
            assert.are.equal(409, invite({ conference = 'r'; displayName = 'B'; agentId = 'a6' }).status_code);
        end)
    end)

    describe('customParameters validation', function()
        it('rejects a non-string map value', function()
            assert.are.equal(400,
                invite({ conference = 'r'; displayName = 'B'; customParameters = { k = 5 } }).status_code);
        end)

        it('rejects too many entries', function()
            local big = {};
            for i = 1, 17 do big['k' .. i] = 'v'; end
            assert.are.equal(400,
                invite({ conference = 'r'; displayName = 'B'; customParameters = big }).status_code);
        end)

        it('rejects a value with control characters', function()
            assert.are.equal(400,
                invite({ conference = 'r'; displayName = 'B';
                    customParameters = { X = 'a\r\nX-Injected: 1' } }).status_code);
        end)

        it('rejects an over-long key', function()
            assert.are.equal(400,
                invite({ conference = 'r'; displayName = 'B';
                    customParameters = { [string.rep('k', 129)] = 'v' } }).status_code);
        end)
    end)

    describe('endpoint', function()
        it('is required', function()
            assert.are.equal(400,
                invite({ conference = 'r'; displayName = 'B' }, { noEndpoint = true }).status_code);
        end)

        it('rejects a non-wss endpoint.url', function()
            assert.are.equal(400, invite({
                conference = 'r'; displayName = 'B'; endpoint = { url = 'http://evil/s' }
            }).status_code);
        end)

        it('rejects an endpoint.authorization with control characters', function()
            assert.are.equal(400, invite({ conference = 'r'; displayName = 'B';
                endpoint = { url = 'wss://agents.example.com/s'; authorization = 'Bearer k\r\nX: 1' } }).status_code);
        end)

        it('rejects an endpoint.url with userinfo', function()
            for _, url in ipairs({ 'wss://user@agents.example.com/s', 'wss://user:pass@agents.example.com/s',
                                   'wss:///user:pass@agents.example.com/s', 'wss:////user@agents.example.com/s',
                                   'wss://\\user@agents.example.com/s' }) do
                assert.are.equal(400,
                    invite({ conference = 'r'; displayName = 'B'; endpoint = { url = url } }).status_code, url);
                assert.are.equal('endpoint.url must not contain credentials', encoded[#encoded].error);
            end
            assert.are.equal(0, #agent_ids(mock_room));
        end)

        it('accepts an endpoint.url without userinfo, an @ past the first slash included', function()
            for i, url in ipairs({ 'wss://agents.example.com', 'wss://agents.example.com:8443/s?room=r',
                                   'wss://agents.example.com/s/@me?as=bot@example.com',
                                   'wss://agents.example.com?as=bot@example.com' }) do
                assert.are.equal(200, invite({ conference = 'r'; displayName = 'B'; agentId = 'a' .. i;
                    endpoint = { url = url } }).status_code, url);
                assert.are.equal(url, mock_room._data.voice_agents['agent-a' .. i].endpoint.url);
            end
        end)

        it('keeps the endpoint and its secret out of the client-facing entry', function()
            invite({
                conference = 'r';
                displayName = 'Bot';
                agentId = 'support';
                endpoint = { url = 'wss://agents.example.com/s'; authorization = 'Bearer k' }
            });
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support'].endpoint);
            local stored = mock_room._data.voice_agents['agent-support'].endpoint;
            assert.are.equal('wss://agents.example.com/s', stored.url);
            assert.are.equal('Bearer k', stored.authorization);
        end)
    end)

    describe('end-to-end encryption', function()
        it('rejects an invite while anyone has end-to-end encryption on', function()
            mock_room.occupants = { occupant({}), occupant({ ['jitsi_participant_e2ee.enabled'] = 'true' }) };
            local res = invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal(409, res.status_code);
            assert.are.equal('End-to-end encryption is on in this meeting', encoded[#encoded].error);
            assert.are.equal(0, #agent_ids(mock_room));
        end)

        it('accepts the invite once encryption is off again', function()
            mock_room.occupants = { occupant({ ['jitsi_participant_e2ee.enabled'] = 'false' }) };
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' }).status_code);
        end)

        it('still answers an identical re-invite of a present agent with 200', function()
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' }).status_code);
            mock_room.occupants = { occupant({ ['jitsi_participant_e2ee.enabled'] = 'true' }) };
            local res = invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal(200, res.status_code);
        end)

        it('reports a different re-invite as a conflict, not as encryption', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            mock_room.occupants = { occupant({ ['jitsi_participant_e2ee.enabled'] = 'true' }) };
            local res = invite({ conference = 'r'; displayName = 'Other'; agentId = 'support' });
            assert.are.equal(409, res.status_code);
            assert.are.equal('agentId already exists with different parameters', encoded[#encoded].error);
        end)

        it('refuses to replace a failed agent, and keeps its record', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed'; reason = 'no bridge' });
            mock_room.occupants = { occupant({ ['jitsi_participant_e2ee.enabled'] = 'true' }) };
            local res = invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal(409, res.status_code);
            assert.are.equal('End-to-end encryption is on in this meeting', encoded[#encoded].error);
            assert.are.equal('failed', mock_room.jitsiMetadata.agents['agent-support'].state);
        end)
    end)

    describe('mediaFormat', function()
        local function dial_body()
            assert.are.equal(200, dial('conference=r&agentId=agent-support').status_code);
            return encoded[#encoded];
        end

        it('defaults to PCM16 in the dial response', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal('audio/l16', dial_body().mediaFormat.encoding);
        end)

        it('carries Opus to the dial response and keeps it out of the client-facing entry', function()
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                mediaFormat = { encoding = 'audio/opus' } }).status_code);
            assert.are.equal('audio/opus', dial_body().mediaFormat.encoding);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support'].mediaFormat);
        end)

        it('rejects an unknown encoding, a non-object and unsupported fields', function()
            for _, bad in ipairs({ { encoding = 'audio/pcmu' }, 'audio/opus', {},
                    { encoding = 'audio/l16'; sampleRate = 16000 } }) do
                assert.are.equal(400, invite({ conference = 'r'; displayName = 'Bot'; mediaFormat = bad }).status_code);
            end
            assert.are.equal(0, #agent_ids(mock_room));
        end)

        it('is part of the idempotency check, the default matching an explicit audio/l16', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                mediaFormat = { encoding = 'audio/l16' } }).status_code);
            -- A record from before mediaFormat existed counts as the default.
            mock_room._data.voice_agents['agent-support'].mediaFormat = nil;
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' }).status_code);
            assert.are.equal(409, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                mediaFormat = { encoding = 'audio/opus' } }).status_code);
        end)
    end)

    describe('fanIn', function()
        local function dial_body()
            assert.are.equal(200, dial('conference=r&agentId=agent-support').status_code);
            return encoded[#encoded];
        end

        it('defaults to mix in the dial response', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal('mix', dial_body().fanIn);
        end)

        it('defaults to per-source for an Opus agent, which cannot be mixed', function()
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                mediaFormat = { encoding = 'audio/opus' } }).status_code);
            assert.are.equal('per-source', dial_body().fanIn);
        end)

        it('keeps the mix options of an invite that leaves the fan-in to the default', function()
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                mix = { bufferMs = 80 } }).status_code);
            assert.are.same({ bufferMs = 80 }, dial_body().mix);
        end)

        it('carries dominant to the dial response and keeps it out of the client-facing entry', function()
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                fanIn = 'dominant' }).status_code);
            assert.are.equal('dominant', dial_body().fanIn);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support'].fanIn);
        end)

        it('rejects an unknown policy and a non-string', function()
            for _, bad in ipairs({ 'loudest', 'Dominant', 'Mix', 42, { 'dominant' } }) do
                assert.are.equal(400, invite({ conference = 'r'; displayName = 'Bot'; fanIn = bad }).status_code);
            end
            assert.are.equal(0, #agent_ids(mock_room));
        end)

        it('is part of the idempotency check, the default matching an explicit mix', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                fanIn = 'mix' }).status_code);
            assert.are.equal(409, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                fanIn = 'per-source' }).status_code);
            -- A record from before fanIn existed was per-source, whatever the default is now.
            mock_room._data.voice_agents['agent-support'].fanIn = nil;
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                fanIn = 'per-source' }).status_code);
            assert.are.equal(409, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' }).status_code);
        end)

        it('dials a record from before fanIn existed as per-source, not as the relay would default it', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            mock_room._data.voice_agents['agent-support'].fanIn = nil;
            assert.are.equal('per-source', dial_body().fanIn);
        end)
    end)

    describe('the mix fan-in and its options', function()
        local function dial_body()
            assert.are.equal(200, dial('conference=r&agentId=agent-support').status_code);
            return encoded[#encoded];
        end
        local function invite_mix(extra)
            local payload = { conference = 'r'; displayName = 'Bot'; agentId = 'support'; fanIn = 'mix' };
            for key, value in pairs(extra or {}) do
                payload[key] = value;
            end
            return invite(payload);
        end

        it('carries mix to the dial response, with no options when none are given', function()
            assert.are.equal(200, invite_mix().status_code);
            assert.are.equal('mix', dial_body().fanIn);
            assert.is_nil(dial_body().mix);
        end)

        it('carries the options to the dial response as given, and keeps them out of the client-facing entry', function()
            assert.are.equal(200, invite_mix({ mix = { bufferMs = 80; continuous = true; gain = 'sqrt';
                limiterKneeDb = -4.5 } }).status_code);
            assert.are.same({ bufferMs = 80; continuous = true; gain = 'sqrt'; limiterKneeDb = -4.5 }, dial_body().mix);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support'].mix);
        end)

        it('does not judge the names or the values: the media relay does, when it dials', function()
            assert.are.equal(200, invite_mix({ mix = { bufferMs = 100000; someLaterOption = 'x' } }).status_code);
            assert.are.same({ bufferMs = 100000; someLaterOption = 'x' }, dial_body().mix);
        end)

        it('treats an empty object as no options', function()
            assert.are.equal(200, invite_mix({ mix = {} }).status_code);
            assert.is_nil(dial_body().mix);
        end)

        it('rejects anything but a flat object of numbers, booleans and short strings', function()
            local too_many = {};
            for i = 1, 17 do
                too_many['option' .. i] = i;
            end
            -- cjson gives a JSON null as a userdata, not as nil.
            local json_null = io.stdout;
            for i, bad in ipairs({ 'fast', 42, { 1, 2 }, { bufferMs = { 80 } }, { bufferMs = { ms = 80 } },
                    { [string.rep('k', 65)] = 1 }, { gain = string.rep('v', 65) }, { gain = 'a\nb' },
                    { ['buffer-ms'] = 80 }, { buffer_ms = 80 }, { ['1st'] = 80 }, { ['8'] = 80 },
                    { ['__proto__'] = 1 }, { [''] = 1 }, { bufferMs = 0 / 0 }, { bufferMs = math.huge },
                    { bufferMs = -math.huge }, json_null, { bufferMs = json_null }, too_many }) do
                assert.are.equal(400, invite_mix({ mix = bad }).status_code, 'bad input ' .. i);
            end
            assert.are.equal(0, #agent_ids(mock_room));
        end)

        it('says which rule a name broke', function()
            invite_mix({ mix = { [string.rep('k', 65)] = 1 } });
            assert.is_truthy(encoded[#encoded].error:find('too long', 1, true));
            invite_mix({ mix = { buffer_ms = 1 } });
            assert.is_truthy(encoded[#encoded].error:find('letters and digits', 1, true));
        end)

        it('takes what is exactly at the limits: 16 options, a 64 character name and a 64 character value', function()
            local full = { [string.rep('k', 64)] = string.rep('v', 64) };
            for i = 1, 15 do
                full['option' .. i] = i;
            end
            assert.are.equal(200, invite_mix({ mix = full }).status_code);
            assert.are.same(full, dial_body().mix);
        end)

        it('rejects mix with Opus on the agent leg: a mix is decoded audio', function()
            assert.are.equal(400, invite_mix({ mediaFormat = { encoding = 'audio/opus' } }).status_code);
            assert.are.equal(200, invite_mix({ mediaFormat = { encoding = 'audio/l16' } }).status_code);
        end)

        it('checks the options of another fan-in but does not keep them', function()
            assert.are.equal(400, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                fanIn = 'dominant'; mix = 'fast' }).status_code);
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                fanIn = 'dominant'; mix = { bufferMs = 80 } }).status_code);
            assert.is_nil(dial_body().mix);
            assert.is_nil(mock_room._data.voice_agents['agent-support'].mix);
        end)

        it('takes Opus with another fan-in also when mix options are sent', function()
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                mediaFormat = { encoding = 'audio/opus' }; mix = { bufferMs = 80 } }).status_code);
            assert.is_nil(mock_room._data.voice_agents['agent-support'].mix);
        end)

        it('leaves the options of another fan-in out of the idempotency check: a retry is still the same invite', function()
            local base = { conference = 'r'; displayName = 'Bot'; agentId = 'support'; fanIn = 'dominant' };
            assert.are.equal(200, invite(base).status_code);
            base.mix = { bufferMs = 80 };
            assert.are.equal(200, invite(base).status_code);
            base.mix = { bufferMs = 60 };
            assert.are.equal(200, invite(base).status_code);
        end)

        it('is part of the idempotency check', function()
            assert.are.equal(200, invite_mix({ mix = { bufferMs = 80; continuous = true } }).status_code);
            assert.are.equal(200, invite_mix({ mix = { bufferMs = 80; continuous = true } }).status_code);
            assert.are.equal(409, invite_mix({ mix = { bufferMs = 60; continuous = true } }).status_code);
            assert.are.equal(409, invite_mix({ mix = { bufferMs = 80 } }).status_code);
            assert.are.equal(409, invite_mix().status_code);
        end)

        it('conflicts when options are added to an agent invited without any', function()
            assert.are.equal(200, invite_mix().status_code);
            assert.are.equal(200, invite_mix({ mix = {} }).status_code);
            assert.are.equal(409, invite_mix({ mix = { bufferMs = 80 } }).status_code);
            assert.is_nil(dial_body().mix);
        end)

        it('tells an option that is false from one that is absent', function()
            assert.are.equal(200, invite_mix({ mix = { continuous = false } }).status_code);
            assert.are.equal(409, invite_mix().status_code);
            assert.are.equal(409, invite_mix({ mix = { continuous = true } }).status_code);
            assert.are.equal(200, invite_mix({ mix = { continuous = false } }).status_code);
        end)
    end)

    describe('dial (internal, fetched by the media relay)', function()
        local function invite_support()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                endpoint = { url = 'wss://agents.example.com/s'; authorization = 'Bearer k' };
                customParameters = { campaign = '42' } });
        end

        it('returns the endpoint and custom parameters for the dial secret bearer', function()
            invite_support();
            local res = dial('conference=r&agentId=agent-support', { token = 'Bearer relay-secret' });
            assert.are.equal(200, res.status_code);
            local body = encoded[#encoded];
            assert.are.equal('agent-support', body.agentId);
            assert.are.equal('wss://agents.example.com/s', body.endpoint.url);
            assert.are.equal('Bearer k', body.endpoint.authorization);
            assert.are.equal('42', body.customParameters.campaign);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support'].customParameters);
        end)

        it('accepts an ASAP token too', function()
            invite_support();
            assert.are.equal(200, dial('conference=r&agentId=agent-support').status_code);
        end)

        it('refuses jicofo\'s status secret once a dial secret is configured, while status takes either', function()
            invite_support();
            token_valid = false;
            assert.are.equal(401, dial('conference=r&agentId=agent-support', { token = 'Bearer jicofo-secret' }).status_code);
            assert.are.equal(200, status({ conference = 'r'; agentId = 'agent-support'; state = 'connecting' },
                { token = 'Bearer relay-secret' }).status_code);
            assert.are.equal(200, status({ conference = 'r'; agentId = 'agent-support'; state = 'active' },
                { token = 'Bearer jicofo-secret' }).status_code);
        end)

        it('rejects a missing or invalid token', function()
            invite_support();
            assert.are.equal(401, dial('conference=r&agentId=agent-support', { omitAuth = true }).status_code);
            token_valid = false;
            assert.are.equal(401, dial('conference=r&agentId=agent-support', { token = 'Bearer wrong' }).status_code);
        end)

        it('returns 404 for an unknown agent and for a missing room', function()
            assert.are.equal(404, dial('conference=r&agentId=agent-nope').status_code);
            assert.are.equal(404, dial('conference=missing&agentId=agent-support').status_code);
        end)
    end)

    describe('idempotent invite', function()
        it('returns the existing agent for an identical re-invite without duplicating it', function()
            local first = invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                customParameters = { a = '1' } });
            local second = invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                customParameters = { a = '1' } });
            assert.are.equal(200, first.status_code);
            assert.are.equal(200, second.status_code);
            assert.are.equal(1, #agent_ids(mock_room));
        end)

        it('conflicts (409) when the same agentId is re-invited with different parameters', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal(409, invite({ conference = 'r'; displayName = 'Other'; agentId = 'support' }).status_code);
            assert.are.equal(409, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                customParameters = { a = '2' } }).status_code);
            assert.are.equal('Bot', mock_room.jitsiMetadata.agents['agent-support'].displayName);
        end)
    end)

    describe('state lifecycle', function()
        it('starts an invited agent in the provisioning state', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal('provisioning', mock_room.jitsiMetadata.agents['agent-support'].state);
        end)

        it('advances to connecting without a webhook', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            assert.are.equal(200, status({ conference = 'r'; agentId = 'agent-support'; state = 'connecting' }).status_code);
            assert.are.equal('connecting', mock_room.jitsiMetadata.agents['agent-support'].state);
            assert.are.equal(0, #http_requests);
        end)

        it('advances to active and fires agent.connected', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            assert.are.equal('active', mock_room.jitsiMetadata.agents['agent-support'].state);
            local connected = webhook_payloads('agent.connected');
            assert.are.equal(1, #connected);
            assert.are.equal('agent-support', connected[1].agentId);
            assert.are.equal('active', connected[1].state);
        end)

        it('marks failed with a reason and fires agent.failed', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed'; reason = 'dial refused' });
            assert.are.equal('failed', mock_room.jitsiMetadata.agents['agent-support'].state);
            local failed = webhook_payloads('agent.failed');
            assert.are.equal(1, #failed);
            assert.are.equal('dial refused', failed[1].reason);
            assert.is_nil(failed[1].code);
        end)

        it('passes the code of a failure on in agent.failed', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed';
                reason = 'endpoint refused: HTTP 401'; code = 'endpoint_unavailable' });
            local failed = webhook_payloads('agent.failed');
            assert.are.equal(1, #failed);
            assert.are.equal('endpoint_unavailable', failed[1].code);
            assert.are.equal('endpoint refused: HTTP 401', failed[1].reason);
        end)

        it('keeps a code of 64 characters', function()
            local longest = ('x'):rep(64);
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed'; reason = 'x'; code = longest });
            assert.are.equal(longest, webhook_payloads('agent.failed')[1].code);
        end)

        it('drops a code that is not a short lower-case token', function()
            local bad = { 'Endpoint_Unavailable', 'endpoint unavailable', '_endpoint', '9lives', '', 'a@b',
                ('x'):rep(65), 42, true, { 'endpoint_unavailable' } };
            for i, code in ipairs(bad) do
                local id = 'bad' .. i;
                invite({ conference = 'r'; displayName = 'Bot'; agentId = id; callbackUrl = CALLBACK });
                assert.are.equal(200, status({ conference = 'r'; agentId = 'agent-' .. id; state = 'failed';
                    reason = 'dial refused'; code = code }).status_code);
                -- A failed agent counts toward the room cap until it has ended.
                status({ conference = 'r'; agentId = 'agent-' .. id; state = 'ended' });
            end
            local failed = webhook_payloads('agent.failed');
            assert.are.equal(#bad, #failed);
            for _, payload in ipairs(failed) do
                assert.is_nil(payload.code);
                assert.are.equal('dial refused', payload.reason);
            end
        end)

        it('reads a code only from a failed report', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active'; code = 'endpoint_unavailable' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'ended'; code = 'endpoint_unavailable' });
            assert.is_nil(webhook_payloads('agent.connected')[1].code);
            assert.is_nil(webhook_payloads('agent.ended')[1].code);
        end)

        it('tears the agent down on ended and fires agent.ended', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            assert.are.equal(200, status({ conference = 'r'; agentId = 'agent-support'; state = 'ended' }).status_code);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support']);
            assert.is_nil(mock_room._data.voice_agents['agent-support']);
            assert.are.equal(1, #webhook_payloads('agent.ended'));
        end)

        it('rejects an unknown state', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal(400, status({ conference = 'r'; agentId = 'agent-support'; state = 'dancing' }).status_code);
        end)

        it('returns 404 for an unknown agent', function()
            assert.are.equal(404, status({ conference = 'r'; agentId = 'agent-nope'; state = 'active' }).status_code);
        end)
    end)

    describe('get', function()
        it('returns the client-facing agent', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local res = get('conference=r&agentId=agent-support');
            assert.are.equal(200, res.status_code);
            local body = encoded[#encoded];
            assert.are.equal('agent-support', body.agentId);
            assert.are.equal('agent-support-a0', body.sourceName);
            assert.are.equal('provisioning', body.state);
        end)

        it('returns 404 for an unknown agent and for a missing room', function()
            assert.are.equal(404, get('conference=r&agentId=agent-nope').status_code);
            assert.are.equal(404, get('conference=missing&agentId=agent-support').status_code);
        end)
    end)

    describe('callbackUrl and webhooks', function()
        it('rejects a non-https callbackUrl', function()
            assert.are.equal(400,
                invite({ conference = 'r'; displayName = 'B'; callbackUrl = 'http://app.example.com/hook' }).status_code);
        end)

        it('stores callbackUrl jicofo-only, never in the client-facing entry', function()
            invite({ conference = 'r'; displayName = 'B'; agentId = 'support'; callbackUrl = CALLBACK });
            assert.are.equal(CALLBACK, mock_room._data.voice_agents['agent-support'].callbackUrl);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support'].callbackUrl);
        end)

        it('sends no webhook when the agent has no callbackUrl', function()
            invite({ conference = 'r'; displayName = 'B'; agentId = 'support' });
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            assert.are.equal(0, #http_requests);
        end)

        it('POSTs a signed agent.ended webhook on dismiss', function()
            invite({ conference = 'r'; displayName = 'B'; agentId = 'support'; callbackUrl = CALLBACK });
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            assert.are.equal(1, #http_requests);
            local req = http_requests[1];
            assert.are.equal(CALLBACK, req.url);
            assert.are.equal('POST', req.ex.method);
            assert.are.equal('application/json', req.ex.headers['Content-Type']);
            assert.are.equal('sha256=h:{}', req.ex.headers['X-Agent-Signature']);
            local ended = webhook_payloads('agent.ended');
            assert.are.equal(1, #ended);
            assert.are.equal('agent-support', ended[1].agentId);
            assert.are.equal('ended', ended[1].state);
            assert.are.equal('dismissed', ended[1].reason);
            assert.is_truthy(ended[1].timestamp);
        end)

        it('retries a failed delivery with backoff', function()
            http_next_code = 500;
            invite({ conference = 'r'; displayName = 'B'; agentId = 'support'; callbackUrl = CALLBACK });
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            assert.are.equal(1, #http_requests);
            assert.are.equal(1, #timers, 'first failure must schedule a retry');
            timers[1].fn();
            assert.are.equal(2, #http_requests);
            assert.is_true(timers[2].delay > timers[1].delay, 'backoff must grow');
        end)

        it('fires agent.ended for every agent when the room is destroyed', function()
            invite({ conference = 'r'; displayName = 'B'; agentId = 'one'; callbackUrl = CALLBACK });
            invite({ conference = 'r'; displayName = 'B'; agentId = 'two'; callbackUrl = CALLBACK });
            host_hooks['muc-room-destroyed']({ room = mock_room });
            local ended = webhook_payloads('agent.ended');
            assert.are.equal(2, #ended);
            assert.are.equal('room-destroyed', ended[1].reason);
        end)

        it('sends agent.ended once per agent even when the destroy hook runs twice', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            host_hooks['muc-room-destroyed']({ room = mock_room });
            host_hooks['muc-room-destroyed']({ room = mock_room });
            assert.are.equal(1, #webhook_payloads('agent.ended'));
        end)

        it('hooks the room destroy ahead of the modules that report it at priority 1', function()
            assert.is_true(host_hook_priorities['conference.localhost']['muc-room-destroyed'] > 1);
            assert.is_true(host_hook_priorities['breakout.localhost']['muc-room-destroyed'] > 1);
        end)
    end)

    describe('voice-agent-lifecycle module event', function()
        local function lifecycle_events()
            local out = {};
            for _, e in ipairs(module_events) do
                if e.name == 'voice-agent-lifecycle' then table.insert(out, e.event); end
            end
            return out;
        end

        it('fires for connected and ended with the webhook payload, without a callbackUrl', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            local events = lifecycle_events();
            assert.are.equal(2, #events);
            assert.are.equal(mock_room, events[1].room);
            assert.are.equal('agent-support', events[1].agent_id);
            assert.are.equal('agent.connected', events[1].payload.event);
            assert.are.equal('active', events[1].payload.state);
            assert.are.equal('agent-support-a0', events[1].payload.sourceName);
            assert.is_truthy(events[1].payload.timestamp);
            assert.are.equal('agent.ended', events[2].payload.event);
            assert.are.equal('dismissed', events[2].payload.reason);
            assert.are.equal(0, #http_requests, 'no callbackUrl, no webhook');
        end)

        it('fires one terminal event: a failed agent gets no ended event on dismiss', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed'; reason = 'no bridge available' });
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            local events = lifecycle_events();
            assert.are.equal(1, #events);
            assert.are.equal('agent.failed', events[1].payload.event);
            assert.are.equal('no bridge available', events[1].payload.reason);
            assert.is_nil(events[1].payload.code);
        end)

        it('carries the code of a failure', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed';
                reason = 'endpoint refused: HTTP 401'; code = 'endpoint_unavailable' });
            local events = lifecycle_events();
            assert.are.equal(1, #events);
            assert.are.equal('endpoint_unavailable', events[1].payload.code);
        end)

        it('fires on room destroy with the same payload as the webhook', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            host_hooks['muc-room-destroyed']({ room = mock_room });
            local events = lifecycle_events();
            assert.are.equal(1, #events);
            assert.are.equal('room-destroyed', events[1].payload.reason);
            assert.are.equal(events[1].payload, webhook_payloads('agent.ended')[1]);
        end)

        it('survives a failing hook: the transition and the webhook still happen', function()
            fire_event_error = true;
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            local res = status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            assert.are.equal(200, res.status_code);
            assert.are.equal('active', mock_room.jitsiMetadata.agents['agent-support'].state);
            assert.are.equal(1, #http_requests);
            local warned = false;
            for _, entry in ipairs(logs) do
                if entry.level == 'warn' and entry.text:find('voice-agent-lifecycle', 1, true) then warned = true; end
            end
            assert.is_true(warned, 'a failing hook must be logged');
        end)
    end)

    describe('event stream (GET /voice-agent/events)', function()
        it('verifies the token in an async runner, so a key that is not cached yet does not fail the stream', function()
            key_cached = false;
            local result, response = events('conference=r');
            assert.is_true(result);
            assert.are.equal('text/event-stream', response.headers.content_type);
            assert.are.equal('snapshot', stream_events(response)[1].event);
        end)

        it('requires authorization', function()
            local result, response = events('conference=r', { omitAuth = true });
            assert.are.equal(401, result.status_code);
            assert.are.equal(0, #response.writes);
        end)

        it('opens a chunked text/event-stream and starts with a snapshot of the agents in scope', function()
            invite({ conference = 'r'; displayName = 'A'; agentId = 'one' });
            invite({ conference = 'r'; displayName = 'B'; agentId = 'two' });
            status({ conference = 'r'; agentId = 'agent-two'; state = 'active' });
            local result, response = events('conference=r');
            assert.is_true(result);
            assert.is_true(response.headers_written);
            assert.are.equal('text/event-stream', response.headers.content_type);
            assert.are.equal('chunked', response.headers.transfer_encoding);
            assert.are.equal('no', response.headers.x_accel_buffering);
            local received = stream_events(response);
            assert.are.equal(1, #received);
            assert.are.equal('snapshot', received[1].event);
            assert.are.equal('{"conference":"room1","agents":[{},{}]}', snapshot_data(response));
            local agents = snapshot_agents();
            assert.are.equal(2, #agents);
            assert.are.equal('agent-one', agents[1].agentId);
            assert.are.equal('provisioning', agents[1].state);
            assert.are.equal('agent-two', agents[2].agentId);
            assert.are.equal('active', agents[2].state);
            assert.are.equal('room1', agents[2].conference);
            assert.is_nil(agents[2].endpoint, 'a snapshot carries client fields only');
        end)

        it('writes each lifecycle event to the stream, with an opaque id', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local _, response = events('conference=r');
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            local received = stream_events(response);
            assert.are.equal(3, #received);
            assert.are.equal('agent.connected', received[2].event);
            assert.are.equal('agent.ended', received[3].event);
            assert.is_truthy(received[2].id:match('^%x+%-%d+$'));
            assert.are_not.equal(received[2].id, received[3].id);
        end)

        it('a stream for a room that does not exist yet gets an empty snapshot and no other room\'s events', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local result, response = events('conference=missing');
            assert.is_true(result);
            assert.are.equal('{"conference":"missing","agents":[]}', snapshot_data(response), 'an empty snapshot is still an array');
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            assert.are.equal(1, #stream_events(response), 'room1 events stay out of a stream for another room');
        end)

        it('a stream without a conference covers every room', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local _, response = events(nil);
            assert.are.equal('{"agents":[{}]}', snapshot_data(response));
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            assert.are.equal('agent.connected', stream_events(response)[2].event);
        end)

        it('rejects a JID outside the conference hosts', function()
            assert.are.equal(404, events('conference=x@other.localhost').status_code);
        end)

        it('replays the events missed since a known Last-Event-ID instead of a snapshot', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local _, first = events('conference=r');
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            local connected_id = stream_events(first)[2].id;
            first:disconnect();
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            local _, second = events('conference=r', { lastEventId = connected_id });
            local received = stream_events(second);
            assert.are.equal(1, #received);
            assert.are.equal('agent.ended', received[1].event);
        end)

        it('sends a snapshot when the Last-Event-ID is from another epoch', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local _, response = events('conference=r', { lastEventId = 'deadbeef-7' });
            assert.are.equal('snapshot', stream_events(response)[1].event);
        end)

        it('forgets a stream whose client went away', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local _, response = events('conference=r');
            response:disconnect();
            local before = #response.writes;
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            assert.are.equal(before, #response.writes);
        end)

        it('drops a room from the snapshot once its last agent is gone', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            local _, response = events('conference=r');
            assert.are.equal('{"conference":"room1","agents":[]}', snapshot_data(response));
        end)

        it('drops a destroyed room from the snapshot', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            host_hooks['muc-room-destroyed']({ room = mock_room });
            local _, response = events(nil);
            assert.are.equal('{"agents":[]}', snapshot_data(response));
        end)

        it('keeps the stream alive with a comment on each timer tick', function()
            local _, response = events('conference=r');
            assert.are.equal(15, timers[#timers].delay);
            local again = timers[#timers].fn();
            assert.are.equal(15, again, 'the keepalive re-arms itself while streams are open');
            local received = stream_events(response);
            assert.is_true(received[#received].comment);
        end)

        it('keeps a stream alive that outlives a reload of the module', function()
            local _, response = events('conference=r');
            -- What Prosody does on a reload: the instance is unloaded and its timers cancelled, then it loads again.
            module.unload();
            timers = {};
            assert(pcall(dofile, 'mod_voice_agent_component.lua'));
            assert.are.equal(15, timers[#timers].delay);
            timers[#timers].fn();
            local received = stream_events(response);
            assert.is_true(received[#received].comment);
        end)

        it('arms no keepalive at load while no stream is open', function()
            assert(pcall(dofile, 'mod_voice_agent_component.lua'));
            assert.are.equal(0, #timers);
        end)
    end)

    describe('status route auth (jicofo shared secret)', function()
        it('accepts the configured shared secret without an ASAP token', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            token_valid = false;
            local res = status({ conference = 'r'; agentId = 'agent-support'; state = 'active' },
                { token = 'Bearer jicofo-secret' });
            assert.are.equal(200, res.status_code);
            assert.are.equal('active', mock_room.jitsiMetadata.agents['agent-support'].state);
        end)

        it('rejects a wrong shared secret', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            token_valid = false;
            assert.are.equal(401, status({ conference = 'r'; agentId = 'agent-support'; state = 'active' },
                { token = 'Bearer nope' }).status_code);
        end)

        it('never lets the shared secret provision agents', function()
            token_valid = false;
            assert.are.equal(401, invite({ conference = 'r'; displayName = 'Bot' },
                { token = 'Bearer jicofo-secret' }).status_code);
        end)
    end)

    describe('status lifecycle is forward-only', function()
        before_each(function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                callbackUrl = 'https://app.example.com/hook' });
        end)

        it('ignores a stale connecting after active and a duplicate active, sending one webhook', function()
            status({ conference = 'r'; agentId = 'agent-support'; state = 'connecting' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            assert.are.equal(200, status({ conference = 'r'; agentId = 'agent-support'; state = 'connecting' }).status_code);
            assert.are.equal(200, status({ conference = 'r'; agentId = 'agent-support'; state = 'active' }).status_code);
            assert.are.equal('active', mock_room.jitsiMetadata.agents['agent-support'].state);
            assert.are.equal(1, #webhook_payloads('agent.connected'));
        end)

        it('still accepts failed after active', function()
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed'; reason = 'media leg lost' });
            assert.are.equal('failed', mock_room.jitsiMetadata.agents['agent-support'].state);
            assert.are.equal(1, #webhook_payloads('agent.failed'));
        end)

        it('removes a failed agent on ended, with agent.failed as its only terminal webhook', function()
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed'; reason = 'dial refused' });
            assert.are.equal(200, status({ conference = 'r'; agentId = 'agent-support'; state = 'ended' }).status_code);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support']);
            assert.is_nil(mock_room._data.voice_agents['agent-support']);
            assert.are.equal(1, #webhook_payloads('agent.failed'));
            assert.are.equal(0, #webhook_payloads('agent.ended'));
        end)

        it('lets a failed agent stop counting toward the room cap once ended', function()
            for i = 1, 4 do
                invite({ conference = 'r'; displayName = 'Bot'; agentId = 'extra' .. i });
                status({ conference = 'r'; agentId = 'agent-extra' .. i; state = 'failed'; reason = 'x' });
                status({ conference = 'r'; agentId = 'agent-extra' .. i; state = 'ended' });
            end
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'fits' }).status_code);
        end)

        it('answers a repeated ended with 404, sending agent.ended once', function()
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            assert.are.equal(200, status({ conference = 'r'; agentId = 'agent-support'; state = 'ended' }).status_code);
            assert.are.equal(404, status({ conference = 'r'; agentId = 'agent-support'; state = 'ended' }).status_code);
            assert.are.equal(1, #webhook_payloads('agent.ended'));
        end)

        it('sends no agent.ended for a failed agent when the room is destroyed', function()
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed'; reason = 'dial refused' });
            host_hooks['muc-room-destroyed']({ room = mock_room });
            assert.are.equal(0, #webhook_payloads('agent.ended'));
        end)

        it('sends no second terminal webhook when a failed agent is dismissed', function()
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed'; reason = 'dial refused' });
            assert.are.equal(200, dismiss({ conference = 'r'; agentId = 'agent-support' }).status_code);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support']);
            assert.are.equal(1, #webhook_payloads('agent.failed'));
            assert.are.equal(0, #webhook_payloads('agent.ended'));
        end)
    end)

    describe('re-invite after failure', function()
        it('replaces a failed agent instead of treating it as a duplicate', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                callbackUrl = 'https://app.example.com/hook' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed'; reason = 'no bridge' });
            metadata_events = 0;
            local res = invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support';
                callbackUrl = 'https://app.example.com/hook' });
            assert.are.equal(200, res.status_code);
            assert.are.equal('provisioning', mock_room.jitsiMetadata.agents['agent-support'].state);
            assert.are.equal(2, metadata_events, 'removal broadcast, then the fresh entry');
            assert.are.equal(0, #webhook_payloads('agent.ended'));
        end)
    end)

    describe('dismiss', function()
        it('removes an existing agent from both the client and jicofo maps', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local res = dismiss({ conference = 'r'; agentId = 'agent-support' });
            assert.are.equal(200, res.status_code);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support']);
            assert.is_nil(mock_room._data.voice_agents['agent-support']);
            assert.are.equal('agent-support', encoded[#encoded].agentId, '200 body echoes the agentId');
        end)

        it('returns 404 for an unknown agent', function()
            assert.are.equal(404, dismiss({ conference = 'r'; agentId = 'agent-nope' }).status_code);
        end)
    end)
    describe('callbackUrl host allowlist and signing', function()
        it('refuses a host outside voice_agent_callback_allowed_hosts', function()
            assert.are.equal(400,
                invite({ conference = 'r'; displayName = 'B'; callbackUrl = 'https://evil.example.net/hook' }).status_code);
            assert.are.equal(400,
                invite({ conference = 'r'; displayName = 'B'; callbackUrl = 'https://app.example.com.evil.net/hook' }).status_code);
        end)

        it('accepts the listed host and its subdomains', function()
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'B'; agentId = 'one';
                callbackUrl = 'https://app.example.com/hook' }).status_code);
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'B'; agentId = 'two';
                callbackUrl = 'https://eu.app.example.com:8443/hook' }).status_code);
        end)

        it('refuses a callbackUrl with userinfo, on the listed host too', function()
            for _, url in ipairs({ 'https://user@app.example.com/hook', 'https://user:pass@app.example.com/hook',
                                   'https://app.example.com@app.example.com/hook' }) do
                assert.are.equal(400,
                    invite({ conference = 'r'; displayName = 'B'; callbackUrl = url }).status_code, url);
                assert.are.equal('callbackUrl must not contain credentials', encoded[#encoded].error);
            end
            assert.are.equal(0, #agent_ids(mock_room));
        end)

        it('refuses an @ before the first slash behind a ? or #, which net.http can read as userinfo', function()
            for _, url in ipairs({ 'https://app.example.com?@other.example.net/hook',
                                   'https://app.example.com#@other.example.net/hook' }) do
                assert.are.equal(400,
                    invite({ conference = 'r'; displayName = 'B'; callbackUrl = url }).status_code, url);
                assert.are.equal('callbackUrl must not contain credentials', encoded[#encoded].error);
            end
        end)

        it('refuses a callbackUrl whose host net.http would read past a ?, # or backslash', function()
            for _, url in ipairs({ 'https://app.example.com?.other.example.net/hook',
                                   'https://app.example.com#.other.example.net/hook',
                                   'https://app.example.com\\.other.example.net/hook',
                                   'https://app.example.com?tenant=acme' }) do
                assert.are.equal(400,
                    invite({ conference = 'r'; displayName = 'B'; callbackUrl = url }).status_code, url);
                assert.are.equal('Invalid callbackUrl', encoded[#encoded].error);
            end
        end)

        it('accepts a callbackUrl without userinfo, an @ past the first slash included', function()
            for i, url in ipairs({ 'https://app.example.com', 'https://app.example.com:8443/hook?tenant=acme',
                                   'https://app.example.com/hook/@me?as=bot@example.com' }) do
                assert.are.equal(200, invite({ conference = 'r'; displayName = 'B'; agentId = 'a' .. i;
                    callbackUrl = url }).status_code, url);
                assert.are.equal(url, mock_room._data.voice_agents['agent-a' .. i].callbackUrl);
            end
        end)

        it('logs only the host when a delivery gives up, never the URL\'s query string', function()
            http_next_code = 500;
            invite({ conference = 'r'; displayName = 'B'; agentId = 'support'; callbackUrl = CALLBACK .. '?token=sekrit' });
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            while #timers > 0 do
                local t = table.remove(timers, 1);
                t.fn();
            end
            local gave_up = false;
            for _, entry in ipairs(logs) do
                assert.is_nil(entry.text:find('sekrit', 1, true), 'token leaked into a log line: ' .. entry.text);
                if entry.text:find('app.example.com', 1, true) and entry.text:find('failed after', 1, true) then
                    gave_up = true;
                end
            end
            assert.is_true(gave_up, 'expected a give-up warning naming the host');
        end)
    end)

    describe('displayName', function()
        it('rejects control characters, since it is broadcast to every client', function()
            assert.are.equal(400, invite({ conference = 'r'; displayName = 'Bot\r\nX' }).status_code);
            assert.are.equal(400, invite({ conference = 'r'; displayName = 'Bot\0' }).status_code);
        end)
    end)

    describe('agentId normalization on every route', function()
        it('accepts a bare id on get, status, dial and dismiss, answering with the stored id', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; callbackUrl = CALLBACK });
            assert.are.equal(200, get('conference=r&agentId=support').status_code);
            assert.are.equal('agent-support', encoded[#encoded].agentId);
            assert.are.equal(200, status({ conference = 'r'; agentId = 'support'; state = 'active' }).status_code);
            assert.are.equal('agent-support', encoded[#encoded].agentId);
            assert.are.equal(200, dial('conference=r&agentId=support', { token = 'Bearer relay-secret' }).status_code);
            assert.are.equal('agent-support', encoded[#encoded].agentId);
            assert.are.equal(200, dismiss({ conference = 'r'; agentId = 'support' }).status_code);
            assert.are.equal('agent-support', encoded[#encoded].agentId);
            assert.are.equal(0, #agent_ids(mock_room));
        end)
    end)

    describe('breakout rooms', function()
        it('fires agent.ended when a breakout room is destroyed', function()
            invite({ conference = 'r'; displayName = 'B'; agentId = 'support'; callbackUrl = CALLBACK });
            local hook = host_hooks_by_host['breakout.localhost']['muc-room-destroyed'];
            assert.is_function(hook, 'the destroy hook must be installed on the breakout host too');
            hook({ room = mock_room });
            assert.are.equal(1, #webhook_payloads('agent.ended'));
        end)
    end)

    describe('token room scope', function()
        -- token/util's verify_room gets the token's session and the resolved room; the stub answers as the test says.
        it('checks the token against the resolved room JID on the provisioning routes', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal(mock_room.jid, verify_room_calls[1].room);
            assert.are.equal('*', verify_room_calls[1].token_room);
            get('conference=r&agentId=agent-support');
            assert.are.equal(2, #verify_room_calls);
        end)

        it('refuses a token for another room with 403 on every route, changing nothing', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            verify_room_ok = false;
            assert.are.equal(403, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'other' }).status_code);
            assert.are.equal(403, get('conference=r&agentId=agent-support').status_code);
            assert.are.equal(403, list('conference=r').status_code);
            assert.are.equal(403, dismiss({ conference = 'r'; agentId = 'agent-support' }).status_code);
            assert.are.equal(403, status({ conference = 'r'; agentId = 'agent-support'; state = 'active' }).status_code);
            assert.are.equal(403, dial('conference=r&agentId=agent-support').status_code);
            assert.are.same({ 'agent-support' }, agent_ids(mock_room));
            assert.are.equal('provisioning', mock_room.jitsiMetadata.agents['agent-support'].state);
        end)

        it('does not scope the shared-secret callers: jicofo and the relay act on any room', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            verify_room_ok = false;
            assert.are.equal(200, dial('conference=r&agentId=agent-support', { token = 'Bearer relay-secret' }).status_code);
            assert.are.equal(200, status({ conference = 'r'; agentId = 'agent-support'; state = 'active' },
                { token = 'Bearer jicofo-secret' }).status_code);
        end)

        it('requires a room claim whatever asap_require_room_claim says', function()
            assert.is_true(#require_room_claim_calls > 0);
            assert.is_true(require_room_claim_calls[#require_room_claim_calls]);
        end)

        it('checks a breakout room as its main room', function()
            breakout_room = fresh_room();
            breakout_room.jid = 'b1@breakout.localhost';
            mock_room._data.breakout_rooms_active = true;
            mock_room._data.breakout_rooms = { ['b1@breakout.localhost'] = true };
            assert.are.equal(200, list('conference=b1@breakout.localhost').status_code);
            assert.are.equal(mock_room.jid, verify_room_calls[1].room);
        end)

        it('refuses a breakout room whose main room cannot be found', function()
            breakout_room = fresh_room();
            breakout_room.jid = 'b2@breakout.localhost';
            assert.are.equal(403, list('conference=b2@breakout.localhost').status_code);
            assert.are.equal(0, #verify_room_calls);
        end)

        it('gives verify_room the room tenant, which it checks a context.tenant claim against', function()
            token_tenant = 'acme';
            list('conference=r');
            assert.are.equal('', verify_room_calls[1].prefix);
            mock_room.jid = '[acme]room1@conference.localhost';
            list('conference=r');
            assert.are.equal('acme', verify_room_calls[2].prefix);
        end)

        it('event stream: a room that exists is checked like the routes', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            verify_room_ok = false;
            local result, response = events('conference=r');
            assert.are.equal(403, result.status_code);
            assert.are.equal(0, #response.writes);
        end)

        it('event stream: a token scoped to a room that exists opens it', function()
            token_room = 'r';
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local result, response = events('conference=r');
            assert.is_true(result);
            assert.are.equal('snapshot', stream_events(response)[1].event);
        end)

        it('event stream for every room opens for a scoped token and carries only the rooms it may act on', function()
            token_room = 'other';
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            verify_room_ok = false;
            local result, denied = events(nil);
            assert.is_true(result);
            verify_room_ok = true;
            local _, allowed = events(nil);
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            local seen = {};
            for _, e in ipairs(stream_events(denied)) do if e.event then table.insert(seen, e.event); end end
            assert.are.same({ 'snapshot' }, seen, 'nothing of a room outside the token scope');
            assert.are.equal('agent.connected', stream_events(allowed)[2].event);
        end)

        it('event stream for a room that does not exist yet opens for a scoped token', function()
            token_room = 'r';
            token_sub = 'acme';
            assert.is_true((events('conference=acme/missing')));
        end)

        it('replays a missed event of a room that is gone when the token was checked against it before', function()
            token_room = 'r';
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local _, first = events('conference=r');
            local snapshot_id = stream_events(first)[1].id;
            first:disconnect();
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            gone_rooms[mock_room.jid] = true;
            local _, second = events(nil, { lastEventId = snapshot_id });
            local received = stream_events(second);
            assert.are.equal(1, #received);
            assert.are.equal('agent.ended', received[1].event);
        end)

        it('skips a missed event of a gone room a token was never checked against, without a snapshot', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local _, first = events('conference=r');
            local snapshot_id = stream_events(first)[1].id;
            first:disconnect();
            dismiss({ conference = 'r'; agentId = 'agent-support' });
            gone_rooms[mock_room.jid] = true;
            local _, other = events(nil, { lastEventId = snapshot_id; token = 'Bearer another' });
            assert.are.equal(0, #stream_events(other), 'neither the event nor a snapshot');
        end)

        it('replays a missed event of a room that still exists after checking it', function()
            token_room = 'r';
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            local _, first = events('conference=r');
            local snapshot_id = stream_events(first)[1].id;
            first:disconnect();
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            verify_room_ok = false;
            local _, denied = events(nil, { lastEventId = snapshot_id; token = 'Bearer another' });
            assert.are.equal(0, #stream_events(denied));
            verify_room_ok = true;
            local _, allowed = events(nil, { lastEventId = snapshot_id; token = 'Bearer third' });
            assert.are.equal('agent.connected', stream_events(allowed)[1].event);
        end)
    end)

    describe('what the module counts and logs', function()
        local ROOM = 'room room1@conference.localhost,meeting_id:meeting-1';

        -- The texts logged at a level that contain the given text.
        local function logged(level, text)
            local found = {};
            for _, entry in ipairs(logs) do
                if entry.level == level and entry.text:find(text, 1, true) then
                    table.insert(found, entry.text);
                end
            end
            return found;
        end

        before_each(function()
            mock_room._data.meetingId = 'meeting-1';
        end)

        it('counts an accepted invite as a success and not as a refusal', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal(1, counts.voice_agent_invite_rate);
            assert.are.equal(1, counts.voice_agent_invite_success);
            assert.is_nil(counts.voice_agent_invite_refused);
            assert.is_nil(counts.voice_agent_invite_no_room);
        end)

        it('does not count the repeat of an invite as a refusal', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' }).status_code);
            assert.are.equal(2, counts.voice_agent_invite_rate);
            assert.is_nil(counts.voice_agent_invite_refused);
            assert.is_nil(counts.voice_agent_invite_no_room);
        end)

        it('counts a refused invite and logs the room, the meeting and the cause', function()
            local response = invite({ conference = 'r'; displayName = 'Bot'; fanIn = 'everything' });
            assert.are.equal(400, response.status_code);
            assert.are.equal(1, counts.voice_agent_invite_refused);
            assert.is_nil(counts.voice_agent_invite_no_room);
            assert.is_nil(counts.voice_agent_invite_success);
            assert.are.same({ 'Voice agent invite refused for ' .. ROOM .. ': 400 fanIn must be per-source, dominant or mix' },
                logged('info', 'invite refused'));
        end)

        it('counts and logs each refusal that depends on the state of the room', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            invite({ conference = 'r'; displayName = 'Another'; agentId = 'support' });
            for n = 2, 5 do
                invite({ conference = 'r'; displayName = 'Bot'; agentId = 'bot' .. n });
            end
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'bot6' });
            mock_room.occupants = { occupant({ ['jitsi_participant_e2ee.enabled'] = 'true' }) };
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'bot7' });
            assert.are.equal(3, counts.voice_agent_invite_refused);
            assert.is_nil(counts.voice_agent_invite_no_room);
            assert.are.same({
                'Voice agent invite refused for ' .. ROOM .. ': 409 agentId already exists with different parameters';
                'Voice agent invite refused for ' .. ROOM .. ': 409 Too many agents in the room';
                'Voice agent invite refused for ' .. ROOM .. ': 409 End-to-end encryption is on in this meeting';
            }, logged('info', 'invite refused'));
        end)

        it('counts apart an invite that is turned away before a room takes it, and logs no refusal for it', function()
            assert.are.equal(401, invite({ conference = 'r'; displayName = 'Bot' }, { omitAuth = true }).status_code);
            -- A body that does not decode.
            assert.are.equal(400, post('POST voice-agent/invite', nil).status_code);
            assert.are.equal(404, invite({ conference = 'missing'; displayName = 'Bot' }).status_code);
            verify_room_ok = false;
            assert.are.equal(403, invite({ conference = 'r'; displayName = 'Bot' }).status_code);
            assert.are.equal(4, counts.voice_agent_invite_rate);
            assert.are.equal(4, counts.voice_agent_invite_no_room);
            assert.is_nil(counts.voice_agent_invite_refused);
            assert.are.same({}, logged('info', 'invite refused'));
        end)

        it('counts and logs an agent that connects', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            assert.are.equal(1, counts.voice_agent_connected);
            assert.are.same({ 'Voice agent agent-support is active in ' .. ROOM }, logged('info', ' is active '));
        end)

        it('logs a state that it does not count', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'connecting' });
            assert.are.same({ 'Voice agent agent-support is connecting in ' .. ROOM }, logged('info', ' is connecting '));
            assert.is_nil(counts.voice_agent_connected);
        end)

        it('neither counts nor logs a status that changes nothing', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'active' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'connecting' });
            assert.are.equal(1, counts.voice_agent_connected);
            assert.are.equal(1, #logged('info', ' is active '));
            assert.are.equal(0, #logged('info', ' is connecting '));
        end)

        it('counts a failure under its code and logs the code and the reason', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed';
                reason = 'endpoint refused: HTTP 401'; code = 'endpoint_unavailable' });
            assert.are.equal(1, counts.voice_agent_failed_endpoint_unavailable);
            assert.is_nil(counts.voice_agent_failed_other);
            assert.are.same(
                { 'Voice agent agent-support failed in ' .. ROOM .. ': code endpoint_unavailable, endpoint refused: HTTP 401' },
                logged('warn', ' failed in '));
        end)

        it('has a count for each failure code that the reporters send', function()
            for _, code in ipairs({ 'endpoint_unavailable', 'invalid_config', 'protocol_violation' }) do
                local id = code:gsub('_', '-');
                invite({ conference = 'r'; displayName = 'Bot'; agentId = id });
                status({ conference = 'r'; agentId = 'agent-' .. id; state = 'failed'; reason = 'x'; code = code });
                assert.are.equal(1, counts['voice_agent_failed_' .. code]);
            end
            assert.is_nil(counts.voice_agent_failed_other);
        end)

        it('counts a failure with no code, or with one it does not know, as other', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'one' });
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'two' });
            status({ conference = 'r'; agentId = 'agent-one'; state = 'failed'; reason = 'no bridge' });
            status({ conference = 'r'; agentId = 'agent-two'; state = 'failed'; reason = 'new'; code = 'a_new_code' });
            assert.are.equal(2, counts.voice_agent_failed_other);
            assert.are.equal(1, #logged('warn', 'agent-one failed in ' .. ROOM .. ': code nil, no bridge'));
        end)

        it('logs the reason of a failure as customers get it, so that it cannot forge a line', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'failed';
                reason = 'boom\nJan 01 00:00:00 forged line from focus@auth.localhost/x' });
            local lines = logged('warn', ' failed in ');
            assert.are.equal(1, #lines);
            assert.is_nil(lines[1]:find('\n', 1, true));
            assert.is_nil(lines[1]:find('focus@auth.localhost', 1, true));
            assert.is_truthy(lines[1]:find('boom Jan 01 00:00:00 forged line from <internal>', 1, true));
        end)

        it('logs an agent that its reporter ends, with the reason', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            status({ conference = 'r'; agentId = 'agent-support'; state = 'ended'; reason = 'agent ended' });
            assert.are.same({ 'Voice agent agent-support ended (agent ended) in ' .. ROOM }, logged('info', ' ended ('));
        end)

        it('logs each agent that a destroyed room takes with it, once', function()
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            host_hooks['muc-room-destroyed']({ room = mock_room });
            host_hooks['muc-room-destroyed']({ room = mock_room });
            assert.are.same({ 'Voice agent agent-support ended (room-destroyed) in ' .. ROOM }, logged('info', ' ended ('));
        end)
    end)

    describe('chat for agents, with the deployment switch off (the default)', function()
        it('registers no chat route and leaves the chat of the rooms unhooked', function()
            assert.is_nil(routes['GET voice-agent/chat']);
            assert.is_nil(routes['POST voice-agent/chat']);
            assert.is_nil(host_hooks['muc-broadcast-message']);
        end)

        it('refuses an invite that asks for chat, and takes one that does not', function()
            assert.are.equal(400, invite({ conference = 'r'; displayName = 'Bot'; chat = true }).status_code);
            assert.are.equal(1, counts.voice_agent_invite_refused);
            assert.are.same({}, agent_ids(mock_room));
            assert.are.equal(200,
                invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; chat = false }).status_code);
            assert.is_nil(mock_room.jitsiMetadata.agents['agent-support'].chat);
            dial('conference=r&agentId=agent-support', { token = 'Bearer relay-secret' });
            assert.is_nil(encoded[#encoded].chat);
        end)
    end)

    describe('alternate configurations (module reloaded)', function()
        -- Reloads the module with option overrides into the same `routes` table, so the request helpers above
        -- drive the reloaded module; the defaults are restored afterwards.
        local function reload_with(overrides)
            option_overrides = overrides;
            for k in pairs(routes) do routes[k] = nil; end
            for k in pairs(shared_store) do shared_store[k] = nil; end
            host_hooks, host_hooks_by_host, host_hook_priorities = {}, {}, {};
            logs = {};
            key_server_calls = {};
            token_key_servers = {};
            assert(pcall(dofile, 'mod_voice_agent_component.lua'));
        end
        after_each(function()
            reload_with({});
        end)

        -- Whether the load logged a line of that level holding every given text.
        local function logged(level, ...)
            for _, entry in ipairs(logs) do
                local matches = entry.level == level;
                for _, text in ipairs({ ... }) do
                    matches = matches and entry.text:find(text, 1, true) ~= nil;
                end
                if matches then return true; end
            end
            return false;
        end

        it('shares streams across the hosts the module is loaded on: a destroy seen by another instance reaches them', function()
            reload_with({});
            local first = {};
            for k, v in pairs(routes) do first[k] = v; end
            -- A second instance (the module loaded on another host) shares the store and now owns host_hooks.
            assert(pcall(dofile, 'mod_voice_agent_component.lua'));
            local response = sse_response();
            table.insert(open_streams, response);
            assert.is_true(first['GET voice-agent/events']({
                request = { headers = { authorization = 'Bearer t' }; url = { query = 'conference=r' } }; response = response }));
            next_decoded = { conference = 'r'; displayName = 'Bot'; agentId = 'support'; endpoint = DEFAULT_ENDPOINT };
            assert.are.equal(200, first['POST voice-agent/invite']({
                request = { headers = { content_type = 'application/json'; authorization = 'Bearer t' }; body = 'x' } }).status_code);
            host_hooks['muc-room-destroyed']({ room = mock_room });
            local received = stream_events(response);
            assert.are.equal('agent.ended', received[#received].event);
            local ended = webhook_payloads('agent.ended');
            assert.are.equal(1, #ended, 'the destroy ends the agent once across instances');
            assert.are.equal('room-destroyed', ended[1].reason);
        end)

        it('refuses event streams beyond voice_agent_max_event_streams with 503', function()
            reload_with({ voice_agent_max_event_streams = 1 });
            assert.is_true((events('conference=r')));
            assert.are.equal(503, events('conference=r').status_code);
        end)

        it('closes a stream past voice_agent_event_stream_max_age on the keepalive tick', function()
            reload_with({ voice_agent_event_stream_max_age = 0 });
            local _, response = events('conference=r');
            timers[#timers].fn();
            assert.is_true(response.finished);
            assert.are.equal('0\r\n\r\n', response.writes[#response.writes]);
        end)

        it('refuses to load without muc_mapper_domain_base, which the token room check resolves rooms with', function()
            reload_with({ muc_mapper_domain_base = '' });
            assert.is_nil(routes['POST voice-agent/invite']);
            local logged = false;
            for _, entry in ipairs(logs) do
                if entry.level == 'error' and entry.text:find('muc_mapper_domain_base', 1, true) then logged = true; end
            end
            assert.is_true(logged, 'the missing option must be logged');
        end)

        it('refuses to load without an ASAP key repository, so a meeting token can never provision agents', function()
            reload_with({ prosody_password_public_key_repo_url = '' });
            assert.is_nil(next(routes), 'no route may be registered');
            local said_why = false;
            for _, entry in ipairs(logs) do
                if entry.level == 'error' and entry.text:find('prosody_password_public_key_repo_url', 1, true)
                        and entry.text:find('voice_agent_asap_key_server', 1, true) then
                    said_why = true;
                end
            end
            assert.is_true(said_why, 'the error must name both key repository options');
            assert.are.same({}, key_server_calls);
        end)

        it('uses prosody_password_public_key_repo_url while voice_agent_asap_key_server is unset', function()
            reload_with({});
            assert.are.same({ 'https://keys.example.com/' }, key_server_calls);
            reload_with({ voice_agent_asap_key_server = '' });
            assert.are.same({ 'https://keys.example.com/' }, key_server_calls, 'an empty option counts as unset');
        end)

        it('verifies every token against voice_agent_asap_key_server alone when it is set', function()
            reload_with({ voice_agent_asap_key_server = 'https://agent-keys.example.com/' });
            assert.are.same({ 'https://agent-keys.example.com/' }, key_server_calls);
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' }).status_code);
            -- An ASAP token on the internal routes takes the same path as one on the provisioning routes.
            status({ conference = 'r'; agentId = 'agent-support'; state = 'connecting' }, { token = 'Bearer asap' });
            dial('conference=r&agentId=agent-support', { token = 'Bearer asap' });
            assert.are.same({ 'https://agent-keys.example.com/', 'https://agent-keys.example.com/',
                'https://agent-keys.example.com/' }, token_key_servers);
        end)

        it('warns when it falls back to the shared key repository, and not when it has its own', function()
            reload_with({});
            assert.is_true(logged('warn', 'voice_agent_asap_key_server is not set',
                'prosody_password_public_key_repo_url'));
            reload_with({ voice_agent_asap_key_server = 'https://agent-keys.example.com/' });
            assert.is_false(logged('warn', 'voice_agent_asap_key_server is not set'));
        end)

        it('warns when its own key repository is set and jicofo or the relay has no shared secret', function()
            local own = 'https://agent-keys.example.com/';
            reload_with({ voice_agent_asap_key_server = own; voice_agent_status_secret = '';
                voice_agent_dial_secret = '' });
            assert.is_true(logged('warn', 'is set without voice_agent_status_secret and voice_agent_dial_secret'));
            reload_with({ voice_agent_asap_key_server = own; voice_agent_status_secret = '' });
            assert.is_true(logged('warn', 'is set without voice_agent_status_secret:'));
            -- The relay falls back to jicofo's secret, and with both set nobody depends on ASAP there.
            reload_with({ voice_agent_asap_key_server = own; voice_agent_dial_secret = '' });
            assert.is_false(logged('warn', 'is set without'));
            reload_with({ voice_agent_asap_key_server = own });
            assert.is_false(logged('warn', 'is set without'));
        end)

        it('does not warn about missing shared secrets while the shared key repository is in use', function()
            reload_with({ voice_agent_status_secret = ''; voice_agent_dial_secret = '' });
            assert.is_false(logged('warn', 'is set without'));
        end)

        it('loads with voice_agent_asap_key_server as the only key repository', function()
            reload_with({ voice_agent_asap_key_server = 'https://agent-keys.example.com/';
                prosody_password_public_key_repo_url = '' });
            assert.is_function(routes['POST voice-agent/invite']);
            assert.are.same({ 'https://agent-keys.example.com/' }, key_server_calls);
        end)

        it('a dev rig without auth replays every missed event, rooms gone or not', function()
            reload_with({ prosody_password_public_key_repo_url = ''; voice_agent_insecure_skip_auth = true });
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' }, { omitAuth = true });
            local _, first = events('conference=r', { omitAuth = true });
            local snapshot_id = stream_events(first)[1].id;
            first:disconnect();
            post('POST voice-agent/dismiss', { conference = 'r'; agentId = 'agent-support' }, { omitAuth = true });
            gone_rooms[mock_room.jid] = true;
            local _, second = events(nil, { omitAuth = true; lastEventId = snapshot_id });
            assert.are.equal('agent.ended', stream_events(second)[1].event);
        end)

        it('loads without a key repository only under the insecure dev flag', function()
            reload_with({ prosody_password_public_key_repo_url = ''; voice_agent_insecure_skip_auth = true });
            assert.is_function(routes['POST voice-agent/invite']);
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'Bot' }, { omitAuth = true }).status_code);
        end)

        it('refuses a callbackUrl while webhooks cannot be signed', function()
            reload_with({ voice_agent_webhook_secret = '' });
            assert.are.equal(400, invite({ conference = 'r'; displayName = 'B'; callbackUrl = CALLBACK }).status_code);
            assert.are.equal(200, invite({ conference = 'r'; displayName = 'B' }).status_code);
        end)

        it('lets the status secret read dial configs only while no dial secret is set', function()
            reload_with({ voice_agent_dial_secret = '' });
            invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support' });
            token_valid = false;
            assert.are.equal(200, dial('conference=r&agentId=agent-support', { token = 'Bearer jicofo-secret' }).status_code);
        end)

        describe('chat for agents (voice_agent_chat_enabled)', function()
            local RELAY = 'Bearer relay-secret';
            local CONSENT = 'jitsi_participant_voiceAgentConsent';
            local SUPPORT = 'conference=r&agentId=agent-support';
            local real_time = os.time;

            before_each(function()
                reload_with({ voice_agent_chat_enabled = true });
            end)
            after_each(function()
                os.time = real_time; -- luacheck: ignore 122
            end)

            -- Sets the clock the module reads with os.time().
            local function at(seconds)
                os.time = function() return seconds; end; -- luacheck: ignore 122
            end

            -- Invites an agent that reads the chat.
            local function invite_reader(agent_id, display_name)
                return invite({ conference = 'r'; displayName = display_name or 'Gretchen';
                    agentId = agent_id or 'support'; chat = true });
            end

            -- Opens an agent's chat stream as the media relay does; returns the handler's result, or the refusal it
            -- sent, and the response.
            local function chat_stream(query, opts)
                opts = opts or {};
                local headers = {};
                if not opts.omitAuth then headers.authorization = opts.token or RELAY; end
                if opts.lastEventId then headers.last_event_id = opts.lastEventId; end
                local response = sse_response();
                table.insert(open_streams, response);
                local result = routes['GET voice-agent/chat']({
                    request = { method = opts.method; headers = headers; url = { query = query } };
                    response = response });
                if response.sent ~= nil then
                    return { status_code = response.status_code; body = response.sent }, response;
                end
                return result, response;
            end

            -- Posts what an agent writes, as the media relay does.
            local function chat_post(payload, opts)
                opts = opts or {};
                return post('POST voice-agent/chat', payload, { token = opts.token or RELAY; omitAuth = opts.omitAuth });
            end

            -- Adds an occupant to the room. `consent` is what its client published as the agents it allowed: a list
            -- of agent ids, any other value, or `false` for text that is not JSON; nil publishes nothing. `text` is
            -- the published text itself, for a test of its length.
            local function participant(id, consent, nick, text)
                local props = { nick = nick };
                if consent ~= nil then
                    props[CONSENT] = text or ('consent of ' .. id);
                    decoded_texts[props[CONSENT]] = consent;
                end
                local member = occupant(props);
                member.nick = mock_room.jid .. '/' .. id;
                table.insert(mock_room.occupants, member);
                return member;
            end

            -- A chat message as the room broadcasts it: from the occupant JID of its sender.
            local function message(sender_id, text, id)
                local stanza = new_stanza('message',
                    { type = 'groupchat'; from = mock_room.jid .. '/' .. sender_id; id = id or 'm-1' });
                if text then stanza:tag('body'):text(text):up(); end
                return stanza;
            end

            -- Runs the room's broadcast hook for a message, as mod_muc does before it delivers one.
            local function broadcast(stanza)
                return host_hooks['muc-broadcast-message']({ room = mock_room; stanza = stanza });
            end

            -- The chat frames a stream received, in order.
            local function chat_frames(response)
                local out = {};
                for _, received in ipairs(stream_events(response)) do
                    if received.event == 'chat' then table.insert(out, received); end
                end
                return out;
            end

            -- The name of the last event a stream received.
            local function last_event(response)
                local name;
                for _, received in ipairs(stream_events(response)) do name = received.event or name; end
                return name;
            end

            -- The reasons of the `end` events the module encoded for chat streams, in order.
            local function end_reasons()
                local out = {};
                for _, t in ipairs(encoded) do
                    if type(t) == 'table' and t.reason and next(t, 'reason') == nil and next(t) == 'reason' then
                        table.insert(out, t.reason);
                    end
                end
                return out;
            end

            -- The first chunk a stream received, without its chunk framing.
            local function first_chunk(response)
                return response.writes[1]:match('^%x+\r\n(.*)\r\n$');
            end

            -- The messages the module encoded for agents, in order.
            local function forwarded()
                local out = {};
                for _, t in ipairs(encoded) do
                    if type(t) == 'table' and t.text and t.from then table.insert(out, t); end
                end
                return out;
            end

            describe('setup', function()
                it('registers both chat routes and hooks the chat of the conference and breakout rooms, after the handlers that can stop a message', function()
                    assert.is_function(routes['GET voice-agent/chat']);
                    assert.is_function(routes['POST voice-agent/chat']);
                    assert.are.equal(-10, host_hook_priorities['conference.localhost']['muc-broadcast-message']);
                    assert.are.equal(-10, host_hook_priorities['breakout.localhost']['muc-broadcast-message']);
                end)

                it('keeps the chat option with the agent, for clients and for the media relay', function()
                    assert.are.equal(200, invite_reader().status_code);
                    assert.is_true(mock_room.jitsiMetadata.agents['agent-support'].chat);
                    assert.is_true(mock_room._data.voice_agents['agent-support'].chat);
                    assert.are.equal(200, dial(SUPPORT, { token = RELAY }).status_code);
                    assert.is_true(encoded[#encoded].chat);
                end)

                it('leaves chat off for an agent whose invite does not ask for it', function()
                    invite({ conference = 'r'; displayName = 'Bot'; agentId = 'quiet' });
                    assert.is_nil(mock_room.jitsiMetadata.agents['agent-quiet'].chat);
                    dial('conference=r&agentId=agent-quiet', { token = RELAY });
                    assert.is_nil(encoded[#encoded].chat);
                    assert.are.equal(409, chat_stream('conference=r&agentId=agent-quiet').status_code);
                    assert.are.equal(409,
                        chat_post({ conference = 'r'; agentId = 'agent-quiet'; text = 'hi' }).status_code);
                    assert.are.same({}, mock_room.broadcasts);
                end)

                it('refuses a chat option that is not a boolean', function()
                    assert.are.equal(400, invite({ conference = 'r'; displayName = 'Bot'; chat = 'yes' }).status_code);
                end)

                it('counts the chat option when it compares a repeated invite', function()
                    invite_reader();
                    assert.are.equal(200, invite_reader().status_code);
                    assert.are.equal(409,
                        invite({ conference = 'r'; displayName = 'Gretchen'; agentId = 'support' }).status_code);
                end)
            end)

            describe('authorization', function()
                it('takes the media relay\'s secret only: no ASAP token, and not jicofo\'s secret', function()
                    invite_reader();
                    local say = { conference = 'r'; agentId = 'agent-support'; text = 'hi' };
                    for _, token in ipairs({ 'Bearer asap-token', 'Bearer jicofo-secret' }) do
                        local refused, response = chat_stream(SUPPORT, { token = token });
                        assert.are.equal(401, refused.status_code, token);
                        assert.are.equal(0, #response.writes);
                        assert.are.equal(401, chat_post(say, { token = token }).status_code, token);
                    end
                    assert.are.equal(401, chat_stream(SUPPORT, { omitAuth = true }).status_code);
                    assert.are.equal(401, chat_post(say, { omitAuth = true }).status_code);
                    assert.are.same({}, mock_room.broadcasts);
                    assert.is_nil(mock_room.voice_agent_chat);
                end)

                it('takes jicofo\'s secret while the relay has none of its own, as the dial route does, and says so at load', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_dial_secret = '' });
                    assert.is_true(logged('warn', 'voice_agent_dial_secret is not set', 'the chat of rooms'));
                    invite_reader();
                    assert.is_true((chat_stream(SUPPORT, { token = 'Bearer jicofo-secret' })));
                end)

                it('warns at load when neither secret is set, since it then refuses every chat request', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_dial_secret = '';
                        voice_agent_status_secret = '' });
                    assert.is_true(logged('warn', 'voice_agent_chat_enabled is set', 'refuse every request'));
                    invite_reader();
                    assert.are.equal(401, chat_stream(SUPPORT, { token = 'Bearer ' }).status_code);
                    assert.are.equal(401, chat_stream(SUPPORT, { omitAuth = true }).status_code);
                    reload_with({ voice_agent_chat_enabled = true });
                    assert.is_false(logged('warn', 'voice_agent_chat_enabled is set'));
                end)

                it('asks for no secret on a dev rig without auth', function()
                    reload_with({ voice_agent_chat_enabled = true; prosody_password_public_key_repo_url = '';
                        voice_agent_insecure_skip_auth = true });
                    invite({ conference = 'r'; displayName = 'Bot'; agentId = 'support'; chat = true }, { omitAuth = true });
                    assert.is_true((chat_stream(SUPPORT, { omitAuth = true })));
                end)
            end)

            describe('stream (GET /voice-agent/chat)', function()
                it('answers 404 for a room or an agent that is not there', function()
                    invite_reader();
                    assert.are.equal(404, chat_stream('conference=missing&agentId=agent-support').status_code);
                    assert.are.equal(404, chat_stream('conference=r&agentId=agent-nope').status_code);
                    assert.are.equal(404, chat_stream('conference=r').status_code);
                end)

                it('opens a chunked text/event-stream with a first chunk at once, so that a proxy passes the headers on', function()
                    invite_reader();
                    local result, response = chat_stream('conference=r&agentId=support');
                    assert.is_true(result);
                    assert.is_true(response.headers_written);
                    assert.are.equal('text/event-stream', response.headers.content_type);
                    assert.are.equal('chunked', response.headers.transfer_encoding);
                    assert.are.equal('no', response.headers.x_accel_buffering);
                    assert.are.equal(1, #response.writes);
                    -- A block without data: it sets the id that the stream resumes from and delivers nothing.
                    assert.is_truthy(first_chunk(response):match('^id: %x+%-0\n: open\n\n$'));
                end)

                it('keeps one stream per agent: a newer one takes over, and the older is told to stay away', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, older = chat_stream(SUPPORT);
                    local _, newer = chat_stream(SUPPORT);
                    assert.are.equal('end', last_event(older));
                    assert.are.same({ 'replaced' }, end_reasons());
                    assert.is_true(older.finished);
                    assert.are.equal('0\r\n\r\n', older.writes[#older.writes]);
                    broadcast(message('abc12345', 'hello'));
                    assert.are.equal(0, #chat_frames(older));
                    assert.are.equal(1, #chat_frames(newer));
                end)

                it('refuses a HEAD, which Prosody answers with this handler, and leaves the stream of the agent alone', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, stream = chat_stream(SUPPORT);
                    local refused, head = chat_stream(SUPPORT, { method = 'HEAD' });
                    assert.are.equal(405, refused.status_code);
                    assert.is_nil(head.headers_written);
                    assert.are.equal(401, chat_stream(SUPPORT, { method = 'HEAD'; omitAuth = true }).status_code);
                    assert.are.same({}, end_reasons());
                    broadcast(message('abc12345', 'hello'));
                    assert.are.equal(1, #chat_frames(stream));
                end)

                it('refuses streams beyond voice_agent_max_chat_streams with 503, but not one that takes the place of another', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_max_chat_streams = 1 });
                    invite_reader('one');
                    invite_reader('two');
                    assert.is_true((chat_stream('conference=r&agentId=agent-one')));
                    assert.are.equal(503, chat_stream('conference=r&agentId=agent-two').status_code);
                    assert.is_true((chat_stream('conference=r&agentId=agent-one')));
                end)

                it('frees its place when the relay goes away', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_max_chat_streams = 1 });
                    invite_reader('one');
                    invite_reader('two');
                    local _, first = chat_stream('conference=r&agentId=agent-one');
                    first:disconnect();
                    assert.is_true((chat_stream('conference=r&agentId=agent-two')));
                end)

                it('keeps a stream alive with a comment on each tick, whatever its age', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_event_stream_max_age = 0 });
                    invite_reader();
                    local _, response = chat_stream(SUPPORT);
                    assert.are.equal(15, timers[#timers].delay);
                    assert.are.equal(15, timers[#timers].fn(), 'the keepalive re-arms itself while a chat stream is open');
                    assert.is_false(response.finished);
                    assert.are.equal(2, #response.writes);
                    assert.are.same({ comment = true }, stream_events(response)[2]);
                end)

                it('keeps a stream alive that outlives a reload of the module', function()
                    invite_reader();
                    local _, response = chat_stream(SUPPORT);
                    module.unload();
                    timers = {};
                    assert(pcall(dofile, 'mod_voice_agent_component.lua'));
                    assert.are.equal(15, timers[#timers].delay);
                    timers[#timers].fn();
                    assert.are.same({ comment = true }, stream_events(response)[2]);
                end)

                it('closes a stream that it cannot write to, and keeps the message for its resume', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_max_chat_streams = 1 });
                    invite_reader('one');
                    invite_reader('two');
                    participant('abc12345', { 'agent-one' });
                    local _, broken = chat_stream('conference=r&agentId=agent-one');
                    local opened_at = stream_events(broken)[1].id;
                    broken.conn.write = function() error('broken pipe'); end;
                    assert.is_nil(broadcast(message('abc12345', 'hello')));
                    local _, other = chat_stream('conference=r&agentId=agent-two');
                    assert.is_true(other.headers_written, 'the stream that broke no longer counts');
                    other:disconnect();
                    local _, resumed = chat_stream('conference=r&agentId=agent-one', { lastEventId = opened_at });
                    assert.are.equal(1, #chat_frames(resumed));
                end)

                it('stops the keepalive once the last stream is gone', function()
                    invite_reader();
                    local _, response = chat_stream(SUPPORT);
                    response:disconnect();
                    assert.is_nil(timers[#timers].fn());
                end)

                it('ends the stream and forgets the chat when the agent is dismissed, fails, or its room ends', function()
                    for name, leave in pairs({
                        dismissed = function() dismiss({ conference = 'r'; agentId = 'agent-support' }); end;
                        failed = function() status({ conference = 'r'; agentId = 'agent-support'; state = 'failed' }); end;
                        destroyed = function() host_hooks['muc-room-destroyed']({ room = mock_room }); end;
                    }) do
                        mock_room = fresh_room();
                        invite_reader();
                        local _, response = chat_stream(SUPPORT);
                        assert.is_table(mock_room.voice_agent_chat['agent-support'], name);
                        local ended_before = #end_reasons();
                        leave();
                        assert.are.equal('end', last_event(response), name);
                        local reasons = end_reasons();
                        assert.are.equal(ended_before + 1, #reasons, name);
                        assert.are.equal('agent_gone', reasons[#reasons], name);
                        assert.is_true(response.finished, name);
                        assert.is_nil(mock_room.voice_agent_chat, name);
                    end
                end)

                it('refuses the chat of an agent that failed', function()
                    invite_reader();
                    status({ conference = 'r'; agentId = 'agent-support'; state = 'failed' });
                    assert.are.equal(409, chat_stream(SUPPORT).status_code);
                    assert.are.equal(409,
                        chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'hi' }).status_code);
                    assert.is_nil(mock_room.voice_agent_chat);
                    assert.are.same({}, mock_room.broadcasts);
                end)
            end)

            describe('the room\'s chat, passed on to the agent', function()
                it('passes an occupant\'s message on to an agent that the occupant allowed', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' }, 'Dana');
                    local _, response = chat_stream(SUPPORT);
                    assert.is_nil(broadcast(message('abc12345', 'Where are we on the release?', 'm-8841')));
                    local frames = chat_frames(response);
                    assert.are.equal(1, #frames);
                    assert.is_truthy(frames[1].id:match('^%x+%-%d+$'));
                    assert.are.same({ {
                        id = 'm-8841';
                        text = 'Where are we on the release?';
                        from = { id = 'abc12345'; displayName = 'Dana' };
                        mentionsAgent = false;
                        timestamp = 1797951600250;
                    } }, forwarded());
                end)

                it('says whether the message names the agent, in any case and not inside a longer word', function()
                    invite_reader('support', 'Gretchen');
                    participant('abc12345', { 'agent-support' });
                    chat_stream(SUPPORT);
                    for text, named in pairs({
                        ['gretchen, file a ticket'] = true;
                        ['thanks GRETCHEN!'] = true;
                        ['ask @Gretchen'] = true;
                        ['two gretchens'] = false;
                        ['notgretchen'] = false;
                        ['nobody is named here'] = false;
                    }) do
                        broadcast(message('abc12345', text));
                        local sent = forwarded();
                        assert.are.equal(named, sent[#sent].mentionsAgent, text);
                    end
                end)

                it('passes nothing on from an occupant who did not allow the agent', function()
                    invite_reader();
                    participant('none0000');
                    participant('empty000', {});
                    participant('other000', { 'agent-other' });
                    participant('notjson0', false);
                    participant('object00', { agents = 'agent-support' });
                    participant('mixed000', { 'agent-support', 7 });
                    participant('string00', 'agent-support');
                    local _, response = chat_stream(SUPPORT);
                    for _, member in ipairs(mock_room.occupants) do
                        assert.is_nil(broadcast(message(member.nick:match('/(.*)$'), 'hello')));
                    end
                    assert.are.equal(0, #chat_frames(response));
                    assert.are.same({}, forwarded());
                end)

                it('gives each agent only the messages of the occupants who allowed it', function()
                    invite_reader('one');
                    invite_reader('two');
                    participant('both0000', { 'agent-one', 'agent-two' });
                    participant('one00000', { 'agent-one' });
                    local _, one = chat_stream('conference=r&agentId=agent-one');
                    local _, two = chat_stream('conference=r&agentId=agent-two');
                    broadcast(message('both0000', 'to both'));
                    broadcast(message('one00000', 'to one'));
                    assert.are.equal(2, #chat_frames(one));
                    assert.are.equal(1, #chat_frames(two));
                end)

                it('reads an occupant\'s consent once for a message, however many agents read the chat', function()
                    invite_reader('one');
                    invite_reader('two');
                    participant('abc12345', { 'agent-one', 'agent-two' });
                    local _, one = chat_stream('conference=r&agentId=agent-one');
                    local _, two = chat_stream('conference=r&agentId=agent-two');
                    local before = decodes;
                    broadcast(message('abc12345', 'to both'));
                    assert.are.equal(1, decodes - before);
                    assert.are.equal(1, #chat_frames(one));
                    assert.are.equal(1, #chat_frames(two));
                end)

                it('does not read a consent text that is longer than a client writes', function()
                    invite_reader();
                    participant('long0000', { 'agent-support' }, nil, string.rep('x', 1025));
                    participant('edge0000', { 'agent-support' }, nil, string.rep('y', 1024));
                    local _, response = chat_stream(SUPPORT);
                    local before = decodes;
                    broadcast(message('long0000', 'from a presence that is too long'));
                    assert.are.equal(0, decodes - before);
                    assert.are.same({}, forwarded());
                    broadcast(message('edge0000', 'from the longest that is read'));
                    assert.are.equal(1, #chat_frames(response));
                end)

                it('allows a longer consent text where a room may hold more agents', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_max_agents = 40 });
                    invite_reader();
                    participant('many0000', { 'agent-support' }, nil, string.rep('x', 2560));
                    participant('more0000', { 'agent-support' }, nil, string.rep('y', 2561));
                    local _, response = chat_stream(SUPPORT);
                    broadcast(message('many0000', 'read'));
                    broadcast(message('more0000', 'not read'));
                    assert.are.equal(1, #chat_frames(response));
                    assert.are.equal('read', forwarded()[1].text);
                end)

                it('passes nothing on while anyone has end-to-end encryption on, and keeps none of it', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    at(1000);
                    local _, response = chat_stream(SUPPORT);
                    local encrypted = occupant({ ['jitsi_participant_e2ee.enabled'] = 'true' });
                    table.insert(mock_room.occupants, encrypted);
                    assert.is_nil(broadcast(message('abc12345', 'said with encryption on')));
                    assert.are.equal(0, #chat_frames(response));
                    assert.are.same({}, forwarded());

                    table.remove(mock_room.occupants);
                    broadcast(message('abc12345', 'said with encryption off again'));
                    local frames = chat_frames(response);
                    assert.are.equal(1, #frames);
                    assert.are.equal('said with encryption off again', forwarded()[1].text);

                    -- A stream that resumes from before both gets the second only.
                    response.on_destroy();
                    local _, resumed = chat_stream(SUPPORT, { lastEventId = first_chunk(response):match('^id: (%S+)') });
                    assert.are.equal(1, #chat_frames(resumed));
                end)

                it('gives a stream that resumes with encryption on nothing of what it missed', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    at(1000);
                    local _, first = chat_stream(SUPPORT);
                    broadcast(message('abc12345', 'one'));
                    local last_id = chat_frames(first)[1].id;
                    first:disconnect();
                    broadcast(message('abc12345', 'said before encryption came on'));
                    table.insert(mock_room.occupants, occupant({ ['jitsi_participant_e2ee.enabled'] = 'true' }));

                    local _, second = chat_stream(SUPPORT, { lastEventId = last_id });
                    assert.are.equal(0, #chat_frames(second));
                    -- It starts from now, as a stream without a Last-Event-ID does.
                    assert.is_truthy(first_chunk(second):match('^id: %x+%-2\n: open\n\n$'));

                    -- Nor does a later resume bring it back, with encryption off again.
                    table.remove(mock_room.occupants);
                    second:disconnect();
                    local _, third = chat_stream(SUPPORT, { lastEventId = last_id });
                    assert.are.equal(0, #chat_frames(third));
                    broadcast(message('abc12345', 'said with encryption off again'));
                    assert.are.equal(1, #chat_frames(third));
                end)

                it('looks at no occupant and no consent while no agent is listening', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    -- Its chat state exists, and it has no stream.
                    assert.are.equal(200,
                        chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'hello' }).status_code);
                    local walks, each = 0, mock_room.each_occupant;
                    mock_room.each_occupant = function(self)
                        walks = walks + 1;
                        return each(self);
                    end;
                    local before = decodes;
                    broadcast(message('abc12345', 'nobody reads this'));
                    assert.are.equal(0, walks);
                    assert.are.equal(0, decodes - before);
                    assert.are.same({}, forwarded());
                end)

                it('passes on only the text messages of the room\'s occupants', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, response = chat_stream(SUPPORT);
                    local private = message('abc12345', 'psst');
                    private.attr.type = 'chat';
                    local edit = message('abc12345', 'typo fixed');
                    edit:tag('replace', { xmlns = 'urn:xmpp:message-correct:0'; id = 'm-1' }):up();
                    local retraction = message('abc12345', 'This person retracted a message');
                    retraction:tag('retract', { xmlns = 'urn:xmpp:message-retract:1'; id = 'm-1' }):up();
                    local moderation = message('abc12345', 'A moderator removed a message');
                    moderation:tag('apply-to', { xmlns = 'urn:xmpp:fasten:0'; id = 'm-1' }):up();
                    local reaction = message('abc12345');
                    reaction:tag('reactions', { xmlns = 'urn:xmpp:reactions:0'; id = 'm-1' }):up();
                    local from_room = message('abc12345', 'A notice from the room');
                    from_room.attr.from = mock_room.jid;
                    for _, stanza in ipairs({ private, edit, retraction, moderation, reaction, from_room,
                            message('abc12345', ''), message('visitor0', 'from a visitor node'),
                            message('agent-support', 'from the agent') }) do
                        assert.is_nil(broadcast(stanza));
                    end
                    assert.are.equal(0, #chat_frames(response));
                    assert.are.same({}, forwarded());
                end)

                it('passes nothing on from an occupant under an id of the agents\' kind', function()
                    invite_reader();
                    participant('agent-rogue', { 'agent-support' });
                    local _, response = chat_stream(SUPPORT);
                    broadcast(message('agent-rogue', 'I am an agent too'));
                    assert.are.equal(0, #chat_frames(response));
                end)

                it('leaves out a message id and a display name that it cannot pass on', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' }, 'Da\nna');
                    chat_stream(SUPPORT);
                    local without_id = message('abc12345', 'one');
                    without_id.attr.id = nil;
                    broadcast(without_id);
                    broadcast(message('abc12345', 'two', 'bad\1id'));
                    broadcast(message('abc12345', 'three', string.rep('i', 129)));
                    broadcast(message('abc12345', 'four', 'bad\239\191\190id'));
                    local sent = forwarded();
                    assert.are.equal(4, #sent);
                    for _, m in ipairs(sent) do
                        assert.is_nil(m.id, m.text);
                        assert.are.same({ id = 'abc12345' }, m.from);
                    end
                end)

                it('drops a message that is longer than voice_agent_chat_max_length', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_chat_max_length = 8 });
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, response = chat_stream(SUPPORT);
                    broadcast(message('abc12345', '123456789'));
                    broadcast(message('abc12345', '12345678'));
                    assert.are.equal(1, #chat_frames(response));
                    assert.are.equal('12345678', forwarded()[1].text);
                    assert.are.equal(1, counts.voice_agent_chat_dropped);
                    assert.are.equal(1, counts.voice_agent_chat_forwarded);
                end)

                it('counts a message that is too long for each agent that would have got it, and for no other', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_chat_max_length = 8 });
                    invite_reader();
                    invite_reader('notes', 'Notes');
                    participant('abc12345', { 'agent-support', 'agent-notes' });
                    participant('def67890', { 'agent-support' });
                    participant('fff00000');
                    at(1000);
                    local _, support = chat_stream(SUPPORT);
                    chat_stream('conference=r&agentId=agent-notes');

                    broadcast(message('fff00000', '123456789'));
                    assert.is_nil(counts.voice_agent_chat_dropped);
                    broadcast(message('def67890', '123456789'));
                    assert.are.equal(1, counts.voice_agent_chat_dropped);
                    broadcast(message('abc12345', '123456789'));
                    assert.are.equal(3, counts.voice_agent_chat_dropped);

                    -- It uses nothing of the minute's messages either.
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_chat_max_length = 8;
                        voice_agent_chat_forward_rate = 1 });
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    _, support = chat_stream(SUPPORT);
                    broadcast(message('abc12345', '123456789'));
                    broadcast(message('abc12345', 'short'));
                    assert.are.equal(1, #chat_frames(support));
                end)

                it('passes on at most voice_agent_chat_forward_rate messages a minute, and says so once', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_chat_forward_rate = 2 });
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    at(1000);
                    local _, response = chat_stream(SUPPORT);
                    for _ = 1, 4 do broadcast(message('abc12345', 'again')); end
                    assert.are.equal(2, #chat_frames(response));
                    local said = 0;
                    for _, entry in ipairs(logs) do
                        if entry.level == 'info' and entry.text:find('over 2 messages a minute', 1, true) then
                            said = said + 1;
                        end
                    end
                    assert.are.equal(1, said);
                    at(1060);
                    broadcast(message('abc12345', 'a minute later'));
                    assert.are.equal(3, #chat_frames(response));
                end)

                it('starts a new minute when the clock was set back', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_chat_forward_rate = 1 });
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    at(5000);
                    local _, response = chat_stream(SUPPORT);
                    broadcast(message('abc12345', 'one'));
                    broadcast(message('abc12345', 'over the minute'));
                    assert.are.equal(1, #chat_frames(response));
                    at(1400);
                    broadcast(message('abc12345', 'two'));
                    assert.are.equal(2, #chat_frames(response));
                    broadcast(message('abc12345', 'over the minute again'));
                    assert.are.equal(2, #chat_frames(response));
                end)

                it('passes on nothing that was said before the agent\'s first stream', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    broadcast(message('abc12345', 'before'));
                    local _, response = chat_stream(SUPPORT);
                    assert.are.equal(0, #chat_frames(response));
                    assert.are.same({}, forwarded());
                end)

                it('keeps what is said in the 30 s after a stream dropped, for a stream that resumes with Last-Event-ID', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    at(1000);
                    local _, first = chat_stream(SUPPORT);
                    broadcast(message('abc12345', 'one'));
                    local last_id = chat_frames(first)[1].id;
                    -- The 30 s count from the drop, not from when the stream opened.
                    at(2000);
                    first:disconnect();
                    at(2030);
                    broadcast(message('abc12345', 'two'));
                    local _, second = chat_stream(SUPPORT, { lastEventId = last_id });
                    local resumed = chat_frames(second);
                    assert.are.equal(1, #resumed);
                    assert.are_not.equal(last_id, resumed[1].id);
                    assert.are.equal(1, #chat_frames(first), 'the stream that dropped gets nothing more');
                    assert.are.equal('two', forwarded()[2].text);
                    -- No id of its own before what it missed: a drop right here must resume from the same place.
                    assert.are.equal(': open\n\n', first_chunk(second));
                end)

                it('resumes a stream that dropped before its first message, from the id that it opened with', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, first = chat_stream(SUPPORT);
                    local opened_at = stream_events(first)[1].id;
                    first:disconnect();
                    broadcast(message('abc12345', 'said during the drop'));
                    local _, second = chat_stream(SUPPORT, { lastEventId = opened_at });
                    assert.are.equal(1, #chat_frames(second));
                end)

                it('lets a stream that came back too late resume from where it started again', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    at(1000);
                    local _, first = chat_stream(SUPPORT);
                    broadcast(message('abc12345', 'one'));
                    local stale = chat_frames(first)[1].id;
                    first:disconnect();
                    at(1010);
                    broadcast(message('abc12345', 'two, kept and never asked for in time'));
                    at(1100);
                    local _, second = chat_stream(SUPPORT, { lastEventId = stale });
                    local restart = stream_events(second)[1].id;
                    assert.is_truthy(restart);
                    assert.are_not.equal(stale, restart);
                    second:disconnect();
                    at(1110);
                    broadcast(message('abc12345', 'three'));
                    local _, third = chat_stream(SUPPORT, { lastEventId = restart });
                    assert.are.equal(1, #chat_frames(third));
                    local sent = forwarded();
                    assert.are.equal('three', sent[#sent].text);
                end)

                it('keeps nothing from before a stream that started from now, also for an older id', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, first = chat_stream(SUPPORT);
                    broadcast(message('abc12345', 'one'));
                    local older_id = chat_frames(first)[1].id;
                    first:disconnect();
                    broadcast(message('abc12345', 'two'));
                    local _, second = chat_stream(SUPPORT);
                    second:disconnect();
                    local _, third = chat_stream(SUPPORT, { lastEventId = older_id });
                    assert.are.equal(0, #chat_frames(third));
                end)

                it('keeps nothing for a stream that stays away longer, and such a stream starts from now', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    at(1000);
                    local _, first = chat_stream(SUPPORT);
                    broadcast(message('abc12345', 'one'));
                    local last_id = chat_frames(first)[1].id;
                    first:disconnect();
                    at(1020);
                    broadcast(message('abc12345', 'kept, but not asked for in time'));
                    at(1031);
                    broadcast(message('abc12345', 'said to nobody'));
                    assert.are.equal(2, #forwarded());
                    local _, second = chat_stream(SUPPORT, { lastEventId = last_id });
                    assert.are.equal(0, #chat_frames(second));
                    broadcast(message('abc12345', 'now'));
                    assert.are.equal(1, #chat_frames(second));
                end)

                it('starts from now for a stream without a Last-Event-ID, or with one that it does not know', function()
                    for _, last_event_id in ipairs({ false, 'deadbeef-1', '7878787878787878-99', 'nonsense' }) do
                        mock_room = fresh_room();
                        invite_reader();
                        participant('abc12345', { 'agent-support' });
                        local _, first = chat_stream(SUPPORT);
                        broadcast(message('abc12345', 'one'));
                        first:disconnect();
                        broadcast(message('abc12345', 'two'));
                        local _, second = chat_stream(SUPPORT, { lastEventId = last_event_id or nil });
                        assert.are.equal(0, #chat_frames(second), tostring(last_event_id));
                        broadcast(message('abc12345', 'three'));
                        assert.are.equal(1, #chat_frames(second), tostring(last_event_id));
                    end
                end)

                it('resumes with the last 32 messages when more were said than it keeps', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, first = chat_stream(SUPPORT);
                    broadcast(message('abc12345', 'one'));
                    local last_id = chat_frames(first)[1].id;
                    first:disconnect();
                    for _ = 1, 33 do broadcast(message('abc12345', 'more')); end
                    local _, second = chat_stream(SUPPORT, { lastEventId = last_id });
                    local resumed = chat_frames(second);
                    assert.are.equal(32, #resumed);
                    -- 'one' was the first message, so the 33 after it are 2 to 34, and the oldest of them is gone.
                    assert.are.equal('3', resumed[1].id:match('%-(%d+)$'));
                    assert.are.equal('34', resumed[32].id:match('%-(%d+)$'));
                end)

                it('resumes with everything it kept when that is all that was missed', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, first = chat_stream(SUPPORT);
                    broadcast(message('abc12345', 'one'));
                    local last_id = chat_frames(first)[1].id;
                    first:disconnect();
                    for _ = 1, 31 do broadcast(message('abc12345', 'more')); end
                    local _, second = chat_stream(SUPPORT, { lastEventId = last_id });
                    assert.are.equal(31, #chat_frames(second));
                end)

                it('never keeps the room from delivering a message, also when passing it on fails', function()
                    invite_reader();
                    local member = participant('abc12345', { 'agent-support' });
                    member.get_presence = function() error('no presence'); end;
                    local _, response = chat_stream(SUPPORT);
                    assert.is_nil(broadcast(message('abc12345', 'hello')));
                    assert.are.equal(0, #chat_frames(response));
                    local said = false;
                    for _, entry in ipairs(logs) do
                        if entry.level == 'error' and entry.text:find('room1@conference.localhost', 1, true) then
                            said = true;
                        end
                    end
                    assert.is_true(said, 'the failure must be logged');
                end)

                it('passes nothing on, and fails nothing, for an agent that the room metadata no longer has', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, response = chat_stream(SUPPORT);
                    mock_room.jitsiMetadata.agents['agent-support'] = nil;
                    assert.is_nil(broadcast(message('abc12345', 'hello')));
                    assert.are.equal(0, #chat_frames(response));
                    assert.is_false(logged('error', 'room1@conference.localhost'));
                end)

                it('passes a message on once when the module is loaded on two hosts', function()
                    local first_instance = host_hooks['muc-broadcast-message'];
                    -- A second instance shares the store and now owns host_hooks and the routes.
                    assert(pcall(dofile, 'mod_voice_agent_component.lua'));
                    assert.are_not.equal(first_instance, host_hooks['muc-broadcast-message']);
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, response = chat_stream(SUPPORT);
                    local event = { room = mock_room; stanza = message('abc12345', 'hello') };
                    first_instance(event);
                    host_hooks['muc-broadcast-message'](event);
                    assert.are.equal(1, #chat_frames(response));
                end)
            end)

            describe('what the agent writes (POST /voice-agent/chat)', function()
                it('sends it to the room as a chat message from the agent\'s id', function()
                    invite_reader('support', 'Gretchen');
                    next_message_id = 'srv-1';
                    local res = chat_post({ conference = 'r'; agentId = 'support'; text = 'Filed as ABC-123.' });
                    assert.are.equal(200, res.status_code);
                    assert.are.same({ agentId = 'agent-support'; id = 'srv-1' }, encoded[#encoded]);
                    assert.are.equal(1, #mock_room.broadcasts);
                    local stanza = mock_room.broadcasts[1];
                    assert.are.same({ type = 'groupchat'; from = 'room1@conference.localhost/agent-support'; id = 'srv-1' },
                        stanza.attr);
                    assert.are.equal('Filed as ABC-123.', stanza:get_child_text('body'));
                    local name = stanza:get_child('display-name', 'http://jitsi.org/protocol/display-name');
                    assert.are.equal('agent', name.attr.source);
                    assert.are.equal('Gretchen', name.text);
                    assert.is_nil(stanza:get_child('reply', 'urn:xmpp:reply:0'));
                end)

                it('marks it as a reply to the message that the agent answers', function()
                    invite_reader();
                    assert.are.equal(200, chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'On it.';
                        inReplyTo = 'm-8841' }).status_code);
                    local reply = mock_room.broadcasts[1]:get_child('reply', 'urn:xmpp:reply:0');
                    assert.are.equal('m-8841', reply.attr.to);
                end)

                it('refuses a text that is missing, empty, not a string or too long', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_chat_max_length = 8 });
                    invite_reader();
                    for _, text in ipairs({ false, '', 7, '\1\2', '123456789' }) do
                        local payload = { conference = 'r'; agentId = 'agent-support' };
                        if text ~= false then payload.text = text; end
                        assert.are.equal(400, chat_post(payload).status_code, tostring(text));
                    end
                    assert.are.same({}, mock_room.broadcasts);
                    assert.are.equal(200,
                        chat_post({ conference = 'r'; agentId = 'agent-support'; text = '12345678' }).status_code);
                end)

                it('takes out of the text and of the agent\'s name what XML does not permit', function()
                    invite_reader('support', 'Gret\239\191\190chen');
                    chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'be\1ep' });
                    local stanza = mock_room.broadcasts[1];
                    assert.are.equal('beep', stanza:get_child_text('body'));
                    assert.are.equal('Gretchen',
                        stanza:get_child('display-name', 'http://jitsi.org/protocol/display-name').text);
                end)

                it('refuses more than voice_agent_chat_post_rate messages a minute with 429, and says so once', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_chat_post_rate = 2 });
                    invite_reader('one');
                    invite_reader('two');
                    at(1000);
                    local say = { conference = 'r'; agentId = 'agent-one'; text = 'again' };
                    assert.are.equal(200, chat_post(say).status_code);
                    assert.are.equal(200, chat_post(say).status_code);
                    assert.are.equal(429, chat_post(say).status_code);
                    assert.are.equal(429, chat_post(say).status_code);
                    assert.are.equal(2, #mock_room.broadcasts);
                    local said = 0;
                    for _, entry in ipairs(logs) do
                        if entry.level == 'info' and entry.text:find('more than 2 chat messages in a minute', 1, true) then
                            said = said + 1;
                        end
                    end
                    assert.are.equal(1, said);
                    assert.are.equal(200,
                        chat_post({ conference = 'r'; agentId = 'agent-two'; text = 'each agent has its own count' }).status_code);
                    at(1060);
                    assert.are.equal(200, chat_post(say).status_code);
                end)

                it('does not count a message that it refuses for another reason', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_chat_post_rate = 1 });
                    invite_reader();
                    assert.are.equal(400, chat_post({ conference = 'r'; agentId = 'agent-support'; text = '' }).status_code);
                    assert.are.equal(200, chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'hi' }).status_code);
                end)

                it('counts what the agent writes apart from what the agent is sent', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_chat_post_rate = 1;
                        voice_agent_chat_forward_rate = 1 });
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    local _, response = chat_stream(SUPPORT);
                    broadcast(message('abc12345', 'to the agent'));
                    assert.are.equal(200,
                        chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'from the agent' }).status_code);
                    assert.are.equal(1, #chat_frames(response));
                end)

                it('keeps nothing of the room\'s chat for an agent that wrote before its stream opened', function()
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    assert.are.equal(200, chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'hi' }).status_code);
                    broadcast(message('abc12345', 'before the stream'));
                    assert.are.same({}, forwarded());
                    local _, response = chat_stream(SUPPORT);
                    assert.are.equal(0, #chat_frames(response));
                    dismiss({ conference = 'r'; agentId = 'agent-support' });
                    assert.is_nil(mock_room.voice_agent_chat);
                end)

                it('never writes the text of a message to the log', function()
                    reload_with({ voice_agent_chat_enabled = true; voice_agent_chat_max_length = 40;
                        voice_agent_chat_forward_rate = 1; voice_agent_chat_post_rate = 1 });
                    invite_reader();
                    participant('abc12345', { 'agent-support' });
                    chat_stream(SUPPORT);
                    local too_long = 'PRIVATE-too-long ' .. string.rep('x', 40);
                    broadcast(message('abc12345', 'PRIVATE-passed-on'));
                    broadcast(message('abc12345', 'PRIVATE-over-the-rate'));
                    broadcast(message('abc12345', too_long));
                    local say = { conference = 'r'; agentId = 'agent-support' };
                    for _, text in ipairs({ 'PRIVATE-written', 'PRIVATE-refused', too_long }) do
                        say.text = text;
                        chat_post(say);
                    end
                    assert.is_true(#logs > 0);
                    for _, entry in ipairs(logs) do
                        assert.is_nil(entry.text:find('PRIVATE', 1, true), entry.text);
                    end
                end)

                it('refuses an inReplyTo that is not a usable message id', function()
                    invite_reader();
                    for _, id in ipairs({ 7, '', 'a\nb', 'a\239\191\190b', string.rep('i', 129) }) do
                        assert.are.equal(400, chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'hi';
                            inReplyTo = id }).status_code, tostring(id));
                    end
                    assert.are.same({}, mock_room.broadcasts);
                end)

                it('answers 404 for a room or an agent that is not there', function()
                    invite_reader();
                    assert.are.equal(404,
                        chat_post({ conference = 'missing'; agentId = 'agent-support'; text = 'hi' }).status_code);
                    assert.are.equal(404, chat_post({ conference = 'r'; agentId = 'agent-nope'; text = 'hi' }).status_code);
                    assert.are.equal(404, chat_post({ conference = 'r'; text = 'hi' }).status_code);
                end)

                it('refuses to write while anyone has end-to-end encryption on', function()
                    invite_reader();
                    table.insert(mock_room.occupants, occupant({ ['jitsi_participant_e2ee.enabled'] = 'true' }));
                    assert.are.equal(409,
                        chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'hi' }).status_code);
                    assert.are.same({}, mock_room.broadcasts);
                end)

                it('refuses to write while a participant has the agent\'s id', function()
                    invite_reader();
                    participant('agent-support');
                    local res = chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'hi' });
                    assert.are.equal(409, res.status_code);
                    assert.are.same({}, mock_room.broadcasts);
                    -- And writes again once that participant has left.
                    table.remove(mock_room.occupants);
                    assert.are.equal(200,
                        chat_post({ conference = 'r'; agentId = 'agent-support'; text = 'hi' }).status_code);
                end)

                it('is not passed on to the agents that read the chat', function()
                    invite_reader('one');
                    invite_reader('two');
                    participant('abc12345', { 'agent-one', 'agent-two' });
                    local _, one = chat_stream('conference=r&agentId=agent-one');
                    local _, two = chat_stream('conference=r&agentId=agent-two');
                    assert.are.equal(200,
                        chat_post({ conference = 'r'; agentId = 'agent-one'; text = 'hello, two' }).status_code);
                    assert.are.equal(1, #mock_room.broadcasts);
                    assert.are.equal(0, #chat_frames(one));
                    assert.are.equal(0, #chat_frames(two));
                end)
            end)
        end)
    end)
end)
