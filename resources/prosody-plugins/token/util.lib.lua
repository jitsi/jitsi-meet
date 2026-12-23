-- Token authentication
-- Copyright (C) 2021-present 8x8, Inc.

local have_async, async = pcall(require, "util.async");
local hex = require "util.hex";
local jwt = module:require "luajwtjitsi";
local jwk_to_pem = module:require "token/jwk".jwk_to_pem;
local jid = require "util.jid";
local json_safe = require "cjson.safe";
local path = require "util.paths";
local sha256 = require "util.hashes".sha256;
local main_util = module:require "util";
local ends_with = main_util.ends_with;
local has_invalid_xml_chars = main_util.has_invalid_xml_chars;
local http_get_with_retry = main_util.http_get_with_retry;
local extract_subdomain = main_util.extract_subdomain;
local starts_with = main_util.starts_with;
local table_shallow_copy = main_util.table_shallow_copy;
local get_room_from_jid = main_util.get_room_from_jid;
local cjson_safe  = require 'cjson.safe'
local timer = require "util.timer";
local async = require "util.async";
local serialize = require 'util.serialization'.new('debug');

local nr_retries = 3;
local ssl = require "ssl";

-- TODO: Figure out a less arbitrary default cache size.
local cacheSize = module:get_option_number("jwt_pubkey_cache_size", 128);

-- the cache for generated asap jwt tokens
local jwtKeyCache = require 'util.cache'.new(cacheSize);

local ASAPTTL_THRESHOLD = module:get_option_number('asap_ttl_threshold', 600);
local ASAPTTL = module:get_option_number('asap_ttl', 3600);
local ASAPIssuer = module:get_option_string('asap_issuer', 'jitsi');
local ASAPAudience = module:get_option_string('asap_audience', 'jitsi');
local ASAPKeyId = module:get_option_string('asap_key_id', 'jitsi');
local ASAPKeyPath = module:get_option_string('asap_key_path', '/etc/prosody/certs/asap.key');

local ASAPKey;
local f = io.open(ASAPKeyPath, 'r');

if f then
    ASAPKey = f:read('*all');
    f:close();
end

-- counts the tokens with a verified signature that flag their room claim as a
-- Lua pattern
local measure_regex_room_claim = module:measure('regex_room_claim', 'counter');

--- Tells whether a token asks for its room claim to be used as a Lua pattern,
-- which the context.room.regex field marks.
-- @param room_context the context.room value from the token
-- @return true when the room claim is a pattern
local function is_regex_room_claim(room_context)
    if type(room_context) ~= 'table' then
        return false;
    end

    return room_context['regex'] == true or room_context['regex'] == 'true';
end

-- matches a room name against a room claim that is flagged as a pattern
local match_room_pattern = module:require "token/room_pattern".match;

-- The limits of the walk over the claims of a token (see claims_problem). A real token has some tens of
-- entries and no more than five levels. The limits bound the time of the walk, and a token that goes over one
-- is refused: a check that stops early would leave the rest of the claims unchecked.
local MAX_CLAIMS_DEPTH = 32;
local MAX_CLAIMS_ENTRIES = 10000;

