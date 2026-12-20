import assert from 'assert';

import { mintAsapToken } from './helpers/jwt.js';
import { prosodyShell } from './helpers/prosody_shell.js';
import { createTestContext } from './helpers/test_context.js';
import { getRoomState } from './helpers/test_observer.js';
import { createXmppClient } from './helpers/xmpp_client.js';

const CONFERENCE = 'conference.localhost';
const JITMEET_NS = 'http://jitsi.org/jitmeet';

// Mirrors docker/prosody.cfg.lua:
//   conference_max_minutes  = 0.125 -> TIMEOUT = 7.5 s (the meeting's limit)
//   conference_grace_seconds = 3    -> room destroyed at 10.5 s
//   conference_blocked_cleanup_hours = 0.002 -> name unblocked 7.2 s after the destroy
const DURATION_SECONDS = 7.5;
const GRACE_SECONDS = 3;
const BLOCKED_CLEANUP_SECONDS = 7.2;

// A moment safely inside the grace window: past the limit, well before the
// destroy. Used to prove the room outlives its limit by the granted time.
const IN_GRACE_MS = (DURATION_SECONDS + 0.75) * 1000;

// Wait windows with a little slack over the server-side timers. The timing
// info is pushed on join, so it should land almost immediately.
const NOTIFY_WAIT_MS = 5000;
const DESTROY_WAIT_MS = (DURATION_SECONDS + GRACE_SECONDS + 5) * 1000;

// How long to let the meeting run before the late joiner arrives, so its
// `elapsedSeconds` is provably non-zero without risking the 7.5 s destroy.
const LATE_JOIN_DELAY_MS = 3000;

let _roomCounter = 0;
const room = () => `time-restricted-${++_roomCounter}@${CONFERENCE}`;

/**
 * Predicate: true for the `time_restricted` json-message the module broadcasts.
 *
 * @param {object} stanza - A received <message> stanza.
 * @returns {boolean}
 */
function isTimeRestrictedMessage(stanza) {
    const jsonMsg = stanza.getChild('json-message', JITMEET_NS);

    if (!jsonMsg) {
        return false;
    }
    try {
        return JSON.parse(jsonMsg.getText())?.type === 'time_restricted';
    } catch {
        return false;
    }
}

/**
 * Parses the json-message payload of a time_restricted message stanza.
 *
 * @param {object} stanza - A received <message> stanza.
 * @returns {object}
 */
function payloadOf(stanza) {
    return JSON.parse(stanza.getChild('json-message', JITMEET_NS).getText());
}

