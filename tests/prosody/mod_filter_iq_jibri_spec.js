import { xml } from '@xmpp/client';
import assert from 'assert';
import http from 'http';

import { mintAsapToken } from './helpers/jwt.js';
import { createXmppClient, joinWithFocus } from './helpers/xmpp_client.js';

const JIBRI_XMLNS = 'http://jitsi.org/protocol/jibri';

let _roomCounter = 0;
const nextRoom = () => `jibri-test-${++_roomCounter}@conference.localhost`;

// ─── HTTP helpers ────────────────────────────────────────────────────────────

/**
 * Fetches pending Jibri IQ messages from the test observer.
 *
 * @returns {Promise<Array>}
 */
function getJibriIqs() {
    return new Promise((resolve, reject) => {
        http.get('http://localhost:5280/test-observer/jibri-iqs', res => {
            let body = '';

            res.on('data', c => {
                body += c;
            });
            res.on('end', () => resolve(JSON.parse(body)));
        }).on('error', reject);
    });
}

/**
 * Clears all Jibri IQ messages from the test observer.
 *
 * @returns {Promise<void>}
 */
function clearJibriIqs() {
    return new Promise((resolve, reject) => {
        const req = http.request(
            'http://localhost:5280/test-observer/jibri-iqs',
            { method: 'DELETE' },
            res => res.resume().on('end', resolve)
        );

        req.on('error', reject);
        req.end();
    });
}

/**
 * Sends a Jibri IQ and waits briefly for Prosody to route it (or block it),
 * then returns the list of Jibri IQs that reached the MUC component.
 */
async function sendAndCollect(client, roomJid, action, recordingMode) {
    await clearJibriIqs();
    await client.sendJibriIq(roomJid, action, recordingMode);

    // Give Prosody time to route (or block) the IQ before we poll.
    await new Promise(r => setTimeout(r, 300));

    return getJibriIqs();
}

/**
 * Sends a Jibri IQ with the given <jibri/> attributes to the focus occupant
 * and returns the Jibri IQs that reached the MUC component.
 */
async function sendAttrsAndCollect(client, roomJid, attrs) {
    await clearJibriIqs();
    await client.sendJibriIqTo(`${roomJid}/focus`, attrs);
    await new Promise(r => setTimeout(r, 300));

    return getJibriIqs();
}

/**
 * Shows a test value in ASCII, with a \uXXXX escape for each other character.
 *
 * @param {string} value
 * @returns {string}
 */
function show(value) {
    return JSON.stringify(value).replace(/[^\x20-\x7e]/g, c => {
        const hex = c.charCodeAt(0).toString(16);

        return `\\u${hex.toUpperCase().padStart(4, '0')}`;
    });
}

// ─── Test setup ──────────────────────────────────────────────────────────────

/**
 * Joins the room as the focus, with a jibri-recording-status element in its presence, as jicofo
 * publishes it for a session of a jibri.
 *
 * @param {string} room - The room.
 * @param {string} mode - The recording mode of the session.
 * @returns {Promise<object>}
 */
async function joinFocusWithStatus(room, mode) {
    const c = await createXmppClient({
        domain: 'auth.localhost',
        username: 'focus',
        password: 'focussecret'
    });

    await c.joinRoom(room, 'focus', { extensions: [ xml('jibri-recording-status', { xmlns: JIBRI_XMLNS,
        status: 'on',
        // eslint-disable-next-line camelcase
        recording_mode: mode,
        // eslint-disable-next-line camelcase
        session_id: 'session-1' }) ] });

    return c;
}

