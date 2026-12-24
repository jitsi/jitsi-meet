-- Unit tests for breakout room rejoin initial metadata delivery in mod_room_metadata_component.lua
-- Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/mod_room_metadata_breakout_rejoin_spec.lua

local function new_set(items)
    local data = {}
    for _, v in ipairs(items or {}) do
        data[v] = true
    end
    return {
        contains = function(_, v) return data[v] == true end,
    }
end

local function make_host_module(host)
    local hooks = {}
    return {
        fire_event = function() return nil end,
        hook = function(_, event_name, fn)
            hooks[event_name] = hooks[event_name] or {}
            table.insert(hooks[event_name], fn)
        end,
        hooks = hooks,
        host = host,
    }
end

local function make_self_presence(room_jid, occupant_full_jid)
    local muc_x = {
        tags = { { attr = { code = '110' }, name = 'status' } },
    }
    return {
        attr = {
            from = room_jid .. '/nick1',
            to = occupant_full_jid,
        },
        get_child = function(_, name)
            if name == 'x' then
                return muc_x
            end
            return nil
        end,
        name = 'presence',
    }
end

describe("mod_room_metadata_component breakout room rejoin", function()
    local saved_loaded = {}
    local saved_preload = {}
    local saved_globals = {}

    local MAIN_MUC_HOST = "conference.test.example.com"
    local BREAKOUT_MUC_HOST = "breakout.test.example.com"
    local MAIN_VHOST = "test.example.com"

    local host_modules
    local rooms_by_jid
    local sent_stanzas
    local filter_stanza_fn

    local preload_keys = {
        'util.array',
        'util.datetime',
        'util.filters',
        'util.jid',
        'util.json',
        'util.stanza',
    }

    local global_keys = {
        'broadcastMetadata',
        'filter_session',
        'filter_stanza',
        'getMetadataJSON',
        'module',
        'on_message',
        'presence_check_status',
        'process_breakout_muc_loaded',
        'process_main_muc_loaded',
        'prosody',
        'room_created',
        'send_metadata',
    }

    setup(function()
        for _, k in ipairs(preload_keys) do
            saved_loaded[k] = package.loaded[k]
            saved_preload[k] = package.preload[k]
            package.loaded[k] = nil
        end
        for _, k in ipairs(global_keys) do
            saved_globals[k] = _G[k]
        end

        host_modules = {
            [MAIN_MUC_HOST] = make_host_module(MAIN_MUC_HOST),
            [BREAKOUT_MUC_HOST] = make_host_module(BREAKOUT_MUC_HOST),
            [MAIN_VHOST] = make_host_module(MAIN_VHOST),
        }
        rooms_by_jid = {}
        sent_stanzas = {}

        package.preload['util.array'] = function()
            return function()
                local arr = {}
                function arr:push(v)
                    self[#self + 1] = v
                    return self
                end
                return arr
            end
        end
        package.preload['util.datetime'] = function()
            return { datetime = function() return "2026-01-01T00:00:00Z" end }
        end
        package.preload['util.filters'] = function()
            return {
                add_filter = function(_, _, fn)
                    filter_stanza_fn = fn
                end,
                add_filter_hook = function(fn)
                    fn({})
                end,
            }
        end
        package.preload['util.jid'] = function()
            local function bare(j)
                if not j then return nil end
                return j:match('^([^/]+)')
            end
            return {
                bare = bare,
                node = function(j)
                    if not j then return nil end
                    return j:match('^([^@]+)')
                end,
            }
        end
        package.preload['util.json'] = function()
            return {
                encode = function() return '{"type":"room_metadata","data":{}}' end,
            }
        end
        package.preload['util.stanza'] = function()
            return {
                message = function(attr)
                    local msg = { attr = attr, children = {} }
                    function msg:tag(name, tag_attr)
                        self.children[#self.children + 1] = { attr = tag_attr, name = name }
                        return self
                    end
                    function msg:text(t)
                        self.body = t
                        return self
                    end
                    function msg:up() return self end
                    return msg
                end,
            }
        end

        _G.prosody = {
            hosts = {
                [MAIN_MUC_HOST] = { modules = { muc = {} } },
                [BREAKOUT_MUC_HOST] = { modules = { muc = {} } },
                [MAIN_VHOST] = { modules = {} },
            },
        }
        _G.presence_check_status = function(muc_x, status)
            for _, tag in ipairs(muc_x.tags or {}) do
                if tag.name == 'status' and tag.attr.code == status then
                    return true
                end
            end
            return false
        end

        local util_stub = {
            get_occupant_by_real_jid = function() return nil end,
            get_room_by_name_and_subdomain = function() return nil end,
            get_room_from_jid = function(room_jid) return rooms_by_jid[room_jid] end,
            has_invalid_xml_chars = function() return false end,
            internal_room_jid_match_rewrite = function(j) return j end,
            is_admin = function() return false end,
            is_healthcheck_room = function() return false end,
            presence_check_status = function(muc_x, status)
                for _, tag in ipairs(muc_x.tags or {}) do
                    if tag.name == 'status' and tag.attr.code == status then
                        return true
                    end
                end
                return false
            end,
            process_host_module = function(host, cb)
                if host_modules[host] then
                    cb(host_modules[host], host)
                end
            end,
            remove_invalid_xml_chars = function(s) return s end,
            room_jid_match_rewrite = function(j) return j end,
            table_add = function() end,
            table_equals = function(a, b) return a == b end,
            table_shallow_copy = function(t)
                local copy = {}
                for k, v in pairs(t) do copy[k] = v end
                return copy
            end,
        }

        _G.module = {
            context = function(_, host)
                return host_modules[host] or make_host_module(host)
            end,
            depends = function(_, dep)
                if dep == "external_services" then
                    return { get_services = function() return {} end }
                end
                return {}
            end,
            get_option_boolean = function(_, _, default) return default end,
            get_option_set = function(_, _, default) return new_set(default) end,
            get_option_string = function(_, key)
                if key == 'muc_component' then return MAIN_MUC_HOST end
                if key == 'muc_mapper_domain_base' then return MAIN_VHOST end
                if key == 'breakout_rooms_component' then return BREAKOUT_MUC_HOST end
                return nil
            end,
            hook = function() end,
            host = "metadata.test.example.com",
            log = function() end,
            require = function(_, name)
                if name == 'util' then return util_stub end
                return {}
            end,
            send = function(_, stanza)
                sent_stanzas[#sent_stanzas + 1] = stanza
            end,
            shared = function() return {} end,
        }

        dofile("mod_room_metadata_component.lua")
    end)

    teardown(function()
        for _, k in ipairs(preload_keys) do
            package.loaded[k] = saved_loaded[k]
            package.preload[k] = saved_preload[k]
        end
        for _, k in ipairs(global_keys) do
            _G[k] = saved_globals[k]
        end
    end)

    before_each(function()
        rooms_by_jid = {}
        sent_stanzas = {}
    end)

    local function create_room_on_host(host_name, room_jid)
        local occupants = {}
        local room = {
            _data = { meetingId = "meeting-1" },
            each_occupant = function()
                return pairs(occupants)
            end,
            jid = room_jid,
            occupants = occupants,
        }
        rooms_by_jid[room_jid] = room
        for _, fn in ipairs(host_modules[host_name].hooks['muc-room-created'] or {}) do
            fn({ room = room })
        end
        return room
    end

    local function fire_occupant_left(host_name, room, occupant)
        for _, fn in ipairs(host_modules[host_name].hooks['muc-occupant-left'] or {}) do
            fn({ occupant = occupant, room = room })
        end
    end

    it("clears sent_initial_metadata and re-delivers initial metadata on main room rejoin", function()
        local room_jid = "mainroom@" .. MAIN_MUC_HOST
        local room = create_room_on_host(MAIN_MUC_HOST, room_jid)
        local full_jid = "user1@" .. MAIN_VHOST .. "/res1"
        local occupant = { bare_jid = "user1@" .. MAIN_VHOST, jid = full_jid }
        room.occupants[room_jid .. '/nick1'] = occupant

        -- First join delivers initial metadata.
        filter_stanza_fn(make_self_presence(room_jid, full_jid), {})
        assert.equal(1, #sent_stanzas)
        assert.is_true(room.sent_initial_metadata[occupant.bare_jid])

        -- Occupant leaves main room -> tracking entry is cleared.
        fire_occupant_left(MAIN_MUC_HOST, room, occupant)
        assert.is_nil(room.sent_initial_metadata[occupant.bare_jid])

        -- Rejoin with the same bare JID delivers initial metadata again.
        filter_stanza_fn(make_self_presence(room_jid, full_jid), {})
        assert.equal(2, #sent_stanzas)
    end)

    it("clears sent_initial_metadata and re-delivers initial metadata on breakout room rejoin", function()
        local room_jid = "breakout1@" .. BREAKOUT_MUC_HOST
        local room = create_room_on_host(BREAKOUT_MUC_HOST, room_jid)
        local full_jid = "user1@" .. MAIN_VHOST .. "/res1"
        local occupant = { bare_jid = "user1@" .. MAIN_VHOST, jid = full_jid }
        room.occupants[room_jid .. '/nick1'] = occupant

        -- First join into breakout room delivers initial metadata.
        filter_stanza_fn(make_self_presence(room_jid, full_jid), {})
        assert.equal(1, #sent_stanzas)
        assert.is_true(room.sent_initial_metadata[occupant.bare_jid])

        -- Occupant leaves breakout room -> tracking entry must be cleared.
        fire_occupant_left(BREAKOUT_MUC_HOST, room, occupant)
        assert.is_nil(room.sent_initial_metadata[occupant.bare_jid])

        -- Rejoining the same breakout room with the same bare JID must deliver initial metadata again.
        filter_stanza_fn(make_self_presence(room_jid, full_jid), {})
        assert.equal(2, #sent_stanzas)
    end)
end)
