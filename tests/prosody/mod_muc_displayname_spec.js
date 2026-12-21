import { xml } from '@xmpp/client';
import assert from 'assert';

import { mintAsapToken } from './helpers/jwt.js';
import { getGroupchats, setHideDisplayNameForGuests, setRoomMaxOccupants } from './helpers/test_observer.js';
import { createXmppClient, joinWithFocus } from './helpers/xmpp_client.js';

const CONFERENCE = 'conference.localhost';
const NICK_NS = 'http://jabber.org/protocol/nick';
const DISPLAY_NAME_NS = 'http://jitsi.org/protocol/display-name';
const OTHER_NICK_NS = 'urn:example:nick';

let _counter = 0;
const nextRoom = () => `displayname-${++_counter}@${CONFERENCE}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Connects a client on the main VirtualHost with a given token context.
 * Passes ?room= the way the web client connects.
 *
 * @param {string} roomJid
 * @param {object} [contextUser]  JWT context.user claims (e.g. { name: 'Alice' })
 * @param {object} [features]     JWT context.features claims
 * @param {string} [resource]     resource to bind instead of a server-assigned one
 */
function connect(roomJid, { contextUser, features, resource } = {}) {
    const roomName = roomJid.split('@')[0];
    const context = {};

    if (contextUser !== undefined) {
        context.user = contextUser;
    }
    if (features !== undefined) {
        context.features = features;
    }
    const token = mintAsapToken({ room: roomName,
        context });

    return createXmppClient({ params: { room: roomName,
        token },
    resource });
}

const connectModerator = roomJid => connect(roomJid, { contextUser: { moderator: true } });

/**
 * Waits for a non-error, non-unavailable presence from a specific occupant nick.
 * Skips any presences already queued from earlier occupants.
 *
 * @param {object} client   observer client
 * @param {string} roomJid
 * @param {string} nick     MUC nick of the occupant to wait for
 */
function waitForOtherPresence(client, roomJid, nick) {
    return client.waitForPresence(
        s => s.attrs.from === `${roomJid}/${nick}` && !s.attrs.type,
        5000
    );
}

/**
 * Returns every direct child named nick of a stanza, in any namespace.
 *
 * @param {object} stanza
 */
function nickElements(stanza) {
    return stanza.children.filter(c => typeof c !== 'string' && c.name === 'nick');
}

/**
 * Asserts that a presence has exactly one nick element, in NICK_NS, with the given text.
 *
 * @param {object} presence
 * @param {string} expected
 */
function assertSingleNick(presence, expected) {
    const nicks = nickElements(presence);

    assert.strictEqual(nicks.length, 1, `expected one <nick>, got ${nicks.length}`);
    assert.strictEqual(nicks[0].attrs.xmlns, NICK_NS);
    assert.strictEqual(nicks[0].getText(), expected);
}

// ─── name-readonly ────────────────────────────────────────────────────────────

describe('mod_muc_displayname — name-readonly', () => {

    const clients = [];

    afterEach(async () => {
        await Promise.all(clients.map(c => c.disconnect()));
        clients.length = 0;
    });

    it('enforces token name: observer sees token name even when sender sent a different nick', async () => {
        const r = nextRoom();

        const focus = await joinWithFocus(r);
        const observer = await createXmppClient({ params: { room: r.split('@')[0] } });

        clients.push(focus, observer);
        await observer.joinRoom(r);

        // Alice connects with name-readonly=true and name="Alice" in the token.
        const alice = await connect(r, {
            contextUser: { name: 'Alice' },
            features: { 'name-readonly': true }
        });

        clients.push(alice);

        // Alice joins with a different display name — the inbound filter must replace it.
        await alice.joinRoom(r, undefined, { displayName: 'WrongName' });

        // The observer sees Alice's join presence; nick must be "Alice" (from token).
        const presence = await waitForOtherPresence(observer, r, alice.nick);
        const nick = presence.getChild('nick', NICK_NS);

        assert.ok(nick, 'presence must contain a <nick> element');
        assert.strictEqual(nick.getText(), 'Alice',
            'nick must be the token name, not the client-supplied name');
    });

    it('enforces token name for a session that bound the resource "focus"', async () => {
        const r = nextRoom();

        const focus = await joinWithFocus(r);
        const observer = await createXmppClient({ params: { room: r.split('@')[0] } });

        clients.push(focus, observer);
        await observer.joinRoom(r);

        // Only the real JID's resource is "focus"; the session is still a regular
        // token user, so the token name applies.
        const alice = await connect(r, {
            contextUser: { name: 'Alice' },
            features: { 'name-readonly': true },
            resource: 'focus'
        });

        clients.push(alice);
        assert.ok(alice.jid.endsWith('/focus'), `expected a bound resource of focus, got ${alice.jid}`);

        // The inbound filter runs before prosody stamps 'from' on the stanza, so
        // set it explicitly, as a client may.
        await alice.sendRaw(xml('presence', { from: alice.jid,
            to: `${r}/${alice.nick}` },
        xml('x', { xmlns: 'http://jabber.org/protocol/muc' }),
        xml('nick', { xmlns: NICK_NS }, 'WrongName')));

        const presence = await waitForOtherPresence(observer, r, alice.nick);
        const nick = presence.getChild('nick', NICK_NS);

        assert.ok(nick, 'presence must contain a <nick> element');
        assert.strictEqual(nick.getText(), 'Alice',
            'nick must be the token name, not the client-supplied name');
    });

    it('strips nick when name-readonly=true and token has no name', async () => {
        const r = nextRoom();

        const focus = await joinWithFocus(r);
        const observer = await createXmppClient({ params: { room: r.split('@')[0] } });

        clients.push(focus, observer);
        await observer.joinRoom(r);

        // No context.user.name — name-readonly with no name means nick is stripped.
        const alice = await connect(r, { features: { 'name-readonly': true } });

        clients.push(alice);
        await alice.joinRoom(r, undefined, { displayName: 'SomeName' });

        const presence = await waitForOtherPresence(observer, r, alice.nick);

        assert.ok(
            !presence.getChild('nick', NICK_NS),
            'nick element must be absent when name-readonly and token has no name'
        );
    });

    /**
     * Starts a room with an observer, then joins a name-readonly participant whose join
     * presence carries the given nick elements.
     *
     * @param {object[]} nicks           nick elements to add to the join presence
     * @param {object} [contextUser]     JWT context.user claims
     * @returns {Promise<object>} the participant, the presence of the participant that the observer
     * receives, and the room jid
     */
    async function joinReadonlyWithNicks(nicks, contextUser = { name: 'Alice' }) {
        const r = nextRoom();

        const focus = await joinWithFocus(r);
        const observer = await createXmppClient({ params: { room: r.split('@')[0] } });

        clients.push(focus, observer);
        await observer.joinRoom(r);

        const alice = await connect(r, {
            contextUser,
            features: { 'name-readonly': true }
        });

        clients.push(alice);
        await alice.joinRoom(r, undefined, { extensions: nicks });

        return {
            alice,
            presence: await waitForOtherPresence(observer, r, alice.nick),
            room: r
        };
    }

    it('keeps one nick with the token name when the presence has two nicks', async () => {
        const { presence } = await joinReadonlyWithNicks([
            xml('nick', { xmlns: NICK_NS }, 'Alice'),
            xml('nick', { xmlns: NICK_NS }, 'Second')
        ]);

        assertSingleNick(presence, 'Alice');
    });

    it('replaces a nick in another namespace with the token name', async () => {
        const { presence } = await joinReadonlyWithNicks([
            xml('nick', { xmlns: OTHER_NICK_NS }, 'Second')
        ]);

        assertSingleNick(presence, 'Alice');
    });

    it('removes a nick in another namespace when the token has no name', async () => {
        const { presence } = await joinReadonlyWithNicks([
            xml('nick', { xmlns: OTHER_NICK_NS }, 'Second')
        ], {});

        assert.strictEqual(nickElements(presence).length, 0, 'presence must have no <nick>');
    });

    it('adds the token name when the presence has no nick', async () => {
        const { presence } = await joinReadonlyWithNicks([]);

        assertSingleNick(presence, 'Alice');
    });

    it('adds no nick to a presence that is not sent to a room', async () => {
        const alice = await connect(nextRoom(), {
            contextUser: { name: 'Alice' },
            features: { 'name-readonly': true }
        });

        clients.push(alice);

        // The server sends the initial presence back to the client.
        await alice.sendRaw(xml('presence', {}, xml('nick', { xmlns: NICK_NS }, 'Second')));

        const presence = await alice.waitForPresence(s => s.attrs.from === alice.jid && !s.attrs.type);

        assert.strictEqual(nickElements(presence).length, 0, 'presence must have no <nick>');
    });

    it('a participant who joins later sees only the token name', async () => {
        const { alice, room } = await joinReadonlyWithNicks([
            xml('nick', { xmlns: NICK_NS }, 'Alice'),
            xml('nick', { xmlns: NICK_NS }, 'Second')
        ]);

        // focus, observer and alice are in the room already: raise the limit for one more occupant
        await setRoomMaxOccupants(room, 10);

        const later = await createXmppClient({ params: { room: room.split('@')[0] } });

        clients.push(later);
        await later.joinRoom(room);

        assertSingleNick(await waitForOtherPresence(later, room, alice.nick), 'Alice');
    });

    it('passes nick unchanged when name-readonly is not set', async () => {
        const r = nextRoom();

        const focus = await joinWithFocus(r);
        const observer = await createXmppClient({ params: { room: r.split('@')[0] } });

        clients.push(focus, observer);
        await observer.joinRoom(r);

        // No name-readonly feature — client's own nick must be preserved.
        const alice = await connect(r, { contextUser: { name: 'Alice' } });

        clients.push(alice);
        await alice.joinRoom(r, undefined, { displayName: 'ChosenName' });

        const presence = await waitForOtherPresence(observer, r, alice.nick);
        const nick = presence.getChild('nick', NICK_NS);

        assert.ok(nick, 'presence must contain a <nick> element');
        assert.strictEqual(nick.getText(), 'ChosenName',
            'nick must be the client-supplied name when name-readonly is not set');
    });
});

// ─── hideDisplayNameForGuests ─────────────────────────────────────────────────

describe('mod_muc_displayname — hideDisplayNameForGuests', () => {

    const clients = [];

    afterEach(async () => {
        await Promise.all(clients.map(c => c.disconnect()));
        clients.length = 0;
    });

    it('non-moderator recipient receives identity-stripped presence', async () => {
        const r = nextRoom();
        const roomName = r.split('@')[0];

        const focus = await joinWithFocus(r);

        await setRoomMaxOccupants(r, 10);

        // Non-moderator guest — must receive filtered presences.
        const guest = await createXmppClient({ params: { room: roomName } });

        // Moderator — must receive full presences.
        const mod = await connectModerator(r);

        clients.push(focus, guest, mod);
        await guest.joinRoom(r);
        await mod.joinRoom(r);

        await setHideDisplayNameForGuests(r, true);

        // Alice joins with a display name after the flag is set.
        const alice = await connect(r, { contextUser: { name: 'Alice' } });

        clients.push(alice);
        await alice.joinRoom(r, undefined, { displayName: 'Alice' });

        // Guest sees Alice's join presence — identity must be stripped.
        const guestPresence = await waitForOtherPresence(guest, r, alice.nick);

        assert.ok(
            !guestPresence.getChild('nick', NICK_NS),
            'non-moderator must not see <nick> when hideDisplayNameForGuests is true'
        );
    });

    it('non-moderator recipient receives no nick in another namespace', async () => {
        const r = nextRoom();
        const roomName = r.split('@')[0];

        const focus = await joinWithFocus(r);

        await setRoomMaxOccupants(r, 10);

        const guest = await createXmppClient({ params: { room: roomName } });

        clients.push(focus, guest);
        await guest.joinRoom(r);

        await setHideDisplayNameForGuests(r, true);

        const alice = await connect(r, { contextUser: { name: 'Alice' } });

        clients.push(alice);
        await alice.joinRoom(r, undefined, {
            extensions: [ xml('nick', { xmlns: OTHER_NICK_NS }, 'Alice') ]
        });

        const guestPresence = await waitForOtherPresence(guest, r, alice.nick);

        assert.strictEqual(nickElements(guestPresence).length, 0,
            'non-moderator must not see any <nick> when hideDisplayNameForGuests is true');
    });

    it('moderator recipient receives full presence with identity intact', async () => {
        const r = nextRoom();
        const roomName = r.split('@')[0];

        const focus = await joinWithFocus(r);

        await setRoomMaxOccupants(r, 10);

        const guest = await createXmppClient({ params: { room: roomName } });
        const mod = await connectModerator(r);

        clients.push(focus, guest, mod);
        await guest.joinRoom(r);
        await mod.joinRoom(r);

        await setHideDisplayNameForGuests(r, true);

        const alice = await connect(r, { contextUser: { name: 'Alice' } });

        clients.push(alice);
        await alice.joinRoom(r, undefined, { displayName: 'Alice' });

        // Drain guest's copy; moderator's copy is what we assert on.
        await waitForOtherPresence(guest, r, alice.nick);

        // Mod sees Alice's join presence — identity must be intact.
        const modPresence = await waitForOtherPresence(mod, r, alice.nick);
        const nick = modPresence.getChild('nick', NICK_NS);

        assert.ok(nick, 'moderator must see <nick> when hideDisplayNameForGuests is true');
        assert.strictEqual(nick.getText(), 'Alice');
    });

    it('non-moderator receives full presence when hideDisplayNameForGuests is false', async () => {
        const r = nextRoom();
        const roomName = r.split('@')[0];

        const focus = await joinWithFocus(r);
        const guest = await createXmppClient({ params: { room: roomName } });

        clients.push(focus, guest);
        await guest.joinRoom(r);

        // Flag is not set — guest must receive full presence.
        const alice = await connect(r, { contextUser: { name: 'Alice' } });

        clients.push(alice);
        await alice.joinRoom(r, undefined, { displayName: 'Alice' });

        const presence = await waitForOtherPresence(guest, r, alice.nick);
        const nick = presence.getChild('nick', NICK_NS);

        assert.ok(nick, 'guest must see <nick> when hideDisplayNameForGuests is false');
        assert.strictEqual(nick.getText(), 'Alice');
    });

    // The room is the one the presence comes from, the ?room= of the recipient's
    // connection does not matter.
    for (const [ label, params ] of [
        [ 'a ?room= of another room', { room: 'displayname-other-room' } ],
        [ 'no ?room=', undefined ]
    ]) {
        it(`non-moderator connected with ${label} receives identity-stripped presence`, async () => {
            const r = nextRoom();

            const focus = await joinWithFocus(r);

            await setRoomMaxOccupants(r, 10);

            const guest = await createXmppClient({ params });

            clients.push(focus, guest);
            await guest.joinRoom(r);

            await setHideDisplayNameForGuests(r, true);

            const alice = await connect(r, { contextUser: { name: 'Alice' } });

            clients.push(alice);
            await alice.joinRoom(r, undefined, { displayName: 'Alice' });

            const guestPresence = await waitForOtherPresence(guest, r, alice.nick);

            assert.ok(
                !guestPresence.getChild('nick', NICK_NS),
                'non-moderator must not see <nick> when hideDisplayNameForGuests is true'
            );
        });
    }

    it('non-moderator in a tenant room receives identity-stripped presence', async () => {
        // Clients use the tenant address, the room lives at the internal [tenant]name address.
        const name = `displayname-tenant-${++_counter}`;
        const r = `${name}@conference.subdomain.localhost`;
        const internal = `[subdomain]${name}@${CONFERENCE}`;

        const focus = await joinWithFocus(r);

        await setRoomMaxOccupants(internal, 10);

        const guest = await createXmppClient({ params: { room: name,
            prefix: 'subdomain' } });

        clients.push(focus, guest);
        await guest.joinRoom(r);

        await setHideDisplayNameForGuests(internal, true);

        const alice = await createXmppClient({ params: { room: name,
            prefix: 'subdomain' } });

        clients.push(alice);
        await alice.joinRoom(r, undefined, { displayName: 'Alice' });

        const guestPresence = await waitForOtherPresence(guest, r, alice.nick);

        assert.ok(
            !guestPresence.getChild('nick', NICK_NS),
            'non-moderator must not see <nick> when hideDisplayNameForGuests is true'
        );
    });
});

// ─── message display-name handling ───────────────────────────────────────────

describe('mod_muc_displayname — message display-name handling', () => {

    const clients = [];

    afterEach(async () => {
        await Promise.all(clients.map(c => c.disconnect()));
        clients.length = 0;
    });

    it('live broadcast strips <nick> and <display-name> from groupchat messages', async () => {
        const r = nextRoom();
        const roomName = r.split('@')[0];

        const focus = await joinWithFocus(r);

        // Alice is the sender; Bob observes live delivery.
        const alice = await connect(r, { contextUser: { name: 'Alice' } });
        const bob = await createXmppClient({ params: { room: roomName } });

        clients.push(focus, alice, bob);
        await alice.joinRoom(r, undefined, { displayName: 'Alice' });
        await bob.joinRoom(r);

        await alice.sendGroupchat(r, 'hello');

        // Bob receives the live broadcast; it must not contain nick or display-name.
        const msg = await bob.waitForMessage(
            s => s.attrs.type === 'groupchat' && s.getChildText('body') === 'hello'
        );

        assert.ok(!msg.getChild('nick', NICK_NS),
            'live message must not contain <nick>');
        assert.ok(!msg.getChild('display-name', DISPLAY_NAME_NS),
            'live message must not contain <display-name>');
    });

    it('live broadcast strips a client-supplied <nick> and <display-name> from a message with a body', async () => {
        const r = nextRoom();
        const roomName = r.split('@')[0];

        const focus = await joinWithFocus(r);

        const alice = await createXmppClient({ params: { room: roomName } });
        const bob = await createXmppClient({ params: { room: roomName } });

        clients.push(focus, alice, bob);

        // The body and the name in the presence make the room add the message to the history
        // with a display-name. In this case the muc-broadcast-message hook of the module does
        // not change the stanza that the room delivers.
        await alice.joinRoom(r, undefined, { displayName: 'Alice' });
        await bob.joinRoom(r);

        // Alice adds her own name elements to the message. mod_muc_meeting_id also removes the nick.
        await alice.sendGroupchat(r, 'hello-with-name', [
            xml('nick', { xmlns: NICK_NS }, 'OtherName'),
            xml('display-name', { xmlns: DISPLAY_NAME_NS,
                source: 'visitor' }, 'OtherName')
        ]);

        const msg = await bob.waitForMessage(
            s => s.attrs.type === 'groupchat' && s.getChildText('body') === 'hello-with-name'
        );

        assert.ok(!msg.getChild('nick', NICK_NS),
            'live message must not contain the client-supplied <nick>');
        assert.ok(!msg.getChild('display-name', DISPLAY_NAME_NS),
            'live message must not contain the client-supplied <display-name>');
    });

    it('a default-priority muc-occupant-groupchat handler sees no client-supplied <nick> or <display-name>',
        async () => {
            const r = nextRoom();
            const roomName = r.split('@')[0];

            const focus = await joinWithFocus(r);

            const alice = await createXmppClient({ params: { room: roomName } });

            clients.push(focus, alice);
            await alice.joinRoom(r, undefined, { displayName: 'Alice' });

            // The reflection arrives after all the muc-occupant-groupchat handlers ran.
            await alice.sendGroupchat(r, 'relay-with-name', [
                xml('nick', { xmlns: NICK_NS }, 'OtherName'),
                xml('display-name', { xmlns: DISPLAY_NAME_NS,
                    source: 'visitor' }, 'OtherName')
            ]);

            // mod_test_observer records the stanza at the default priority. The handlers that copy
            // the stanza before the room delivers it (the relay to the visitor nodes) run there.
            const seen = (await getGroupchats()).filter(g => g.room === r && g.body === 'relay-with-name');

            assert.deepStrictEqual(
                // eslint-disable-next-line camelcase
                seen.map(({ has_nick, has_display_name }) => [ has_nick, has_display_name ]),
                [ [ false, false ] ],
                'the handler must see the message once, with no <nick> and no <display-name>');
        });

    // 'visitor' is the only source that the module reads from a message (one with no occupant).
    // 'token' is the source that the server adds for the token user.
    for (const { label, connectSender, joinOptions, clientSource, expected } of [
        {
            label: 'a guest with a name',
            connectSender: r => createXmppClient({ params: { room: r.split('@')[0] } }),
            joinOptions: { displayName: 'Alice' },
            clientSource: 'visitor',
            expected: [ [ 'guest', 'Alice' ] ]
        },
        {
            label: 'a guest with no name',
            connectSender: r => createXmppClient({ params: { room: r.split('@')[0] } }),
            joinOptions: undefined,
            clientSource: 'visitor',
            expected: []
        },
        {
            label: 'a token user',
            connectSender: r => connect(r, { contextUser: { name: 'Alice',
                id: 'alice-id' } }),
            joinOptions: undefined,
            clientSource: 'token',
            expected: [ [ 'token', 'Alice' ] ]
        }
    ]) {
        it(`history message of ${label} carries only the <display-name> that the server adds`, async () => {
            const r = nextRoom();

            const focus = await joinWithFocus(r);
            const alice = await connectSender(r);

            clients.push(focus, alice);
            await alice.joinRoom(r, undefined, joinOptions);
            await alice.sendGroupchat(r, 'history-with-name', [
                xml('display-name', { xmlns: DISPLAY_NAME_NS,
                    source: clientSource }, 'OtherName')
            ]);

            // Bob joins after the message and receives it as history (with <delay>).
            const bob = await createXmppClient({ params: { room: r.split('@')[0] } });

            clients.push(bob);
            await bob.joinRoom(r);

            const historyMsg = await bob.waitForMessage(
                s => s.attrs.type === 'groupchat'
                    && s.getChildText('body') === 'history-with-name'
                    && s.getChild('delay') !== undefined
            );
            const displayNames = historyMsg.getChildren('display-name', DISPLAY_NAME_NS);

            assert.deepStrictEqual(
                displayNames.map(d => [ d.attrs.source, d.getText() ]),
                expected,
                'history message must contain only the <display-name> that the server adds');
        });
    }

    it('history message contains <display-name> injected from token name', async () => {
        const r = nextRoom();

        const focus = await joinWithFocus(r);

        // Alice has a token name; her message must be stored in history with display-name.
        const alice = await connect(r, { contextUser: { name: 'Alice',
            id: 'alice-id' } });

        clients.push(focus, alice);
        await alice.joinRoom(r);
        await alice.sendGroupchat(r, 'history-msg');

        // Bob joins after the message — he receives it as history (with <delay>).
        const bob = await createXmppClient({ params: { room: r.split('@')[0] } });

        clients.push(bob);
        await bob.joinRoom(r);

        const historyMsg = await bob.waitForMessage(
            s => s.attrs.type === 'groupchat'
                && s.getChildText('body') === 'history-msg'
                && s.getChild('delay') !== undefined
        );
        const displayName = historyMsg.getChild('display-name', DISPLAY_NAME_NS);

        assert.ok(displayName, 'history message must contain <display-name>');
        assert.strictEqual(displayName.getText(), 'Alice');
        assert.strictEqual(displayName.attrs.source, 'token');
    });

    it('history message contains <display-name> from nick for anonymous sender', async () => {
        const r = nextRoom();

        const focus = await joinWithFocus(r);

        // Anonymous sender — display name comes from their <nick> element, not token.
        const anon = await createXmppClient({ params: { room: r.split('@')[0] } });

        clients.push(focus, anon);
        await anon.joinRoom(r, undefined, { displayName: 'GuestUser' });
        await anon.sendGroupchat(r, 'anon-msg');

        const bob = await createXmppClient({ params: { room: r.split('@')[0] } });

        clients.push(bob);
        await bob.joinRoom(r);

        const historyMsg = await bob.waitForMessage(
            s => s.attrs.type === 'groupchat'
                && s.getChildText('body') === 'anon-msg'
                && s.getChild('delay') !== undefined
        );
        const displayName = historyMsg.getChild('display-name', DISPLAY_NAME_NS);

        assert.ok(displayName, 'history message must contain <display-name>');
        assert.strictEqual(displayName.getText(), 'GuestUser');
        assert.strictEqual(displayName.attrs.source, 'guest');
    });
});
