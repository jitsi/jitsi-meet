import { xml } from '@xmpp/client';
import assert from 'assert';

import { mintAsapToken } from './helpers/jwt.js';
import { prosodyShell } from './helpers/prosody_shell.js';
import { getServerFeatures } from './helpers/server_features.js';
import { createXmppClient, joinWithFocus } from './helpers/xmpp_client.js';

const CONFERENCE = 'conference.localhost';
const BREAKOUT_MUC = 'breakout.conference.localhost';
const METADATA_COMPONENT = 'metadata.localhost';
const JITMEET_NS = 'http://jitsi.org/jitmeet';
const JOIN_PERMISSIONS_FEATURE = 'http://jitsi.org/protocol/breakout_rooms#join_permissions';

// JSON message type constants (must match mod_muc_breakout_rooms.lua)
const BREAKOUT_ROOMS_TYPE = 'breakout_rooms';
const EVENT_UPDATE = 'features/breakout-rooms/update';
const OP_ADD = 'features/breakout-rooms/add';
const OP_MOVE = 'features/breakout-rooms/move-to-room';
const OP_REMOVE = 'features/breakout-rooms/remove';
const OP_RENAME = 'features/breakout-rooms/rename';

let _roomCounter = 0;

const nextRoomName = () => `br-test-${++_roomCounter}`;
const roomJid = name => `${name}@${CONFERENCE}`;

/**
 * Parses the JSON payload from a <json-message xmlns="http://jitsi.org/jitmeet"> stanza.
 * Returns null if the stanza has no such child or the body is not valid JSON.
 *
 * @param {object} stanza
 * @returns {object|null}
 */
function parseJsonMessage(stanza) {
    const jm = stanza.getChild('json-message', JITMEET_NS);

    if (!jm) {
        return null;
    }
    try {
        return JSON.parse(jm.getText());
    } catch {
        return null;
    }
}

/**
 * Waits for a breakout_rooms update broadcast on the given client.
 * Resolves with the parsed JSON payload.
 *
 * mod_muc_breakout_rooms broadcasts only to non-admin occupants, so always
 * wait on a JWT moderator client, never on the focus (admin) client.
 *
 * @param {object} client
 * @param {number} [timeout=6000]  ms — must exceed BROADCAST_ROOMS_INTERVAL (300 ms)
 * @returns {Promise<object>}
 */
async function waitForBreakoutUpdate(client, timeout = 6000) {
    const stanza = await client.waitForMessage(s => {
        const p = parseJsonMessage(s);

        return p?.type === BREAKOUT_ROOMS_TYPE && p?.event === EVENT_UPDATE;
    }, timeout);

    return parseJsonMessage(stanza);
}

/**
 * Waits for a breakout_rooms update broadcast that satisfies the predicate.
 * Earlier updates that do not match are left in the queue.
 *
 * @param {object} client
 * @param {Function} predicate  Receives the parsed payload.
 * @param {number} [timeout=6000]
 * @returns {Promise<object>}
 */
async function waitForBreakoutUpdateWhere(client, predicate, timeout = 6000) {
    const stanza = await client.waitForMessage(s => {
        const p = parseJsonMessage(s);

        return p?.type === BREAKOUT_ROOMS_TYPE && p?.event === EVENT_UPDATE && predicate(p);
    }, timeout);

    return parseJsonMessage(stanza);
}

/**
 * Creates a conference room with focus and an authenticated moderator.
 *
 * Focus joins first to satisfy the mod_muc_meeting_id jicofo lock so that
 * regular clients can join. The moderator connects with ?room=name so that
 * mod_jitsi_session sets jitsi_web_query_room, which mod_muc_breakout_rooms
 * uses to look up the main room. The JWT token carries context.user.moderator=true
 * so mod_token_affiliation promotes the client to moderator on join.
 *
 * mod_muc_breakout_rooms excludes Prosody admins (focus) from update broadcasts,
 * so the moderator — who is NOT a Prosody admin — acts as the broadcast receiver
 * in tests.
 *
 * @param {string} name  bare room name, e.g. 'br-test-1'
 * @returns {Promise<{focus: object, moderator: object}>}
 */
async function createRoom(name) {
    const jid = roomJid(name);
    const focus = await joinWithFocus(jid);
    const token = mintAsapToken({
        room: name,
        context: { user: { moderator: true } }
    });
    const moderator = await createXmppClient({ params: { room: name,
        token } });

    await moderator.joinRoom(jid);

    return { focus,
        moderator };
}