describe('mod_time_restricted', () => {

    let ctx;

    // Loaded on demand (not in modules_enabled) so it only governs the rooms in
    // this spec and never tears down rooms created by other specs.
    before(() => prosodyShell(`module:load("time_restricted", "${CONFERENCE}")`));

    after(() => prosodyShell(`module:unload("time_restricted", "${CONFERENCE}")`).catch(() => { /* best effort */ }));

    beforeEach(() => {
        ctx = createTestContext();
    });

    afterEach(() => ctx.cleanup());

    it('sends a time_restricted json-message to an occupant as soon as they join', async () => {
        const r = room();
        const focus = await ctx.connectFocus(r);
        const c = await ctx.connect();

        await c.joinRoom(r);

        const msg = await c.waitForMessage(isTimeRestrictedMessage, NOTIFY_WAIT_MS);

        // Sent from the bare room JID — that is what makes lib-jitsi-meet surface
        // it as a NON_PARTICIPANT_MESSAGE_RECEIVED rather than an endpoint message.
        assert.equal(msg.attrs.from, r, 'message must originate from the room JID');

        const payload = payloadOf(msg);

        assert.equal(payload.type, 'time_restricted');
        assert.equal(payload.durationSeconds, DURATION_SECONDS,
            'durationSeconds must be the full configured limit');
        assert.ok(
            payload.elapsedSeconds <= 2,
            `a first joiner should be told the meeting just started, got ${payload.elapsedSeconds}`
        );

        // focus is referenced for cleanup tracking only.
        assert.ok(focus);
    });

    it('tells a late joiner how far into the meeting it already is', async () => {
        const r = room();

        await ctx.connectFocus(r);

        const early = await ctx.connect();

        await early.joinRoom(r);
        await early.waitForMessage(isTimeRestrictedMessage, NOTIFY_WAIT_MS);

        // Let the meeting run a little so the late joiner's elapsed is provably
        // ahead of the first joiner's.
        await new Promise(resolve => setTimeout(resolve, LATE_JOIN_DELAY_MS));

        const late = await ctx.connect();

        await late.joinRoom(r);

        const msg = await late.waitForMessage(isTimeRestrictedMessage, NOTIFY_WAIT_MS);
        const payload = payloadOf(msg);

        assert.equal(payload.type, 'time_restricted');
        assert.equal(payload.durationSeconds, DURATION_SECONDS);
        assert.ok(
            payload.elapsedSeconds >= LATE_JOIN_DELAY_MS / 1000,
            `late joiner elapsedSeconds must reflect the time already spent, got ${payload.elapsedSeconds}`
        );
    });

    it('destroys the room with a friendly time-limit reason and blocks re-creation', async () => {
        const r = room();

        // The room is created by the focus joining it — that is when the
        // module stamps it and arms the destroy timer, so time everything
        // from here.
        await ctx.connectFocus(r);
        const createdAt = Date.now();

        const c = await ctx.connect();

        await c.joinRoom(r);

        assert.ok(await getRoomState(r), 'room must exist before the limit is reached');

        // The limit passes, but conference_grace_seconds keeps the room alive a
        // while longer so people can wrap up rather than being cut off.
        await new Promise(resolve => setTimeout(resolve, Math.max(0, createdAt + IN_GRACE_MS - Date.now())));
        assert.ok(await getRoomState(r), 'room must outlive its limit for the grace period');

        // Once the grace elapses the room is destroyed; occupants get an unavailable presence.
        const presence = await c.waitForPresence(p => p.attrs.type === 'unavailable', DESTROY_WAIT_MS);
        const destroy = presence
            .getChild('x', 'http://jabber.org/protocol/muc#user')
            ?.getChild('destroy');

        assert.ok(destroy, 'unavailable presence must carry a <destroy> element');
        assert.match(
            destroy.getChildText('reason') || '',
            /time limit/i,
            'destroy reason should explain the time limit'
        );

        assert.equal(await getRoomState(r), null, 'room must be gone after the limit is reached');

        // The room name is remembered as restricted, so re-creating it is refused.
        // Use a fresh client: the original occupants still hold the destroy
        // (kick) presence in their queue, which would mask the rejection.
        const probe = await createXmppClient({ domain: 'auth.localhost',
            username: 'focus',
            password: 'focussecret' });

        try {
            const rejoin = await probe.joinRoom(r, 'focus', { timeout: 5000 });

            assert.equal(rejoin.attrs.type, 'error', 're-creating a terminated room must be rejected');
            assert.ok(
                rejoin.getChild('error')?.getChild('resource-constraint'),
                'rejection must be a resource-constraint error'
            );
        } finally {
            await probe.disconnect();
        }

        assert.equal(await getRoomState(r), null, 'the room must not be re-created');
    });

    it('allows re-creation once conference_blocked_cleanup_hours elapses', async () => {
        const r = room();

        await ctx.connectFocus(r);

        const c = await ctx.connect();

        await c.joinRoom(r);
        await c.waitForPresence(p => p.attrs.type === 'unavailable', DESTROY_WAIT_MS);
        const destroyedAt = Date.now();

        // Slack over the cleanup period.
        const unblockedAt = destroyedAt + ((BLOCKED_CLEANUP_SECONDS + 2) * 1000);

        await new Promise(resolve => setTimeout(resolve, Math.max(0, unblockedAt - Date.now())));

        const probe = await createXmppClient({ domain: 'auth.localhost',
            username: 'focus',
            password: 'focussecret' });

        try {
            const rejoin = await probe.joinRoom(r, 'focus', { timeout: 5000 });

            assert.notEqual(rejoin.attrs.type, 'error', 're-creating the room must be allowed after the cleanup');
            assert.ok(await getRoomState(r), 'the room must be re-created');
        } finally {
            await probe.disconnect();
        }
    });

    // mod_muc_wait_for_host creates the room when the first guest arrives and
    // holds guests in a lobby until a host joins. The waiting time is not part
    // of the meeting, so the clock starts when the host arrives.
    describe('with mod_muc_wait_for_host', () => {
        // No muc_meeting_id on this component, so a JWT host can join directly.
        // It has the same short limits as conference.localhost.
        const WFH_CONFERENCE = 'conference-waitforhost.localhost';

        // How long the guest waits for the host. Long enough that a clock still
        // running from the room's creation would visibly differ.
        const WAIT_FOR_HOST_MS = 4000;

        let _wfhCounter = 0;
        const wfhRoom = () => `time-restricted-wfh-${++_wfhCounter}@${WFH_CONFERENCE}`;

        /**
         * Predicate: the unavailable presence that announces the room's destroy.
         *
         * @param {object} p - A received <presence> stanza.
         * @returns {boolean}
         */
        const isDestroyPresence = p => p.attrs.type === 'unavailable'
            && Boolean(p.getChild('x', 'http://jabber.org/protocol/muc#user')?.getChild('destroy'));

        /**
         * Returns the reason text of a destroy presence.
         *
         * @param {object} p - The destroy presence.
         * @returns {string}
         */
        const destroyReason = p => p.getChild('x', 'http://jabber.org/protocol/muc#user')
            .getChild('destroy')
            .getChildText('reason') || '';

        /**
         * Creates the room with focus and has a guest arrive before any host,
         * so the room waits for its host.
         *
         * @param {string} r - The room JID.
         * @returns {Promise<object>} the focus client and the time the room was created.
         */
        async function roomWaitingForHost(r) {
            // Focus creates and unlocks the room, as jicofo does. Without it the
            // guest would be the room creator and get in without a host.
            const focus = await ctx.connectFocus(r);
            const createdAt = Date.now();

            const guest = await ctx.connect();
            const blocked = await guest.joinRoom(r);

            assert.equal(blocked.attrs.type, 'error', 'the guest must wait for the host');

            return { focus,
                createdAt };
        }

        /**
         * Connects a JWT-authenticated client, which mod_muc_wait_for_host
         * treats as a host.
         *
         * @param {string} r - The room JID.
         * @returns {Promise<object>}
         */
        function connectHost(r) {
            return ctx.connect({ params: { token: mintAsapToken({ room: r.split('@')[0] }) } });
        }

        before(() => prosodyShell(`module:load("time_restricted", "${WFH_CONFERENCE}")`));

        after(() => prosodyShell(`module:unload("time_restricted", "${WFH_CONFERENCE}")`)
            .catch(() => { /* best effort */ }));

        it('starts the clock when the host arrives, not when the first guest does', async () => {
            const r = wfhRoom();
            const { createdAt } = await roomWaitingForHost(r);

            await new Promise(resolve => setTimeout(resolve, WAIT_FOR_HOST_MS));

            const host = await connectHost(r);
            const joined = await host.joinRoom(r);
            const hostArrivedAt = Date.now();

            assert.notEqual(joined.attrs.type, 'error', 'the host must get in');

            const msg = await host.waitForMessage(isTimeRestrictedMessage, NOTIFY_WAIT_MS);
            const payload = payloadOf(msg);

            assert.equal(payload.durationSeconds, DURATION_SECONDS);
            assert.ok(
                payload.elapsedSeconds <= 1,
                `the time spent waiting for the host must not count, got ${payload.elapsedSeconds}`
            );

            // A clock started at the room's creation would destroy the room here.
            const pastCreationLimitMs = createdAt + ((DURATION_SECONDS + GRACE_SECONDS + 1.5) * 1000);

            await assert.rejects(
                host.waitForPresence(isDestroyPresence, Math.max(0, pastCreationLimitMs - Date.now())),
                'the room must outlive a limit counted from its creation'
            );

            const presence = await host.waitForPresence(isDestroyPresence, DESTROY_WAIT_MS);
            const destroyedAfterMs = Date.now() - hostArrivedAt;

            assert.match(destroyReason(presence), /time limit/i);
            assert.ok(
                destroyedAfterMs >= ((DURATION_SECONDS + GRACE_SECONDS - 1) * 1000),
                `the full limit must run from the host's arrival, destroyed after ${destroyedAfterMs} ms`
            );
        });

        it('closes a room whose host never came without blocking its name', async () => {
            const r = wfhRoom();
            const { focus } = await roomWaitingForHost(r);

            const presence = await focus.waitForPresence(isDestroyPresence, DESTROY_WAIT_MS);

            assert.match(destroyReason(presence), /host did not join/i);

            // No meeting took place, so the host can still start one.
            const host = await connectHost(r);
            const joined = await host.joinRoom(r);

            assert.notEqual(joined.attrs.type, 'error', 'the host must be able to start the meeting');
        });
    });

    // Breakout rooms are on their own MUC component and are destroyed together
    // with their main room, so their occupants must get the main room's clock.
    describe('in a breakout room', () => {
        const BREAKOUT_MUC = 'breakout.conference.localhost';

        /**
         * Parses the json-message payload of a stanza, or returns null.
         *
         * @param {object} stanza - A received <message> stanza.
         * @returns {object|null}
         */
        function jsonOf(stanza) {
            try {
                return JSON.parse(stanza.getChild('json-message', JITMEET_NS)?.getText());
            } catch {
                return null;
            }
        }

        /**
         * Creates a room with a moderator in it and one breakout room, which
         * focus creates as jicofo does.
         *
         * @returns {Promise<object>} the breakout room JID, the main room JID,
         * the moderator and the time the main room was created.
         */
        async function roomWithBreakoutRoom() {
            const r = room();
            const name = r.split('@')[0];
            const focus = await ctx.connectFocus(r);
            const createdAt = Date.now();
            const moderator = await ctx.connect({ params: { room: name,
                token: mintAsapToken({ room: name,
                    context: { user: { moderator: true } } }) } });

            await moderator.joinRoom(r);
            await moderator.waitForMessage(isTimeRestrictedMessage, NOTIFY_WAIT_MS);

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, 'features/breakout-rooms/add',
                { subject: 'Group 1' });

            const update = await moderator.waitForMessage(s => {
                const p = jsonOf(s);

                return p?.type === 'breakout_rooms' && Object.values(p.rooms ?? {}).some(br => !br.isMainRoom);
            }, NOTIFY_WAIT_MS);
            const breakoutJid = Object.values(jsonOf(update).rooms).find(br => !br.isMainRoom).jid;

            await focus.joinRoom(breakoutJid, 'focus');

            return { breakoutJid,
                createdAt,
                mainJid: r,
                moderator };
        }

        it('tells an occupant of a breakout room how much time the main room has left', async () => {
            const { breakoutJid, createdAt, mainJid, moderator } = await roomWithBreakoutRoom();

            // Join later than the main room was created, so a fresh clock for
            // the breakout room would show.
            await new Promise(resolve => setTimeout(resolve, Math.max(0, createdAt + LATE_JOIN_DELAY_MS - Date.now())));

            // Leave the main room first, as a client does when it moves to a
            // breakout room.
            await moderator.leaveRoom(mainJid);

            const joined = await moderator.joinRoom(breakoutJid);

            assert.notEqual(joined.attrs.type, 'error', 'the moderator must join the breakout room');

            const msg = await moderator.waitForMessage(
                s => isTimeRestrictedMessage(s) && s.attrs.from === breakoutJid, NOTIFY_WAIT_MS);
            const payload = payloadOf(msg);

            assert.equal(payload.durationSeconds, DURATION_SECONDS,
                'durationSeconds must be the main room\'s limit');
            assert.ok(
                payload.elapsedSeconds >= Math.floor(LATE_JOIN_DELAY_MS / 1000),
                `elapsedSeconds must count from the main room's creation, got ${payload.elapsedSeconds}`
            );
        });

        it('ends a breakout room with the time-limit reason when its main room reaches the limit', async () => {
            const { breakoutJid, mainJid, moderator } = await roomWithBreakoutRoom();

            await moderator.leaveRoom(mainJid);
            await moderator.joinRoom(breakoutJid);

            // The breakout room goes with its main room and passes on the main
            // room's destroy reason, which the client shows when it hangs up.
            const presence = await moderator.waitForPresence(
                p => p.attrs.type === 'unavailable' && p.attrs.from?.startsWith(`${breakoutJid}/`),
                DESTROY_WAIT_MS);
            const destroy = presence
                .getChild('x', 'http://jabber.org/protocol/muc#user')
                ?.getChild('destroy');

            assert.ok(destroy, 'the breakout room must be destroyed');
            assert.equal(destroy.attrs.jid, mainJid, 'the breakout room must name the main room as alternate venue');
            assert.match(
                destroy.getChildText('reason') || '',
                /time limit/i,
                'the destroy reason should explain the time limit'
            );

            // The main room name stays blocked after the limit.
            const probe = await createXmppClient({ domain: 'auth.localhost',
                username: 'focus',
                password: 'focussecret' });

            try {
                const rejoin = await probe.joinRoom(mainJid, 'focus', { timeout: 5000 });

                assert.equal(rejoin.attrs.type, 'error', 'rejoining the main room must be refused');
                assert.ok(
                    rejoin.getChild('error')?.getChild('resource-constraint'),
                    'the refusal must be a resource-constraint error'
                );
            } finally {
                await probe.disconnect();
            }
        });
    });

    // The client only trusts a `time_restricted` message because it arrives from
    // the bare room JID: lib-jitsi-meet derives the endpoint id from the stanza's
    // resource, and jitsi-meet's time-timer middleware ignores the message unless
    // that id is null. These cases prove an occupant cannot manufacture such a
    // stanza, so the guard has something real to stand on.
    describe('spoofing by an occupant', () => {
        const FORGED = {
            type: 'time_restricted',
            durationSeconds: 60,
            elapsedSeconds: 0
        };

        // Delivery is immediate, so a short window is enough to conclude a
        // stanza is never coming — and it keeps these cases comfortably inside
        // the room's 10.5 s destroy.
        const SPOOF_WAIT_MS = 2500;

        /**
         * Sets up a room with a victim and an attacker, both past their join-time
         * `time_restricted` message so only later ones remain in the queue.
         *
         * @returns {Promise<object>} the room JID plus both clients.
         */
        async function twoOccupants() {
            const r = room();

            await ctx.connectFocus(r);

            const victim = await ctx.connect();
            const attacker = await ctx.connect();

            // Default nicks only — anonymous_strict requires the MUC resource to
            // match the JID local part, so an explicit nick would be refused.
            await victim.joinRoom(r);
            await victim.waitForMessage(isTimeRestrictedMessage, NOTIFY_WAIT_MS);

            await attacker.joinRoom(r);
            await attacker.waitForMessage(isTimeRestrictedMessage, NOTIFY_WAIT_MS);

            return { r,
                victim,
                attacker };
        }

        it('stamps an occupant nick on a json-message sent to the room', async () => {
            const { r, victim, attacker } = await twoOccupants();

            await attacker.sendJsonGroupchat(r, FORGED);

            // The message is delivered — nothing blocks a participant from
            // saying whatever they like — but the MUC rewrites `from` to the
            // sender's occupant JID. That resource is what makes the endpoint
            // id non-null on the receiving client, and non-null is rejected.
            const seen = await victim.waitForMessage(isTimeRestrictedMessage, SPOOF_WAIT_MS);

            assert.equal(seen.attrs.from, `${r}/${attacker.nick}`,
                'the room must attribute the message to the occupant that sent it');
        });

        it('never delivers a groupchat json-message under a forged room from', async () => {
            const { r, victim, attacker } = await twoOccupants();

            await attacker.sendJsonMessageRaw(r, FORGED, { from: r,
                type: 'groupchat' });

            // The claimed `from` is discarded: the stanza still reaches the room,
            // stamped with the attacker's occupant JID like any other. A client
            // cannot assert an identity, only the server can.
            const seen = await victim.waitForMessage(isTimeRestrictedMessage, SPOOF_WAIT_MS);

            assert.equal(seen.attrs.from, `${r}/${attacker.nick}`,
                'a participant must not be able to speak as the room');
            assert.notEqual(seen.attrs.from, r);
        });

        it('never delivers a private json-message under a forged room from', async () => {
            const { r, victim, attacker } = await twoOccupants();

            // Addressed straight at the victim's occupant JID rather than the
            // room, which is the other way a genuine server message reaches a
            // single client (mod_time_restricted sends exactly this shape).
            await attacker.sendJsonMessageRaw(`${r}/${victim.nick}`, FORGED, { from: r,
                type: 'chat' });

            const seen = await victim.waitForMessage(isTimeRestrictedMessage, SPOOF_WAIT_MS);

            assert.equal(seen.attrs.from, `${r}/${attacker.nick}`,
                'a participant must not be able to private-message as the room');
            assert.notEqual(seen.attrs.from, r);
        });
    });
});