--- Looks at all the strings of the claims of a token: the keys and the values, at all levels. The claims can
-- be copied into a stanza (the name of the user, the features, the group), and Prosody writes a character that
-- XML 1.0 does not permit to the stream as it is. The check covers also the claims that no module copies
-- today, so that a module that copies one later gets a value that is fine.
-- The walk is iterative, so the depth of the claims does not use the stack, and it counts the entries, so the
-- time is bounded also for a table that has a reference to itself or to the same table many times.
-- @param claims the claims that jwt.verify returned
-- @return nil when the claims are fine, or the reason why the token is refused. The reason names the claim
-- of the top level that has the problem, when its name is short and has no character that XML 1.0 does not
-- permit. It has no value of a claim.
local function claims_problem(claims)
    local tables, depths, roots, top = { claims }, { 1 }, { false }, 1;
    local entries = 0;

    -- the part of a reason that names a claim of the top level
    local function where(root)
        if type(root) == 'string' and #root <= 64 and not has_invalid_xml_chars(root) then
            return ' in the claim "' .. root .. '"';
        end

        return '';
    end

    while top > 0 do
        local current, depth, root = tables[top], depths[top], roots[top];
        tables[top], depths[top], roots[top] = nil, nil, nil;
        top = top - 1;

        for key, value in pairs(current) do
            entries = entries + 1;
            if entries > MAX_CLAIMS_ENTRIES then
                return 'claims have too many entries';
            end

            -- a claim of the top level is its own root
            local claim = root or key;

            if has_invalid_xml_chars(key) or has_invalid_xml_chars(value) then
                return 'claims have a character that XML 1.0 does not permit' .. where(claim);
            end

            if type(value) == 'table' then
                if depth >= MAX_CLAIMS_DEPTH then
                    return 'claims are nested too deeply' .. where(claim);
                end
                top = top + 1;
                tables[top], depths[top], roots[top] = value, depth + 1, claim;
            end
        end
    end

    return nil;
end

local Util = {}
Util.__index = Util

-- The message of the refusal for a token that has no room claim (process_and_verify_token). The modules that count
-- such tokens (token/room_claim) compare with it.
Util.ROOM_CLAIM_MISSING_MESSAGE = "room claim is missing";

