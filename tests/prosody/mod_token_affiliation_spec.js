import { xml } from '@xmpp/client';
import assert from 'assert';

import { mintAsapToken } from './helpers/jwt.js';
import { prosodyShell } from './helpers/prosody_shell.js';
import { setRoomMaxOccupants } from './helpers/test_observer.js';
import { createXmppClient, joinWithFocus } from './helpers/xmpp_client.js';

const CONFERENCE = 'conference.localhost';
const MUC_NS = 'http://jabber.org/protocol/muc#user';

let _counter = 0;
const nextRoom = () => `affiliation-${++_counter}@${CONFERENCE}`;

/**
 * Extracts the role and affiliation from a self-presence stanza.
 *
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

/**
 * Connects a client on the main VirtualHost with the given context.user claims
 * embedded in a RS256 token scoped to the given room.
 *
 * @param {string} roomJid      full room JID, e.g. 'room@conference.localhost'
 * @param {object} contextUser  JWT context.user payload.
 * @returns {Promise<XmppTestClient>}
 */
function connectWithToken(roomJid, contextUser) {
    const roomName = roomJid.split('@')[0];
    const token = mintAsapToken({ room: roomName,
        context: { user: contextUser } });

    return createXmppClient({ params: { token } });
}

describe('mod_token_affiliation', () => {

    const clients = [];

    afterEach(async () => {
        await Promise.all(clients.map(c => c.disconnect()));
        clients.length = 0;
    });

    // -------------------------------------------------------------------------
    // Moderator claim variants
    // -------------------------------------------------------------------------

    describe('moderator claim variants that grant owner/moderator', () => {

        /**
         * Asserts that a client with the given JWT context user receives owner/moderator.
         * @param {object} contextUser JWT context.user payload.
         */
        async function assertModerator(contextUser) {
            const r = nextRoom();

            clients.push(await joinWithFocus(r));

            const c = await connectWithToken(r, contextUser);

            clients.push(c);

            const presence = await c.joinRoom(r);
            const { role, affiliation } = getRoleAndAffiliation(presence);

            assert.equal(affiliation, 'owner', `expected affiliation=owner, got ${affiliation}`);
            assert.equal(role, 'moderator', `expected role=moderator, got ${role}`);
        }

        it('moderator=true (boolean)', () => assertModerator({ moderator: true }));
        it('moderator=\'true\' (string)', () => assertModerator({ moderator: 'true' }));
        it('affiliation=\'owner\'', () => assertModerator({ affiliation: 'owner' }));
        it('affiliation=\'moderator\'', () => assertModerator({ affiliation: 'moderator' }));
        it('affiliation=\'teacher\'', () => assertModerator({ affiliation: 'teacher' }));

    });

    // -------------------------------------------------------------------------
    // Member (authenticated, non-moderator)
    // -------------------------------------------------------------------------

    it('grants member affiliation and participant role for authenticated non-moderator', async () => {
        const r = nextRoom();

        clients.push(await joinWithFocus(r));

        const c = await connectWithToken(r, { id: 'user1' });

        clients.push(c);

        const presence = await c.joinRoom(r);
        const { role, affiliation } = getRoleAndAffiliation(presence);

        assert.equal(affiliation, 'member', `expected affiliation=member, got ${affiliation}`);
        assert.equal(role, 'participant', `expected role=participant, got ${role}`);
    });

    it('grants member affiliation when moderator=false', async () => {
        const r = nextRoom();

        clients.push(await joinWithFocus(r));

        const c = await connectWithToken(r, { moderator: false });

        clients.push(c);

        const { affiliation } = getRoleAndAffiliation(await c.joinRoom(r));

        assert.equal(affiliation, 'member');
    });

    // -------------------------------------------------------------------------
    // No token (anonymous)
    // -------------------------------------------------------------------------

    it('leaves affiliation unchanged for anonymous user (no token)', async () => {
        const r = nextRoom();

        clients.push(await joinWithFocus(r));

        const c = await createXmppClient();

        clients.push(c);

        const presence = await c.joinRoom(r);
        const { role, affiliation } = getRoleAndAffiliation(presence);

        // No token → token_affiliation is a no-op; Prosody default is none/participant.
        assert.equal(affiliation, 'none', `expected affiliation=none, got ${affiliation}`);
        assert.equal(role, 'participant', `expected role=participant, got ${role}`);
    });

    // -------------------------------------------------------------------------
    // Multiple participants in the same room
    // -------------------------------------------------------------------------

    it('correctly assigns different roles to moderator and non-moderator in same room', async () => {
        const r = nextRoom();

        clients.push(await joinWithFocus(r));

        const mod = await connectWithToken(r, { moderator: true });
        const member = await connectWithToken(r, { id: 'plain' });

        clients.push(mod, member);

        const modPresence = await mod.joinRoom(r);
        const memberPresence = await member.joinRoom(r);

        assert.equal(getRoleAndAffiliation(modPresence).role, 'moderator');
        assert.equal(getRoleAndAffiliation(modPresence).affiliation, 'owner');

        assert.equal(getRoleAndAffiliation(memberPresence).role, 'participant');
        assert.equal(getRoleAndAffiliation(memberPresence).affiliation, 'member');
    });

    // -------------------------------------------------------------------------
    // Join with a nick that is already taken
    // -------------------------------------------------------------------------

    describe('join with a taken nick', () => {

        // With anonymous_strict, mod_muc_resource_validate lets a token user join only with its own jid
        // prefix as the nick, so it is unloaded here to let the join ask for the nick of another occupant.
        before(() => prosodyShell('module:unload("muc_resource_validate", "conference.localhost")'));
        after(() => prosodyShell('module:load("muc_resource_validate", "conference.localhost")'));

        /**
         * Sends a presence update from a client in the room and returns its role and affiliation as the
         * room broadcasts them back.
         *
         * @param {XmppTestClient} c  the client.
         * @param {string} roomJid    the room.
         * @returns {Promise<{ role: string|null, affiliation: string|null }>}
         */
        async function currentRoleAndAffiliation(c, roomJid) {
            const ownJid = `${roomJid}/${c.nick}`;

            await c.sendPresence(ownJid, [ xml('status', {}, 'after-conflict') ]);

            return getRoleAndAffiliation(await c.waitForPresence(
                s => s.attrs.from === ownJid && s.getChildText('status') === 'after-conflict'));
        }

        /**
         * Joins the nick holder, then a second client with the nick of the holder, and returns the
         * role and affiliation of the holder after the second join is refused.
         *
         * @param {object} holderUser  JWT context.user of the nick holder.
         * @param {object} otherUser   JWT context.user of the second client.
         * @returns {Promise<{ role: string|null, affiliation: string|null }>}
         */
        async function joinWithNickOf(holderUser, otherUser) {
            const r = nextRoom();

            clients.push(await joinWithFocus(r));
            await setRoomMaxOccupants(r, 10);

            const holder = await connectWithToken(r, holderUser);

            clients.push(holder);
            await holder.joinRoom(r);

            const other = await connectWithToken(r, otherUser);

            clients.push(other);

            const conflict = await other.joinRoom(r, holder.nick);

            assert.equal(conflict.attrs.type, 'error', 'joining with a taken nick must fail');
            assert.ok(conflict.getChild('error')?.getChild('conflict'),
                'joining with a taken nick must fail with conflict');

            return currentRoleAndAffiliation(holder, r);
        }

        it('a member token leaves a moderator holding the nick as it is', async () => {
            const { role, affiliation } = await joinWithNickOf({ moderator: true }, { id: 'second' });

            assert.equal(affiliation, 'owner', 'nick holder must stay owner');
            assert.equal(role, 'moderator', 'nick holder must stay moderator');
        });

        it('a moderator token leaves a participant holding the nick as it is', async () => {
            const { role, affiliation } = await joinWithNickOf({ id: 'first' }, { moderator: true });

            assert.equal(affiliation, 'member', 'nick holder must stay member');
            assert.equal(role, 'participant', 'nick holder must stay participant');
        });
    });

});
