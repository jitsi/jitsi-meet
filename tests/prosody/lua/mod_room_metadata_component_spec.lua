-- Unit tests for mod_room_metadata_component.lua
-- Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/
--
-- Stubs every Prosody dependency so no Prosody installation is needed. These focus on the keys that
-- clients may not set through the metadata message API: the built-in ones, the ones the
-- room_metadata_blocked_keys option adds and the ones other modules add. The integration spec
-- (mod_room_metadata_component_spec.js) covers the module against a real Prosody, with the option unset.

-- ---------------------------------------------------------------------------
-- Stubs for top-level `require`d Prosody libs
-- ---------------------------------------------------------------------------

-- Installed in package.preload only while the module loads, so they do not leak into the specs that
-- run after this one in the same busted process.
local stubs = {};

-- util.set, as far as the module uses it: new, contains and include.
local set_methods = {};
local set_mt = { __index = set_methods; __call = function(self, _, item) return (next(self._items, item)); end };
function set_methods:contains(item) return self._items[item]; end
function set_methods:include(other)
    for item in other do self._items[item] = true; end
end
local function new_set(list)
    local items = {};
    for _, item in ipairs(list or {}) do items[item] = true; end
    return setmetatable({ _items = items }, set_mt);
end
stubs['util.set'] = function() return { new = new_set }; end

-- util.json: decode returns the per-test `next_decoded` table, so no JSON parser is needed.
local next_decoded;
stubs['util.json'] = function()
    return {
        null = {},
        decode = function() return next_decoded; end,
        encode = function() return '{}'; end
    };
end

-- Outgoing message stanzas carry nothing: the tests only count them (module:send).
stubs['util.stanza'] = function()
    return {
        message = function(attr)
            local stanza = { name = 'message', attr = attr };
            function stanza:tag() return self; end
            function stanza:text() return self; end
            function stanza:up() return self; end
            return stanza;
        end
    };
end

stubs['util.array'] = function() return {}; end
stubs['util.datetime'] = function() return {}; end
stubs['util.filters'] = function() return { add_filter_hook = function() end }; end
stubs['util.jid'] = function() return {}; end

-- ---------------------------------------------------------------------------
-- Controllable stub state
-- ---------------------------------------------------------------------------

local MUC_HOST = 'conference.localhost';
local ROOM_JID = 'room1@' .. MUC_HOST;
local MODERATOR_JID = 'moderator@localhost/web';

-- The room the room lookups return.
local room;
-- The module's 'message/host' handler.
local message_fn;
-- Stanzas the module sent (module:send): one per occupant for each broadcast.
local sent = {};
-- module:shared() tables by path.
local shared_store = {};

local util_stub = {
    is_admin = function() return false; end,
    is_healthcheck_room = function() return false; end,
    get_room_from_jid = function(jid) if room and jid == room.jid then return room; end end,
    room_jid_match_rewrite = function(jid) return jid; end,
    internal_room_jid_match_rewrite = function(jid) return jid; end,
    -- Runs the callback at once, as for a host that is already loaded.
    process_host_module = function(host, callback)
        callback({ host = host; hook = function() end; fire_event = function() end }, host);
    end,
    -- the real functions are tested in util_spec.lua
    remove_invalid_xml_chars = function(text) return text; end,
    has_invalid_xml_chars = function() return false; end,
    table_equals = function(a, b) return a == b; end,
    table_shallow_copy = function(t)
        local copy = {};
        for k, v in pairs(t or {}) do copy[k] = v; end
        return copy;
    end
};

-- Option values the module is loaded with; each group of tests loads it with its own (see load_module).
local options = {};
local function option(key, default)
    if options[key] ~= nil then return options[key]; end
    if key == 'muc_component' then return MUC_HOST; end
    if key == 'muc_mapper_domain_base' then return 'localhost'; end
    return default;
end

_G.prosody = { hosts = { [MUC_HOST] = { modules = { muc = {} } } } };

_G.module = {
    host = 'metadata.localhost',
    log = function() end,
    get_option_string = function(_, key, default) return option(key, default); end,
    get_option_boolean = function(_, key, default) return option(key, default); end,
    -- As in Prosody core: the default is used only when the option is not set.
    get_option_set = function(_, key, default)
        local value = option(key, default);
        if value == nil then return nil; end
        return new_set(type(value) == 'table' and value or { value });
    end,
    shared = function(_, path)
        shared_store[path] = shared_store[path] or {};
        return shared_store[path];
    end,
    require = function(_, name)
        if name == 'util' then return util_stub; end
    end,
    depends = function() return { get_services = function() return {}; end }; end,
    hook = function(_, event, fn)
        if event == 'message/host' then message_fn = fn; end
    end,
    -- No handler of 'jitsi-metadata-allow-moderation': the default moderator-only check applies.
    context = function() return { fire_event = function() end; hook = function() end }; end,
    send = function(_, stanza) table.insert(sent, stanza); end
};