--- Constructs util class for token verifications.
-- Constructor that uses the passed module to extract all the
-- needed configurations.
-- If configuration is missing returns nil
-- @param module the module in which options to check for configs.
-- @return the new instance or nil
function Util.new(module)
    local self = setmetatable({}, Util)

    self.appId = module:get_option_string("app_id");
    self.appSecret = module:get_option_string("app_secret");
    self.asapKeyServer = module:get_option_string("asap_key_server");
    -- A URL that will return json file with a mapping between kids and public keys
    -- If the response Cache-Control header we will respect it and refresh it
    self.cacheKeysUrl = module:get_option_string("cache_keys_url");
    self.signatureAlgorithm = module:get_option_string("signature_algorithm");
    -- A session without a token is refused by default. The allow_empty_token option of the host is
    -- not read here: only a module that must let such a session through calls set_allow_empty_token.
    self.allowEmptyToken = false;

    self.cache = require"util.cache".new(cacheSize);

    --[[
        Multidomain can be supported in some deployments. In these deployments
        there is a virtual conference muc, which address contains the subdomain
        to use. Those deployments are accessible
        by URL https://domain/subdomain.
        Then the address of the room will be:
        roomName@conference.subdomain.domain. This is like a virtual address
        where there is only one muc configured by default with address:
        conference.domain and the actual presentation of the room in that muc
        component is [subdomain]roomName@conference.domain.
        These setups relay on configuration 'muc_domain_base' which holds
        the main domain and we use it to subtract subdomains from the
        virtual addresses.
        The following configurations are for multidomain setups and domain name
        verification:
     --]]

    -- optional parameter for custom muc component prefix,
    -- defaults to "conference"
    self.muc_domain_prefix = module:get_option_string(
        "muc_mapper_domain_prefix", "conference");
    -- domain base, which is the main domain used in the deployment,
    -- the main VirtualHost for the deployment
    self.muc_domain_base = module:get_option_string("muc_mapper_domain_base");
    -- The "real" MUC domain that we are proxying to
    if self.muc_domain_base then
        self.muc_domain = module:get_option_string(
            "muc_mapper_domain",
            self.muc_domain_prefix.."."..self.muc_domain_base);
    end
    -- whether domain name verification is enabled, by default it is enabled
    -- when disabled checking domain name and tenant if available will be skipped, we will check only room name.
    self.enableDomainVerification = module:get_option_boolean('enable_domain_verification', true);

    --[[
        A room claim that is flagged with context.room.regex is a pattern with
        at most one '.*' (see token/room_pattern.lib.lua). It is not a Lua
        pattern, so a match does not backtrack and its cost is linear. The
        length limit is not needed for the match time. It stays as a bound on
        the work per join and on the size of the claim in the log: a room name
        longer than the limit is not matched, and a pattern longer than the
        limit plus the two characters of '.*' cannot match and is refused.
     --]]
    self.regexEnabled = module:get_option_boolean('token_regex_enabled', true);
    self.regexRoomMaxLength = module:get_option_number('token_regex_room_max_length', 128);

    if self.appId == nil then
        module:log("error", "'app_id' must not be empty");
        return nil;
    end

    if self.appSecret == nil and self.asapKeyServer == nil and self.cacheKeysUrl == nil then
        module:log("error", "'app_secret', 'asap_key_server or 'cacheKeysUrl' must be specified");
        return nil;
    end

    -- Set defaults for signature algorithm
    if self.signatureAlgorithm == nil then
        if self.asapKeyServer ~= nil or self.cacheKeysUrl then
            self.signatureAlgorithm = "RS256"
        elseif self.appSecret ~= nil then
            self.signatureAlgorithm = "HS256"
        end
    end

    --array of accepted issuers: by default only includes our appId
    self.acceptedIssuers = module:get_option_array('asap_accepted_issuers',{self.appId})

    --array of accepted audiences: by default only includes our appId
    self.acceptedAudiences = module:get_option_array('asap_accepted_audiences',{'*'})

    self.requireRoomClaim = module:get_option_boolean('asap_require_room_claim', true);

    if (self.asapKeyServer or self.cacheKeysUrl) and not have_async then
        module:log("error", "requires a version of Prosody with util.async");
        return nil;
    end

    if self.cacheKeysUrl then
        self.cachedKeys = {};
        local update_keys_cache;
        update_keys_cache = async.runner(function (name)
            -- stop refreshing once set_asap_key_server() has replaced the key sources
            if not self.cacheKeysUrl then
                return;
            end
            local content, code, cache_for;
            content, code, cache_for = http_get_with_retry(self.cacheKeysUrl, nr_retries);
            if not self.cacheKeysUrl then
                -- the key sources were replaced while fetching
                return;
            end
            if content ~= nil then
                local keys_to_delete = table_shallow_copy(self.cachedKeys);
                -- Let's convert any certificate to public key
                for k, v in pairs(cjson_safe.decode(content) or {}) do
                    -- JWKS format
                    if k == "keys" and type(v) == "table" then
                        for _, key in ipairs(v) do
                            if key.kid then
                                self.cachedKeys[key.kid] = jwk_to_pem(key);

                                -- do not clean this key if it already exists
                                keys_to_delete[key.kid] = nil;
                            end
                        end
                    -- direct PEM mapping (Firebase)
                    elseif starts_with(v, '-----BEGIN CERTIFICATE-----') then
                        self.cachedKeys[k] = ssl.loadcertificate(v):pubkey();
                        -- do not clean this key if it already exists
                        keys_to_delete[k] = nil;
                    end
                end
                -- let's schedule the clean in an hour and a half, current tokens will be valid for an hour
                timer.add_task(90*60, function ()
                    if not self.cachedKeys then
                        return;
                    end
                    for k, _ in pairs(keys_to_delete) do
                        self.cachedKeys[k] = nil;
                    end
                end);

                if cache_for then
                    cache_for = tonumber(cache_for);
                    -- let's schedule new update 60 seconds before the cache expiring
                    if cache_for > 60 then
                        cache_for = cache_for - 60;
                    end
                    timer.add_task(cache_for, function ()
                        update_keys_cache:run("update_keys_cache");
                    end);
                else
                    -- no cache header let's consider updating in 6hours
                    timer.add_task(6*60*60, function ()
                        update_keys_cache:run("update_keys_cache");
                    end);
                end
            else
                module:log('warn', 'Failed to retrieve cached public keys code:%s', code);
                -- failed let's retry in 30 seconds
                timer.add_task(30, function ()
                    update_keys_cache:run("update_keys_cache");
                end);
            end
        end);
        update_keys_cache:run("update_keys_cache");
    end

    return self
end

