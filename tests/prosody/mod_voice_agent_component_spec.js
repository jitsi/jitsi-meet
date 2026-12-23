import { xml } from '@xmpp/client';
import assert from 'assert';

import { mintAsapToken, mintSystemToken } from './helpers/jwt.js';
import { createTestContext } from './helpers/test_context.js';
import { getRoomMetadata } from './helpers/test_observer.js';

const CONFERENCE = 'conference.localhost';
const BASE = 'http://localhost:5280/voice-agent';

// The shared secrets of the media relay and of jicofo, as docker/cfg/virtualhosts.cfg.lua sets them.
const RELAY_SECRET = 'test-relay-secret';
const JICOFO_SECRET = 'test-jicofo-secret';

const AGENT = 'agent-support';
const AGENT_NAME = 'Gretchen';

const JITMEET_NS = 'http://jitsi.org/jitmeet';
const DISPLAY_NAME_NS = 'http://jitsi.org/protocol/display-name';
const REPLY_NS = 'urn:xmpp:reply:0';

// Presence properties that a participant's client publishes: the agents it allowed, and encryption being on.
const CONSENT_PROPERTY = 'jitsi_participant_voiceAgentConsent';
const E2EE_PROPERTY = 'jitsi_participant_e2ee.enabled';

let _counter = 0;
const nextRoom = () => `voice-agent-${++_counter}@${CONFERENCE}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * A token of the provisioning API: signed with the system key, for every room of every tenant.
 *
 * @returns {string}
 */
function provisioningToken() {
    return mintSystemToken({ sub: '*' });
}

/**
 * Sends a JSON request to a route of the module.
 *
 * @param {string} route - The route, e.g. 'invite'.
 * @param {object} body - The JSON payload.
 * @param {string|null} bearer - The token or shared secret; null sends no Authorization header.
 * @returns {Promise<Response>}
 */
function post(route, body, bearer) {
    return fetch(`${BASE}/${route}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...bearer ? { Authorization: `Bearer ${bearer}` } : {}
        },
        body: JSON.stringify(body)
    });
}

/**
 * Invites an agent that reads the chat, as the provisioning API does.
 *
 * @param {string} roomJid - The room.
 * @param {object} [overrides] - Fields of the invite to replace; an undefined value leaves the field out.
 * @returns {Promise<Response>}
 */
function invite(roomJid, overrides = {}) {
    return post('invite', {
        conference: roomJid,
        agentId: AGENT,
        displayName: AGENT_NAME,
        endpoint: { url: 'wss://agent.example.com/media' },
        chat: true,
        ...overrides
    }, provisioningToken());
}

/**
 * Sends what an agent writes, as the media relay does.
 *
 * @param {string} roomJid - The room.
 * @param {object} message - The text and, for a reply, inReplyTo; agentId to write as another agent.
 * @param {string|null} [bearer] - The secret to present; null sends none.
 * @returns {Promise<Response>}
 */
function postChat(roomJid, message, bearer = RELAY_SECRET) {
    return post('chat', {
        conference: roomJid,
        agentId: AGENT,
        ...message
    }, bearer);
}

/**
 * Parses one frame of an event stream.
 *
 * @param {string} frame - The lines of the frame.
 * @returns {{id: string|undefined, event: string|undefined, data: object|undefined}} The fields of the frame; a
 * frame without data (a comment, the frame that opens a stream) has no event.
 */
function parseFrame(frame) {
    const fields = {};

    for (const line of frame.split('\n')) {
        const colon = line.indexOf(': ');

        if (colon > 0) {
            fields[line.slice(0, colon)] = line.slice(colon + 2);
        }
    }

    return { id: fields.id,
        event: fields.event,
        data: fields.data === undefined ? undefined : JSON.parse(fields.data) };
}

/**
 * Rejects when the promise does not settle in time.
 *
 * @param {Promise} promise - The promise to wait for.
 * @param {string} what - What is waited for, for the error.
 * @param {number} [timeout] - Milliseconds to wait.
 * @returns {Promise}
 */
