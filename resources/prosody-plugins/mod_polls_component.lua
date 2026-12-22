-- This module provides persistence for the "polls" feature,
-- by keeping track of the state of polls in each room, and sending
-- that state to new participants when they join.

local it = require 'util.iterators';
local json = require 'cjson.safe';
local array = require 'util.array';
local st = require("util.stanza");
local jid = require "util.jid";
local util = module:require("util");

local NS_NICK = 'http://jabber.org/protocol/nick';
local get_room_by_name_and_subdomain = util.get_room_by_name_and_subdomain;
local get_room_from_jid = util.get_room_from_jid;
local get_occupant_by_real_jid = util.get_occupant_by_real_jid;
local is_healthcheck_room = util.is_healthcheck_room;
local internal_room_jid_match_rewrite = util.internal_room_jid_match_rewrite;
local remove_invalid_xml_chars = util.remove_invalid_xml_chars;
local has_invalid_xml_chars = util.has_invalid_xml_chars;
local table_compare = util.table_compare;

-- Advertised on the main virtual host (with mod_features_identity), so clients show these options only where this
-- module enforces them.
local SINGLE_ANSWER_FEATURE = 'http://jitsi.org/protocol/polls#single_answer';
local CLOSE_FEATURE = 'http://jitsi.org/protocol/polls#close';

local POLLS_LIMIT = 128;
local POLL_PAYLOAD_LIMIT = 1024;

local main_virtual_host = module:get_option_string('muc_mapper_domain_base');
if not main_virtual_host then
    module:log('warn', 'No muc_mapper_domain_base option set.');
    return;
end
local muc_domain_prefix = module:get_option_string('muc_mapper_domain_prefix', 'conference');

-- this is the main virtual host of the main prosody that this vnode serves
local main_domain = module:get_option_string('main_domain');
-- only the visitor prosody has main_domain setting
local is_visitor_prosody = main_domain ~= nil;


local function validate_polls(data)
    if type(data) ~= 'table' then
        return false;
    end
    if data.type ~= 'polls' or type(data.pollId) ~= 'string' then
        return false;
    end
    -- The characters that XML 1.0 does not permit are removed from the text that goes into a stanza. Refuse such an
    -- id, so that two ids cannot become one id in that text.
    if has_invalid_xml_chars(data.pollId) then
        return false;
    end
    if data.command == 'close-poll' then
        return true;
    end
    if data.command ~= 'new-poll' and data.command ~= 'answer-poll' then
        return false;
    end
    if type(data.answers) ~= 'table' or #data.answers == 0 then
        return false;
    end

    if data.command == "new-poll" then
        if type(data.question) ~= 'string' then
            return false;
        end

        if data.singleAnswer ~= nil and type(data.singleAnswer) ~= 'boolean' then
            return false;
        end

        for _, answer in ipairs(data.answers) do
            if type(answer) ~= "table" or type(answer.name) ~= "string" then
                return false;
            end
        end

        return true;
    elseif data.command == "answer-poll" then
        for _, answer in ipairs(data.answers) do
            if type(answer) ~= "boolean" then
                return false;
            end
        end

        return true;
    end

    return false;
end

--- Returns a table having occupant id, occupant name and the bare jid of the occupant (real_jid).
--- If the id cannot be extracted from nick a nil value is returned same and for name
--- The occupant id is the nick, which another occupant can take once this one has left. So a poll keeps the real jid
--- of its creator and of each voter as well. It stays on the server: old-polls and the visitor node updates copy only
--- the public fields of a poll.
local function get_occupant_details(occupant)
    if not occupant then
        return nil
    end
    local presence = occupant:get_presence();
    local occupant_name;
    if presence then
        occupant_name = presence:get_child_text('nick', NS_NICK);
    end
    local _, _, occupant_id = jid.split(occupant.nick)
    if not occupant_id then
        return nil
    end
    return { ["occupant_id"] = occupant_id, ["occupant_name"] = occupant_name, ["real_jid"] = occupant.bare_jid }
end