--- Makes the given key server the only source of public keys: the JWKS
-- (cache_keys_url) and the app_secret read from the host config are dropped.
-- Used by the HTTP API modules that accept only tokens signed with the keys
-- from prosody_password_public_key_repo_url.
-- The cached public keys are kept: a caller can set the key server before each
-- token it verifies, and get_public_key caches a key per key server, so a key
-- from another server is never returned.
-- @param asapKeyServer the key server URL
function Util:set_asap_key_server(asapKeyServer)
    self.asapKeyServer = asapKeyServer;
    self.cacheKeysUrl = nil;
    self.cachedKeys = nil;
    self.appSecret = nil;
    -- the key server serves RSA keys, an algorithm derived from app_secret does not apply
    if not starts_with(self.signatureAlgorithm, "RS") then
        self.signatureAlgorithm = "RS256";
    end
end

function Util:set_asap_accepted_issuers(acceptedIssuers)
    self.acceptedIssuers = acceptedIssuers;
end

function Util:set_asap_accepted_audiences(acceptedAudiences)
    self.acceptedAudiences = acceptedAudiences;
end

function Util:set_asap_require_room_claim(checkRoom)
    self.requireRoomClaim = checkRoom;
end

--- Sets whether a session without a token is let through.
-- By default, process_and_verify_token refuses a session without a token, and
-- verify_room handles it as a token with no room claim, and refuses it for a room that sets
-- allowUnauthenticatedAccess to false.
-- When allowed, process_and_verify_token accepts a session without a token, and
-- verify_room lets it join a room that exists, unless the room sets
-- allowUnauthenticatedAccess to false.
-- Call it only for the checks of a client session that can join as a guest:
-- the authentication of the client (mod_auth_token) and the room join
-- (mod_token_verification). A check of a token that a request must carry, for
-- example in an HTTP API, must not call it.
-- @param allow true to let a session without a token through
function Util:set_allow_empty_token(allow)
    self.allowEmptyToken = allow == true;
    if self.allowEmptyToken then
        module:log("warn", "WARNING - empty tokens allowed");
    end
end

function Util:clear_asap_cache()
    self.cache = require"util.cache".new(cacheSize);
end

--- Returns the public key by keyID
-- @param keyId the key ID to request
-- @return the public key (the content of requested resource) or nil
function Util:get_public_key(keyId)
    -- The key server is part of the cache key, as set_asap_key_server can change it between two calls.
    -- Its length comes first, so the cache key is the same only for the same key server and kid.
    local keyServer = tostring(self.asapKeyServer);
    local cacheKey = #keyServer..'|'..keyServer..keyId;
    local content = self.cache:get(cacheKey);
    local code;
    if content == nil then
        -- If the key is not found in the cache.
        -- module:log("debug", "Cache miss for key: %s", keyId);
        local keyurl = path.join(self.asapKeyServer, hex.to(sha256(keyId))..'.pem');
        -- module:log("debug", "Fetching public key from: %s", keyurl);
        content, code = http_get_with_retry(keyurl, nr_retries);
        if content ~= nil then
            self.cache:set(cacheKey, content);
        else
            if code == nil then
                -- this is timeout after nr_retries retries
                module:log('warn', 'Timeout retrieving %s from %s', keyId, keyurl);
            end
        end
        return content;
    else
        -- If the key is in the cache, use it.
        -- module:log("debug", "Cache hit for key: %s", keyId);
        return content;
    end
end

