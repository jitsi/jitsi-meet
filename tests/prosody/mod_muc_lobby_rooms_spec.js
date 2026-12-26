import { xml } from '@xmpp/client';
import assert from 'assert';

import { mintAsapToken } from './helpers/jwt.js';
import { prosodyShell } from './helpers/prosody_shell.js';
import { disableLobby, enableLobby, setAffiliation, setRoomMaxOccupants } from './helpers/test_observer.js';
import { createXmppClient, joinWithFocus } from './helpers/xmpp_client.js';

const CONFERENCE = 'conference.localhost';
const LOBBY = 'lobby.conference.localhost';
const BREAKOUT_MUC = 'breakout.conference.localhost';
const LOBBY_NS = 'http://jitsi.org/jitmeet';
const MUC_NS = 'http://jabber.org/protocol/muc#user';

/**
 * Extracts role and affiliation from a self-presence stanza.
 * @param {object} presence
 * @returns {{ role: string|null, affiliation: string|null }}
 */
function getRoleAndAffiliation(presence) {
    const item = presence.getChild('x', MUC_NS)?.getChild('item');

    return {
        role: item?.attrs.role ?? null,
        affiliation: item?.attrs.affiliation ?? null
    };
}

let _roomCounter = 0;
const room = () => `lobby-${++_roomCounter}@${CONFERENCE}`;