--- Returns the room and the voter id of a vote forwarded by a visitor node, which sends it from the voter's
--- jid in the room on the visitor node, e.g. room@conference.v1.meet.jitsi/<occupant-id> (see 'answer-poll' in mod_fmuc).
--- Returns nil when the sender is not in a room the visitor node is connected to.
local function get_vnode_room_and_voter(from)
    local room_node, host, occupant_id = jid.split(from);
    local prefix = muc_domain_prefix..'.';
    if not room_node or not occupant_id or host:sub(1, #prefix) ~= prefix then
        return nil;
    end
    local room = get_room_from_jid(jid.join(room_node, muc_domain_prefix..'.'..main_virtual_host));
    -- mod_visitors_component keys _connected_vnodes as <vnode>.meet.jitsi (see connect_vnode_received), so this
    -- finds only visitor nodes with that domain
    if not room or not room._connected_vnodes or room._connected_vnodes:get(host:sub(#prefix + 1)) == nil then
        return nil;
    end
    return room, occupant_id;
end

local function send_polls_message(room, data_str, to)
    local stanza = st.message({
        from = module.host,
        to = to
    })
    :tag("json-message", { xmlns = "http://jitsi.org/jitmeet" })
    -- the data has strings of a client, which can have characters that XML 1.0 does not permit
    :text(remove_invalid_xml_chars(data_str))
    :up();
    room:route_stanza(stanza);
end

local function send_polls_message_to_all(room, data_str)
    for _, room_occupant in room:each_occupant() do
        -- in case of visitor node send only to visitors
        if not is_visitor_prosody or room_occupant.role == 'visitor' then
            send_polls_message(room, data_str, room_occupant.jid);
        end
    end
end

    -- Keeps track of the current state of the polls in each room,
    -- by listening to "new-poll" and "answer-poll" messages,
    -- and updating the room poll data accordingly.
    -- This mirrors the client-side poll update logic.
    module:hook('message/host', function(event)
        local session, stanza = event.origin, event.stanza;

        -- we are interested in all messages without a body that are not groupchat
        if stanza.attr.type == 'groupchat' or stanza:get_child('body') then
            return;
        end

        local json_message = stanza:get_child('json-message', 'http://jitsi.org/jitmeet')
            or stanza:get_child('json-message');
        if not json_message then
            return;
        end

        local room;
        local occupant;
        local vnode_voter_id;
        if session.type == 's2sin' then
            room, vnode_voter_id = get_vnode_room_and_voter(stanza.attr.from);
            if not room then
                module:log('warn', 'Poll msg %s not from a visitor node connected to the room', stanza);
                return true;
            end
        else
            local main_room = get_room_by_name_and_subdomain(session.jitsi_web_query_room, session.jitsi_web_query_prefix);
            local occupant_jid = stanza.attr.from;

            if not main_room then
                module:log('warn', 'No main room found for %s %s', session.jitsi_web_query_room, session.jitsi_web_query_prefix);
                return;
            end

            local found_room;
            occupant, found_room = get_occupant_by_real_jid(main_room, occupant_jid);
            room = found_room or main_room;

            if not occupant then
                module:log('error', 'Occupant sending poll msg %s was not found in room %s', occupant_jid, room.jid)
                return;
            end
        end

        if not room then
            module:log('warn', 'No room found for %s %s', session.jitsi_web_query_room, session.jitsi_web_query_prefix);
            return;
        end

        local json_message_text = json_message:get_text();
        if string.len(json_message_text) >= POLL_PAYLOAD_LIMIT then
            module:log('error', 'Poll payload too large, discarding. Sender: %s to:%s', stanza.attr.from, stanza.attr.to);
            return true;
        end

        local data, error = json.decode(json_message_text);
        if error then
            module:log('error', 'Error decoding data error:%s Sender: %s to:%s', error, stanza.attr.from, stanza.attr.to);
            return true;
        end

        if not data or (data.command ~= "new-poll" and data.command ~= "answer-poll"
                and data.command ~= "close-poll") then
            return;
        end

        if not validate_polls(data) then
            module:log('error', 'Invalid poll data. Sender: %s (%s)', stanza.attr.from, json_message_text);
            return true;
        end

        local occupant_details;
        if session.type ~= 's2sin' then
            local occupant_jid = stanza.attr.from;
            occupant_details = get_occupant_details(occupant)
            if not occupant_details then
                module:log("error", "Cannot retrieve poll creator or voter id and name for %s from %s",
                    occupant.jid, room.jid)
                return
            end
        else
            -- this is a vote from a visitor node connected to the room, we will trust the name it sends
            -- the visitor node checks the voter itself, so here the voter id belongs to that node
            occupant_details = {
                occupant_id = vnode_voter_id;
                occupant_name = data.senderName;
                real_jid = jid.host(stanza.attr.from);
            };
        end

        if data.command == "new-poll" then
            -- visitors cannot create polls, so visitor nodes only forward answers
            if is_visitor_prosody or session.type == 's2sin' then
                module:log("error", "Poll cannot be created on visitor node.");
                if session.type ~= 's2sin' then
                    session.send(st.error_reply(stanza, 'cancel', 'not-allowed', 'Poll cannot be created by visitor node'));
                end
                return true;
            end

            local poll_creator = occupant_details;

            if room.polls.count >= POLLS_LIMIT then
                module:log("error", "Too many polls created in %s", room.jid)
                return true;
            end

            if room.polls.by_id[data.pollId] ~= nil then
                module:log("error", "Poll already exists: %s", data.pollId);
                session.send(st.error_reply(stanza, 'cancel', 'not-allowed', 'Poll already exists'));
                return true;
            end

            if room.jitsiMetadata and room.jitsiMetadata.permissions
                and room.jitsiMetadata.permissions.pollCreationRestricted
                and not is_feature_allowed('create-polls', session.jitsi_meet_context_features) then
                    session.send(st.error_reply(stanza, 'cancel', 'not-allowed', 'Creation of polls not allowed for user'));
                    return true;
            end

            local answers = {}
            local compact_answers = {}
            for i, a in ipairs(data.answers) do
                table.insert(answers, { name = a.name });
                table.insert(compact_answers, { key = i, name = a.name});
            end

            local poll = {
                pollId = data.pollId,
                senderId = poll_creator.occupant_id,
                senderName = poll_creator.occupant_name,
                question = data.question,
                answers = answers,
                -- a voter can choose only one answer of such a poll
                singleAnswer = data.singleAnswer == true or nil,
                -- not sent to clients, see get_occupant_details
                creator_jid = poll_creator.real_jid,
                -- voter id -> real jid of the voter, not sent to clients
                voter_jids = {}
            };

            room.polls.by_id[data.pollId] = poll
            table.insert(room.polls.order, poll)
            room.polls.count = room.polls.count + 1;

            local pollData = {
                event = event,
                room = room,
                poll = {
                    pollId = data.pollId,
                    senderId = poll_creator.occupant_id,
                    senderName = poll_creator.occupant_name,
                    question = data.question,
                    answers = compact_answers,
                    singleAnswer = poll.singleAnswer
                }
            }

            -- now send message to all participants
            -- Only relay the sanitized answers (name only) so no unexpected
            -- fields from the sender's payload are forwarded to participants.
            data.answers = answers;
            data.singleAnswer = poll.singleAnswer;
            data.senderId = poll_creator.occupant_id;
            data.type = 'polls';
            local json_msg_str, error = json.encode(data);
            if not json_msg_str then
                module:log('error', 'Error encoding data room:%s error:%s', room.jid, error);
            end
            send_polls_message_to_all(room, json_msg_str);

            module:context(jid.host(room.jid)):fire_event('poll-created', pollData);
        elseif data.command == "answer-poll" then
            local poll = room.polls.by_id[data.pollId];
            if poll == nil then
                module:log("warn", "answering inexistent poll %s", data.pollId);
                return;
            end

            if poll.closed then
                module:log('warn', 'Answer for closed poll %s', data.pollId);
                if session.type ~= 's2sin' then
                    session.send(st.error_reply(stanza, 'cancel', 'not-allowed', 'Poll is closed'));
                end
                return true;
            end

            if #data.answers ~= #poll.answers then
                module:log("warn", "answering poll %s with mismatched answer count. Sender: %s",
                    data.pollId, stanza.attr.from);
                return true;
            end

            if poll.singleAnswer then
                -- Keep only the first chosen answer instead of dropping the vote. The voter's
                -- client has already registered the vote and gets no error reply, so storing and
                -- broadcasting this one keeps every client, the voter's included, consistent with
                -- the server, also clients that do not know about singleAnswer.
                local kept = false;
                local dropped = false;
                local single = {};
                for idx, vote_flag in ipairs(data.answers) do
                    if vote_flag and not kept then
                        single[idx] = true;
                        kept = true;
                    else
                        if vote_flag then
                            dropped = true;
                        end
                        single[idx] = false;
                    end
                end
                if dropped then
                    module:log('debug', 'More than one answer for single answer poll %s, keeping the first. Sender: %s',
                        data.pollId, stanza.attr.from);
                end
                data.answers = single;
            end

            local voter = occupant_details;

            -- A poll created before a reload of this module has no voter jids.
            if not poll.voter_jids then
                poll.voter_jids = {};
            end

            -- The voter id is a nick, which another occupant can take once the voter has left.
            local voter_jid = poll.voter_jids[voter.occupant_id];
            if voter_jid and voter_jid ~= voter.real_jid then
                module:log('warn', 'Answer for poll %s from %s, the voter id %s is of another voter',
                    data.pollId, stanza.attr.from, voter.occupant_id);
                if session.type ~= 's2sin' then
                    session.send(st.error_reply(stanza, 'cancel', 'not-allowed', 'Answer not allowed'));
                end
                return true;
            end

            -- Capture the voter's current vote state so we can detect changes.
            local previous_answers = {};
            for idx, answer in ipairs(poll.answers) do
                previous_answers[idx] = false;
                if answer.voters then
                    for _, v in ipairs(answer.voters) do
                        if v.id == voter.occupant_id then
                            previous_answers[idx] = true;
                            break;
                        end
                    end
                end
            end

            -- Skip processing if the vote is identical to the previous one.
            local vote_changed = false;
            for idx, vote_flag in ipairs(data.answers) do
                if previous_answers[idx] ~= vote_flag then
                    vote_changed = true;
                    break;
                end
            end
            if not vote_changed then
                return true;
            end

            -- A voter that took back their vote has nothing left in the poll, so the voter id is free again.
            local votes = false;
            for _, vote_flag in ipairs(data.answers) do
                if vote_flag then
                    votes = true;
                    break;
                end
            end
            poll.voter_jids[voter.occupant_id] = votes and voter.real_jid or nil;

            -- Remove any previous votes by this voter before recording new ones,
            -- preventing duplicate votes for the same option.
            for _, answer in ipairs(poll.answers) do
                if answer.voters then
                    local filtered = {};
                    for _, v in ipairs(answer.voters) do
                        if v.id ~= voter.occupant_id then
                            table.insert(filtered, v);
                        end
                    end
                    answer.voters = filtered;
                end
            end

            local answers = {};
            for vote_option_idx, vote_flag in ipairs(data.answers) do
                local answer = poll.answers[vote_option_idx]

                table.insert(answers, {
                    key = vote_option_idx,
                    value = vote_flag,
                    name = answer.name,
                });

                if vote_flag then
                    local voters = answer.voters;
                    if not voters then
                        answer.voters = {};
                        voters = answer.voters;
                    end

                    table.insert(voters, {
                        id = voter.occupant_id;
                        name = vote_flag and voter.occupant_name or nil;
                    });
                end
            end

            local answerData = {
                data = data,
                event = event,
                room = room,
                pollId = poll.pollId,
                voterName = voter.occupant_name,
                voterId = voter.occupant_id,
                answers = answers,
            }

            data.senderId = voter.occupant_id;
            data.senderName = voter.occupant_name;
            data.type = 'polls';
            local json_msg_str, error = json.encode(data);
            if not json_msg_str then
                module:log('error', 'Error encoding data room:%s error:%s', room.jid, error);
                return;
            end
            send_polls_message_to_all(room, json_msg_str);

            module:context(jid.host(room.jid)):fire_event('answer-poll',  answerData);
        elseif data.command == "close-poll" then
            -- A visitor node learns about a closed poll from the main prosody, see jitsi-polls-update.
            if session.type == 's2sin' or is_visitor_prosody then
                module:log('warn', 'Poll cannot be closed from a visitor node, room:%s', room.jid);
                if session.type ~= 's2sin' then
                    session.send(st.error_reply(stanza, 'cancel', 'not-allowed', 'Poll cannot be closed from a visitor node'));
                end
                return true;
            end

            local poll = room.polls.by_id[data.pollId];
            if poll == nil then
                module:log("warn", "closing inexistent poll %s", data.pollId);
                return true;
            end

            -- Only the creator of the poll and a moderator can close it. The creator id is a nick, which another
            -- occupant can take once the creator has left, so the real jid has to match as well.
            local is_creator = poll.senderId == occupant_details.occupant_id
                and poll.creator_jid ~= nil and poll.creator_jid == occupant_details.real_jid;
            if not is_creator and occupant.role ~= 'moderator' then
                session.send(st.error_reply(stanza, 'cancel', 'not-allowed', 'Closing the poll not allowed'));
                return true;
            end

            if poll.closed then
                return true;
            end

            poll.closed = true;

            -- No answers: the occupants here have them from the answer-poll broadcasts. Only a visitor node, that
            -- may have taken votes the main prosody refused, sends them (see jitsi-polls-update).
            local json_msg_str, error = json.encode({
                command = 'close-poll',
                pollId = data.pollId,
                senderId = occupant_details.occupant_id,
                type = 'polls'
            });
            if not json_msg_str then
                module:log('error', 'Error encoding data room:%s error:%s', room.jid, error);
                return true;
            end
            send_polls_message_to_all(room, json_msg_str);

            module:context(jid.host(room.jid)):fire_event('poll-closed', { room = room; pollId = data.pollId; });
        end

    return true;
end);

--- On a visitor node, keeps the voter jids of a poll in step with the answers that came from the main prosody.
--- A voter id there is a nick in the main room or on another visitor node, which a visitor here may have as well,
--- so these voters get main_domain, which is never the jid of a visitor here. A voter that this node took keeps
--- their jid, and a voter that no longer votes in the main prosody's answers is dropped.
local function track_main_voters(poll)
    if not poll.voter_jids then
        poll.voter_jids = {};
    end

    local voting = {};
    for _, answer in ipairs(poll.answers or {}) do
        if type(answer.voters) == 'table' then
            for _, v in ipairs(answer.voters) do
                if type(v.id) == 'string' then
                    voting[v.id] = true;
                end
            end
        end
    end

    for id, voter_jid in pairs(poll.voter_jids) do
        if voter_jid == main_domain and not voting[id] then
            poll.voter_jids[id] = nil;
        end
    end
    for id in pairs(voting) do
        if not poll.voter_jids[id] then
            poll.voter_jids[id] = main_domain;
        end
    end
end

-- Find in which poll in newPolls we have updated answers
-- @returns poll, senderId, array of boolean values for the answers of this sender
function find_updated_poll(oldPolls, newPolls)
    for _, v in pairs(newPolls) do
        local existing_poll = oldPolls[v.pollId];
        local senderId;

        for idx, newAnswer in ipairs(v.answers) do
            -- let's examine now the voters
            -- Create lookup tables using id as key for efficient searching
            local oldLookup = {}
            local newLookup = {}

            -- Build lookup table for old array
            if existing_poll.answers[idx].voters then
                for _, element in ipairs(existing_poll.answers[idx].voters) do
                    oldLookup[element.id] = element
                end
            end

            -- Build lookup table for new array
            if newAnswer.voters then
                for _, element in ipairs(newAnswer.voters) do
                    newLookup[element.id] = element
                end
            end

            -- Find removed elements (in old but not in new)
            if existing_poll.answers[idx].voters then
                for _, element in ipairs(existing_poll.answers[idx].voters) do
                    if not newLookup[element.id] then
                        senderId = element.id;
                    end
                end
            end

            -- Find added elements (in new but not in old)
            if newAnswer.voters then
                for _, element in ipairs(newAnswer.voters) do
                    if not oldLookup[element.id] then
                        senderId = element.id;
                    end
                end
            end
        end

        if senderId ~= nil then
            -- an array of true/false values for this sender
            local senderAnswers = {};
            for idx, newAnswer in ipairs(v.answers) do
                senderAnswers[idx] = false;
                if newAnswer.voters then
                    for _, element in ipairs(newAnswer.voters) do
                        if element.id == senderId then
                            senderAnswers[idx] = true;
                        end
                    end
                end
            end

            return v, senderId, senderAnswers;
        end
    end
end

local setup_muc_component = function(host_module, host)
    -- Sets up poll data in new rooms.
    host_module:hook("muc-room-created", function(event)
        local room = event.room;
        if is_healthcheck_room(room.jid) then return end
        room.polls = {
            by_id = {};
            order = {};
            count = 0;
        };
    end);

    -- Sends the current poll state to new occupants after joining a room.
    host_module:hook("muc-occupant-joined", function(event)
        local room = event.room;
        if is_healthcheck_room(room.jid) then return end
        if room.polls == nil or #room.polls.order == 0 then
            return
        end

        local data = {
            command = "old-polls",
            polls = {},
            type = 'polls'
        };
        for i, poll in ipairs(room.polls.order) do
            data.polls[i] = {
                pollId = poll.pollId,
                senderId = poll.senderId,
                senderName = poll.senderName,
                question = poll.question,
                answers = poll.answers,
                singleAnswer = poll.singleAnswer,
                closed = poll.closed
            };
        end

        local json_msg_str, error = json.encode(data);
        if not json_msg_str then
            module:log('error', 'Error encoding data room:%s error:%s', room.jid, error);
        end
        send_polls_message(room, json_msg_str, event.occupant.jid);
    end);

    -- Handles poll updates coming for a visitor node, the event contain polls structure
    -- like 'old-polls' one
    host_module:hook('jitsi-polls-update', function(event)
        local polls_command, room = event.polls, event.room;
        -- this is the initial state coming from the main prosody when only jicofo is in the room
        if room.polls.count == 0 and it.count(room:each_occupant()) == 1 then
            for i, v in ipairs(polls_command.polls) do
                room.polls.by_id[v.pollId] = v;
                table.insert(room.polls.order, v);
                room.polls.count = room.polls.count + 1;
                track_main_voters(v);
            end

            return;
        end

        -- the polls that the main prosody closed, the update may also carry a new poll or a vote
        local closed_any = false;
        for _, v in pairs(polls_command.polls) do
            local existing_poll = room.polls.by_id[v.pollId];

            if existing_poll and v.closed and not existing_poll.closed then
                closed_any = true;
                existing_poll.closed = true;
                -- the main prosody's answers, without a vote taken here that it refused as the poll was closed
                existing_poll.answers = v.answers;
                track_main_voters(existing_poll);

                local json_msg_str, error = json.encode({
                    answers = v.answers,
                    command = 'close-poll',
                    pollId = v.pollId,
                    roomJid = internal_room_jid_match_rewrite(room.jid),
                    type = 'polls'
                });
                if json_msg_str then
                    send_polls_message_to_all(room, json_msg_str);
                else
                    module:log('error', 'Error encoding data room:%s error:%s', room.jid, error);
                end
            end
        end

        -- at this point we need to find which is the new poll
        local new_poll;
        for _, v in pairs(polls_command.polls) do
             if not room.polls.by_id[v.pollId] then
                new_poll = v;
                break;
             end
        end

        if not new_poll then
            -- this is an update of the voters in some of the existing polls
            local updatedPoll, senderId, answers = find_updated_poll(room.polls.by_id, polls_command.polls);

            if not updatedPoll then
                if not closed_any then
                    module:log('warn', 'no new or updated poll found in update for room %s', room.jid);
                end
                return;
            end

            local data = {
                answers = answers,
                command = 'answer-poll',
                pollId = updatedPoll.pollId,
                senderId = senderId,
                roomJid = internal_room_jid_match_rewrite(room.jid),
                type = 'polls'
            };

            -- we need to update the history
            room.polls.by_id[updatedPoll.pollId].answers = updatedPoll.answers;
            track_main_voters(room.polls.by_id[updatedPoll.pollId]);

            local json_msg_str, error = json.encode(data);
            if not json_msg_str then
                module:log('error', 'Error encoding data room:%s error:%s', room.jid, error);
            end
            send_polls_message_to_all(room, json_msg_str);

            return;
        end

        room.polls.by_id[new_poll.pollId] = new_poll;
        track_main_voters(new_poll);
        table.insert(room.polls.order, new_poll);
        room.polls.count = room.polls.count + 1;

        local data = {
            answers = new_poll.answers,
            command = 'new-poll',
            pollId = new_poll.pollId,
            question = new_poll.question,
            singleAnswer = new_poll.singleAnswer,
            closed = new_poll.closed,
            senderId = new_poll.senderId,
            roomJid = internal_room_jid_match_rewrite(room.jid),
            type = 'polls'
        };

        local json_msg_str, error = json.encode(data);
        if not json_msg_str then
            module:log('error', 'Error encoding data room:%s error:%s', room.jid, error);
        end

        send_polls_message_to_all(room, json_msg_str);
    end);
end

process_host_module(muc_domain_prefix..'.'..main_virtual_host, setup_muc_component);
process_host_module('breakout.' .. main_virtual_host, setup_muc_component);

process_host_module(main_virtual_host, function(host_module)
    local host_context = module:context(host_module.host);

    host_context:fire_event('jitsi-add-identity', {
        name = 'polls'; host = module.host;
    });
    host_context:fire_event('jitsi-add-feature', { feature = SINGLE_ANSWER_FEATURE });
    host_context:fire_event('jitsi-add-feature', { feature = CLOSE_FEATURE });
end);