describe('mod_filter_iq_jibri (feature-based authorization)', () => {

    const clients = [];

    afterEach(async () => {
        await Promise.all(clients.map(c => c.disconnect()));
        clients.length = 0;
    });

    /**
     * Creates a test client with a token scoped to a fresh room, joins that room
     * (focus joins first to unlock the jicofo lock), and returns { client, focus, room }.
     *
     * @param {object} [overrides] JWT payload overrides merged into the token.
     * @param {string} [active] The recording mode ('file' or 'stream') of the jibri session that the focus
     * reports in its presence.
     * @returns {Promise<{client: object, focus: object, room: string}>}
     */
    async function setup(overrides = {}, active = undefined) {
        const room = nextRoom();
        const roomName = room.split('@')[0];
        const token = mintAsapToken({ room: roomName,
            ...overrides });
        const focus = active === undefined ? await joinWithFocus(room) : await joinFocusWithStatus(room, active);

        clients.push(focus);

        const c = await createXmppClient({ params: { token } });

        clients.push(c);
        await c.joinRoom(room);

        return { client: c,
            focus,
            room };
    }

    // ─── recording (recording_mode="file") ───────────────────────────────────

    describe('recording (recording_mode=file)', () => {

        for (const action of [ 'start', 'stop' ]) {

            it(`passes ${action} IQ when features.recording = true`, async () => {
                const { client: c, room } = await setup({ context: { features: { recording: true } } },
                    action === 'stop' ? 'file' : undefined);
                const iqs = await sendAndCollect(c, room, action, 'file');

                assert.strictEqual(iqs.length, 1, 'IQ should reach the MUC');
                assert.strictEqual(iqs[0].action, action);
                assert.strictEqual(iqs[0].recording_mode, 'file');
            });

            it(`blocks ${action} IQ when features.recording = false`, async () => {
                const { client: c, room } = await setup({ context: { features: { recording: false } } });
                const iqs = await sendAndCollect(c, room, action, 'file');

                assert.strictEqual(iqs.length, 0);
            });

            it(`blocks ${action} IQ when context.features present but recording key absent`, async () => {
                // features object present but no 'recording' key → treated as false
                const { client: c, room } = await setup({ context: { features: { livestreaming: true } } });
                const iqs = await sendAndCollect(c, room, action, 'file');

                assert.strictEqual(iqs.length, 0);
            });

            it(`blocks ${action} IQ when token has no context.features (non-moderator fallback)`, async () => {
                // No features in token → is_feature_allowed falls back to is_moderator.
                // Client joined after focus so it is a non-moderator participant → blocked.
                const { client: c, room } = await setup();
                const iqs = await sendAndCollect(c, room, action, 'file');

                assert.strictEqual(iqs.length, 0);
            });
        }

        it('passes an IQ with no action regardless of features (only start/stop are gated)', async () => {
            const { client: c, room } = await setup({ context: { features: { recording: false } } });
            // eslint-disable-next-line camelcase
            const iqs = await sendAttrsAndCollect(c, room, { recording_mode: 'file' });

            assert.strictEqual(iqs.length, 1);
        });
    });

    // ─── livestreaming (recording_mode="stream") ─────────────────────────────

    describe('livestreaming (recording_mode=stream)', () => {

        for (const action of [ 'start', 'stop' ]) {

            it(`passes ${action} IQ when features.livestreaming = true`, async () => {
                const { client: c, room } = await setup({ context: { features: { livestreaming: true } } },
                    action === 'stop' ? 'stream' : undefined);
                const iqs = await sendAndCollect(c, room, action, 'stream');

                assert.strictEqual(iqs.length, 1);
                assert.strictEqual(iqs[0].action, action);
                assert.strictEqual(iqs[0].recording_mode, 'stream');
            });

            it(`blocks ${action} IQ when features.livestreaming = false`, async () => {
                const { client: c, room } = await setup({ context: { features: { livestreaming: false } } });
                const iqs = await sendAndCollect(c, room, action, 'stream');

                assert.strictEqual(iqs.length, 0);
            });

            it(`blocks ${action} IQ when context.features present but livestreaming key absent`, async () => {
                const { client: c, room } = await setup({ context: { features: { recording: true } } });
                const iqs = await sendAndCollect(c, room, action, 'stream');

                assert.strictEqual(iqs.length, 0);
            });

            it(`blocks ${action} IQ when token has no context.features (non-moderator fallback)`, async () => {
                const { client: c, room } = await setup();
                const iqs = await sendAndCollect(c, room, action, 'stream');

                assert.strictEqual(iqs.length, 0);
            });
        }

        it('passes an IQ with no action regardless of features (only start/stop are gated)', async () => {
            const { client: c, room } = await setup({ context: { features: { livestreaming: false } } });
            // eslint-disable-next-line camelcase
            const iqs = await sendAttrsAndCollect(c, room, { recording_mode: 'stream' });

            assert.strictEqual(iqs.length, 1);
        });
    });

    // ─── SIP gateway (sipaddress) ────────────────────────────────────────────
    //
    // jicofo starts a SIP gateway session for any request with a non-blank
    // sipaddress, whatever the recording_mode, so such requests are gated by
    // sip-outbound-call.

    describe('SIP gateway (sipaddress)', () => {

        const SIP_ADDRESS = 'sip:room@example.com';

        for (const action of [ 'start', 'stop' ]) {

            it(`passes ${action} IQ when features['sip-outbound-call'] = true`, async () => {
                const { client: c, room } = await setup({ context: { features: { 'sip-outbound-call': true } } });
                const iqs = await sendAttrsAndCollect(c, room, { action,
                    sipaddress: SIP_ADDRESS });

                assert.strictEqual(iqs.length, 1, 'IQ should reach the MUC');
                assert.strictEqual(iqs[0].action, action);
            });

            it(`blocks ${action} IQ when features['sip-outbound-call'] = false`, async () => {
                const { client: c, room } = await setup({ context: { features: { 'sip-outbound-call': false } } });
                const iqs = await sendAttrsAndCollect(c, room, { action,
                    sipaddress: SIP_ADDRESS });

                assert.strictEqual(iqs.length, 0);
            });

            it(`blocks ${action} IQ when only features.livestreaming = true`, async () => {
                const { client: c, room } = await setup({ context: { features: { livestreaming: true } } });
                const iqs = await sendAttrsAndCollect(c, room, { action,
                    sipaddress: SIP_ADDRESS });

                assert.strictEqual(iqs.length, 0);
            });

            it(`blocks ${action} IQ when token has no context.features (non-moderator fallback)`, async () => {
                const { client: c, room } = await setup();
                const iqs = await sendAttrsAndCollect(c, room, { action,
                    sipaddress: SIP_ADDRESS });

                assert.strictEqual(iqs.length, 0);
            });
        }

        it('passes start IQ for a moderator that gets the default permissions', async () => {
            // no context.features in the token, so mod_jitsi_permissions sets the defaults
            const { client: c, room } = await setup({ context: { user: { moderator: true } } });
            const iqs = await sendAttrsAndCollect(c, room, { action: 'start',
                sipaddress: SIP_ADDRESS });

            assert.strictEqual(iqs.length, 1);
        });

        it('blocks recording_mode=file with sipaddress when only features.recording = true', async () => {
            const { client: c, room } = await setup({ context: { features: { recording: true,
                'sip-outbound-call': false } } });
            const iqs = await sendAttrsAndCollect(c, room, { action: 'start',
                // eslint-disable-next-line camelcase
                recording_mode: 'file',
                sipaddress: SIP_ADDRESS });

            assert.strictEqual(iqs.length, 0);
        });

        it('passes recording_mode=file with sipaddress when only features[\'sip-outbound-call\'] = true', async () => {
            const { client: c, room } = await setup({ context: { features: { recording: false,
                'sip-outbound-call': true } } });
            const iqs = await sendAttrsAndCollect(c, room, { action: 'start',
                // eslint-disable-next-line camelcase
                recording_mode: 'file',
                sipaddress: SIP_ADDRESS });

            assert.strictEqual(iqs.length, 1);
        });

        it('gates a blank sipaddress by recording_mode', async () => {
            // jicofo treats a blank sipaddress as a recording request
            const { client: c, room } = await setup({ context: { features: { recording: true,
                'sip-outbound-call': false } } });
            const iqs = await sendAttrsAndCollect(c, room, { action: 'start',
                // eslint-disable-next-line camelcase
                recording_mode: 'file',
                sipaddress: '  ' });

            assert.strictEqual(iqs.length, 1);
        });
    });

    // ─── robustness: nil room ─────────────────────────────────────────────────
    //
    // mod_filter_iq_jibri calls get_room_from_jid() on the IQ target and then
    // immediately dereferences the result with room:get_occupant_by_real_jid().
    // If the room does not exist, get_room_from_jid returns nil and the next
    // line crashes. This test verifies the session survives such an IQ.

    describe('robustness', () => {

        it('session survives a Jibri start IQ targeting a non-existent room', async () => {
            // We need a connected client but the IQ target room must never have
            // been created. Use a wildcard token so the connection is accepted.
            const token = mintAsapToken({ room: '*' });
            const c = await createXmppClient({ params: { token } });

            clients.push(c);

            // Target a room that has never been created — get_room_from_jid
            // returns nil, which would crash room:get_occupant_by_real_jid.
            const ghost = 'ghost-room-nil-test@conference.localhost';

            await clearJibriIqs();
            await c.sendJibriIq(ghost, 'start', 'file');

            // Give Prosody time to process the stanza.
            await new Promise(r => setTimeout(r, 400));

            // If the hook crashed and killed the session this resolves immediately;
            // we expect it to time out (session still alive).
            const disconnected = await c.waitForDisconnect(400).then(() => true, () => false);

            assert.strictEqual(disconnected, false,
                'client session must remain alive after IQ to non-existent room');
        });

        // An occupant answers the IQ of another occupant through the room, and the
        // answer can carry a copy of any payload. The module handles only get and set
        // IQs: an answer with a jibri child goes on to the focus, whatever its action.
        for (const [ type, action ] of [ [ 'error', 'status' ], [ 'error', 'start' ], [ 'result', 'start' ] ]) {

            it(`passes ${type === 'error' ? 'an' : 'a'} ${type} IQ with action=${action} through`, async () => {
                const JIBRI_NS = 'http://jitsi.org/protocol/jibri';
                const PROBE_NS = 'urn:example:probe';
                const { client: c, focus, room } = await setup({ context: { features: { recording: false } } });

                await focus.sendRaw(xml('iq', { type: 'get',
                    to: `${room}/${c.nick}`,
                    id: 'probe-1' }, xml('query', { xmlns: PROBE_NS })));

                const request = await c.waitForIq(
                    s => s.attrs.type === 'get' && s.getChild('query', PROBE_NS), 2000);
                const children = [ xml('jibri', { xmlns: JIBRI_NS,
                    action,
                    // eslint-disable-next-line camelcase
                    recording_mode: 'file' }) ];

                if (type === 'error') {
                    children.push(xml('error', { type: 'cancel' },
                        xml('feature-not-implemented', { xmlns: 'urn:ietf:params:xml:ns:xmpp-stanzas' })));
                }

                await c.sendRaw(xml('iq', { type,
                    to: request.attrs.from,
                    id: request.attrs.id }, ...children));

                const answer = await focus.waitForIq(s => s.attrs.type === type && s.getChild('jibri', JIBRI_NS), 2000);

                assert.strictEqual(answer.getChild('jibri', JIBRI_NS).attrs.action, action);
            });
        }

        it('returns item-not-found error reply for Jibri IQ targeting a non-existent room', async () => {
            // When the room does not exist, get_room_from_jid should return <item-not-found/> (as opposed to nil which
            // may be returned if an internal error is triggered).
            const token = mintAsapToken({ room: '*' });
            const c = await createXmppClient({ params: { token } });

            clients.push(c);

            const ghost = 'ghost-room-error-reply-test@conference.localhost';

            await c.sendJibriIq(ghost, 'start', 'file');

            const reply = await c.waitForIq(s => s.attrs.type === 'error', 2000);

            assert.strictEqual(reply.attrs.type, 'error');
            const error = reply.getChild('error');

            assert.ok(error, 'expected <error/> child in IQ reply');
            assert.ok(
                error.getChild('item-not-found'),
                'expected <item-not-found/> error condition — room does not exist'
            );
        });

    });

    // ─── attribute values ────────────────────────────────────────────────────
    //
    // The module accepts only the values that it knows for action (start, stop)
    // and recording_mode (file, stream), in any ASCII case. jicofo reads these
    // attributes with its own rules. So any other value gets a bad-request
    // reply and does not reach the MUC, whatever the token allows. An attribute
    // that is absent is not a value: the IQ passes this check.

    describe('attribute values', () => {

        const ALL_FEATURES = { context: { features: { livestreaming: true,
            recording: true,
            'sip-outbound-call': true } } };

        /**
         * Sends a Jibri IQ with the given attributes from a client that has
         * all the features (or the given token payload). Asserts a
         * modify/bad-request reply and no IQ on the MUC.
         */
        async function assertBadRequest(attrs, overrides = ALL_FEATURES) {
            const { client: c, room } = await setup(overrides);
            const iqs = await sendAttrsAndCollect(c, room, attrs);

            assert.strictEqual(iqs.length, 0, 'IQ must not reach the MUC');

            const error = (await c.waitForIq(s => s.attrs.type === 'error', 2000)).getChild('error');

            assert.strictEqual(error?.attrs.type, 'modify');
            assert.ok(error.getChild('bad-request'), 'expected a bad-request error');
        }

        for (const action of [ '', 'status', 'pause', 'starts', 'start ', '\u017Ftart', '\uFB06art', '\u017Ftop',
            '\uFB06op' ]) {

            it(`replies with bad-request to action=${show(action)}`, async () => {
                await assertBadRequest({ action,
                    // eslint-disable-next-line camelcase
                    recording_mode: 'file' });
            });
        }

        for (const recordingMode of [ '', 'audio', 'files', 'file ', '\uFB01le', 'f\u0131le', '\u017Ftream' ]) {

            it(`replies with bad-request to recording_mode=${show(recordingMode)}`, async () => {
                await assertBadRequest({ action: 'start',
                    // eslint-disable-next-line camelcase
                    recording_mode: recordingMode });
            });
        }

        // The module accepts a sipaddress only when it is blank (ASCII white space
        // only) or has at least one visible ASCII character. These values are neither.
        for (const sipaddress of [ '\u3000', '\u2003 \u2003', '\u65E5\u672C' ]) {

            it(`replies with bad-request to sipaddress=${show(sipaddress)}`, async () => {
                await assertBadRequest({ action: 'start',
                    // eslint-disable-next-line camelcase
                    recording_mode: 'file',
                    sipaddress });
            });
        }

        it('replies with bad-request before it checks the features', async () => {
            await assertBadRequest({ action: 'status',
                // eslint-disable-next-line camelcase
                recording_mode: 'file' }, { context: { features: { recording: false } } });
        });

        it('replies with bad-request to a recording_mode that it does not know on an IQ with no action', async () => {
            // eslint-disable-next-line camelcase
            await assertBadRequest({ recording_mode: 'audio' });
        });

        it('passes an IQ with no attributes', async () => {
            const { client: c, room } = await setup({ context: { features: { recording: false } } });
            const iqs = await sendAttrsAndCollect(c, room, {});

            assert.strictEqual(iqs.length, 1);
        });

        it('passes a sipaddress that has other characters next to ASCII ones', async () => {
            const { client: c, room } = await setup({ context: { features: { 'sip-outbound-call': true } } });
            const iqs = await sendAttrsAndCollect(c, room, { action: 'start',
                sipaddress: 'sip:\u65E5\u672C@example.com' });

            assert.strictEqual(iqs.length, 1);
        });

        it('gates a start IQ with no recording_mode by livestreaming', async () => {
            const allowed = await setup({ context: { features: { livestreaming: true } } });
            const passed = await sendAttrsAndCollect(allowed.client, allowed.room, { action: 'start' });

            assert.strictEqual(passed.length, 1);

            const blocked = await setup({ context: { features: { recording: true } } });
            const filtered = await sendAttrsAndCollect(blocked.client, blocked.room, { action: 'start' });

            assert.strictEqual(filtered.length, 0);
        });
    });

    // ─── attribute case normalisation ────────────────────────────────────────

    describe('attribute case normalisation', () => {

        for (const action of [ 'START', 'STOP', 'Start', 'Stop' ]) {

            it(`blocks ${action} (recording_mode=file) when features.recording = false`, async () => {
                const { client: c, room } = await setup({ context: { features: { recording: false } } });
                const iqs = await sendAndCollect(c, room, action, 'file');

                assert.strictEqual(iqs.length, 0);
            });
        }

        it('passes START (recording_mode=file) when features.recording = true', async () => {
            const { client: c, room } = await setup({ context: { features: { recording: true } } });
            const iqs = await sendAndCollect(c, room, 'START', 'file');

            assert.strictEqual(iqs.length, 1);
        });

        it('blocks START (recording_mode=FILE) when features.recording = false', async () => {
            const { client: c, room } = await setup({ context: { features: { recording: false } } });
            const iqs = await sendAndCollect(c, room, 'START', 'FILE');

            assert.strictEqual(iqs.length, 0);
        });

        it('blocks START (recording_mode=FILE) when only features.livestreaming = true (cross-feature)', async () => {
            // recording_mode='FILE' must still route to the recording gate, not livestreaming
            const { client: c, room } = await setup({ context: { features: { livestreaming: true,
                recording: false } } });
            const iqs = await sendAndCollect(c, room, 'START', 'FILE');

            assert.strictEqual(iqs.length, 0);

            const reply = await c.waitForIq(s => s.attrs.type === 'error', 2000);

            assert.ok(reply.getChild('error')?.getChild('forbidden'), 'expected a forbidden error');
        });

        it('passes START (recording_mode=FILE) when features.recording = true', async () => {
            const { client: c, room } = await setup({ context: { features: { recording: true } } });
            const iqs = await sendAndCollect(c, room, 'START', 'FILE');

            assert.strictEqual(iqs.length, 1);
        });

        it('passes Stop (recording_mode=Stream) when features.livestreaming = true', async () => {
            const { client: c, room } = await setup({ context: { features: { livestreaming: true } } }, 'stream');
            const iqs = await sendAndCollect(c, room, 'Stop', 'Stream');

            assert.strictEqual(iqs.length, 1);
        });
    });

    // ─── rate limit ──────────────────────────────────────────────────────────
    //
    // max_number_room_attempts_per_minute has its default value (3) in the test
    // config. A bad-request reply does not count.

    describe('rate limit per room', () => {

        it('replies with policy-violation to the fourth start IQ in a room', async () => {
            const { client: c, room } = await setup({ context: { features: { recording: true } } });

            const refused = await sendAndCollect(c, room, 'pause', 'file');

            assert.strictEqual(refused.length, 0);

            for (let i = 0; i < 3; i++) {
                const iqs = await sendAndCollect(c, room, 'start', 'file');

                assert.strictEqual(iqs.length, 1, `start IQ ${i + 1} should reach the MUC`);
            }

            const iqs = await sendAndCollect(c, room, 'start', 'file');

            assert.strictEqual(iqs.length, 0);

            // the queue also has the reply to the first IQ and the replies of the focus test client
            const reply = await c.waitForIq(s => s.getChild('error')?.getChild('policy-violation'), 2000);

            assert.strictEqual(reply.getChild('error').attrs.type, 'wait');
        });
    });
});