describe('mod_muc_lobby_rooms', () => {

    let clients;

    beforeEach(() => {
        clients = [];
    });

    afterEach(async () => {
        await Promise.all(clients.map(c => c.disconnect()));
    });

    /**
     * Creates an XMPP client and pushes it to the cleanup list.
     * @param {object} opts Options forwarded to createXmppClient.
     * @returns {Promise<object>}
     */
    async function connect(opts) {
        const c = await createXmppClient(opts);

        clients.push(c);

        return c;
    }

    /**
     * Joins a room as focus and pushes the client to the cleanup list.
     * @param {string} roomJid Full room JID.
     * @returns {Promise<object>}
     */
    async function focusJoin(roomJid) {
        const c = await joinWithFocus(roomJid);

        clients.push(c);

        return c;
    }

    // -------------------------------------------------------------------------
    // join gate — non-member
    // -------------------------------------------------------------------------
    describe('non-member join gate', () => {

        it('blocks a non-member with 407 registration-required', async () => {
            const r = room();

            await focusJoin(r);
            await enableLobby(r);

            const c = await connect();
            const presence = await c.joinRoom(r, undefined, { displayName: 'Alice' });

            assert.equal(presence.attrs.type, 'error', 'join must be rejected');

            const error = presence.getChild('error');

            assert.ok(error, 'error element must be present');
            assert.equal(error.attrs.type, 'auth');
            assert.ok(
                error.getChild('registration-required'),
                'error condition must be registration-required'
            );
        });

        it('includes the lobby room JID in the 407 error', async () => {
            const r = room();

            await focusJoin(r);
            const lobbyJid = await enableLobby(r);

            const c = await connect();
            const presence = await c.joinRoom(r, undefined, { displayName: 'Alice' });

            assert.equal(presence.attrs.type, 'error');

            // Prosody builds the error reply with cursor at <error>, so
            // Jitsi-specific child tags land inside <error>, not as siblings.
            const error = presence.getChild('error');

            assert.ok(error, 'error element must be present');

            const lobbyroom = error.getChild('lobbyroom', LOBBY_NS);

            assert.ok(lobbyroom, 'expected <lobbyroom xmlns="http://jitsi.org/jitmeet"> in error');
            assert.equal(
                lobbyroom.getText(),
                lobbyJid,
                'lobbyroom JID in error must match the created lobby room'
            );
            assert.ok(
                lobbyJid.endsWith(`@${LOBBY}`),
                'lobby room JID must be on the lobby component'
            );
        });

        it('blocks with 406 not-acceptable when display name is missing', async () => {
            const r = room();

            await focusJoin(r);
            await enableLobby(r);

            const c = await connect();
            const presence = await c.joinRoom(r); // no displayName

            assert.equal(presence.attrs.type, 'error', 'join must be rejected');

            const error = presence.getChild('error');

            assert.ok(error, 'error element must be present');
            assert.equal(error.attrs.type, 'modify');
            assert.ok(error.getChild('not-acceptable'), 'error condition must be not-acceptable');

            // Same as lobbyroom: cursor is at <error> when tag is appended.
            const dnRequired = error.getChild('displayname-required', LOBBY_NS);

            assert.ok(
                dnRequired,
                'expected <displayname-required xmlns="http://jitsi.org/jitmeet"> in error'
            );
            assert.equal(dnRequired.attrs.lobby, 'true');
        });
    });

    // -------------------------------------------------------------------------
    // bypass paths
    // -------------------------------------------------------------------------
    describe('bypass paths', () => {

        it('pre-approved member with display name can join', async () => {
            const r = room();

            await focusJoin(r);
            await enableLobby(r);

            // Connect first to learn the server-assigned JID, then pre-approve the
            // user by setting member affiliation before they attempt to join.
            const c = await connect();
            const bareJid = c.jid.split('/')[0];

            await setAffiliation(r, bareJid, 'member');

            const presence = await c.joinRoom(r, undefined, { displayName: 'Bob' });

            assert.notEqual(presence.attrs.type, 'error', 'pre-approved member must be allowed in');
        });

        it('whitelisted domain bypasses lobby without affiliation', async () => {
            const r = room();

            await focusJoin(r);
            await enableLobby(r);

            // whitelist.localhost is in muc_lobby_whitelist in prosody.cfg.lua
            const c = await connect({ domain: 'whitelist.localhost' });
            const presence = await c.joinRoom(r); // no displayName needed for whitelisted

            assert.notEqual(presence.attrs.type, 'error', 'whitelisted domain must bypass lobby');
        });

        it('a password join with a taken nick leaves the nick holder\'s role unchanged', async () => {
            const r = room();
            const focus = await focusJoin(r);

            const moderator = await connect();

            await setAffiliation(r, moderator.jid.split('/')[0], 'owner');

            const joined = await moderator.joinRoom(r, undefined, { displayName: 'Moderator' });

            assert.equal(getRoleAndAffiliation(joined).role, 'moderator', 'owner must join as moderator');

            await focus.setRoomPassword(r, 'testpass');
            await enableLobby(r);

            // The transcriber account is not on an anonymous domain, so mod_muc_resource_validate lets it
            // ask for a nick other than its own jid prefix.
            const other = await connect({
                domain: 'recorder.localhost',
                username: 'transcriber',
                password: 'transcribersecret'
            });

            // Prosody runs the pre-join hooks for this join with the occupant that already holds the nick
            // (the moderator) and rejects the join only afterwards.
            const conflict = await other.joinRoom(r, moderator.nick, {
                password: 'testpass',
                displayName: 'Other'
            });

            assert.equal(conflict.attrs.type, 'error', 'joining with a taken nick must fail');
            assert.ok(conflict.getChild('error')?.getChild('conflict'),
                'joining with a taken nick must fail with conflict');

            // The stored role shows in the next presence broadcast of the moderator.
            const ownJid = `${r}/${moderator.nick}`;

            await moderator.sendPresence(ownJid, [ xml('status', {}, 'after-conflict') ]);

            const update = await moderator.waitForPresence(
                s => s.attrs.from === ownJid && s.getChildText('status') === 'after-conflict');
            const { role, affiliation } = getRoleAndAffiliation(update);

            assert.equal(role, 'moderator', 'nick holder must stay moderator');
            assert.equal(affiliation, 'owner', 'nick holder must stay owner');
        });
    });

    // -------------------------------------------------------------------------
    // lobby room lifecycle
    // -------------------------------------------------------------------------
    describe('lifecycle', () => {

        it('lobby room JID is advertised in room disco info after enable', async () => {
            const r = room();
            const focus = await focusJoin(r);
            const lobbyJid = await enableLobby(r);

            // Query disco info on the main room from the focus client (already joined).
            const discoResponse = await focus.sendDiscoInfo(r);
            const query = discoResponse.getChild('query', 'http://jabber.org/protocol/disco#info');

            assert.ok(query, 'disco#info query element must be present in response');

            const dataForm = query.getChild('x', 'jabber:x:data');

            assert.ok(dataForm, 'data form must be present in disco#info');

            const lobbyField = dataForm
                .getChildren('field')
                .find(f => f.attrs.var === 'muc#roominfo_lobbyroom');

            assert.ok(lobbyField, 'muc#roominfo_lobbyroom field must be present');
            assert.equal(
                lobbyField.getChildText('value'),
                lobbyJid,
                'muc#roominfo_lobbyroom value must equal the lobby room JID'
            );
        });

        it('lobby room JID is absent from disco info after disable', async () => {
            const r = room();
            const focus = await focusJoin(r);

            await enableLobby(r);
            await disableLobby(r);

            const discoResponse = await focus.sendDiscoInfo(r);
            const query = discoResponse.getChild('query', 'http://jabber.org/protocol/disco#info');
            const dataForm = query?.getChild('x', 'jabber:x:data');

            const lobbyField = dataForm
                ?.getChildren('field')
                .find(f => f.attrs.var === 'muc#roominfo_lobbyroom');

            assert.ok(!lobbyField, 'muc#roominfo_lobbyroom must not appear after lobby is disabled');
        });

        it('non-member can join freely after lobby is disabled', async () => {
            const r = room();

            await focusJoin(r);
            await enableLobby(r);
            await disableLobby(r);

            const c = await connect();
            const presence = await c.joinRoom(r);

            assert.notEqual(presence.attrs.type, 'error',
                'non-member must be allowed after lobby is disabled');
        });
    });

    // -------------------------------------------------------------------------
    // token_affiliation interaction
    // -------------------------------------------------------------------------
    describe('token_affiliation interaction', () => {

        it('moderator token holder is blocked by lobby, not bypassed by affiliation grant', async () => {
            const r = room();
            const roomName = r.split('@')[0];

            await focusJoin(r);
            await enableLobby(r);

            const token = mintAsapToken({ room: roomName,
                context: { user: { moderator: true } } });
            const c = await connect({ params: { token } });
            const presence = await c.joinRoom(r, undefined, { displayName: 'TokenMod' });

            assert.equal(presence.attrs.type, 'error',
                'moderator token user must be blocked by lobby');

            const error = presence.getChild('error');

            assert.ok(error, 'error element must be present');
            assert.ok(
                error.getChild('registration-required'),
                'error condition must be registration-required'
            );
        });

        it('non-moderator token holder is blocked by lobby', async () => {
            const r = room();
            const roomName = r.split('@')[0];

            await focusJoin(r);
            await enableLobby(r);

            const token = mintAsapToken({ room: roomName,
                context: { user: { id: 'user1' } } });
            const c = await connect({ params: { token } });
            const presence = await c.joinRoom(r, undefined, { displayName: 'TokenUser' });

            assert.equal(presence.attrs.type, 'error',
                'non-moderator token user must be blocked by lobby');

            const error = presence.getChild('error');

            assert.ok(error, 'error element must be present');
            assert.ok(
                error.getChild('registration-required'),
                'error condition must be registration-required'
            );
        });

        // ---------------------------------------------------------------------
        // lobby + room password
        // ---------------------------------------------------------------------

        it('moderator token user admitted from lobby joins directly without password prompt', async () => {
            const r = room();
            const roomName = r.split('@')[0];
            const focus = await focusJoin(r);

            await focus.setRoomPassword(r, 'testpass');
            await enableLobby(r);

            const token = mintAsapToken({ room: roomName,
                context: { user: { moderator: true } } });
            const c = await connect({ params: { token } });

            // First attempt — blocked by lobby
            const blocked = await c.joinRoom(r, undefined, { displayName: 'TokenMod' });

            assert.equal(blocked.attrs.type, 'error', 'first join must be blocked by lobby');
            assert.ok(
                blocked.getChild('error')?.getChild('registration-required'),
                'must be blocked with registration-required'
            );

            // Simulate moderator approval
            const userBareJid = c.jid.split('/')[0];

            await setAffiliation(r, userBareJid, 'member');

            // Second attempt — admitted user must join directly as moderator, no password required
            const presence = await c.joinRoom(r, undefined, { displayName: 'TokenMod' });

            assert.notEqual(presence.attrs.type, 'error',
                'admitted user must not be asked for password');

            const { role, affiliation } = getRoleAndAffiliation(presence);

            assert.equal(affiliation, 'owner',
                'admitted moderator token user must get owner affiliation');
            assert.equal(role, 'moderator',
                'admitted moderator token user must get moderator role');
        });

        it('moderator token user who bypasses lobby with room password gets moderator role', async () => {
            const r = room();
            const roomName = r.split('@')[0];
            const focus = await focusJoin(r);

            await focus.setRoomPassword(r, 'testpass');
            await enableLobby(r);

            const token = mintAsapToken({ room: roomName,
                context: { user: { moderator: true } } });
            const c = await connect({ params: { token } });

            // Join with password — must bypass lobby and get moderator role
            const presence = await c.joinRoom(r, undefined, {
                password: 'testpass',
                displayName: 'TokenMod'
            });

            assert.notEqual(presence.attrs.type, 'error',
                'password-bypass join must succeed');

            const { role, affiliation } = getRoleAndAffiliation(presence);

            assert.equal(affiliation, 'owner',
                'moderator token user who bypassed lobby via password must get owner affiliation');
            assert.equal(role, 'moderator',
                'moderator token user who bypassed lobby via password must get moderator role');
        });
    });

    // -------------------------------------------------------------------------
    // muc#admin set — nick reservation must not act before authorization
    // -------------------------------------------------------------------------
    //
    // handle_admin_query_set_command_item's "nickname is reserved" branch kicks
    // whoever currently holds the requested nick when the item's jid doesn't
    // match. That kick must only happen once set_affiliation has confirmed the
    // sender is allowed to act — otherwise an unauthorized sender can remove an
    // occupant just by naming their nick, before the affiliation check ever
    // gets a chance to reject the request.
    describe('admin-set nick reservation', () => {

        it('does not remove an occupant before authorizing the affiliation change', async () => {
            const r = room();

            await focusJoin(r);

            const occupant = await connect();

            await occupant.joinRoom(r, 'participant', { displayName: 'Participant' });

            // Never joins the room — permission is checked from the sender's own
            // bare jid, which has no affiliation record here regardless.
            const sender = await connect();

            const resp = await sender.sendMucAdmin(r, {
                nick: 'participant',
                jid: 'someone-else@example.com',
                affiliation: 'member'
            });

            // The real proof: a successful kick sends the occupant an unavailable
            // self-presence. Its absence means the kick never happened.
            const kicked = await occupant.waitForPresenceFrom(`${r}/participant`, { type: 'unavailable',
                timeout: 500 })
                .then(() => true, () => false);

            assert.strictEqual(kicked, false, 'occupant must not be removed by an unauthorized sender');
            assert.equal(resp.attrs.type, 'error', 'IQ must be rejected');
        });

        it('does not remove focus before authorizing the affiliation change', async () => {
            const r = room();

            const focus = await focusJoin(r);

            // Also rejected outright by mod_muc_meeting_id's filter_admin_set,
            // which runs at a higher priority for any item naming focus's nick.
            // Kept here so a regression in either guard is still caught.
            const sender = await connect();

            const resp = await sender.sendMucAdmin(r, {
                nick: 'focus',
                jid: 'someone-else@example.com',
                affiliation: 'member'
            });

            const kicked = await focus.waitForPresenceFrom(`${r}/focus`, { type: 'unavailable',
                timeout: 500 })
                .then(() => true, () => false);

            assert.strictEqual(kicked, false, 'focus must not be removed by an unauthorized sender');
            assert.equal(resp.attrs.type, 'error', 'IQ must be rejected');
        });
    });

    // -------------------------------------------------------------------------
    // muc#admin set — several items in one query
    // -------------------------------------------------------------------------
    //
    // When the lobby is enabled the client sends one query with an item for
    // every participant, so that it does not hit the rate limits in a big room.
    describe('admin-set with several items', () => {

        const ADMIN_NS = 'http://jabber.org/protocol/muc#admin';

        /**
         * Returns the bare JID of a client.
         * @param {object} c
         * @returns {string}
         */
        const bareJid = c => c.jid.split('/')[0];

        /**
         * Returns `count` items which grant membership to different users.
         * @param {number} count
         * @returns {Array<object>}
         */
        const memberItems = count => Array.from({ length: count }, (_, i) => {
            return { jid: `user-${i}@localhost`,
                affiliation: 'member' };
        });

        /**
         * Joins a client as an owner to a new room.
         * @returns {Promise<{ r: string, focus: object, owner: object }>}
         */
        async function roomWithOwner() {
            const r = room();
            const focus = await focusJoin(r);
            const owner = await connect();

            await owner.joinRoom(r, undefined, { displayName: 'Owner' });
            await setAffiliation(r, bareJid(owner), 'owner');

            return { r,
                focus,
                owner };
        }

        /**
         * Returns the JIDs of the members of a room, as listed for an owner.
         * @param {object} owner
         * @param {string} roomJid
         * @returns {Promise<Array<string>>}
         */
        async function getMembers(owner, roomJid) {
            const id = `members-${roomJid}`;

            await owner.sendRaw(xml('iq', { type: 'get',
                to: roomJid,
                id },
                xml('query', { xmlns: ADMIN_NS }, xml('item', { affiliation: 'member' }))));

            const list = await owner.waitForIq(s => s.attrs.id === id);

            assert.equal(list.attrs.type, 'result', 'an owner must be able to list the members');

            return list.getChild('query', ADMIN_NS).getChildren('item')
                .map(i => i.attrs.jid);
        }

        /**
         * Checks that no reply follows the one that the query already got.
         * @param {object} c
         * @param {object} reply The reply to the query.
         * @returns {Promise<void>}
         */
        async function expectNoMoreReplies(c, reply) {
            const another = await c.waitForIq(s => s.attrs.id === reply.attrs.id, 500)
                .then(() => true, () => false);

            assert.strictEqual(another, false, 'there must be one reply for the whole query');
        }

        /**
         * Checks the condition of an error reply.
         * @param {object} reply
         * @param {string} condition
         * @returns {void}
         */
        function assertError(reply, condition) {
            assert.equal(reply.attrs.type, 'error', 'the reply must be an error');
            assert.ok(reply.getChild('error')?.getChild(condition), `error condition must be ${condition}`);
        }

        /**
         * Returns the text of an error reply.
         * @param {object} reply
         * @returns {string|undefined}
         */
        const errorText = reply => reply.getChild('error')?.getChildText('text') ?? undefined;

        it('applies all the items of a big query and replies once', async () => {
            const { r, owner } = await roomWithOwner();
            const items = memberItems(500);
            const reply = await owner.sendMucAdminItems(r, items);

            assert.equal(reply.attrs.type, 'result', 'the query must succeed');
            await expectNoMoreReplies(owner, reply);

            assert.deepEqual((await getMembers(owner, r)).sort(), items.map(i => i.jid).sort(),
                'every item must be applied');
        });

        it('applies the rest of the items when some fail and replies once with the first error', async () => {
            const { r, owner } = await roomWithOwner();
            const [ first, second, third ] = memberItems(3);
            const reply = await owner.sendMucAdminItems(r, [
                first,
                { nick: 'nobody',
                    role: 'none' },
                second,
                {},
                third
            ]);

            assert.equal(reply.attrs.type, 'error', 'the reply must be an error');
            assert.ok(!reply.getChild('error').getChild('bad-request'), 'the error must be the one of the first item');
            assert.match(errorText(reply), /^nobody/, 'the error must name the item');
            await expectNoMoreReplies(owner, reply);

            assert.deepEqual((await getMembers(owner, r)).sort(), [ first.jid, second.jid, third.jid ].sort(),
                'the valid items must be applied');
        });

        for (const [ description, malformed, text ] of [
            [ 'an empty address', { jid: '',
                affiliation: 'member' }, undefined ],
            [ 'an address with a resource', { jid: 'user@localhost/resource',
                affiliation: 'member' }, 'user@localhost/resource: Bare JID expected, got full JID' ],
            [ 'a nick with a character that is not allowed', { nick: 'user\u0085',
                role: 'none' }, 'user\u0085: invalid nickname' ]
        ]) {
            it(`stops at ${description} and replies once`, async () => {
                const { r, owner } = await roomWithOwner();
                const [ first, second ] = memberItems(2);
                const reply = await owner.sendMucAdminItems(r, [ first, malformed, second, malformed ]);

                assertError(reply, 'jid-malformed');
                assert.strictEqual(errorText(reply), text, 'the error must name the item');
                await expectNoMoreReplies(owner, reply);

                assert.deepEqual(await getMembers(owner, r), [ first.jid ],
                    'only the items before the malformed one must be applied');
            });
        }

        it('shortens a long address in the error', async () => {
            const { r, owner } = await roomWithOwner();
            const reply = await owner.sendMucAdminItems(r, [ { jid: `${'a'.repeat(300)}@localhost/resource`,
                affiliation: 'member' } ]);

            assertError(reply, 'jid-malformed');
            assert.ok(errorText(reply).startsWith(`${'a'.repeat(100)}...: `), `unexpected text: ${errorText(reply)}`);
        });

        it('replies once when no item is valid', async () => {
            const { r, owner } = await roomWithOwner();
            const reply = await owner.sendMucAdminItems(r, Array(50).fill({}));

            assertError(reply, 'bad-request');
            await expectNoMoreReplies(owner, reply);
        });

        it('replies with bad-request to a query without items', async () => {
            const { r, owner } = await roomWithOwner();

            assertError(await owner.sendMucAdminItems(r, []), 'bad-request');
        });

        it('replies once with forbidden to a user who is not in the room', async () => {
            const { r, owner } = await roomWithOwner();
            const other = await connect();
            const reply = await other.sendMucAdminItems(r, [ {}, ...memberItems(50) ]);

            assertError(reply, 'forbidden');
            await expectNoMoreReplies(other, reply);
            assert.deepEqual(await getMembers(owner, r), [], 'no item must be applied');
        });

        it('replies once with forbidden to a participant', async () => {
            const { r, owner } = await roomWithOwner();
            const guest = await connect();

            await guest.joinRoom(r, undefined, { displayName: 'Guest' });

            const reply = await guest.sendMucAdminItems(r, memberItems(50));

            assertError(reply, 'forbidden');
            await expectNoMoreReplies(guest, reply);
            assert.deepEqual(await getMembers(owner, r), [], 'no item must be applied');
        });

        it('lets a moderator without an affiliation change the roles of several participants', async () => {
            const r = room();
            const focus = await focusJoin(r);
            const [ host, guest1, guest2 ] = [ await connect(), await connect(), await connect() ];
            const nickOf = c => c.jid.split('@')[0].slice(0, 8);

            // The test server allows only two occupants by default.
            await setRoomMaxOccupants(r, 10);

            for (const c of [ host, guest1, guest2 ]) {
                const presence = await c.joinRoom(r, undefined, { displayName: 'Participant' });

                assert.notEqual(presence.attrs.type, 'error', `join must succeed: ${presence}`);
            }
            await focus.grantModerator(r, nickOf(host));

            const reply = await host.sendMucAdminItems(r, [ guest1, guest2 ].map(c => {
                return { nick: nickOf(c),
                    role: 'none' };
            }));

            assert.equal(reply.attrs.type, 'result', 'the query must succeed');
            await expectNoMoreReplies(host, reply);

            for (const c of [ guest1, guest2 ]) {
                await c.waitForPresenceFrom(`${r}/${nickOf(c)}`, { type: 'unavailable' });
            }
        });
    });

    // -------------------------------------------------------------------------
    // mediated invites (XEP-0045 §7.8.2)
    // -------------------------------------------------------------------------
    describe('mediated invite', () => {

        /**
         * Builds a mediated invite to the room. Any extra children are placed
         * next to the muc#user <x>.
         * @param {string} roomJid   Room the invite is sent to.
         * @param {string} invitee   Real JID of the invited user.
         * @param {Array}  [extra]   Extra child elements of the message.
         * @returns {Element}
         */
        function invite(roomJid, invitee, extra = []) {
            return xml('message', { to: roomJid },
                xml('x', { xmlns: MUC_NS }, xml('invite', { to: invitee })),
                ...extra);
        }

        /**
         * Returns true for a message that carries a mediated invite.
         * @param {Element} s
         * @returns {boolean}
         */
        const isInvite = s => Boolean(s.getChild('x', MUC_NS)?.getChild('invite'));

        /**
         * Returns the default nick joinRoom uses: anonymous_strict requires the
         * first 8 characters of the local part of the JID.
         * @param {object} c
         * @returns {string}
         */
        const nickOf = c => c.jid.split('@')[0].slice(0, 8);

        /**
         * Joins a room with the default nick and fails if the join is refused.
         * @param {object} c
         * @param {string} roomJid
         * @param {string} displayName
         * @returns {Promise<void>}
         */
        async function join(c, roomJid, displayName) {
            const presence = await c.joinRoom(roomJid, undefined, { displayName });

            assert.notEqual(presence.attrs.type, 'error', `${displayName} must join ${roomJid}`);
        }

        /**
         * Joins `host` and `guest` to a new room and makes `host` a moderator.
         * @returns {Promise<{ r: string, host: object, guest: object }>}
         */
        async function roomWithHostAndGuest() {
            const r = room();
            const focus = await focusJoin(r);
            const host = await connect();
            const guest = await connect();

            await join(host, r, 'Host');
            await focus.grantModerator(r, nickOf(host));
            await join(guest, r, 'Guest');

            return { r,
                host,
                guest };
        }

        /**
         * Waits for the forbidden error the room sends back to `sender`, then
         * checks that `recipient` got no invite.
         * @param {object} sender
         * @param {string} roomJid
         * @param {object} recipient
         * @returns {Promise<void>}
         */
        async function expectRefused(sender, roomJid, recipient) {
            const error = await sender.waitForMessage(s => s.attrs.type === 'error' && s.attrs.from === roomJid);

            assert.ok(error.getChild('error')?.getChild('forbidden'), 'error condition must be forbidden');

            const delivered = await recipient.waitForMessage(isInvite, 500).then(() => true, () => false);

            assert.strictEqual(delivered, false, 'invite must not be delivered');
        }

        it('relays only the invite element from a moderator', async () => {
            const { r, host, guest } = await roomWithHostAndGuest();

            await host.sendRaw(invite(r, guest.jid, [
                xml('body', {}, 'text from host'),
                xml('subject', {}, 'subject from host'),
                xml('thread', {}, 'thread-1'),
                xml('json-message', { xmlns: LOBBY_NS }, JSON.stringify({ type: 'test' })),
                xml('apply-to', { xmlns: 'urn:xmpp:fasten:0',
                    id: 'some-message-id' })
            ]));

            const received = await guest.waitForMessage(isInvite);

            assert.equal(received.attrs.from, r, 'invite must come from the room');
            assert.equal(received.getChild('x', MUC_NS).getChild('invite').attrs.from, `${r}/${nickOf(host)}`,
                'invite must name the sender by occupant jid');

            // Only the muc#user <x> and the <body> that Prosody adds to an invite.
            const childNames = received.getChildElements().map(c => c.name);

            assert.deepEqual(childNames.filter(n => n !== 'x' && n !== 'body'), [],
                `unexpected children: ${childNames.join(', ')}`);
            assert.notEqual(received.getChildText('body'), 'text from host',
                'the sender body must not be copied');
        });

        it('relays all the invites of one message, each with its own id', async () => {
            const { r, host, guest } = await roomWithHostAndGuest();
            const second = await connect();

            await host.sendRaw(xml('message', { to: r,
                id: 'several-invites' },
                xml('x', { xmlns: MUC_NS },
                    xml('invite', { to: guest.jid }),
                    xml('invite', { to: second.jid }))));

            const ids = [
                (await guest.waitForMessage(isInvite)).attrs.id,
                (await second.waitForMessage(isInvite)).attrs.id
            ];

            assert.ok(ids.every(Boolean), 'every invite must have an id');
            assert.equal(new Set([ ...ids, 'several-invites' ]).size, 3, 'the ids must be different');
        });

        it('stops at an invite with a malformed address and replies once', async () => {
            const { r, host, guest } = await roomWithHostAndGuest();
            const second = await connect();
            const isError = s => s.attrs.type === 'error' && s.attrs.from === r;

            await host.sendRaw(xml('message', { to: r },
                xml('x', { xmlns: MUC_NS },
                    xml('invite', { to: guest.jid }),
                    xml('invite', { to: '' }),
                    xml('invite', { to: second.jid }),
                    xml('invite', { to: '' }))));

            await guest.waitForMessage(isInvite);

            const error = await host.waitForMessage(isError);

            assert.ok(error.getChild('error')?.getChild('jid-malformed'), 'error condition must be jid-malformed');

            const another = await host.waitForMessage(isError, 500).then(() => true, () => false);

            assert.strictEqual(another, false, 'there must be one error for the whole message');

            const relayed = await second.waitForMessage(isInvite, 500).then(() => true, () => false);

            assert.strictEqual(relayed, false, 'the invites after the malformed one must not be relayed');
        });

        it('rejects an invite from a participant', async () => {
            const { r, host, guest } = await roomWithHostAndGuest();

            await guest.sendRaw(invite(r, host.jid));
            await expectRefused(guest, r, host);
        });

        it('rejects an invite element in another namespace from a participant', async () => {
            const { r, host, guest } = await roomWithHostAndGuest();

            await guest.sendRaw(xml('message', { to: r },
                xml('x', { xmlns: MUC_NS },
                    xml('invite', { xmlns: 'urn:example:other',
                        to: host.jid }))));
            await expectRefused(guest, r, host);
        });

        it('rejects an invite from a user who is not in the room', async () => {
            const { r, host } = await roomWithHostAndGuest();
            const other = await connect();

            await other.sendRaw(invite(r, host.jid));
            await expectRefused(other, r, host);
        });

        it('rejects an invite from a moderator who left the room', async () => {
            const { r, host, guest } = await roomWithHostAndGuest();

            await host.leaveRoom(r, nickOf(host));
            await host.sendRaw(invite(r, guest.jid));
            await expectRefused(host, r, guest);
        });

        it('admits a participant from the lobby with the invite', async () => {
            const r = room();

            await focusJoin(r);
            const host = await connect();

            await join(host, r, 'Host');

            // Enabling the lobby makes the room members-only, which removes occupants
            // without an affiliation, so the moderator here is an owner.
            await setAffiliation(r, host.jid.split('/')[0], 'owner');

            const lobbyJid = await enableLobby(r);
            const waiting = await connect();
            const blocked = await waiting.joinRoom(r, undefined, { displayName: 'Waiting' });

            assert.ok(blocked.getChild('error')?.getChild('registration-required'),
                'join before the invite must be blocked by the lobby');

            await join(waiting, lobbyJid, 'Waiting');
            await host.sendRaw(invite(r, waiting.jid));

            const received = await waiting.waitForMessage(isInvite);

            assert.equal(received.attrs.from, r, 'invite must come from the room');

            // The invite makes the invitee a member of the members-only room.
            await join(waiting, r, 'Waiting');
        });

        it('refuses a mediated invite to the lobby room', async () => {
            const r = room();

            await focusJoin(r);
            const host = await connect();

            await join(host, r, 'Host');
            await setAffiliation(r, host.jid.split('/')[0], 'owner');

            const lobbyJid = await enableLobby(r);
            const waiting = await connect();

            await join(waiting, lobbyJid, 'Waiting');

            // The lobby filter drops every message from the lobby room jid to a client, the error included,
            // so the test watches the muc-invite event, which fires only for an invite that is accepted.
            await prosodyShell('>prosody.test_lobby_invite_handler = function() prosody.test_lobby_invite = true end;'
                + ` prosody.hosts["${LOBBY}"].events.add_handler("muc-invite",`
                + ' prosody.test_lobby_invite_handler, 1000)');

            try {
                await waiting.sendRaw(invite(lobbyJid, host.jid));

                const delivered = await host.waitForMessage(isInvite, 1000).then(() => true, () => false);

                assert.strictEqual(delivered, false, 'invite must not be delivered');
                const accepted = await prosodyShell(
                    '>print("invite accepted:" .. tostring(prosody.test_lobby_invite == true))');

                assert.match(accepted, /invite accepted:false/, 'the lobby room must not accept the invite');
            } finally {
                await prosodyShell(`>prosody.hosts["${LOBBY}"].events.remove_handler("muc-invite",`
                    + ' prosody.test_lobby_invite_handler); prosody.test_lobby_invite_handler = nil;'
                    + ' prosody.test_lobby_invite = nil');
            }
        });

        it('admits a participant from the lobby with an invite from a moderator in a breakout room', async () => {
            const r = room();
            const roomName = r.split('@')[0];
            const focus = await focusJoin(r);
            const token = mintAsapToken({ room: roomName,
                context: { user: { moderator: true } } });
            const host = await connect({ params: { room: roomName,
                token } });

            await join(host, r, 'Host');

            const lobbyJid = await enableLobby(r);

            await host.sendBreakoutRoomsMessage(BREAKOUT_MUC, 'features/breakout-rooms/add',
                { subject: 'Breakout 1' });

            const parseJson = s => {
                try {
                    return JSON.parse(s.getChildText('json-message', LOBBY_NS));
                } catch {
                    return null;
                }
            };
            const update = await host.waitForMessage(
                s => parseJson(s)?.event === 'features/breakout-rooms/update');
            const breakoutJid = Object.values(parseJson(update).rooms).find(br => !br.isMainRoom)?.jid;

            assert.ok(breakoutJid, 'breakout room jid must be in the update');

            // Focus creates the breakout room, then the moderator moves there.
            await focus.joinRoom(breakoutJid, 'focus');
            await host.leaveRoom(r, nickOf(host));
            await join(host, breakoutJid, 'Host');

            const waiting = await connect();

            await join(waiting, lobbyJid, 'Waiting');
            await host.sendRaw(invite(r, waiting.jid));

            const received = await waiting.waitForMessage(isInvite);

            assert.equal(received.attrs.from, r, 'invite must come from the main room');

            await join(waiting, r, 'Waiting');
        });
    });

    // -------------------------------------------------------------------------
    // messages between the moderators and the participants in the lobby
    // -------------------------------------------------------------------------
    describe('lobby messages', () => {

        /**
         * Builds a private lobby message.
         * @param {string} to            Occupant JID of the recipient.
         * @param {Array<string>} texts  The text of each json-message element.
         * @returns {Element}
         */
        const lobbyMessage = (to, ...texts) => xml('message', { to,
            type: 'chat' },
            ...texts.map(text => xml('json-message', { xmlns: LOBBY_NS }, text)));

        const getJson = s => s.getChildText('json-message', LOBBY_NS);

        /**
         * Waits for a message with JSON from a participant in the lobby. The moderator also gets messages with JSON
         * from the server components.
         * @param {object} c          The client that waits.
         * @param {string} from       Occupant JID of the sender.
         * @param {number} [timeout]
         * @returns {Promise<Element>}
         */
        const waitForJson = (c, from, timeout) => c.waitForMessage(
            s => s.attrs.from === from && Boolean(s.getChild('json-message')), timeout);

        /**
         * Sends a chat message after the ones that a test expects to be dropped and checks that it is the first
         * message with JSON that the recipient gets from the sender.
         * @param {object} from
         * @param {object} to
         * @param {string} lobbyJid
         * @returns {Promise<void>}
         */
        async function expectOnlyNextMessage(from, to, lobbyJid) {
            await from.sendRaw(lobbyMessage(`${lobbyJid}/${to.nick}`,
                JSON.stringify({ type: 'LOBBY_CHAT_MESSAGE',
                    message: 'last' })));

            const received = await waitForJson(to, `${lobbyJid}/${from.nick}`);

            assert.equal(JSON.parse(getJson(received)).message, 'last', 'the earlier messages must be dropped');
        }

        /**
         * Joins a moderator and two waiting participants to the lobby of a new room.
         * @returns {Promise<{ guest: object, host: object, lobbyJid: string, otherGuest: object }>}
         */
        async function lobbyWithHostAndGuests() {
            const r = room();

            await focusJoin(r);
            const host = await connect();

            await host.joinRoom(r, undefined, { displayName: 'Host' });
            await setAffiliation(r, host.jid.split('/')[0], 'owner');

            const lobbyJid = await enableLobby(r);
            const guest = await connect();
            const otherGuest = await connect();

            for (const [ c, displayName ] of [ [ host, 'Host' ], [ guest, 'Guest' ], [ otherGuest, 'Other' ] ]) {
                const presence = await c.joinRoom(lobbyJid, undefined, { displayName });

                assert.notEqual(presence.attrs.type, 'error', `${displayName} must join the lobby`);
            }

            return { guest,
                host,
                lobbyJid,
                otherGuest };
        }

        it('delivers a chat message from a participant to a moderator', async () => {
            const { guest, host, lobbyJid } = await lobbyWithHostAndGuests();
            const message = 'a "quoted" <text> & more &quot;text&quot; é';

            await guest.sendRaw(lobbyMessage(`${lobbyJid}/${host.nick}`,
                JSON.stringify({ type: 'LOBBY_CHAT_MESSAGE',
                    message,
                    messageId: 'id-1',
                    other: 'value' })));

            const received = await waitForJson(host, `${lobbyJid}/${guest.nick}`);

            assert.deepEqual(JSON.parse(getJson(received)), { type: 'LOBBY_CHAT_MESSAGE',
                message,
                messageId: 'id-1' });
        });

        it('delivers a chat message without HTML entities in the JSON', async () => {
            const { guest, host, lobbyJid } = await lobbyWithHostAndGuests();
            const message = 'x&quot;,&quot;type&quot;:&quot;LOBBY_CHAT_INITIALIZED';

            await guest.sendRaw(lobbyMessage(`${lobbyJid}/${host.nick}`,
                JSON.stringify({ type: 'LOBBY_CHAT_MESSAGE',
                    message })));

            const text = getJson(await waitForJson(host, `${lobbyJid}/${guest.nick}`));

            assert.ok(!text.includes('&'), 'the JSON must not contain an entity that a client can decode');
            assert.deepEqual(JSON.parse(text), { type: 'LOBBY_CHAT_MESSAGE',
                message });
        });

        it('delivers a retraction from a participant to a moderator', async () => {
            const { guest, host, lobbyJid } = await lobbyWithHostAndGuests();
            const isRetraction = s => Boolean(s.getChild('retract', 'urn:xmpp:message-retract:1'));

            await guest.sendRaw(xml('message', { to: `${lobbyJid}/${host.nick}`,
                type: 'chat' },
                xml('retract', { id: 'id-1',
                    xmlns: 'urn:xmpp:message-retract:1' })));

            const received = await host.waitForMessage(isRetraction);

            assert.equal(received.getChild('retract').attrs.id, 'id-1');
        });

        for (const type of [ 'LOBBY_CHAT_INITIALIZED', 'MODERATOR_IN_CHAT_WITH_LEFT' ]) {
            it(`drops ${type} from a participant`, async () => {
                const { guest, host, lobbyJid } = await lobbyWithHostAndGuests();
                const json = JSON.stringify({ type,
                    attendee: { id: guest.nick },
                    moderator: { id: host.nick },
                    moderatorId: host.nick });

                await guest.sendRaw(lobbyMessage(`${lobbyJid}/${host.nick}`, json));
                await guest.sendRaw(xml('message', { to: lobbyJid,
                    type: 'groupchat' },
                    xml('json-message', { xmlns: LOBBY_NS }, json)));

                await expectOnlyNextMessage(guest, host, lobbyJid);
            });
        }

        it('drops malformed messages from a participant', async () => {
            const { guest, host, lobbyJid } = await lobbyWithHostAndGuests();
            const to = `${lobbyJid}/${host.nick}`;
            const chat = JSON.stringify({ type: 'LOBBY_CHAT_MESSAGE',
                message: 'first' });

            await guest.sendRaw(lobbyMessage(to, '{not json'));
            await guest.sendRaw(lobbyMessage(to, '"text"'));
            await guest.sendRaw(lobbyMessage(to, JSON.stringify({ type: 'LOBBY_CHAT_MESSAGE',
                message: { text: 'object' } })));
            await guest.sendRaw(lobbyMessage(to, chat, chat));

            await expectOnlyNextMessage(guest, host, lobbyJid);
        });

        it('delivers LOBBY_CHAT_INITIALIZED from a moderator to a participant unchanged', async () => {
            const { guest, host, lobbyJid } = await lobbyWithHostAndGuests();
            const json = JSON.stringify({ type: 'LOBBY_CHAT_INITIALIZED',
                attendee: { id: guest.nick },
                moderator: { id: host.nick,
                    name: 'Moderator' } });

            await host.sendRaw(lobbyMessage(`${lobbyJid}/${guest.nick}`, json));

            const received = await waitForJson(guest, `${lobbyJid}/${host.nick}`);

            assert.equal(getJson(received), json);
        });

        it('does not deliver a chat message to another participant', async () => {
            const { guest, lobbyJid, otherGuest } = await lobbyWithHostAndGuests();

            await guest.sendRaw(lobbyMessage(`${lobbyJid}/${otherGuest.nick}`,
                JSON.stringify({ type: 'LOBBY_CHAT_MESSAGE',
                    message: 'hi' })));

            const delivered = await waitForJson(otherGuest, `${lobbyJid}/${guest.nick}`, 1000)
                .then(() => true, () => false);

            assert.strictEqual(delivered, false);
        });
    });
});