describe('mod_muc_breakout_rooms', () => {

    let clients;

    beforeEach(() => {
        clients = [];
    });

    afterEach(async () => {
        await Promise.all(clients.map(c => c.disconnect()));
    });

    it('advertises the join permissions feature on the main virtual host', async () => {
        const c = await createXmppClient();

        clients.push(c);

        const { disco, jiconop } = await getServerFeatures(c);

        for (const feature of [ JOIN_PERMISSIONS_FEATURE ]) {
            assert.ok(jiconop.includes(feature), `jiconop must contain ${feature}`);
            assert.ok(disco.includes(feature), `disco#info must contain ${feature}`);
        }
    });

    // -------------------------------------------------------------------------
    // breakout room creation
    // -------------------------------------------------------------------------
    describe('create breakout room', () => {

        it('moderator receives an update broadcast after creating a breakout room', async () => {
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);

            clients.push(focus, moderator);

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Group 1' });

            const payload = await waitForBreakoutUpdate(moderator);

            assert.equal(payload.type, BREAKOUT_ROOMS_TYPE);
            assert.equal(payload.event, EVENT_UPDATE);
        });

        it('update payload contains the main room and the new breakout room', async () => {
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);

            clients.push(focus, moderator);

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Group A' });

            const payload = await waitForBreakoutUpdate(moderator);
            const rooms = Object.values(payload.rooms);

            assert.equal(rooms.length, 2, 'payload must contain main room + one breakout room');

            const mainRoom = rooms.find(r => r.isMainRoom);
            const breakoutRoom = rooms.find(r => !r.isMainRoom);

            assert.ok(mainRoom, 'one room must be flagged as the main room');
            assert.ok(breakoutRoom, 'one room must be the breakout room');
            assert.equal(breakoutRoom.name, 'Group A');
            assert.ok(
                breakoutRoom.jid.endsWith(`@${BREAKOUT_MUC}`),
                `breakout room JID must be on ${BREAKOUT_MUC}`
            );
        });

        it('all non-admin occupants of the main room receive the update broadcast', async () => {
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);

            // A second non-admin participant.
            const participant = await createXmppClient({ params: { room: name } });

            clients.push(focus, moderator, participant);
            await participant.joinRoom(roomJid(name));

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Team Room' });

            const [ modPayload, partPayload ] = await Promise.all([
                waitForBreakoutUpdate(moderator),
                waitForBreakoutUpdate(participant)
            ]);

            assert.equal(modPayload.event, EVENT_UPDATE, 'moderator must receive the update');
            assert.equal(partPayload.event, EVENT_UPDATE, 'regular participant must receive the update');
        });

        it('roomCounter increments with each created breakout room', async () => {
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);

            clients.push(focus, moderator);

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Room 1' });
            const first = await waitForBreakoutUpdate(moderator);

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Room 2' });
            const second = await waitForBreakoutUpdate(moderator);

            assert.ok(second.roomCounter > first.roomCounter, 'roomCounter must increase');
        });

    });

    // -------------------------------------------------------------------------
    // breakout room removal
    // -------------------------------------------------------------------------
    describe('remove breakout room', () => {

        it('moderator can remove a breakout room and receives an update', async () => {
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);

            clients.push(focus, moderator);

            // Create
            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Temp Room' });
            const createPayload = await waitForBreakoutUpdate(moderator);

            const breakoutJid = Object.values(createPayload.rooms)
                .find(r => !r.isMainRoom)?.jid;

            assert.ok(breakoutJid, 'breakout room JID must be present in create update');

            // Remove
            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_REMOVE, {
                breakoutRoomJid: breakoutJid
            });

            const removePayload = await waitForBreakoutUpdate(moderator);
            const rooms = Object.values(removePayload.rooms);

            assert.equal(rooms.length, 1, 'only the main room must remain after removal');
            assert.ok(rooms[0].isMainRoom, 'remaining room must be the main room');
        });

    });

    // -------------------------------------------------------------------------
    // breakout room rename
    // -------------------------------------------------------------------------
    describe('rename breakout room', () => {

        it('moderator can rename a breakout room and receives an update with the new name', async () => {
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);

            clients.push(focus, moderator);

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Original Name' });
            const createPayload = await waitForBreakoutUpdate(moderator);

            const breakoutJid = Object.values(createPayload.rooms)
                .find(r => !r.isMainRoom)?.jid;

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_RENAME, {
                breakoutRoomJid: breakoutJid,
                subject: 'Renamed Room'
            });

            const renamePayload = await waitForBreakoutUpdate(moderator);
            const renamedRoom = Object.values(renamePayload.rooms).find(r => !r.isMainRoom);

            assert.ok(renamedRoom, 'breakout room must still exist after rename');
            assert.equal(renamedRoom.name, 'Renamed Room');
        });

    });

    // -------------------------------------------------------------------------
    // smacks regression: eb43cf601
    // -------------------------------------------------------------------------
    describe('smacks session resume', () => {

        it('participant can join breakout room after smacks session resume', async () => {
            // Regression test for eb43cf601:
            // mod_auth_token.lua's c2s-session-updated handler used to copy
            // jitsi_breakout_main_jid from the fresh TCP session (which never
            // joined a room, so the field is nil) onto the old hibernating
            // session, silently overwriting the valid value set when the user
            // originally joined the main room.  Without the fix, the subsequent
            // on_occupant_pre_join_or_change check
            //   origin.jitsi_breakout_main_jid ~= main_room.jid
            // fails with nil ~= main_room_jid → not-allowed error.
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);

            clients.push(focus, moderator);

            // Register a breakout room via the OP_ADD message flow and capture its JID.
            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Breakout 1' });
            const createPayload = await waitForBreakoutUpdate(moderator);
            const breakoutJid = Object.values(createPayload.rooms).find(r => !r.isMainRoom)?.jid;

            assert.ok(breakoutJid, 'breakout room JID must be in the create broadcast');

            // Focus (jicofo) joins the breakout room first to physically create it,
            // matching the real-life flow where Jicofo creates the room on the
            // breakout component (which has restrict_room_creation=true, so only
            // Prosody admins like focus@auth.localhost can create rooms here).
            const focusBreakoutPresence = await focus.joinRoom(breakoutJid, 'focus');

            assert.notEqual(
                focusBreakoutPresence.attrs.type,
                'error',
                'focus must be able to join (create) the breakout room'
            );

            // Arm the reconnect listener BEFORE dropping so we cannot miss the
            // 'reconnected' event even if the reconnect is very fast.
            const reconnected = moderator.waitForReconnect();

            // Snap the WebSocket.  @xmpp/client schedules a reconnect after ~1 s;
            // on reconnect it sends <resume> which triggers Prosody's
            // c2s-session-updated — the event where the bug cleared jitsi_breakout_main_jid.
            moderator.dropConnection();

            // Wait until SMACKS resume is fully complete (entity.status === 'online').
            // waitForReconnect() polls entity.status after the @xmpp/reconnect
            // 'reconnected' event, because that event fires on stream-open which
            // is before stream features (including SMACKS) are negotiated.
            await reconnected;

            // The moderator now tries to join the breakout room.
            // With the bug:   jitsi_breakout_main_jid is nil → not-allowed error.
            // With the fix:   jitsi_breakout_main_jid is preserved → join succeeds.
            const presence = await moderator.joinRoom(breakoutJid);

            assert.notEqual(
                presence.attrs.type,
                'error',
                'participant must be able to join breakout room after smacks session resume'
            );
        });

    });

    // -------------------------------------------------------------------------
    // access control
    // -------------------------------------------------------------------------
    describe('access control', () => {

        it('rejects an invalid occupant resource in a breakout room', async () => {
            // mod_muc_resource_validate is loaded on the breakout component too:
            // the occupant resource is the endpoint ID on the bridge there as well.
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);

            clients.push(focus, moderator);

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Breakout 1' });
            const createPayload = await waitForBreakoutUpdate(moderator);
            const breakoutJid = Object.values(createPayload.rooms).find(r => !r.isMainRoom)?.jid;

            assert.ok(breakoutJid, 'breakout room JID must be in the create broadcast');
            await focus.joinRoom(breakoutJid, 'focus');

            // The error text shows that mod_muc_resource_validate refused the join:
            // mod_muc_breakout_rooms answers <not-allowed/> too, with another text or none.
            const nicks = {
                'invalid-nick': 'Invalid resource',
                'a"b': 'Invalid resource',
                '_abc': 'Invalid resource',
                'transcriber': 'Reserved resource'
            };

            for (const [ nick, text ] of Object.entries(nicks)) {
                const rejected = await moderator.joinRoom(breakoutJid, nick);

                assert.equal(rejected.attrs.type, 'error', `resource ${nick} must be rejected`);

                const error = rejected.getChild('error');

                assert.ok(error?.getChild('not-allowed'), `error stanza for ${nick} must contain <not-allowed/>`);
                assert.equal(error.getChildText('text'), text, `the resource check must refuse ${nick}`);
            }

            const presence = await moderator.joinRoom(breakoutJid);

            assert.notEqual(presence.attrs.type, 'error', 'a valid resource must be allowed');
        });

        it('non-admin cannot create rooms on the breakout component (restrict_room_creation)', async () => {
            // Any anonymous or JWT-authenticated client that is NOT a Prosody
            // admin (i.e. not focus@auth.localhost) should receive a <forbidden/>
            // or similar error when trying to create a new room on the breakout
            // MUC component.  restrict_room_creation=true on the component is the
            // first line of defence; on_breakout_room_pre_create is the second.
            const name = nextRoomName();
            const user = await createXmppClient({ params: { room: name } });

            clients.push(user);

            const fakeBreakoutJid = `00000000-0000-0000-0000-000000000000@${BREAKOUT_MUC}`;
            const presence = await user.joinRoom(fakeBreakoutJid, undefined, { timeout: 15000 });

            assert.equal(
                presence.attrs.type,
                'error',
                'non-admin must receive an error when attempting to create a breakout room'
            );
        });

        it('ignores create requests from non-moderator participants', async () => {
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);

            // Anonymous participant — no moderator token means participant role.
            const participant = await createXmppClient({ params: { room: name } });

            clients.push(focus, moderator, participant);
            await participant.joinRoom(roomJid(name));

            // Participant sends a create request — the module must ignore it.
            await participant.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, {
                subject: 'Unauthorized Room'
            });

            // A broadcast would only arrive if the room was actually created.
            await assert.rejects(
                waitForBreakoutUpdate(participant, 1500),
                /Timeout/,
                'no broadcast must be received when a non-moderator attempts to create a room'
            );
        });

        it('refuses a mediated invite to a breakout room', async () => {
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);
            const participant = await createXmppClient({ params: { room: name } });

            clients.push(focus, moderator, participant);
            await participant.joinRoom(roomJid(name));

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Invite Room' });

            const createPayload = await waitForBreakoutUpdate(moderator);
            const breakoutJid = Object.values(createPayload.rooms).find(r => !r.isMainRoom)?.jid;

            await focus.joinRoom(breakoutJid, 'focus');

            const presence = await moderator.joinRoom(breakoutJid);

            assert.notEqual(presence.attrs.type, 'error', 'the moderator must join the breakout room');

            await moderator.sendRaw(xml('message', { to: breakoutJid },
                xml('x', { xmlns: 'http://jabber.org/protocol/muc#user' },
                    xml('invite', { to: participant.jid }))));

            const error = await moderator.waitForMessage(s => s.attrs.type === 'error' && s.attrs.from === breakoutJid);

            assert.ok(error.getChild('error')?.getChild('forbidden'), 'error condition must be forbidden');

            const delivered = await participant.waitForMessage(
                s => Boolean(s.getChild('x', 'http://jabber.org/protocol/muc#user')?.getChild('invite')), 500)
                .then(() => true, () => false);

            assert.strictEqual(delivered, false, 'invite must not be delivered');
        });

    });

    // -------------------------------------------------------------------------
    // enabling the lobby from a breakout room
    // -------------------------------------------------------------------------
    describe('members-only', () => {

        /**
         * Creates a room with a breakout room. The moderator is in the breakout room, an anonymous participant is in
         * the main room.
         */
        async function setup() {
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);
            const participant = await createXmppClient({ params: { room: name } });

            clients.push(focus, moderator, participant);
            await participant.joinRoom(roomJid(name));

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Group 1' });

            const created = await waitForBreakoutUpdate(moderator);
            const breakoutJid = Object.values(created.rooms).find(r => !r.isMainRoom)?.jid;

            await focus.joinRoom(breakoutJid, 'focus');

            const presence = await moderator.joinRoom(breakoutJid);

            assert.notEqual(presence.attrs.type, 'error', 'the moderator must join the breakout room');

            return { breakoutJid,
                mainJid: roomJid(name),
                moderator,
                participant };
        }

        it('a participant can join a breakout room after a moderator tried to make it members-only', async () => {
            const { breakoutJid, moderator, participant } = await setup();

            const result = await moderator.setMembersOnly(breakoutJid, true);

            assert.strictEqual(result.attrs.type, 'result', 'the configuration form must be acknowledged');

            const presence = await participant.joinRoom(breakoutJid);

            assert.notEqual(presence.attrs.type, 'error', 'the participant must join the breakout room');
        });

        it('a participant stays in a breakout room when a moderator tries to make it members-only', async () => {
            const { breakoutJid, moderator, participant } = await setup();
            const presence = await participant.joinRoom(breakoutJid);

            assert.notEqual(presence.attrs.type, 'error', 'the participant must join the breakout room');

            const result = await moderator.setMembersOnly(breakoutJid, true);

            assert.strictEqual(result.attrs.type, 'result', 'the configuration form must be acknowledged');

            const removed = await participant.waitForPresence(
                s => s.attrs.type === 'unavailable' && s.attrs.from === presence.attrs.from, 500)
                .then(() => true, () => false);

            assert.strictEqual(removed, false, 'the participant must not be removed from the breakout room');
        });

        it('a moderator can still make the main room members-only', async () => {
            const { mainJid, moderator } = await setup();

            await moderator.setMembersOnly(mainJid, true);

            const guest = await createXmppClient({ params: { room: mainJid.split('@')[0] } });

            clients.push(guest);

            const presence = await guest.joinRoom(mainJid, undefined, { displayName: 'Guest' });

            assert.strictEqual(presence.attrs.type, 'error', 'the guest must not join directly');
            assert.ok(presence.getChild('error')?.getChild('registration-required'),
                'expected <registration-required/>');
        });
    });

    // -------------------------------------------------------------------------
    // the lobby of the main room and the breakout rooms
    // -------------------------------------------------------------------------
    describe('lobby of the main room', () => {
        const MUC_USER_NS = 'http://jabber.org/protocol/muc#user';

        /**
         * Creates a room with two moderators and a breakout room that nobody joined yet, so its MUC room does not
         * exist.
         */
        async function setup() {
            const name = nextRoomName();
            const mainJid = roomJid(name);
            const { focus, moderator } = await createRoom(name);
            const token = mintAsapToken({
                room: name,
                context: { user: { moderator: true } }
            });
            const moderator2 = await createXmppClient({ params: { room: name,
                token } });

            clients.push(focus, moderator, moderator2);
            await moderator2.joinRoom(mainJid);
            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Group 1' });

            const created = await waitForBreakoutUpdate(moderator);
            const breakoutJid = Object.values(created.rooms).find(r => !r.isMainRoom)?.jid;

            return {
                breakoutJid,
                focus,
                mainJid,
                moderator,
                moderator2,

                /** Connects a guest, who has no affiliation. */
                async connectGuest() {
                    const guest = await createXmppClient({ params: { room: name } });

                    clients.push(guest);

                    return guest;
                }
            };
        }

        /** Moves a client to another room. Returns the presence it receives, which can be an error. */
        async function move(client, fromJid, toJid) {
            await client.leaveRoom(fromJid);

            return client.joinRoom(toJid, undefined, { displayName: 'Test' });
        }

        /** Creates the MUC room of the breakout room by moving the second moderator there. */
        async function openBreakoutRoom({ breakoutJid, focus, mainJid, moderator2 }) {
            await focus.joinRoom(breakoutJid, 'focus');

            const presence = await move(moderator2, mainJid, breakoutJid);

            assert.notEqual(presence.attrs.type, 'error', 'the moderator must join the breakout room');
        }

        /** Waits for the message that makes the clients read the settings of the room again. */
        function waitForSettingsChanged(client, jid, timeout = 2000) {
            return client.waitForMessage(
                s => s.attrs.from === jid
                    && s.getChild('x', MUC_USER_NS)?.getChildren('status')
                        .some(status => status.attrs.code === '104'),
                timeout);
        }

        /** Reads what lib-jitsi-meet uses to decide whether a moderator joins the lobby, and which one. */
        async function getLobbySettings(client, jid) {
            const query = (await client.sendDiscoInfo(jid)).getChild('query');
            const features = query.getChildren('feature').map(f => f.attrs.var);
            const lobbyField = query.getChild('x', 'jabber:x:data')?.getChildren('field')
                .find(f => f.attrs.var === 'muc#roominfo_lobbyroom');

            return {
                lobbyJid: lobbyField?.getChildText('value') || undefined,
                membersOnly: features.includes('muc_membersonly'),
                open: features.includes('muc_open')
            };
        }

        /** Checks that the second moderator, who is in the breakout room, sees a knocking guest and can admit them. */
        async function assertCanAdmitFromBreakoutRoom({ breakoutJid, connectGuest, mainJid, moderator2 }) {
            const { lobbyJid, membersOnly } = await getLobbySettings(moderator2, breakoutJid);

            assert.strictEqual(membersOnly, true, 'the breakout room must report members-only');
            assert.ok(lobbyJid, 'the breakout room must report the address of the lobby');
            assert.notEqual((await moderator2.joinRoom(lobbyJid)).attrs.type, 'error',
                'the moderator must join the lobby');

            const guest = await connectGuest();
            const refused = await guest.joinRoom(mainJid, undefined, { displayName: 'Guest' });

            assert.strictEqual(refused.attrs.type, 'error', 'the guest must not join directly');

            const knocking = await guest.joinRoom(lobbyJid, undefined, { displayName: 'Guest' });

            await moderator2.waitForPresenceFrom(knocking.attrs.from);
            await moderator2.sendRaw(
                xml('message', { to: mainJid },
                    xml('x', { xmlns: MUC_USER_NS },
                        xml('invite', { to: guest.jid }))));
            await guest.waitForMessage(s => s.getChild('x', MUC_USER_NS)?.getChild('invite'));

            const presence = await guest.joinRoom(mainJid, undefined, { displayName: 'Guest' });

            assert.notEqual(presence.attrs.type, 'error', 'the admitted guest must join');
        }

        it('a moderator who is in a breakout room when the lobby is enabled can admit from there', async () => {
            const ctx = await setup();

            await openBreakoutRoom(ctx);
            await ctx.moderator.setMembersOnly(ctx.mainJid, true);
            await waitForSettingsChanged(ctx.moderator2, ctx.breakoutJid);

            await assertCanAdmitFromBreakoutRoom(ctx);
        });

        it('a moderator who opens a breakout room after the lobby is enabled can admit from there', async () => {
            const ctx = await setup();

            await ctx.moderator.setMembersOnly(ctx.mainJid, true);
            await openBreakoutRoom(ctx);

            await assertCanAdmitFromBreakoutRoom(ctx);
        });

        it('a breakout room reports that the lobby was disabled', async () => {
            const ctx = await setup();

            await ctx.moderator.setMembersOnly(ctx.mainJid, true);
            await openBreakoutRoom(ctx);
            await ctx.moderator.setMembersOnly(ctx.mainJid, false);
            await waitForSettingsChanged(ctx.moderator2, ctx.breakoutJid);

            assert.deepStrictEqual(await getLobbySettings(ctx.moderator2, ctx.breakoutJid), {
                lobbyJid: undefined,
                membersOnly: false,
                open: true
            });
        });

        it('a change of another setting of the main room is not sent to the breakout rooms', async () => {
            const ctx = await setup();

            await openBreakoutRoom(ctx);
            await ctx.moderator.setRoomPassword(ctx.mainJid, 'secret');

            const received = await waitForSettingsChanged(ctx.moderator2, ctx.breakoutJid, 500)
                .then(() => true, () => false);

            assert.strictEqual(received, false, 'the breakout room must not send status 104');
        });

        it('a guest can join a breakout room that was created while the lobby was enabled', async () => {
            const ctx = await setup();

            await ctx.moderator.setMembersOnly(ctx.mainJid, true);
            await openBreakoutRoom(ctx);
            await ctx.moderator.setMembersOnly(ctx.mainJid, false);

            const guest = await ctx.connectGuest();

            assert.notEqual((await guest.joinRoom(ctx.mainJid)).attrs.type, 'error',
                'the guest must join the main room');

            const presence = await move(guest, ctx.mainJid, ctx.breakoutJid);

            assert.notEqual(presence.attrs.type, 'error', 'the guest must join the breakout room');
        });

        it('a guest who is in a breakout room when the lobby is enabled can return to the main room', async () => {
            const ctx = await setup();

            await openBreakoutRoom(ctx);

            const guest = await ctx.connectGuest();

            assert.notEqual((await guest.joinRoom(ctx.mainJid)).attrs.type, 'error',
                'the guest must join the main room');
            assert.notEqual((await move(guest, ctx.mainJid, ctx.breakoutJid)).attrs.type, 'error',
                'the guest must join the breakout room');

            await ctx.moderator.setMembersOnly(ctx.mainJid, true);

            const presence = await move(guest, ctx.breakoutJid, ctx.mainJid);

            assert.notEqual(presence.attrs.type, 'error', 'the guest must return without waiting in the lobby');
        });

        it('a guest who waits in the lobby cannot join a breakout room', async () => {
            const ctx = await setup();

            await ctx.moderator.setMembersOnly(ctx.mainJid, true);
            await openBreakoutRoom(ctx);

            const guest = await ctx.connectGuest();

            const refused = await guest.joinRoom(ctx.mainJid, undefined, { displayName: 'Guest' });

            assert.strictEqual(refused.attrs.type, 'error', 'the guest must not join the main room');

            const presence = await guest.joinRoom(ctx.breakoutJid, undefined, { displayName: 'Guest' });

            assert.strictEqual(presence.attrs.type, 'error', 'the guest must not join the breakout room');
        });
    });

    // -------------------------------------------------------------------------
    // the password of the main room and the participants who return from a breakout room
    // -------------------------------------------------------------------------
    describe('password of the main room', () => {
        const PASSWORD = 'secret';

        /** Leaves a room the way the client does it when it moves to another room of the conference. */
        const switchFrom = (client, jid) => client.leaveRoom(jid, undefined, { status: 'switch_room' });

        /**
         * Creates a room with a moderator, a guest and a breakout room that the focus already joined.
         */
        async function setup() {
            const name = nextRoomName();
            const mainJid = roomJid(name);
            const { focus, moderator } = await createRoom(name);
            const guest = await createXmppClient({ params: { room: name } });

            clients.push(focus, moderator, guest);
            assert.notEqual((await guest.joinRoom(mainJid)).attrs.type, 'error', 'the guest must join the main room');
            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Group 1' });

            const created = await waitForBreakoutUpdate(moderator);
            const breakoutJid = Object.values(created.rooms).find(r => !r.isMainRoom)?.jid;

            await focus.joinRoom(breakoutJid, 'focus');

            return {
                breakoutJid,
                focus,
                guest,
                mainJid,
                moderator
            };
        }

        /** Moves a client from the main room to the breakout room. */
        async function moveToBreakoutRoom(client, { breakoutJid, mainJid }) {
            await switchFrom(client, mainJid);
            assert.notEqual((await client.joinRoom(breakoutJid)).attrs.type, 'error',
                'the participant must join the breakout room');
        }

        /** Checks that the room refuses the join because of the password. */
        function assertPasswordRequired(presence) {
            assert.strictEqual(presence.attrs.type, 'error', 'the join must be refused');
            assert.ok(presence.getChild('error')?.getChild('not-authorized'), 'the room must ask for the password');
        }

        it('a guest who was in the meeting when it was locked can return', async () => {
            const ctx = await setup();

            await ctx.moderator.setRoomPassword(ctx.mainJid, PASSWORD);
            await moveToBreakoutRoom(ctx.guest, ctx);
            await switchFrom(ctx.guest, ctx.breakoutJid);

            assert.notEqual((await ctx.guest.joinRoom(ctx.mainJid)).attrs.type, 'error',
                'the guest must return without the password');
        });

        it('a guest who is in a breakout room when the meeting is locked can return', async () => {
            const ctx = await setup();

            await moveToBreakoutRoom(ctx.guest, ctx);
            await ctx.moderator.setRoomPassword(ctx.mainJid, PASSWORD);
            await switchFrom(ctx.guest, ctx.breakoutJid);

            assert.notEqual((await ctx.guest.joinRoom(ctx.mainJid)).attrs.type, 'error',
                'the guest must return without the password');
        });

        it('the moderator who locked the meeting can return', async () => {
            const ctx = await setup();

            await ctx.moderator.setRoomPassword(ctx.mainJid, PASSWORD);
            await moveToBreakoutRoom(ctx.moderator, ctx);
            await switchFrom(ctx.moderator, ctx.breakoutJid);

            assert.notEqual((await ctx.moderator.joinRoom(ctx.mainJid)).attrs.type, 'error',
                'the moderator must return without the password');
        });

        it('a guest can return when the breakout room is removed', async () => {
            const ctx = await setup();

            await ctx.moderator.setRoomPassword(ctx.mainJid, PASSWORD);
            await moveToBreakoutRoom(ctx.guest, ctx);
            await ctx.moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_REMOVE, { breakoutRoomJid: ctx.breakoutJid });
            await ctx.guest.waitForPresenceFrom(`${ctx.breakoutJid}/${ctx.guest.nick}`, { type: 'unavailable' });

            assert.notEqual((await ctx.guest.joinRoom(ctx.mainJid)).attrs.type, 'error',
                'the guest must return without the password');
        });

        it('a guest who left the meeting from a breakout room needs the password', async () => {
            const ctx = await setup();

            await ctx.moderator.setRoomPassword(ctx.mainJid, PASSWORD);
            await moveToBreakoutRoom(ctx.guest, ctx);
            await ctx.guest.leaveRoom(ctx.breakoutJid);

            assertPasswordRequired(await ctx.guest.joinRoom(ctx.mainJid));
        });

        it('a guest who was kicked cannot return through a breakout room', async () => {
            const ctx = await setup();

            await ctx.moderator.setRoomPassword(ctx.mainJid, PASSWORD);
            await ctx.moderator.sendMucAdmin(ctx.mainJid, { nick: ctx.guest.nick,
                role: 'none' });
            await ctx.guest.waitForPresenceFrom(`${ctx.mainJid}/${ctx.guest.nick}`, { type: 'unavailable' });

            await ctx.guest.joinRoom(ctx.breakoutJid);
            await switchFrom(ctx.guest, ctx.breakoutJid);

            assertPasswordRequired(await ctx.guest.joinRoom(ctx.mainJid));
        });

        it('a guest who was kicked from a breakout room needs the password', async () => {
            const ctx = await setup();

            await ctx.moderator.setRoomPassword(ctx.mainJid, PASSWORD);
            await moveToBreakoutRoom(ctx.guest, ctx);
            await ctx.focus.sendMucAdmin(ctx.breakoutJid, { nick: ctx.guest.nick,
                role: 'none' });
            await ctx.guest.waitForPresenceFrom(`${ctx.breakoutJid}/${ctx.guest.nick}`, { type: 'unavailable' });

            assertPasswordRequired(await ctx.guest.joinRoom(ctx.mainJid));
        });

        it('a guest who returned and then left the meeting needs the password', async () => {
            const ctx = await setup();

            await ctx.moderator.setRoomPassword(ctx.mainJid, PASSWORD);
            await moveToBreakoutRoom(ctx.guest, ctx);
            await switchFrom(ctx.guest, ctx.breakoutJid);
            assert.notEqual((await ctx.guest.joinRoom(ctx.mainJid)).attrs.type, 'error', 'the guest must return');
            await ctx.guest.leaveRoom(ctx.mainJid);

            assertPasswordRequired(await ctx.guest.joinRoom(ctx.mainJid));
        });
    });

    // -------------------------------------------------------------------------
    // joining breakout rooms restricted to moderators and the moves they request
    // -------------------------------------------------------------------------
    describe('breakoutRoomJoinRestricted', () => {

        /**
         * Creates a room with a moderator, two physically created breakout rooms and an
         * anonymous participant in the main room. Restricts joining breakout rooms when asked.
         *
         * @param {boolean} restricted  Whether to set permissions.breakoutRoomJoinRestricted.
         */
        async function setup(restricted) {
            const name = nextRoomName();
            const { focus, moderator } = await createRoom(name);

            clients.push(focus, moderator);

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Group 1' });
            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_ADD, { subject: 'Group 2' });

            const created = await waitForBreakoutUpdateWhere(moderator,
                p => Object.values(p.rooms).filter(r => !r.isMainRoom).length === 2);
            const [ room1, room2 ] = Object.values(created.rooms).filter(r => !r.isMainRoom)
                .map(r => r.jid);

            // Focus creates the breakout rooms, the component restricts room creation.
            await focus.joinRoom(room1, 'focus');
            await focus.joinRoom(room2, 'focus');

            const participant = await createXmppClient({ params: { room: name } });

            clients.push(participant);
            await participant.joinRoom(roomJid(name));

            if (restricted) {
                moderator.sendMetadataUpdate(METADATA_COMPONENT, roomJid(name), 'permissions',
                    { breakoutRoomJoinRestricted: true });

                // The module sends the restriction with the breakout rooms update.
                await waitForBreakoutUpdateWhere(participant, p => p.joinRestricted === true);
            }

            return { moderator,
                name,
                participant,
                room1,
                room2 };
        }

        /**
         * Returns the Lua expression for the main room object of the given room name.
         *
         * @param {string} name  bare room name
         * @returns {string}
         */
        const mainRoomLua = name => `prosody.hosts["${CONFERENCE}"].modules.muc.get_room_from_jid("${roomJid(name)}")`;

        /**
         * Asks the moderator to move the participant to the breakout room and waits until the participant gets the
         * request.
         *
         * @param {object} moderator
         * @param {object} participant
         * @param {string} breakoutRoomJid
         * @returns {Promise<void>}
         */
        async function move(moderator, participant, breakoutRoomJid) {
            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_MOVE, {
                participantJid: participant.jid,
                roomJid: breakoutRoomJid
            });
            await participant.waitForMessage(s => parseJsonMessage(s)?.event === OP_MOVE);
        }

        it('participant can join a breakout room when breakoutRoomJoinRestricted is not set', async () => {
            const { participant, room1 } = await setup(false);

            const presence = await participant.joinRoom(room1);

            assert.notEqual(presence.attrs.type, 'error', 'join must be allowed when not restricted');
        });

        it('breakout rooms update carries joinRestricted', async () => {
            const { moderator } = await setup(true);

            const update = await waitForBreakoutUpdateWhere(moderator, p => p.joinRestricted === true);

            assert.strictEqual(update.joinRestricted, true);
        });

        it('participant cannot join a breakout room by themselves when breakoutRoomJoinRestricted is true',
            async () => {
                const { participant, room1 } = await setup(true);

                const presence = await participant.joinRoom(room1);

                assert.strictEqual(presence.attrs.type, 'error', 'self join must be rejected');
                assert.ok(presence.getChild('error')?.getChild('not-allowed'), 'expected <not-allowed/>');
            });

        it('participant can join the room a moderator moved them to when breakoutRoomJoinRestricted is true',
            async () => {
                const { moderator, participant, room1 } = await setup(true);

                await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_MOVE, {
                    participantJid: participant.jid,
                    roomJid: room1
                });
                await participant.waitForMessage(s => parseJsonMessage(s)?.event === OP_MOVE);

                const presence = await participant.joinRoom(room1);

                assert.notEqual(presence.attrs.type, 'error', 'join after a move must be allowed');
            });

        it('a moderator cannot move a participant of another conference', async () => {
            const { participant } = await setup(false);
            const other = await setup(false);

            await other.moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_MOVE, {
                participantJid: participant.jid,
                roomJid: other.room1
            });

            await assert.rejects(
                participant.waitForMessage(s => parseJsonMessage(s)?.event === OP_MOVE, 2000),
                /Timeout waiting for message stanza/,
                'a participant of another conference must not get the move request');
        });

        it('a move to one breakout room does not allow joining another one', async () => {
            const { moderator, participant, room1, room2 } = await setup(true);

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_MOVE, {
                participantJid: participant.jid,
                roomJid: room1
            });
            await participant.waitForMessage(s => parseJsonMessage(s)?.event === OP_MOVE);

            const presence = await participant.joinRoom(room2);

            assert.strictEqual(presence.attrs.type, 'error', 'join to another room must be rejected');
        });

        it('a move is used up once the participant joined the room', async () => {
            const { moderator, participant, room1 } = await setup(true);

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_MOVE, {
                participantJid: participant.jid,
                roomJid: room1
            });
            await participant.waitForMessage(s => parseJsonMessage(s)?.event === OP_MOVE);

            const joined = await participant.joinRoom(room1);

            assert.notEqual(joined.attrs.type, 'error', 'join after a move must be allowed');

            await participant.leaveRoom(room1);

            const rejoined = await participant.joinRoom(room1);

            assert.strictEqual(rejoined.attrs.type, 'error', 'a second join with the same move must be rejected');
        });

        it('a move is kept when another handler rejects the join', async () => {
            const { moderator, participant, room1 } = await setup(true);

            // Rejects the first join of the participant after this module allowed it, e.g. as a members-only or
            // max-occupants check would.
            await prosodyShell([
                '>local st = require "util.stanza";',
                'local rejected = false;',
                `prosody.hosts["${BREAKOUT_MUC}"].events.add_handler("muc-occupant-pre-join", function(e)`,
                `if not rejected and e.stanza.attr.from == "${participant.jid}" then`,
                'rejected = true;',
                'e.origin.send(st.error_reply(e.stanza, "cancel", "service-unavailable"));',
                'return true;',
                'end end, -100)'
            ].join(' '));

            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_MOVE, {
                participantJid: participant.jid,
                roomJid: room1
            });
            await participant.waitForMessage(s => parseJsonMessage(s)?.event === OP_MOVE);

            const rejected = await participant.joinRoom(room1);

            assert.ok(rejected.getChild('error')?.getChild('service-unavailable'),
                'the first join must be rejected by the other handler');

            const retried = await participant.joinRoom(room1);

            assert.notEqual(retried.attrs.type, 'error', 'the move must still allow the retried join');
        });

        it('a move in one conference does not allow joining a breakout room of another conference', async () => {
            const other = await setup(true);
            const { moderator, room1 } = await setup(true);

            // The moderator of this conference asks to move the participant of the other conference. The request is
            // dropped, and it must not allow a join in either conference.
            await moderator.sendBreakoutRoomsMessage(BREAKOUT_MUC, OP_MOVE, {
                participantJid: other.participant.jid,
                roomJid: room1
            });

            const presence = await other.participant.joinRoom(other.room1);

            assert.strictEqual(presence.attrs.type, 'error', 'a move in another conference must not allow the join');
            assert.ok(presence.getChild('error')?.getChild('not-allowed'), 'expected <not-allowed/>');
        });

        it('an expired move does not allow joining the room', async () => {
            const { moderator, name, participant, room1 } = await setup(true);

            await move(moderator, participant, room1);

            // Expire the move instead of waiting for it to time out.
            await prosodyShell(`>${mainRoomLua(name)}.move_requests["${participant.jid}"].expires = 0`);

            const presence = await participant.joinRoom(room1);

            assert.strictEqual(presence.attrs.type, 'error', 'an expired move must not allow the join');
            assert.ok(presence.getChild('error')?.getChild('not-allowed'), 'expected <not-allowed/>');
        });

        it('pending moves are cleared when the main room is destroyed', async () => {
            const { moderator, name, participant, room1 } = await setup(true);

            await move(moderator, participant, room1);

            // Keep a reference to the room object, a new room with the same name is another object.
            const pending = '>print("pending:" .. tostring(prosody.br_test_room.move_requests ~= nil))';

            await prosodyShell(`>prosody.br_test_room = ${mainRoomLua(name)}`);
            assert.match(await prosodyShell(pending), /pending:true/, 'the move must be pending before the destroy');

            await prosodyShell('>prosody.br_test_room:destroy()');

            const after = await prosodyShell(pending);

            await prosodyShell('>prosody.br_test_room = nil');
            assert.match(after, /pending:false/, 'the moves must be cleared with the main room');
        });

        it('moderator can join a breakout room when breakoutRoomJoinRestricted is true', async () => {
            const { moderator, room1 } = await setup(true);

            const presence = await moderator.joinRoom(room1);

            assert.notEqual(presence.attrs.type, 'error', 'a moderator must keep joining breakout rooms');
        });
    });
});