-- ---------------------------------------------------------------------------
-- Load the module under test
-- ---------------------------------------------------------------------------

local function load_module(with_options)
    options = with_options;
    shared_store = {};
    message_fn = nil;

    local saved = {};
    for name, loader in pairs(stubs) do
        saved[name] = { preload = package.preload[name], loaded = package.loaded[name] };
        package.preload[name] = loader;
        package.loaded[name] = nil;
    end

    local ok, err = pcall(dofile, 'mod_room_metadata_component.lua');

    for name, previous in pairs(saved) do
        package.preload[name] = previous.preload;
        package.loaded[name] = previous.loaded;
    end
    assert(ok, err);
    assert(message_fn, "mod_room_metadata_component did not hook 'message/host'");
end

-- ---------------------------------------------------------------------------
-- Test helpers
-- ---------------------------------------------------------------------------

-- A room whose only occupant is a moderator.
local function fresh_room()
    local moderator = { role = 'moderator'; jid = MODERATOR_JID; bare_jid = 'moderator@localhost' };
    return {
        jid = ROOM_JID;
        jitsiMetadata = {};
        _data = {};
        get_occupant_by_real_jid = function(_, real_jid)
            if real_jid == MODERATOR_JID then return moderator; end
        end;
        each_occupant = function()
            local done = false;
            return function()
                if done then return nil; end
                done = true;
                return ROOM_JID .. '/moderator', moderator;
            end;
        end;
    };
end

-- Sends a metadata update for the key as the moderator; returns what the handler answers.
local function write(key, data)
    next_decoded = { key = key; data = data };
    local update = { attr = { room = ROOM_JID }; get_text = function() return '{}'; end };
    return message_fn({
        origin = { jitsi_web_query_room = 'room1' };
        stanza = {
            attr = { from = MODERATOR_JID; to = 'metadata.localhost' };
            get_child = function(_, name, xmlns)
                if name == 'room_metadata' and xmlns == 'http://jitsi.org/jitmeet' then return update; end
            end;
        };
    });
end

-- The write is refused: nothing is stored and nothing is broadcast.
local function assert_refused(key)
    sent = {};
    assert.is_false(write(key, 'value'), key);
    assert.is_nil(room.jitsiMetadata[key], key);
    assert.are.equal(0, #sent, key);
end

-- The write is stored and broadcast to the one occupant.
local function assert_stored(key)
    sent = {};
    assert.is_true(write(key, 'value'), key);
    assert.are.equal('value', room.jitsiMetadata[key], key);
    assert.are.equal(1, #sent, key);
end

-- The module's built-in blocked keys.
local BUILT_IN_KEYS = {
    'agents', 'allownersEnabled', 'asyncTranscription', 'audioTranslationAvailable',
    'audioTranslationListenerCounts', 'audioTranslationRequests', 'conferencePresetsServiceEnabled',
    'dialinEnabled', 'moderators', 'participants', 'participantsSoftLimit', 'recordingParams', 'services',
    'transcriberType', 'transcription', 'translation', 'visitorsEnabled'
};

-- A key that only a deployment's room_metadata_blocked_keys blocks.
local DEPLOYMENT_KEY = 'deploymentKey';

-- ---------------------------------------------------------------------------
-- Tests
-- ---------------------------------------------------------------------------

describe('mod_room_metadata_component blocked keys', function()
    for _, config in ipairs({
        { name = 'without room_metadata_blocked_keys'; options = {} },
        { name = 'with room_metadata_blocked_keys set to one extra key';
            options = { room_metadata_blocked_keys = { DEPLOYMENT_KEY } }; blocks_deployment_key = true },
        { name = 'with room_metadata_blocked_keys set to an empty list';
            options = { room_metadata_blocked_keys = {} } }
    }) do
        describe(config.name, function()
            before_each(function()
                load_module(config.options);
                room = fresh_room();
            end)

            for _, key in ipairs(BUILT_IN_KEYS) do
                it('refuses a moderator\'s write to the built-in key "' .. key .. '"', function()
                    assert_refused(key);
                end)
            end

            it('refuses a key that another module blocks', function()
                shared_store['/*/room_metadata/blocked_keys'].otherModuleKey = true;
                assert_refused('otherModuleKey');
            end)

            it('stores and broadcasts a key that is not blocked', function()
                assert_stored('myKey');
            end)

            if config.blocks_deployment_key then
                it('refuses the key that the option adds', function()
                    assert_refused(DEPLOYMENT_KEY);
                end)
            else
                it('stores the key that only the option would block', function()
                    assert_stored(DEPLOYMENT_KEY);
                end)
            end
        end)
    end
end)
