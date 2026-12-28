local http_server = require "net.http.server";
local jid = require "util.jid";
local st = require 'util.stanza';
local timer = require "util.timer";
local http = require "net.http";
local cache = require "util.cache";
local array = require "util.array";
local is_set = require 'util.set'.is_set;
local usermanager = require 'core.usermanager';

local config_global_admin_jids = module:context('*'):get_option_set('admins', {}) / jid.prep;
local config_admin_jids = module:get_option_inherited_set('admins', {}) / jid.prep;

local http_timeout = 30;
local have_async, async = pcall(require, "util.async");
local http_headers = {
    ["User-Agent"] = "Prosody ("..prosody.version.."; "..prosody.platform..")"
};

local muc_domain_prefix = module:get_option_string("muc_mapper_domain_prefix", "conference");

-- defaults to module.host, the module that uses the utility
local muc_domain_base = module:get_option_string("muc_mapper_domain_base", module.host);

-- The "real" MUC domain that we are proxying to
local muc_domain = module:get_option_string("muc_mapper_domain", muc_domain_prefix.."."..muc_domain_base);

local escaped_muc_domain_base = muc_domain_base:gsub("%p", "%%%1");
local escaped_muc_domain_prefix = muc_domain_prefix:gsub("%p", "%%%1");
-- The pattern used to extract the target subdomain
-- (e.g. extract 'foo' from 'conference.foo.example.com')
local target_subdomain_pattern = "^"..escaped_muc_domain_prefix.."%.([^%.]+)%."..escaped_muc_domain_base;

local OUTBOUND_SIP_JIBRI_PREFIXES = { 'outbound-sip-jibri@', 'sipjibriouta@', 'sipjibrioutb@' };
local INBOUND_SIP_JIBRI_PREFIXES = { 'inbound-sip-jibri@', 'sipjibriina@', 'sipjibriina@' };
local RECORDER_PREFIXES = module:get_option_inherited_set('recorder_prefixes', { 'recorder@recorder.', 'jibria@recorder.', 'jibrib@recorder.' });
local TRANSCRIBER_PREFIXES = module:get_option_inherited_set('transcriber_prefixes', { 'transcriber@recorder.', 'transcribera@recorder.', 'transcriberb@recorder.' });

-- The JID caches are looked up for every stanza the MUC domain mapper rewrites and hold about one entry per
-- session on the shard, so they must be larger than the number of concurrent sessions; when they are smaller,
-- entries are evicted before they are used again and every stanza pays for the split and match again.
local muc_mapper_cache_size = module:get_option_number("muc_mapper_cache_size", 10000);

local split_subdomain_cache = cache.new(muc_mapper_cache_size);
local extract_subdomain_cache = cache.new(muc_mapper_cache_size);
local internal_room_jid_cache = cache.new(muc_mapper_cache_size);