function within(promise, what, timeout = 5000) {
    let timer;

    return Promise.race([
        promise,
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`Timeout waiting for ${what}`)), timeout);
        })
    ]).finally(() => clearTimeout(timer));
}

/**
 * True when the stanza is a chat message that the given agent wrote to the room.
 *
 * @param {string} roomJid - The room.
 * @param {string} [agentId] - The agent.
 * @returns {Function}
 */
function fromAgent(roomJid, agentId = AGENT) {
    return stanza => stanza.attrs.from === `${roomJid}/${agentId}`;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('mod_voice_agent_component', () => {
    let ctx;
    let streams;

    beforeEach(() => {
        ctx = createTestContext();
        streams = [];
    });

    afterEach(async () => {
        await Promise.all(streams.map(stream => stream.close()));
        await ctx.cleanup();
    });

    /**
     * Creates a room with jicofo in it and invites an agent that reads the chat.
     *
     * @param {object} [inviteOverrides] - Fields of the invite to replace.
     * @returns {Promise<string>} The room JID.
     */
    async function createRoomWithAgent(inviteOverrides) {
        const roomJid = nextRoom();

        await ctx.connectFocus(roomJid);
        const res = await invite(roomJid, inviteOverrides);

        assert.strictEqual(res.status, 200, await res.text());

        return roomJid;
    }

    /**
     * Joins a participant. It carries a token: mod_muc_limit_messages caps a room at three messages until an
     * authenticated participant writes.
     *
     * @param {string} roomJid - The room.
     * @param {object} [opts] - The presence of the participant.
     * @param {string[]} [opts.consent] - The agents that its client allowed; publishes nothing when omitted.
     * @param {string} [opts.displayName] - Its display name.
     * @param {boolean} [opts.e2ee] - Whether its client has end-to-end encryption on.
     * @returns {Promise<XmppTestClient>}
     */
    async function joinParticipant(roomJid, { consent, displayName, e2ee } = {}) {
        const roomName = roomJid.split('@')[0];
        const client = await ctx.connect({ params: { room: roomName,
            token: mintAsapToken({ room: roomName }) } });
        const extensions = [];

        if (consent) {
            extensions.push(xml(CONSENT_PROPERTY, {}, JSON.stringify(consent)));
        }
        if (e2ee) {
            extensions.push(xml(E2EE_PROPERTY, {}, 'true'));
        }
        const presence = await client.joinRoom(roomJid, undefined, { displayName,
            extensions });

        assert.notStrictEqual(presence.attrs.type, 'error', 'the participant must be able to join');

        return client;
    }

    /**
     * Opens an agent's chat stream, as the media relay does, and reads it in the background.
     *
     * @param {string} roomJid - The room.
     * @param {object} [opts] - The request.
     * @param {string} [opts.agentId] - The agent.
     * @param {string|null} [opts.bearer] - The secret to present; null sends none.
     * @param {string} [opts.lastEventId] - The id of the last event that an earlier stream received.
     * @returns {Promise<{status: number, opened: Promise<string|undefined>, next: Function, ended: Promise<void>,
     * close: Function}>} For a refused stream only the status.
     */
    async function openChatStream(roomJid, { agentId = AGENT, bearer = RELAY_SECRET, lastEventId } = {}) {
        const abort = new AbortController();
        const query = new URLSearchParams({ conference: roomJid,
            agentId });
        const res = await fetch(`${BASE}/chat?${query}`, {
            headers: {
                ...bearer ? { Authorization: `Bearer ${bearer}` } : {},
                ...lastEventId ? { 'Last-Event-ID': lastEventId } : {}
            },
            signal: abort.signal
        });

        if (res.status !== 200) {
            await res.arrayBuffer();

            return { status: res.status };
        }

        const events = [];
        let done = false;
        let frames = 0;
        let resolveOpened;
        const opened = new Promise(resolve => {
            resolveOpened = resolve;
        });
        const ended = (async () => {
            const decoder = new TextDecoder();
            let buffered = '';

            try {
                for await (const chunk of res.body) {
                    buffered += decoder.decode(chunk, { stream: true });
                    for (let end = buffered.indexOf('\n\n'); end !== -1; end = buffered.indexOf('\n\n')) {
                        const frame = parseFrame(buffered.slice(0, end));

                        buffered = buffered.slice(end + 2);
                        if (++frames === 1) {
                            resolveOpened(frame.id);
                        }
                        if (frame.event) {
                            events.push(frame);
                        }
                    }
                }
            } catch { /* close() aborts the read */ }
            done = true;
        })();

        const stream = {
            status: res.status,

            // Resolves with the id of the frame that opens the stream; undefined when that frame has none.
            opened,

            // Resolves when the server has ended the response, or close() has.
            ended,

            /**
             * Resolves with the next event of the given name that was not returned before.
             *
             * @param {string} name - The event name, 'chat' or 'end'.
             * @param {number} [timeout] - Milliseconds to wait.
             * @returns {Promise<{id: string|undefined, event: string, data: object}>}
             */
            next(name, timeout = 5000) {
                const deadline = Date.now() + timeout;

                return new Promise((resolve, reject) => {
                    const check = () => {
                        const i = events.findIndex(e => e.event === name);

                        if (i !== -1) {
                            resolve(events.splice(i, 1)[0]);
                        } else if (done) {
                            reject(new Error(`The stream ended without a '${name}' event`));
                        } else if (Date.now() >= deadline) {
                            reject(new Error(`Timeout waiting for a '${name}' event`));
                        } else {
                            setTimeout(check, 25);
                        }
                    };

                    check();
                });
            },

            /**
             * Drops the connection, as a relay that goes away does.
             *
             * @returns {Promise<void>}
             */
            close() {
                abort.abort();

                return ended;
            }
        };

        streams.push(stream);

        return stream;
    }

    // ── What the room and the relay are told about the agent ─────────────────

    describe('an agent invited with chat', () => {

        it('is marked as reading the chat for clients and for the media relay', async () => {
            const roomJid = await createRoomWithAgent();

            const { metadata } = await getRoomMetadata(roomJid);

            assert.strictEqual(metadata.agents[AGENT].chat, true);

            // What a participant's client receives when it joins.
            const dana = await joinParticipant(roomJid);
            const broadcast = await dana.waitForMessage(stanza => {
                const json = stanza.getChild('json-message', JITMEET_NS);

                return json && JSON.parse(json.getText()).metadata?.agents?.[AGENT];
            });
            const { agents } = JSON.parse(broadcast.getChild('json-message', JITMEET_NS).getText()).metadata;

            assert.strictEqual(agents[AGENT].chat, true);
            assert.strictEqual(agents[AGENT].displayName, AGENT_NAME);

            const dial = await fetch(`${BASE}/dial?${new URLSearchParams({ conference: roomJid,
                agentId: AGENT })}`, { headers: { Authorization: `Bearer ${RELAY_SECRET}` } });

            assert.strictEqual(dial.status, 200);
            assert.strictEqual((await dial.json()).chat, true);
        });

        it('has no chat when its invite does not ask for it', async () => {
            const roomJid = await createRoomWithAgent({ chat: undefined });

            const { metadata } = await getRoomMetadata(roomJid);

            assert.strictEqual(metadata.agents[AGENT].chat, undefined);
            assert.strictEqual((await openChatStream(roomJid)).status, 409);
            assert.strictEqual((await postChat(roomJid, { text: 'hello' })).status, 409);
        });
    });

    // ── Authorization ────────────────────────────────────────────────────────

    describe('the chat routes', () => {

        it('take only the secret of the media relay', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid);

            for (const bearer of [ null, JICOFO_SECRET, provisioningToken() ]) {
                assert.strictEqual((await openChatStream(roomJid, { bearer })).status, 401);
                assert.strictEqual((await postChat(roomJid, { text: 'not from the relay' }, bearer)).status, 401);
            }

            // None of that reached the room: the first message of the agent is the relay's.
            assert.strictEqual((await postChat(roomJid, { text: 'from the relay' })).status, 200);
            const message = await dana.waitForMessage(fromAgent(roomJid));

            assert.strictEqual(message.getChildText('body'), 'from the relay');
        });

        it('answer 404 for a room or an agent that is not there', async () => {
            const roomJid = await createRoomWithAgent();

            assert.strictEqual((await openChatStream(`missing@${CONFERENCE}`)).status, 404);
            assert.strictEqual((await openChatStream(roomJid, { agentId: 'agent-nobody' })).status, 404);
            assert.strictEqual((await postChat(roomJid, { agentId: 'agent-nobody',
                text: 'hello' })).status, 404);
        });

        it('answer 400 for a JSON body that is not an object', async () => {
            for (const body of [ 'null', '7', 'true', '"text"' ]) {
                const res = await fetch(`${BASE}/chat`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${RELAY_SECRET}`
                    },
                    body
                });

                assert.strictEqual(res.status, 400, body);
            }
        });
    });

    // ── The room's chat, passed on to the agent ──────────────────────────────

    describe('the chat of the room', () => {

        it('is passed on to the stream of an agent that the sender allowed', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ],
                displayName: 'Dana' });
            const stream = await openChatStream(roomJid);

            assert.strictEqual(stream.status, 200);

            const echo = await dana.sendGroupchat(roomJid, 'Where are we on the release?');

            assert.strictEqual(echo.attrs.type, 'groupchat', 'the room must still deliver the message');

            const { id, data } = await stream.next('chat');
            const { timestamp, ...message } = data;

            assert.match(id, /^[0-9a-f]+-\d+$/);
            assert.deepStrictEqual(message, {
                id: echo.attrs.id,
                text: 'Where are we on the release?',
                from: { id: dana.nick,
                    displayName: 'Dana' },
                mentionsAgent: false
            });

            // Milliseconds since the epoch; the clock of the container may be off by a little.
            assert.ok(Number.isInteger(timestamp) && Math.abs(timestamp - Date.now()) < 3600 * 1000,
                `unexpected timestamp ${timestamp}`);
        });

        it('is not passed on from a participant who did not allow the agent', async () => {
            const roomJid = await createRoomWithAgent();
            const sam = await joinParticipant(roomJid);
            const lee = await joinParticipant(roomJid, { consent: [ 'agent-other' ] });
            const stream = await openChatStream(roomJid);

            await sam.sendGroupchat(roomJid, 'from a participant who was not asked');
            await lee.sendGroupchat(roomJid, 'from a participant who allowed another agent');

            // A participant who allows the agent only now: the first message for the agent is theirs.
            await lee.sendPresence(`${roomJid}/${lee.nick}`,
                [ xml(CONSENT_PROPERTY, {}, JSON.stringify([ 'agent-other', AGENT ])) ]);
            await lee.sendGroupchat(roomJid, 'for the agent');
            assert.strictEqual((await stream.next('chat')).data.text, 'for the agent');

            // And who takes it back.
            await lee.sendPresence(`${roomJid}/${lee.nick}`, [ xml(CONSENT_PROPERTY, {}, '[]') ]);
            await lee.sendGroupchat(roomJid, 'not for the agent any more');
            await lee.sendPresence(`${roomJid}/${lee.nick}`,
                [ xml(CONSENT_PROPERTY, {}, JSON.stringify([ AGENT ])) ]);
            await lee.sendGroupchat(roomJid, 'for the agent again');
            assert.strictEqual((await stream.next('chat')).data.text, 'for the agent again');
        });

        it('is passed on only for a consent that is a list of agent ids, and not a long one', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid);
            const stream = await openChatStream(roomJid);
            const refused = [
                `"${AGENT}"`,
                `{"0":"${AGENT}"}`,
                `["${AGENT}",null]`,
                `[["${AGENT}"]]`,
                `["${AGENT}"`,

                // A list with the agent in it, and longer than a client writes.
                `[${' '.repeat(1100)}"${AGENT}"]`
            ];

            for (const [ index, consent ] of refused.entries()) {
                await dana.sendPresence(`${roomJid}/${dana.nick}`, [ xml(CONSENT_PROPERTY, {}, consent) ]);
                await dana.sendGroupchat(roomJid, `with consent ${index}`);
            }
            await dana.sendPresence(`${roomJid}/${dana.nick}`,
                [ xml(CONSENT_PROPERTY, {}, JSON.stringify([ AGENT ])) ]);
            await dana.sendGroupchat(roomJid, 'with a list of agents');
            assert.strictEqual((await stream.next('chat')).data.text, 'with a list of agents');
        });

        it('is not passed on while a participant has end-to-end encryption on', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ] });
            const stream = await openChatStream(roomJid);
            const consent = xml(CONSENT_PROPERTY, {}, JSON.stringify([ AGENT ]));

            await dana.sendPresence(`${roomJid}/${dana.nick}`, [ consent, xml(E2EE_PROPERTY, {}, 'true') ]);
            await dana.sendGroupchat(roomJid, 'said with encryption on');
            await dana.sendPresence(`${roomJid}/${dana.nick}`, [ consent, xml(E2EE_PROPERTY, {}, 'false') ]);
            await dana.sendGroupchat(roomJid, 'said with encryption off');
            assert.strictEqual((await stream.next('chat')).data.text, 'said with encryption off');
        });

        it('is passed on as text messages only: no private message, edit or reaction', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ] });
            const stream = await openChatStream(roomJid);

            const original = await dana.sendGroupchat(roomJid, 'tpyo');

            await dana.sendPrivateChat(roomJid, 'focus', 'psst');
            await dana.sendGroupchat(roomJid, 'typo',
                [ xml('replace', { xmlns: 'urn:xmpp:message-correct:0',
                    id: original.attrs.id }) ]);
            await dana.sendGroupchat(roomJid, undefined,
                [ xml('reactions', { xmlns: 'urn:xmpp:reactions:0',
                    id: original.attrs.id }, xml('reaction', {}, '👍')) ]);
            await dana.sendGroupchat(roomJid, 'the next message');

            assert.strictEqual((await stream.next('chat')).data.text, 'tpyo');
            assert.strictEqual((await stream.next('chat')).data.text, 'the next message');
        });
    });

    // ── What the agent writes ────────────────────────────────────────────────

    describe('what the agent writes', () => {

        it('goes to everyone in the room as a chat message from the agent', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ] });
            const sam = await joinParticipant(roomJid);

            const res = await postChat(roomJid, { text: 'Filed as ABC-123.' });

            assert.strictEqual(res.status, 200);
            const { agentId, id } = await res.json();

            assert.strictEqual(agentId, AGENT);

            // Also to a participant who did not allow the agent: it is the chat of the room.
            for (const client of [ dana, sam ]) {
                const message = await client.waitForMessage(fromAgent(roomJid));

                assert.strictEqual(message.attrs.type, 'groupchat');
                assert.strictEqual(message.attrs.id, id);
                assert.strictEqual(message.getChildText('body'), 'Filed as ABC-123.');
                assert.strictEqual(message.getChild('reply', REPLY_NS), undefined);
            }
        });

        it('answers the message that the agent names, and says whether that message named the agent', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ] });
            const stream = await openChatStream(roomJid);

            const question = await dana.sendGroupchat(roomJid, 'gretchen, where are we on the release?');
            const { data } = await stream.next('chat');

            assert.strictEqual(data.mentionsAgent, true);

            const res = await postChat(roomJid, { text: 'Two tickets are left.',
                inReplyTo: data.id });

            assert.strictEqual(res.status, 200);
            const answer = await dana.waitForMessage(fromAgent(roomJid));

            assert.strictEqual(answer.getChildText('body'), 'Two tickets are left.');
            assert.strictEqual(answer.getChild('reply', REPLY_NS)?.attrs.to, question.attrs.id);
        });

        it('keeps the name of the agent in the history of the room', async () => {
            const roomJid = await createRoomWithAgent();

            assert.strictEqual((await postChat(roomJid, { text: 'The notes are in the doc.' })).status, 200);

            const late = await joinParticipant(roomJid);
            const message = await late.waitForMessage(fromAgent(roomJid));
            const name = message.getChild('display-name', DISPLAY_NAME_NS);

            assert.ok(message.getChild('delay', 'urn:xmpp:delay'), 'the message must come from the history');
            assert.strictEqual(message.getChildText('body'), 'The notes are in the doc.');
            assert.strictEqual(name?.attrs.source, 'agent');
            assert.strictEqual(name?.getText(), AGENT_NAME);
        });

        it('is not passed on to the agents that read the chat', async () => {
            const roomJid = await createRoomWithAgent();
            const other = await invite(roomJid, { agentId: 'agent-notes',
                displayName: 'Notes' });

            assert.strictEqual(other.status, 200, await other.text());
            const dana = await joinParticipant(roomJid, { consent: [ AGENT, 'agent-notes' ] });
            const support = await openChatStream(roomJid);
            const notes = await openChatStream(roomJid, { agentId: 'agent-notes' });

            assert.strictEqual((await postChat(roomJid, { text: 'from an agent' })).status, 200);
            await dana.waitForMessage(fromAgent(roomJid));
            await dana.sendGroupchat(roomJid, 'from a participant');

            for (const stream of [ support, notes ]) {
                assert.strictEqual((await stream.next('chat')).data.text, 'from a participant');
            }
        });

        it('is refused when it is empty, too long, or answers something that is not a message id', async () => {
            const roomJid = await createRoomWithAgent();

            for (const message of [
                {},
                { text: '' },
                { text: 'x'.repeat(4097) },
                { text: 'hello',
                    inReplyTo: 'x'.repeat(129) }
            ]) {
                const res = await postChat(roomJid, message);

                assert.strictEqual(res.status, 400, JSON.stringify(message).slice(0, 40));
            }
        });

        it('is refused while a participant has end-to-end encryption on', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { e2ee: true });

            assert.strictEqual((await postChat(roomJid, { text: 'hello' })).status, 409);

            // Encryption off again. The room has the new presence once it has delivered the message sent after it.
            await dana.sendPresence(`${roomJid}/${dana.nick}`, [ xml(E2EE_PROPERTY, {}, 'false') ]);
            await dana.sendGroupchat(roomJid, 'encryption is off');
            assert.strictEqual((await postChat(roomJid, { text: 'hello again' })).status, 200);

            // The refused message never reached the room: the first one of the agent is the second.
            assert.strictEqual((await dana.waitForMessage(fromAgent(roomJid))).getChildText('body'), 'hello again');
        });
    });

    // ── The life of a stream ─────────────────────────────────────────────────

    describe('the chat stream of an agent', () => {

        it('is replaced by a newer one, and told so', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ] });
            const older = await openChatStream(roomJid);
            const newer = await openChatStream(roomJid);

            assert.deepStrictEqual((await older.next('end')).data, { reason: 'replaced' });
            await within(older.ended, 'the older stream to close');

            await dana.sendGroupchat(roomJid, 'hello');
            assert.strictEqual((await newer.next('chat')).data.text, 'hello');
        });

        it('gets what was said while it was away, when it resumes with Last-Event-ID', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ] });
            const first = await openChatStream(roomJid);

            await dana.sendGroupchat(roomJid, 'one');
            const { id } = await first.next('chat');

            await first.close();
            await dana.sendGroupchat(roomJid, 'two');

            const second = await openChatStream(roomJid, { lastEventId: id });

            assert.strictEqual((await second.next('chat')).data.text, 'two');
            await dana.sendGroupchat(roomJid, 'three');
            assert.strictEqual((await second.next('chat')).data.text, 'three');
        });

        it('can resume before its first message, with the id that it opened with', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ] });
            const first = await openChatStream(roomJid);
            const openedAt = await within(first.opened, 'the frame that opens the stream');

            assert.match(openedAt, /^[0-9a-f]+-\d+$/);
            await first.close();
            await dana.sendGroupchat(roomJid, 'said during the drop');

            const second = await openChatStream(roomJid, { lastEventId: openedAt });

            // A stream that resumes keeps its own place until the first message that it missed.
            assert.strictEqual(await within(second.opened, 'the frame that opens the stream'), undefined);
            assert.strictEqual((await second.next('chat')).data.text, 'said during the drop');
        });

        it('gets nothing of what it missed when it resumes with end-to-end encryption on', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ] });
            const consent = xml(CONSENT_PROPERTY, {}, JSON.stringify([ AGENT ]));
            const first = await openChatStream(roomJid);

            await dana.sendGroupchat(roomJid, 'one');
            const { id } = await first.next('chat');

            await first.close();
            await dana.sendGroupchat(roomJid, 'said before encryption came on');
            await dana.sendPresence(`${roomJid}/${dana.nick}`, [ consent, xml(E2EE_PROPERTY, {}, 'true') ]);

            // Its echo says that the room has taken the presence before it.
            await dana.sendGroupchat(roomJid, 'said with encryption on');

            const second = await openChatStream(roomJid, { lastEventId: id });

            // It starts from now: only such a stream opens with an id.
            assert.ok(await second.opened, 'the stream must not resume');
            await dana.sendPresence(`${roomJid}/${dana.nick}`, [ consent, xml(E2EE_PROPERTY, {}, 'false') ]);
            await dana.sendGroupchat(roomJid, 'said with encryption off');
            assert.strictEqual((await second.next('chat')).data.text, 'said with encryption off');
        });

        it('is not taken over by a HEAD, which is refused', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ] });
            const stream = await openChatStream(roomJid);
            const query = new URLSearchParams({ conference: roomJid,
                agentId: AGENT });
            const res = await fetch(`${BASE}/chat?${query}`, {
                method: 'HEAD',
                headers: { Authorization: `Bearer ${RELAY_SECRET}` }
            });

            assert.strictEqual(res.status, 405);
            await dana.sendGroupchat(roomJid, 'hello');
            assert.strictEqual((await stream.next('chat')).data.text, 'hello');
        });

        it('starts from now when it names no last event', async () => {
            const roomJid = await createRoomWithAgent();
            const dana = await joinParticipant(roomJid, { consent: [ AGENT ] });
            const first = await openChatStream(roomJid);

            await dana.sendGroupchat(roomJid, 'one');
            await first.next('chat');
            await first.close();
            await dana.sendGroupchat(roomJid, 'two');

            const second = await openChatStream(roomJid);

            await dana.sendGroupchat(roomJid, 'three');
            assert.strictEqual((await second.next('chat')).data.text, 'three');
        });

        it('ends when the agent is dismissed', async () => {
            const roomJid = await createRoomWithAgent();
            const stream = await openChatStream(roomJid);
            const res = await post('dismiss', { conference: roomJid,
                agentId: AGENT }, provisioningToken());

            assert.strictEqual(res.status, 200);
            assert.deepStrictEqual((await stream.next('end')).data, { reason: 'agent_gone' });
            await within(stream.ended, 'the stream to close');
            assert.strictEqual((await openChatStream(roomJid)).status, 404);
        });

        it('ends when the agent fails, and is refused after', async () => {
            const roomJid = await createRoomWithAgent();
            const stream = await openChatStream(roomJid);
            const res = await post('status', { conference: roomJid,
                agentId: AGENT,
                state: 'failed' }, JICOFO_SECRET);

            assert.strictEqual(res.status, 200);
            assert.deepStrictEqual((await stream.next('end')).data, { reason: 'agent_gone' });
            await within(stream.ended, 'the stream to close');
            assert.strictEqual((await openChatStream(roomJid)).status, 409);
            assert.strictEqual((await postChat(roomJid, { text: 'hello' })).status, 409);
        });

        it('ends with the room', async () => {
            const roomJid = await createRoomWithAgent();
            const stream = await openChatStream(roomJid);

            // Jicofo is the only occupant: the room goes with it.
            await ctx.cleanup();
            assert.deepStrictEqual((await stream.next('end')).data, { reason: 'agent_gone' });
            await within(stream.ended, 'the stream to close');
        });
    });
});