--- Verifies token and process needed values to be stored in the session.
-- Token is obtained from session.auth_token.
-- Refuses a token whose claims have a character that XML 1.0 does not permit, or that are too large or too
-- deeply nested (see claims_problem). The session gets no claim of such a token.
-- Stores in session the following values:
-- session.jitsi_meet_room - the room name value from the token
-- session.jitsi_meet_domain - the domain name value from the token
-- session.jitsi_meet_context_user - the user details from the token
-- session.jitsi_meet_context_room - the room details from the token
-- session.jitsi_meet_context_group - the group value from the token
-- session.jitsi_meet_context_features - the features value from the token
-- @param session the current session
-- @return false and error
function Util:process_and_verify_token(session)
    if session.auth_token == nil then
        if self.allowEmptyToken then
            return true;
        else
            return false, "not-allowed", "token required";
        end
    end

    local key;
    if session.public_key then
        -- We're using an public key stored in the session
        -- module:log("debug","Public key was found on the session");
        key = session.public_key;
    elseif (self.asapKeyServer or self.cacheKeysUrl) and session.auth_token ~= nil then
        -- We're fetching an public key from an ASAP server
        local dotFirst = session.auth_token:find("%.");
        if not dotFirst then return false, "not-allowed", "Invalid token" end
        local headerPartEncoded = jwt.from_url64(session.auth_token:sub(1,dotFirst-1));
        if not headerPartEncoded then return false, "not-allowed", "Invalid token" end
        local header, err = json_safe.decode(headerPartEncoded);
        if err then
            return false, "not-allowed", "bad token format";
        end
        local kid = header["kid"];
        if kid == nil then
            return false, "not-allowed", "'kid' claim is missing";
        end
        local alg = header["alg"];
        if alg == nil then
            return false, "not-allowed", "'alg' claim is missing";
        end
        if alg.sub(alg,1,2) ~= "RS" then
            return false, "not-allowed", "'kid' claim only support with RS family";
        end

        if self.cachedKeys and self.cachedKeys[kid] then
            key = self.cachedKeys[kid];
        else
            key = self:get_public_key(kid);
        end

        if key == nil then
            return false, "not-allowed", "could not obtain public key";
        end
    elseif self.appSecret ~= nil then
        -- We're using a symmetric secret
        key = self.appSecret
    end

    if key == nil then
        return false, "not-allowed", "signature verification key is missing";
    end

    -- now verify the whole token
    local claims, msg = jwt.verify(
        session.auth_token,
        self.signatureAlgorithm,
        key,
        self.acceptedIssuers,
        self.acceptedAudiences
    )
    if claims ~= nil then
        -- Before any claim is used or stored. The text of the claim is not written to the log.
        local problem = claims_problem(claims);
        if problem then
            return false, "not-allowed", problem;
        end

        if self.requireRoomClaim then
            local roomClaim = claims["room"];
            if roomClaim == nil then
                return false, "not-authorized", Util.ROOM_CLAIM_MISSING_MESSAGE;
            end
        end

        -- Binds room name to the session which is later checked on MUC join
        session.jitsi_meet_room = claims["room"];
        -- Binds domain name to the session
        if claims["sub"] == nil then
            return false, "not-authorized", "sub claim is missing";
        end
        session.jitsi_meet_domain = claims["sub"];
        session.jitsi_meet_auth_issuer = claims["iss"];

        -- Binds the user details to the session if available
        if claims["context"] ~= nil then
          session.jitsi_meet_str_tenant = claims["context"]["tenant"];

          if claims["context"]["user"] ~= nil then
            session.jitsi_meet_context_user = claims["context"]["user"];
          end

          if claims["context"]["group"] ~= nil then
            -- Binds any group details to the session
            session.jitsi_meet_context_group = claims["context"]["group"];
          end

          if claims["context"]["features"] ~= nil then
            -- Binds any features details to the session
            session.jitsi_meet_context_features = claims["context"]["features"];
          end
          if claims["context"]["room"] ~= nil then
            session.jitsi_meet_context_room = claims["context"]["room"]

            -- the signature is verified at this point, so report the tokens
            -- that ask for their room claim to be used as a pattern
            if is_regex_room_claim(claims["context"]["room"]) then
                measure_regex_room_claim(1);
                module:log('info', 'Room claim is a pattern. tenant:%s iss:%s room:%s',
                    claims["context"]["tenant"], claims["iss"], claims["room"]);
            end
          end
        elseif claims["user_id"] then
          session.jitsi_meet_context_user = {};
          session.jitsi_meet_context_user.id = claims["user_id"];
        end

        -- fire event that token has been verified and pass the session and the decoded token
        prosody.events.fire_event('jitsi-authentication-token-verified', {
            session = session;
            claims = claims;
        });

        if session.contextRequired and claims["context"] == nil then
            return false, "not-allowed", 'jwt missing required context claim';
        end

        return true;
    else
        return false, "not-allowed", msg;
    end