-- IQs sent to a host-only virtual MUC address (e.g. disco#info to conference.foo.example.com), so that the reply from
-- the real MUC host can be given the virtual address back. Keyed by the requester's full JID and the IQ id, which
-- is what the reply is addressed with.
local roomless_iqs = cache.new(muc_mapper_cache_size);

-- Each part of a JID (node, host, resource) has at most 1023 bytes, so a valid JID has at most 3071 with the
-- two separators. The caches have a limit of entries and not of bytes, so each cache keeps a key only when it
-- has the size of what the key is: at most 3071 bytes for a JID, and at most 1023 bytes for the node that is the
-- key of extract_subdomain_cache. The [subdomain] prefix of an internal node can make it longer than a JID part.
-- Such a node is not kept.
local MAX_JID_PART_LENGTH = 1023;
local MAX_JID_LENGTH = 3 * MAX_JID_PART_LENGTH + 2;

-- Stores a value in one of the JID caches, unless the key is missing or longer than max_length bytes. The
-- callers still compute the result for such a key, it is only not kept.
-- @param max_length the longest key to keep, MAX_JID_LENGTH when not given
local function cache_set(jid_cache, key, value, max_length)
    if type(key) == 'string' and #key <= (max_length or MAX_JID_LENGTH) then
        jid_cache:set(key, value);
    end
end

local moderated_subdomains = module:get_option_set("allowners_moderated_subdomains", {})
local moderated_rooms = module:get_option_set("allowners_moderated_rooms", {})

-- The bytes that XML 1.0 does not permit in character data: the control characters other than tab, line feed
-- and carriage return.
local INVALID_XML_BYTES = '[%z\1-\8\11\12\14-\31]';
-- The UTF-8 sequences of the characters U+FFFE and U+FFFF, which XML 1.0 does not permit either.
local INVALID_XML_SEQUENCES = '\239\191[\190\191]';
-- One of the bytes above, or a byte of a character that is not ASCII. An ASCII string with no match needs no
-- change. A string with a byte that is not ASCII has to be checked for valid UTF-8.
local INVALID_XML_HINT = '[%z\1-\8\11\12\14-\31\128-\255]';
local table_unpack = table.unpack or unpack;

-- Checks whether a string is valid UTF-8. The stream of a client is UTF-8, and a string with bytes that are not
-- UTF-8 makes the stanza that has it not well-formed. Prosody has the check, and Lua 5.3 and later has utf8.len.
local utf8_valid;
do
    local have_encodings, encodings = pcall(require, 'util.encodings');
    if have_encodings and encodings.utf8 and encodings.utf8.valid then
        utf8_valid = encodings.utf8.valid;
    elseif utf8 and utf8.len then
        utf8_valid = function(str) return utf8.len(str) ~= nil; end;
    else
        utf8_valid = function() return true; end;
    end
end

-- Returns the number of bytes of the valid UTF-8 character that starts at the position i of a string, or 0 when
-- the bytes there are not the start of a valid character. A valid character is as RFC 3629 says: no overlong
-- form, no surrogate, and no value above U+10FFFF.
local function utf8_char_length(str, i)
    local b = str:byte(i);
    local length, low, high;

    if b < 0x80 then
        return 1;
    elseif b >= 0xC2 and b <= 0xDF then
        length, low, high = 2, 0x80, 0xBF;
    elseif b == 0xE0 then
        length, low, high = 3, 0xA0, 0xBF;
    elseif b == 0xED then
        length, low, high = 3, 0x80, 0x9F;
    elseif b >= 0xE1 and b <= 0xEF then
        length, low, high = 3, 0x80, 0xBF;
    elseif b == 0xF0 then
        length, low, high = 4, 0x90, 0xBF;
    elseif b >= 0xF1 and b <= 0xF3 then
        length, low, high = 4, 0x80, 0xBF;
    elseif b == 0xF4 then
        length, low, high = 4, 0x80, 0x8F;
    else
        return 0;
    end

    local second = str:byte(i + 1);
    if not second or second < low or second > high then
        return 0;
    end

    for k = 2, length - 1 do
        local continuation = str:byte(i + k);
        if not continuation or continuation < 0x80 or continuation > 0xBF then
            return 0;
        end
    end

    return length;
end

-- Removes the bytes that are not part of a valid UTF-8 character. The cost is linear: each byte is read once
-- and the valid parts are copied as runs.
local function remove_invalid_utf8(str)
    local parts, count = {}, 0;
    local run_start, i, length = 1, 1, #str;

    while i <= length do
        local char_length = utf8_char_length(str, i);

        if char_length == 0 then
            if run_start < i then
                count = count + 1;
                parts[count] = str:sub(run_start, i - 1);
            end
            i = i + 1;
            run_start = i;
        else
            i = i + char_length;
        end
    end

    if run_start <= length then
        count = count + 1;
        parts[count] = str:sub(run_start);
    end

    return table.concat(parts);
end

--- Removes the characters that XML 1.0 does not permit from a string that goes into the text or into an
--- attribute of a stanza. Prosody writes these characters to the stream as they are, and an XML 1.0 parser
--- does not accept them. A string that Prosody read from a stanza does not have them. A string from another
--- source can have them: a decoded JSON value, a claim of a token, or a field of
--- an HTTP request. For a JSON payload, call the function on the encoded string: the JSON encoders escape
--- the control characters, and write U+FFFE and U+FFFF as they are.
-- @param str the string to check
-- @return the string without those characters and without the bytes that are not valid UTF-8, a value that
-- is not a string is returned unchanged
local function remove_invalid_xml_chars(str)
    if type(str) ~= 'string' or not str:find(INVALID_XML_HINT) then
        return str;
    end

    -- Prosody does not accept text that is not valid UTF-8, so the bytes that are not part of a valid character
    -- are removed first. After this step the string is a list of whole characters.
    if not utf8_valid(str) then
        str = remove_invalid_utf8(str);
    end

    str = str:gsub(INVALID_XML_BYTES, '');

    if not str:find(INVALID_XML_SEQUENCES) then
        return str;
    end

    -- The removal of a sequence can put the bytes around it together into a new sequence. Keep the bytes in a
    -- stack, and drop the top three when they are the sequence of U+FFFE or U+FFFF. This reads each byte once,
    -- where a scan of the whole string after each removal takes a time that grows with the square of the length.
    local stack, top = {}, 0;
    for i = 1, #str do
        local b = str:byte(i);
        top = top + 1;
        stack[top] = b;
        if (b == 190 or b == 191) and top >= 3 and stack[top - 1] == 191 and stack[top - 2] == 239 then
            stack[top], stack[top - 1], stack[top - 2] = nil, nil, nil;
            top = top - 3;
        end
    end

    local parts = {};
    for i = 1, top, 4096 do
        parts[#parts + 1] = string.char(table_unpack(stack, i, math.min(i + 4095, top)));
    end

    return table.concat(parts);
end

--- Checks whether a string has a character that XML 1.0 does not permit, or bytes that are not valid UTF-8. Use
--- it for a value that the code must not change, for example a password: reject the value, do not clean it.
-- @param str the string to check
-- @return true if the string has such a character or is not valid UTF-8, false for a string without one or for a
-- value that is not a string
local function has_invalid_xml_chars(str)
    return type(str) == 'string'
        and (str:find(INVALID_XML_BYTES) ~= nil or str:find(INVALID_XML_SEQUENCES) ~= nil or not utf8_valid(str));
end

-- Utility function to split room JID to include room name and subdomain
-- (e.g. from room1@conference.foo.example.com/res returns (room1, example.com, res, foo))
local function room_jid_split_subdomain(room_jid)
    local ret = split_subdomain_cache:get(room_jid);
    if ret then
        return ret.node, ret.host, ret.resource, ret.subdomain;
    end

    local node, host, resource = jid.split(room_jid);

    local target_subdomain = host and host:match(target_subdomain_pattern);
    local cache_value = {node=node, host=host, resource=resource, subdomain=target_subdomain};
    cache_set(split_subdomain_cache, room_jid, cache_value);
    return node, host, resource, target_subdomain;
end

--- Utility function to check and convert a room JID from
--- virtual room1@conference.foo.example.com to real [foo]room1@conference.example.com
-- @param room_jid the room jid to match and rewrite if needed
-- @param stanza the stanza
-- @return returns room jid [foo]room1@conference.example.com when it has subdomain
-- otherwise room1@conference.example.com(the room_jid value untouched)
local function room_jid_match_rewrite(room_jid, stanza)
    local node, _, resource, target_subdomain = room_jid_split_subdomain(room_jid);
    if not target_subdomain then
        -- module:log("debug", "No need to rewrite out 'to' %s", room_jid);
        return room_jid;
    end
    -- Ok, rewrite room_jid  address to new format
    local new_node, new_host, new_resource;
    if node then
        new_node, new_host, new_resource = "["..target_subdomain.."]"..node, muc_domain, resource;
    else
        -- module:log("debug", "No room name provided so rewriting only host 'to' %s", room_jid);
        new_host, new_resource = muc_domain, resource;

        -- Only a request addressed to the bare host is remembered, the reply to it comes from muc_domain itself
        if stanza and stanza.name == 'iq' and not resource then
            local attr = stanza.attr;
            local type = attr.type;
            -- The sender chooses the id. An id of more than MAX_JID_PART_LENGTH bytes is not remembered, and the
            -- reply then keeps the real MUC host as its 'from'.
            if (type == 'get' or type == 'set') and attr.to == room_jid and attr.from
                    and attr.id and #attr.id <= MAX_JID_PART_LENGTH then
                roomless_iqs:set(attr.from..'\0'..attr.id, room_jid);
            end
        end
    end

    return jid.join(new_node, new_host, new_resource);
end

-- Utility function to check and convert a room JID from real [foo]room1@muc.example.com to virtual room1@muc.foo.example.com
local function internal_room_jid_match_rewrite(room_jid, stanza)
    -- a reply from the real MUC host to an IQ sent to a host-only virtual MUC address
    if room_jid == muc_domain and stanza and stanza.name == 'iq' then
        local attr = stanza.attr;
        local type = attr.type;
        if (type == 'result' or type == 'error') and attr.id and attr.to then
            local key = attr.to..'\0'..attr.id;
            local result = roomless_iqs:get(key);
            if result then
                roomless_iqs:set(key, nil);
                return result;
            end
        end
    end

    local ret = internal_room_jid_cache:get(room_jid);
    if ret then
        return ret;
    end

    local node, host, resource = jid.split(room_jid);
    if host ~= muc_domain or not node then
        -- module:log("debug", "No need to rewrite %s (not from the MUC host)", room_jid);
        cache_set(internal_room_jid_cache, room_jid, room_jid);
        return room_jid;
    end

    local target_subdomain, target_node = extract_subdomain(node);
    if not (target_node and target_subdomain) then
        -- module:log("debug", "Not rewriting... unexpected node format: %s", node);
        cache_set(internal_room_jid_cache, room_jid, room_jid);
        return room_jid;
    end

    -- Ok, rewrite room_jid address to pretty format
    ret = jid.join(target_node, muc_domain_prefix..".".. target_subdomain.."."..muc_domain_base, resource);
    cache_set(internal_room_jid_cache, room_jid, ret);
    return ret;
end

--- Finds and returns room by its jid
-- @param room_jid the room jid to search in the muc component
-- @return returns room if found or nil
function get_room_from_jid(room_jid)
    local _, host = jid.split(room_jid);
    local component = hosts[host];
    if component then
        local muc = component.modules.muc
        if muc then
            return muc.get_room_from_jid(room_jid);
        else
            return
        end
    end
end

-- Returns the room if available, work and in multidomain mode
-- @param room_name the name of the room
-- @param group name of the group (optional)
-- @return returns room if found or nil
function get_room_by_name_and_subdomain(room_name, subdomain)
    local room_address;

    -- if there is a subdomain we are in multidomain mode and that subdomain is not our main host
    if subdomain and subdomain ~= "" and subdomain ~= muc_domain_base then
        room_address = jid.join("["..subdomain.."]"..room_name, muc_domain);
    else
        room_address = jid.join(room_name, muc_domain);
    end

    return get_room_from_jid(room_address);
end

-- Returns the occupant and the room (main or one of its active breakout rooms)
-- where the given real full JID is found. Returns nil, nil if not found anywhere.
-- @param room the main room object
-- @param real_jid the full real JID to look up
-- @return occupant, found_room
function get_occupant_by_real_jid(room, real_jid)
    local occupant = room:get_occupant_by_real_jid(real_jid);
    if occupant then
        return occupant, room;
    end

    if room._data.breakout_rooms_active then
        for breakout_room_jid in pairs(room._data.breakout_rooms or {}) do
            local breakout_room = get_room_from_jid(breakout_room_jid);
            if breakout_room then
                occupant = breakout_room:get_occupant_by_real_jid(real_jid);
                if occupant then
                    return occupant, breakout_room;
                end
            end
        end
    end

    return nil, nil;
end

-- A muc-pre-invite handler that refuses every mediated invite (XEP-0045 §7.8.2) to a room. For MUC components
-- where no Jitsi flow sends one: the lobby, breakout rooms and visitor nodes. The main MUC handles invites in
-- mod_muc_lobby_rooms.
-- @param event the muc-pre-invite event
-- @return true, so that the invite is not sent
function refuse_mediated_invite(event)
    event.origin.send(st.error_reply(event.stanza, 'auth', 'forbidden', nil, event.room.jid));
    return true;
end

-- A muc-pre-decline handler that refuses every mediated decline (XEP-0045 §7.8.2.2) to a room. No Jitsi flow sends
-- one, so the room does not relay a decline from a client to another JID.
-- @param event the muc-pre-decline event
-- @return true, so that the decline is not sent
function refuse_mediated_decline(event)
    event.origin.send(st.error_reply(event.stanza, 'auth', 'forbidden', nil, event.room.jid));
    return true;
end

function async_handler_wrapper(event, handler)
    if not have_async then
        module:log("error", "requires a version of Prosody with util.async");
        return nil;
    end

    local runner = async.runner;

    -- Grab a local response so that we can send the http response when
    -- the handler is done.
    local response = event.response;
    local async_func = runner(
        function (event)
            local result = handler(event)

            -- If there is a status code in the result from the
            -- wrapped handler then add it to the response.
            if tonumber(result.status_code) ~= nil then
                response.status_code = result.status_code
            end

            -- If there are headers in the result from the
            -- wrapped handler then add them to the response.
            if result.headers ~= nil then
                response.headers = result.headers
            end

            -- Send the response to the waiting http client with
            -- or without the body from the wrapped handler.
            if result.body ~= nil then
                response:send(result.body)
            else
                response:send();
            end
        end
    )
    async_func:run(event)
    -- return true to keep the client http connection open.
    return true;
end

--- Finds the elements with the given name and namespace among the descendants of a stanza, at any depth.
--- stanza:get_child() looks only at the direct children. The search keeps the elements to visit in a list
--- and does not use recursion, so the depth of the stanza does not limit it.
-- @param stanza the stanza to search, it is not a result itself
-- @param name the name of the elements
-- @param xmlns the namespace of the elements
-- @return a list of the elements, empty when there is none. An element nearer to the top of the stanza
-- comes first, so a direct child comes before any other element.
local function find_descendants(stanza, name, xmlns)
    local found = {};
    local queue = { stanza };
    local first, last = 1, 1;

    while first <= last do
        local tags = queue[first].tags;
        queue[first] = nil;
        first = first + 1;

        for i = 1, #tags do
            local tag = tags[i];
            if tag.name == name and tag.attr.xmlns == xmlns then
                found[#found + 1] = tag;
            end
            last = last + 1;
            queue[last] = tag;
        end
    end

    return found;
end

-- A key of the user that update_presence_identity uses as an element name: a name with no namespace prefix.
local IDENTITY_KEY_PATTERN = "^[%a_][%w%-%._]*$";

--- Updates presence stanza, by adding identity node
-- @param stanza the presence stanza
-- @param user the user to which presence we are updating identity
-- @param group the group of the user to which presence we are updating identity
-- @param creator_user the user who created the user which presence we
-- are updating (this is the poltergeist case, where a user creates
-- a poltergeist), optional.
-- @param creator_group the group of the user who created the user which
-- presence we are updating (this is the poltergeist case, where a user creates
-- a poltergeist), optional.
function update_presence_identity(stanza, user, group, creator_user, creator_group)

    -- First remove any 'identity' element if it already
    -- exists, so it cannot be spoofed by a client
    stanza:maptags(
        function(tag)
            for k, v in pairs(tag) do
                if k == "name" and v == "identity" then
                    return nil
                end
            end
            return tag
        end
    );

    if not user then
        return;
    end

    stanza:tag("identity"):tag("user");
    for k, v in pairs(user) do
        -- Skip keys that are not valid XML element names (e.g. contain '<', '>').
        -- Using such keys as tag names crashes LuaXML.
        -- A key with a colon is skipped too: the part before the colon is a namespace prefix,
        -- and the element does not declare it.
        if k:match(IDENTITY_KEY_PATTERN) then
            v = remove_invalid_xml_chars(tostring(v))
            stanza:tag(k):text(v):up();
        end
    end
    stanza:up();

    -- Add the group information if it is present
    if group then
        stanza:tag("group"):text(remove_invalid_xml_chars(tostring(group))):up();
    end

    -- Add the creator user information if it is present
    if creator_user then
        stanza:tag("creator_user");
        for k, v in pairs(creator_user) do
            if k:match(IDENTITY_KEY_PATTERN) then
                stanza:tag(k):text(remove_invalid_xml_chars(tostring(v))):up();
            end
        end
        stanza:up();

        -- Add the creator group information if it is present
        if creator_group then
            stanza:tag("creator_group"):text(remove_invalid_xml_chars(tostring(creator_group))):up();
        end
    end

    stanza:up(); -- Close identity tag
end

-- Utility function to check whether feature is present and enabled. Allow
-- a feature if there are features present in the session(coming from
-- the token) and the value of the feature is true.
-- if features are missing from the token we check whether it is moderator
function is_feature_allowed(ft, features, is_moderator)
    if features then
        return features[ft] == "true" or features[ft] == true;
    else
        return is_moderator;
    end
end

--- Extracts the subdomain and room name from internal jid node [foo]room1
-- @return subdomain(optional, if extracted or nil), the room name, the customer_id in case of vpaas
function extract_subdomain(room_node)
    local ret = extract_subdomain_cache:get(room_node);
    if ret then
        return ret.subdomain, ret.room, ret.customer_id;
    end

    local subdomain, room_name = room_node:match("^%[([^%]]+)%](.+)$");

    if not subdomain then
        room_name = room_node;
    end

    local customer_id = subdomain and subdomain:match("^vpaas%-magic%-cookie%-(.*)$") or nil;
    local cache_value = { subdomain=subdomain, room=room_name, customer_id=customer_id };
    cache_set(extract_subdomain_cache, room_node, cache_value, MAX_JID_PART_LENGTH);
    return subdomain, room_name, customer_id;
end

function starts_with(str, start)
    if not str then
        return false;
    end
    return str:sub(1, #start) == start
end

function starts_with_one_of(str, prefixes)
    if not str or not prefixes then
        return false;
    end

    if is_set(prefixes) then
        -- set is a table with keys and value of true
        for k, _ in prefixes:items() do
            if starts_with(str, k) then
                return k;
            end
        end
    else
        for _, v in pairs(prefixes) do
          if starts_with(str, v) then
              return v;
          end
        end
    end

    return false
end

function ends_with(str, ending)
    if not str then
        return false;
    end

    return ending == "" or str:sub(-#ending) == ending
end

--- Returns a JWT without its signature, safe to write to the logs.
-- A token with a valid signature is a bearer credential. The header and
-- the payload alone cannot be used to authenticate.
-- @param token the JWT
-- @return 'header.payload', nil for a nil token, or '[redacted]' when the
-- value does not have the form of a JWT
function strip_jwt_signature(token)
    if token == nil then
        return nil;
    end

    local unsigned = tostring(token):match('^([^.]*%.[^.]*)%.');

    return unsigned or '[redacted]';
end

-- healthcheck rooms in jicofo starts with a string '__jicofo-health-check'
function is_healthcheck_room(room_jid)
    return starts_with(room_jid, "__jicofo-health-check");
end

--- Returns true when the given occupant nick is the Jitsi focus participant.
-- The focus occupant always joins with the resource "focus". The resource must
-- match exactly: a resource such as "x/focus" belongs to another occupant.
-- @param nick the full occupant nick (the MUC JID, e.g. room@conference.example.com/focus)
-- @return boolean
function is_focus(nick)
    if nick == nil then
        return false;
    end
    local _, _, resource = jid.split(nick);
    return resource == 'focus';
end

--- Returns true when the given bare resource/nick string is the focus nick.
-- Use this when you have only the resource part in isolation (not a full JID),
-- e.g. values read from a stats table keyed by resource.
-- @param resource  the bare resource string, e.g. "focus" or "user1"
-- @return boolean
local function is_focus_nick(resource)
    return resource == 'focus';
end

--- Returns true when the given real (non-MUC) JID belongs to the focus account.
-- Focus always authenticates with username 'focus' (e.g. focus@auth.example.com).
-- Use this when you have the actor's real JID rather than a MUC occupant JID.
-- @param real_jid  a real JID string, e.g. "focus@auth.example.com/res"
-- @return boolean
local function is_focus_jid(real_jid)
    return jid.node(real_jid) == 'focus';
end

--- Builds the full MUC room address JID from its components.
-- Uses muc_domain_prefix from module configuration (default: "conference").
-- @param room_name   the local part of the room JID (e.g. "myroom")
-- @param domain_name the base domain (e.g. "example.com")
-- @param subdomain   optional tenant subdomain; nil or "" means no prefix
-- @return the full room address string, e.g. "myroom@conference.example.com"
--         or "[tenant]myroom@conference.example.com"
function build_room_address(room_name, domain_name, subdomain)
    local room_address = jid.join(room_name, muc_domain_prefix.."."..domain_name);
    if subdomain and subdomain ~= "" then
        room_address = "["..subdomain.."]"..room_address;
    end
    return room_address;
end

--- Utility function to make an http get request and
--- retry @param retry number of times
-- @param url endpoint to be called
-- @param retry nr of retries, if retry is
-- @param auth_token value to be passed as auth Bearer
-- nil there will be no retries
-- @returns result of the http call or nil if
-- the external call failed after the last retry
function http_get_with_retry(url, retry, auth_token)
    local content, code, cache_for;
    local current_attempt = 0;
    local finished = false;
    local wait, done = async.waiter();
    local request_headers = http_headers or {}
    if auth_token ~= nil then
        request_headers['Authorization'] = 'Bearer ' .. auth_token
    end

    local function call_http()
        current_attempt = current_attempt + 1;
        local attempt = current_attempt;

        local function cb(content_, code_, response_, request_)
            if not finished and attempt == current_attempt then
                finished = true;
                code = code_;
                if code == 200 or code == 204 then
                    -- module:log("debug", "External call was successful, content %s", content_);
                    content = content_;

                    -- if there is cache-control header, let's return the max-age value
                    if response_ and response_.headers and response_.headers['cache-control'] then
                        local vals = {};
                        for k, v in response_.headers['cache-control']:gmatch('(%w+)=(%w+)') do
                          vals[k] = v;
                        end
                        -- max-age=123 will be parsed by the regex ^ to age=123
                        cache_for = vals.age;
                    end
                else
                    module:log("warn", "Error on GET request: Code %s, Content %s",
                        code_, content_);
                end
                done();
            else
                module:log("warn", "External call reply delivered after timeout from: %s", url);
            end
        end

        return http.request(url, {
            headers = request_headers,
            method = "GET"
        }, cb);
    end

    local request = call_http();

    local function cancel()
        -- TODO: This check is racey. Not likely to be a problem, but we should
        --       still stick a mutex on content / code at some point.
        if not finished then
            module:log("warn", "Timeout %s seconds making the external call to: %s", http_timeout, url);
            -- no longer present in prosody 0.11, so check before calling
            if http.destroy_request ~= nil then
                http.destroy_request(request);
            end
            if retry == nil then
                module:log("debug", "External call failed and retry policy is not set");
                finished = true;
                done();
            elseif retry ~= nil and retry < 1 then
                module:log("debug", "External call failed after retry")
                finished = true;
                done();
            else
                module:log("debug", "External call failed, retry nr %s", retry)
                retry = retry - 1;
                request = call_http()
                return http_timeout;
            end
        end
    end
    timer.add_task(http_timeout, cancel);
    wait();

    return content, code, cache_for;
end

-- Checks whether there is status in the <x node
-- @param muc_x the <x element from presence
-- @param status checks for this status
-- @returns true if the status is found, false otherwise or if no muc_x is provided.
function presence_check_status(muc_x, status)
    if not muc_x then
        return false;
    end

    for statusNode in muc_x:childtags('status') do
        if statusNode.attr.code == status then
            return true;
        end
    end

    return false;
end

-- Retrieves the focus from the room and cache it in the room object
-- @param room The room name for which to find the occupant
local function get_focus_occupant(room)
    return room:get_occupant_by_nick(room.jid..'/focus');
end

-- Checks whether the jid is moderated, the room name is in moderated_rooms
-- or if the subdomain is in the moderated_subdomains
-- @return returns on of the:
--      -> false
--      -> true, room_name, subdomain
--      -> true, room_name, nil (if no subdomain is used for the room)
function is_moderated(room_jid)
    if moderated_subdomains:empty() and moderated_rooms:empty() then
        return false;
    end

    local room_node = jid.node(room_jid);
    -- parses bare room address, for multidomain expected format is:
    -- [subdomain]roomName@conference.domain
    local target_subdomain, target_room_name = extract_subdomain(room_node);
    if target_subdomain then
        if moderated_subdomains:contains(target_subdomain) then
            return true, target_room_name, target_subdomain;
        end
    elseif moderated_rooms:contains(room_node) then
        return true, room_node, nil;
    end

    return false;
end

-- check if the room tenant starts with vpaas-magic-cookie-
-- @param room the room to check
function is_vpaas(room)
    if not room then
        return false;
    end

    -- stored check in room object if it exist
    if room.is_vpaas ~= nil then
        return room.is_vpaas;
    end

    room.is_vpaas = false;

    local node, host = jid.split(room.jid);
    if host ~= muc_domain or not node then
        return false;
    end
    local tenant, conference_name = node:match('^%[([^%]]+)%](.+)$');
    if not (tenant and conference_name) then
        return false;
    end

    if not starts_with(tenant, 'vpaas-magic-cookie-') then
        return false;
    end

    room.is_vpaas = true;
    return true;
end

-- Returns the initiator extension if the stanza is coming from a sip jigasi
function is_sip_jigasi(stanza)
    if not stanza then
        return false;
    end

    return stanza:get_child('initiator', 'http://jitsi.org/protocol/jigasi');
end

function is_transcriber(jid)
    return starts_with_one_of(jid, TRANSCRIBER_PREFIXES);
end

function get_sip_jibri_email_prefix(email)
    if not email then
        return nil;
    elseif starts_with_one_of(email, INBOUND_SIP_JIBRI_PREFIXES) then
        return starts_with_one_of(email, INBOUND_SIP_JIBRI_PREFIXES);
    elseif starts_with_one_of(email, OUTBOUND_SIP_JIBRI_PREFIXES) then
        return starts_with_one_of(email, OUTBOUND_SIP_JIBRI_PREFIXES);
    else
        return nil;
    end
end

function is_sip_jibri_join(stanza)
    if not stanza then
        return false;
    end

    local features = stanza:get_child('features');
    local email = stanza:get_child_text('email');

    if not features or not email then
        return false;
    end

    for i = 1, #features do
        local feature = features[i];
        if feature.attr and feature.attr.var and feature.attr.var == "http://jitsi.org/protocol/jibri" then
            if get_sip_jibri_email_prefix(email) then
                module:log("debug", "Occupant with email %s is a sip jibri ", email);
                return true;
            end
        end
    end

    return false
end

function is_jibri(occupant)
    return starts_with_one_of(type(occupant) == "string" and occupant or occupant.jid, RECORDER_PREFIXES)
end

-- process a host module directly if loaded or hooks to wait for its load
function process_host_module(name, callback)
    local function process_host(host)

        if host == name then
            callback(module:context(host), host);
        end
    end

    if prosody.hosts[name] == nil then
        module:log('info', 'No host/component found, will wait for it: %s', name)

        -- when a host or component is added
        prosody.events.add_handler('host-activated', process_host, -100); -- make sure everything is loaded
    else
        process_host(name);
    end
end

function table_shallow_copy(t)
    local t2 = {}
    for k, v in pairs(t) do
        t2[k] = v
    end
    return t2
end

local function table_find(tab, val)
    if not tab or val == nil then
        return nil
    end

    for i, v in ipairs(tab) do
        if v == val then
            return i
        end
    end
    return nil
end

-- Adds second table values to the first table
local function table_add(t1, t2)
    for _,v in ipairs(t2) do
       table.insert(t1, v);
    end
end

-- Returns as a first result the removed items and as a second the added items
local function table_compare(old_table, new_table)
    local removed = {}
    local added = {}
    local modified = {}

    -- Find removed items (in old but not in new)
    for id, value in pairs(old_table) do
        if new_table[id] == nil then
            table.insert(removed, id)
        elseif new_table[id] ~= value then
            table.insert(modified, id)
        end
    end

    -- Find added items (in new but not in old)
    for id, _ in pairs(new_table) do
        if old_table[id] == nil then
            table.insert(added, id)
        end
    end

    return removed, added, modified
end

local function table_equals(t1, t2)
    if t1 == nil then
        return t2 == nil;
    end
    if t2 == nil then
        return t1 == nil;
    end
    if type(t1) ~= 'table' or type(t2) ~= 'table' then
        return t1 == t2;
    end

    local removed, added, modified = table_compare(t1, t2);

    return next(removed) == nil and next(added) == nil and next(modified) == nil
end

-- Splits a string using delimiter
function split_string(str, delimiter)
    str = str .. delimiter;
    local result = array();
    for w in str:gmatch("(.-)" .. delimiter) do
        result:push(w);
    end

    return result;
end

-- send iq result that the iq was received and will be processed
function respond_iq_result(origin, stanza)
    -- respond with successful receiving the iq
    origin.send(st.iq({
        type = 'result';
        from = stanza.attr.to;
        to = stanza.attr.from;
        id = stanza.attr.id
    }));
end

-- Note: http_server.get_request_from_conn() was added in Prosody 0.12.3,
-- this code provides backwards compatibility with older versions
local get_request_from_conn = http_server.get_request_from_conn or function (conn)
    local response = conn and conn._http_open_response;
    return response and response.request or nil;
end;

-- Discover real remote IP of a session
function get_ip(session)
    local request = get_request_from_conn(session.conn);
    return request and request.ip or session.ip;
end

-- Checks whether the provided jid is in the list of admins
-- we are not using the new permissions and roles api as we have few global modules which need to be
-- refactored into host modules, as that api needs to be executed in host context
local function is_admin(_jid)
    local bare_jid = jid.bare(_jid);

    if config_global_admin_jids:contains(bare_jid) or config_admin_jids:contains(bare_jid) then
        return true;
    end
    return false;
end

-- Removes every direct child named 'nick' of the stanza, whatever its namespace.
-- remove_children matches one namespace, and without one it uses the namespace of the
-- stanza (jabber:client).
local function remove_nick_elements(stanza)
    stanza:maptags(function(tag)
        if tag.name == 'nick' then
            return nil;
        end

        return tag;
    end);
end

-- Filter out identity information (nick name, email, etc) from a presence stanza.
local function filter_identity_from_presence(orig_stanza)
    local stanza = st.clone(orig_stanza);

    remove_nick_elements(stanza);
    stanza:remove_children('email');
    stanza:remove_children('stats-id');
    local identity = stanza:get_child('identity');
    if identity then
        local user = identity:get_child('user');
        local name = identity:get_child('name');
        if user then
            user:remove_children('email');
            user:remove_children('name');
        end
        if name then
            name:remove_children('name');  -- Remove name with no namespace
        end
    end

    return stanza;
end

-- The children of a message that the client handles as an action of the room when the
-- message is from the room jid: a room subject, a moderation (apply-to, XEP-0425) and
-- a json-message. The main prosody sends the chat of visitors from the room jid.
-- They are matched by name only, the client does not check the namespace of a subject.
local ROOM_ACTION_CHILDREN = {
    ['apply-to'] = true;
    ['json-message'] = true;
    ['subject'] = true;
};

local MUC_USER_NS = 'http://jabber.org/protocol/muc#user';

-- Returns the name of the first child of the message that is a room action, or nil: one
-- of ROOM_ACTION_CHILDREN, or an x of the muc#user namespace with content, such as a
-- mediated invite or a status. The muc adds an empty x of that namespace to each private
-- message (XEP-0045), which is not a room action.
local function get_room_action_child(stanza)
    for _, child in ipairs(stanza.tags) do
        if ROOM_ACTION_CHILDREN[child.name]
            or (child.name == 'x' and child.attr.xmlns == MUC_USER_NS and #child.tags > 0) then
            return child.name;
        end
    end

    return nil;
end

return {
    OUTBOUND_SIP_JIBRI_PREFIXES = OUTBOUND_SIP_JIBRI_PREFIXES;
    INBOUND_SIP_JIBRI_PREFIXES = INBOUND_SIP_JIBRI_PREFIXES;
    RECORDER_PREFIXES = RECORDER_PREFIXES;
    extract_subdomain = extract_subdomain;
    filter_identity_from_presence = filter_identity_from_presence;
    find_descendants = find_descendants;
    is_admin = is_admin;
    is_feature_allowed = is_feature_allowed;
    is_jibri = is_jibri;
    is_healthcheck_room = is_healthcheck_room;
    is_moderated = is_moderated;
    is_sip_jibri_join = is_sip_jibri_join;
    is_sip_jigasi = is_sip_jigasi;
    is_transcriber = is_transcriber;
    is_vpaas = is_vpaas;
    get_focus_occupant = get_focus_occupant;
    get_ip = get_ip;
    get_room_from_jid = get_room_from_jid;
    get_room_by_name_and_subdomain = get_room_by_name_and_subdomain;
    get_occupant_by_real_jid = get_occupant_by_real_jid;
    get_room_action_child = get_room_action_child;
    refuse_mediated_invite = refuse_mediated_invite;
    refuse_mediated_decline = refuse_mediated_decline;
    get_sip_jibri_email_prefix = get_sip_jibri_email_prefix;
    async_handler_wrapper = async_handler_wrapper;
    build_room_address = build_room_address;
    is_focus = is_focus;
    is_focus_nick = is_focus_nick;
    is_focus_jid = is_focus_jid;
    presence_check_status = presence_check_status;
    process_host_module = process_host_module;
    has_invalid_xml_chars = has_invalid_xml_chars;
    remove_invalid_xml_chars = remove_invalid_xml_chars;
    remove_nick_elements = remove_nick_elements;
    respond_iq_result = respond_iq_result;
    room_jid_match_rewrite = room_jid_match_rewrite;
    room_jid_split_subdomain = room_jid_split_subdomain;
    internal_room_jid_match_rewrite = internal_room_jid_match_rewrite;
    update_presence_identity = update_presence_identity;
    http_get_with_retry = http_get_with_retry;
    ends_with = ends_with;
    split_string = split_string;
    starts_with = starts_with;
    starts_with_one_of = starts_with_one_of;
    strip_jwt_signature = strip_jwt_signature;
    table_add = table_add;
    table_compare = table_compare;
    table_shallow_copy = table_shallow_copy;
    table_find = table_find;
    table_equals = table_equals;
};