end

--- Verifies room name and domain if necessary.
-- Checks configs and if necessary checks the room name extracted from
-- room_address against the one saved in the session when token was verified.
-- Also verifies domain name from token against the domain in the room_address,
-- if enableDomainVerification is enabled.
-- @param session the current session
-- @param room_address the whole room address as received
-- @return returns true in case room was verified or there is no need to verify
--         it and returns false in case verification was processed
--         and was not successful
function Util:verify_room(session, room_address)
    -- extract room name using all chars, except the not allowed ones
    local room,_,_ = jid.split(room_address);
    if room == nil then
        module:log('error', 'Unable to get name of the MUC room ? to: %s', room_address);
        return false, 'invalid-room-address', 'Room address is invalid';
    end
    local room_instance = get_room_from_jid(jid.join(room, self.muc_domain));
    if not room_instance then
        module:log('info', 'Room does not exists:%s', room);
        return false, 'room-does-not-exist', 'Room does not exist';
    end

    if session.auth_token == nil then
        -- A room that needs authentication refuses a session without a token, also when the room claim
        -- is optional or the domain check is off.
        if room_instance._data.allowUnauthenticatedAccess == false then
            return false, 'authentication-required', 'Authentication required';
        end
        if self.allowEmptyToken then
            return true;
        end
    end

    local auth_room_is_pattern = is_regex_room_claim(session.jitsi_meet_context_room);

    local auth_room = session.jitsi_meet_room;
    if auth_room then
        if type(auth_room) == 'string' then
            -- Room names are lowercase. Lowercase the room claim so that a
            -- token with uppercase letters still matches.
            auth_room = string.lower(auth_room);
        else
            module:log('warn', 'session.jitsi_meet_room not string: %s', serialize(auth_room));
        end
    end

    if not self.enableDomainVerification then
        -- if auth_room is missing, this means user is anonymous (no token for its domain) we let it through
        if auth_room and (room ~= auth_room and not ends_with(room, ']'..auth_room)) and auth_room ~= '*' then
            return false, 'room-mismatch', 'Room does not match the room from token';
        end

        return true;
    end

    local room_address_to_verify = jid.bare(room_address);
    local room_node = jid.node(room_address);
    -- parses bare room address, for multidomain expected format is:
    -- [subdomain]roomName@conference.domain
    local target_subdomain, target_room = extract_subdomain(room_node);

    -- if we have '*' as room name in token, this means all rooms are allowed
    -- so we will use the actual name of the room when constructing strings
    -- to verify subdomains and domains to simplify checks
    local room_to_check;
    if auth_room == '*' then
        -- authorized for accessing any room assign to room_to_check the actual
        -- room name
        if target_room ~= nil then
            -- we are in multidomain mode and we were able to extract room name
            room_to_check = target_room;
        else
            -- no target_room, room_address_to_verify does not contain subdomain
            -- so we get just the node which is the room name
            room_to_check = room_node;
        end
    else
        -- no wildcard, so check room against authorized room from the token
        if auth_room_is_pattern then
            if not self.regexEnabled then
                module:log('warn', 'Room claim patterns are disabled, refusing the claim: %s', auth_room);
                return false, 'invalid-regex', 'Room claim patterns are not enabled';
            end

            local match_target = target_room ~= nil and target_room or room_node;

            if #match_target > self.regexRoomMaxLength then
                module:log('warn', 'Room name is longer than %s, not matching it against a pattern: %s',
                    self.regexRoomMaxLength, match_target);
                return false, 'invalid-regex', 'Room name is too long to match against the room claim';
            end

            if type(auth_room) == 'string' and #auth_room > self.regexRoomMaxLength + 2 then
                module:log('warn', 'Room claim pattern is longer than %s, refusing it: %s...',
                    self.regexRoomMaxLength + 2, auth_room:sub(1, 32));
                return false, 'invalid-regex', 'Room claim pattern is too long';
            end

            local matches, reason = match_room_pattern(auth_room, match_target);
            if matches == nil then
                module:log('warn', 'Room claim pattern is not supported (%s): %s', reason, tostring(auth_room));
                return false, 'invalid-regex', 'Room claim pattern is not supported';
            end

            if not matches then
                -- The claim is present and does not match. This is not a
                -- missing claim, so it is refused also when the room claim is
                -- optional (asap_require_room_claim = false).
                return false, 'room-name-does-not-match', 'Room name does not match the room claim pattern.';
            end
            room_to_check = match_target;
        else
            -- not a regex
            room_to_check = auth_room;
        end

        if not room_to_check then
            if not self.requireRoomClaim then
                -- if we do not require to have the room claim, and it is missing
                -- there is no point of continue and verifying the roomName and the tenant
                return true;
            end

            return false, 'room-name-does-not-match', 'Room name cannot be matched to the one from token.';
        end
    end

    if session.jitsi_meet_str_tenant
        and string.lower(session.jitsi_meet_str_tenant) ~= session.jitsi_web_query_prefix then
        session.jitsi_meet_tenant_mismatch = true;

        if room_instance._data.allowUnauthenticatedAccess == false then
            return false;
        end

        module:log('warn', 'Tenant differs for user:%s group:%s url_tenant:%s token_tenant:%s',
            session.jitsi_meet_context_user and session.jitsi_meet_context_user.id or '',
            session.jitsi_meet_context_group,
            session.jitsi_web_query_prefix, session.jitsi_meet_str_tenant);
    end

    local auth_domain = string.lower(session.jitsi_meet_domain);
    local subdomain_to_check;
    if target_subdomain then
        if auth_domain == '*' then
            -- check for wildcard in JWT claim, allow access if found
            subdomain_to_check = target_subdomain;
        else
            -- no wildcard in JWT claim, so check subdomain against sub in token
            subdomain_to_check = auth_domain;
        end
        -- from this point we depend on muc_domain_base,
        -- deny access if option is missing
        if not self.muc_domain_base then
            module:log("warn", "No 'muc_domain_base' option set, denying access!");
            return false, 'server-missing-config', 'Misconfiguration of server';
        end

        return room_address_to_verify == jid.join(
            "["..subdomain_to_check.."]"..room_to_check, self.muc_domain);
    else
        if auth_domain == '*' then
            -- check for wildcard in JWT claim, allow access if found
            subdomain_to_check = self.muc_domain;
        else
            -- no wildcard in JWT claim, so check subdomain against sub in token
            subdomain_to_check = self.muc_domain_prefix.."."..auth_domain;
        end
        -- we do not have a domain part (multidomain is not enabled)
        -- verify with info from the token
        return room_address_to_verify == jid.join(room_to_check, subdomain_to_check);
    end
end

function Util:generateAsapToken(audience)
    if not ASAPKey then
        module:log('warn', 'No ASAP Key read, asap key generation is disabled');
        return ''
    end

    audience = audience or ASAPAudience
    local t = os.time()
    local err
    local exp_key = 'asap_exp.'..audience
    local token_key = 'asap_token.'..audience
    local exp = jwtKeyCache:get(exp_key)
    local token = jwtKeyCache:get(token_key)

    --if we find a token and it isn't too far from expiry, then use it
    if token ~= nil and exp ~= nil then
        exp = tonumber(exp)
        if (exp - t) > ASAPTTL_THRESHOLD then
            return token
        end
    end

    --expiry is the current time plus TTL
    exp = t + ASAPTTL
    local payload = {
        iss = ASAPIssuer,
        aud = audience,
        nbf = t,
        exp = exp,
    }

    -- encode
    local alg = 'RS256'
    token, err = jwt.encode(payload, ASAPKey, alg, { kid = ASAPKeyId })
    if not err then
        token = 'Bearer '..token
        jwtKeyCache:set(exp_key, exp)
        jwtKeyCache:set(token_key, token)
        return token
    else
        return ''
    end
end

return Util;
