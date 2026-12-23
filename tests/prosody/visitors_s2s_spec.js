import { xml } from '@xmpp/client';
import assert from 'assert';
import path from 'path';
import { DockerComposeEnvironment, Wait } from 'testcontainers';
import { fileURLToPath } from 'url';

import { prosodyShell } from './helpers/prosody_shell.js';
import { createXmppClient } from './helpers/xmpp_client.js';

// A main prosody and a visitor node (v0), in their own containers and connected over s2s
// (docker/visitors/). The main room is on the main prosody. The visitor node sends it only
// messages and iqs, from its components, so the main room refuses any join that comes over s2s:
//   - s2s_whitelist on the main muc accepts s2s streams only from the visitor components,
//     not from the client domain of the visitor node;
//   - token_verification on the main muc refuses a join over s2s from any domain.
// Each check is tested on its own, with the other one unloaded. Before any of it, mod_fmuc on the
// visitor node drops a stanza that one of its clients addresses to the main prosody, so the
// checks of the main muc are tested with mod_fmuc unloaded.

const __dirname = fileURLToPath(new URL('.', import.meta.url));

const MAIN_MUC = 'conference.main.test';
const VISITOR_MUC = 'conference.v0.meet.jitsi';
const STANZAS_NS = 'urn:ietf:params:xml:ns:xmpp-stanzas';

// The children of a message that the client handles as an action of the room when the message is
// from the room jid. The main prosody sends the chat of visitors from the room jid. Each one is built
// with @xmpp/client for a client, and in Lua for a stanza that the visitor node sends.
const ROOM_ACTIONS = [
    {
        name: 'subject',
        xml: () => xml('subject', {}, 'New subject'),
        lua: ':tag("subject"):text("New subject"):up()'
    },
    {
        name: 'apply-to',
        xml: () => xml('apply-to', { xmlns: 'urn:xmpp:fasten:0',
            id: 'message-1' },
        xml('moderated', { xmlns: 'urn:xmpp:message-moderate:1' },
            xml('retract', { xmlns: 'urn:xmpp:message-retract:1' }))),
        lua: ':tag("apply-to", { xmlns = "urn:xmpp:fasten:0", id = "message-1" })'
            + ':tag("moderated", { xmlns = "urn:xmpp:message-moderate:1" })'
            + ':tag("retract", { xmlns = "urn:xmpp:message-retract:1" }):up():up():up()'
    },
    {
        name: 'json-message',
        xml: () => xml('json-message', { xmlns: 'http://jitsi.org/jitmeet' },
            JSON.stringify({ type: 'system_chat_message',
                message: 'Text' })),
        lua: ':tag("json-message", { xmlns = "http://jitsi.org/jitmeet" })'
            + ':text([[{"type":"system_chat_message","message":"Text"}]]):up()'
    }
];

const MUC_USER_NS = 'http://jabber.org/protocol/muc#user';

// An x of the muc#user namespace is a room action too: a mediated invite, or the status that
// the room configuration changed. The muc of the visitor node removes it from the messages of
// a visitor, so only the main prosody is tested with it as sent by the visitor node.
const MUC_USER_ACTIONS = [
    {
        name: 'invite',
        xml: () => xml('x', { xmlns: MUC_USER_NS }, xml('invite', { from: 'someone@main.test' })),
        lua: `:tag("x", { xmlns = "${MUC_USER_NS}" }):tag("invite", { from = "someone@main.test" }):up():up()`
    },
    {
        name: 'status 104',
        xml: () => xml('x', { xmlns: MUC_USER_NS }, xml('status', { code: '104' })),
        lua: `:tag("x", { xmlns = "${MUC_USER_NS}" }):tag("status", { code = "104" }):up():up()`
    }
];

/**
 * Whether the message carries one of ROOM_ACTIONS or MUC_USER_ACTIONS. The room sends its
 * empty subject to a participant that joins, which is not one of them.
 *
 * @param {object} stanza - The message.
 * @returns {boolean}
 */
function hasRoomAction(stanza) {
    return stanza.getChildText('subject') === 'New subject'
        || Boolean(stanza.getChild('apply-to'))
        || Boolean(stanza.getChild('json-message'))
        || hasMucUserContent(stanza);
}

/**
 * Whether the message has an x of the muc#user namespace with content. The muc adds an
 * empty one to each private message.
 *
 * @param {object} stanza - The message.
 * @returns {boolean}
 */
function hasMucUserContent(stanza) {
    return stanza.getChildren('x', MUC_USER_NS).some(x => x.getChildElements().length > 0);
}

let _roomCounter = 0;

describe('visitor node s2s to the main prosody', () => {
    let environment;
    let main;
    let visitor;
    let clients = [];

    /**
     * Connects to the main prosody (anonymous on main.test, or with the given credentials).
     *
     * @param {object} [opts] - Options forwarded to createXmppClient.
     * @returns {Promise<object>} The client.
     */
    async function connectMain(opts = {}) {
        const c = await createXmppClient({
            host: main.getHost(),
            port: main.getMappedPort(5280),
            domain: 'main.test',
            ...opts
        });

        clients.push(c);

        return c;
    }

    /**
     * Connects an anonymous client to the visitor node.
     *
     * @returns {Promise<object>} The client.
     */
    async function connectVisitor() {
        const c = await createXmppClient({
            host: visitor.getHost(),
            port: visitor.getMappedPort(5280),
            domain: 'v0.meet.jitsi'
        });

        clients.push(c);

        return c;
    }

    /**
     * Creates a room on the main muc with the focus, and joins it with a participant of the main prosody.
     *
     * @returns {Promise<{room: string, participant: object}>}
     */
    async function createMainRoom() {
        const room = `visitors-s2s-${++_roomCounter}@${MAIN_MUC}`;
        const focus = await connectMain({
            domain: 'auth.main.test',
            username: 'focus',
            password: 'focussecret'
        });

        await focus.joinRoom(room, 'focus');

        const participant = await connectMain();
        const presence = await participant.joinRoom(room);

        assert.notEqual(presence.attrs.type, 'error', `the participant could not join: ${presence}`);

        return { room,
            participant };
    }

    /**
     * Sends a join to the main room from a client of the visitor node.
     *
     * @param {string} room - The main room.
     * @returns {Promise<{nick: string, presence: object}>} The nick and the presence the client got back.
     */
    async function joinFromVisitorNode(room) {
        const c = await connectVisitor();
        const presence = await c.joinRoom(room, c.nick, { timeout: 10000 });

        return { nick: c.nick,
            presence };
    }

    /**
     * Resolves when the participant gets a presence from the nick within the timeout,
     * rejects otherwise.
     *
     * @param {object} participant - The participant in the main room.
     * @param {string} room - The main room.
     * @param {string} nick - The nick.
     * @param {number} [timeout] - Milliseconds to wait.
     * @returns {Promise<object>}
     */
    function presenceSeenBy(participant, room, nick, timeout = 3000) {
        return participant.waitForPresenceFrom(`${room}/${nick}`, { timeout });
    }

    /**
     * Runs Lua in the given prosody and returns what it returned.
     *
     * @param {object} container - The prosody container.
     * @param {string} lua - The Lua code, with a return statement.
     * @returns {Promise<string>}
     */
    async function runLua(container, lua) {
        const output = await prosodyShell(`>${lua}`, container);
        const result = output.match(/Result: (.*)/);

        return result ? result[1].trim() : '';
    }

    /**
     * Unloads a module from a host. Fails if it is not loaded, so that the after hook that loads it
     * again does not load a module that the config does not have.
     *
     * @param {object} container - The prosody container.
     * @param {string} host - The host.
     * @param {string} name - The module.
     * @returns {Promise<void>}
     */
    async function unloadModule(container, host, name) {
        assert.equal(await runLua(container, `return prosody.hosts["${host}"].modules["${name}"] ~= nil`), 'true',
            `${name} is not loaded on ${host}`);
        await prosodyShell(`module:unload("${name}", "${host}")`, container);
    }

    /**
     * Unloads a module of the main muc, see unloadModule.
     *
     * @param {string} name - The module.
     * @returns {Promise<void>}
     */
    function unloadFromMainMuc(name) {
        return unloadModule(main, MAIN_MUC, name);
    }

    /**
     * Returns the s2s session of the visitor muc component towards the main muc, or 'none'.
     *
     * @returns {Promise<string>}
     */
    function visitorMucStream() {
        return runLua(visitor, `local s = prosody.hosts["${VISITOR_MUC}"].s2sout["${MAIN_MUC}"];`
            + ' return s and s.type or "none"');
    }

    /**
     * Waits until check() resolves to true.
     *
     * @param {Function} check - Returns a promise of a boolean.
     * @param {string} what - What is waited for, for the error.
     * @returns {Promise<void>}
     */
    async function waitUntil(check, what) {
        const deadline = Date.now() + 10000;

        while (!await check()) {
            if (Date.now() > deadline) {
                throw new Error(`Timeout waiting for ${what}`);
            }
            await new Promise(resolve => setTimeout(resolve, 200));
        }
    }

    /**
     * Creates the room on the visitor node and connects the visitor node to the main room, the way
     * the visitors component does when jicofo sends visitors to the node. Waits until the participant
     * of the main room is in the room of the visitor node.
     *
     * @param {string} room - The main room.
     * @returns {Promise<string>} The room on the visitor node.
     */
    async function connectVisitorNode(room) {
        const visitorRoom = `${room.split('@')[0]}@${VISITOR_MUC}`;
        const visitorMuc = `prosody.hosts["${VISITOR_MUC}"].modules.muc`;

        assert.equal(await runLua(visitor, `return ${visitorMuc}.create_room("${visitorRoom}") ~= nil`), 'true',
            'the room must be created on the visitor node');
        await runLua(main, `local room = prosody.hosts["${MAIN_MUC}"].modules.muc.get_room_from_jid("${room}");`
            + ' prosody.hosts["main.test"].events.fire_event("jitsi-connect-vnode", { room = room; vnode = "v0" });'
            + ' return "connected"');
        await waitUntil(async () => await runLua(visitor,
            `local n = 0; for _ in ${visitorMuc}.get_room_from_jid("${visitorRoom}"):each_occupant() do`
            + ' n = n + 1 end; return n') === '1', 'the participant in the room of the visitor node');

        return visitorRoom;
    }

    /**
     * Sends a message to the main room from the visitor muc component, as the visitor node relays
     * the chat of a visitor.
     *
     * @param {string} from - The occupant JID of the visitor in the room of the visitor node.
     * @param {string} to - The main room, or an occupant JID in it for a private message.
     * @param {string} type - The message type.
     * @param {string} children - Lua that adds the children to the stanza, e.g. ':tag("body"):text("hi"):up()'.
     * @returns {Promise<string>}
     */
    function relayFromVisitorNode(from, to, type, children) {
        return runLua(visitor, 'local st = require "util.stanza";'
            + ` prosody.core_route_stanza(prosody.hosts["${VISITOR_MUC}"],`
            + ` st.message({ from = "${from}", to = "${to}", type = "${type}" })${children}); return "sent"`);
    }

    /**
     * Sends a join to the room from a JID of the visitor muc component. The visitor muc
     * component itself never sends such a join, this stands for a bug there.
     *
     * @param {string} room - The main room.
     * @param {string} nick - The nick.
     * @returns {Promise<string>}
     */
    function joinFromVisitorMuc(room, nick) {
        return runLua(visitor, 'local st = require "util.stanza";'
            + ` prosody.core_route_stanza(prosody.hosts["${VISITOR_MUC}"], st.presence({`
            + ` from = "someone@${VISITOR_MUC}/r", to = "${room}/${nick}" })`
            + ':tag("x", { xmlns = "http://jabber.org/protocol/muc" })); return "sent"');
    }

    // Same image as setup.js, which builds it first, so the build here is cached.
    before(async () => {
        environment = await new DockerComposeEnvironment(
            path.join(__dirname, 'docker', 'visitors'),
            'docker-compose.yml'
        )
            .withBuild()
            .withWaitStrategy('main-1', Wait.forListeningPorts())
            .withWaitStrategy('visitor-1', Wait.forListeningPorts())
            .up();

        main = environment.getContainer('main-1');
        visitor = environment.getContainer('visitor-1');
    });

    after(async () => {
        if (environment) {
            await environment.down({ removeVolumes: true });
        }
    });

    // s2s_whitelist checks a stream only when it opens, so a stream opened while a test had it unloaded
    // would still be used after it is loaded again. Every test starts with no s2s streams.
    beforeEach(async () => {
        const closeAll = 'for session in pairs(prosody.incoming_s2s) do session:close() end;'
            + ' for _, host in pairs(prosody.hosts) do'
            + ' for _, session in pairs(host.s2sout or {}) do session:close() end end; return "closed"';

        await runLua(main, closeAll);
        await runLua(visitor, closeAll);
    });

    afterEach(async () => {
        await Promise.all(clients.map(c => c.disconnect()));
        clients = [];
    });

    it('mod_fmuc drops the join of a client of the visitor node', async () => {
        const { room, participant } = await createMainRoom();
        const { nick, presence } = await joinFromVisitorNode(room);

        assert.equal(presence.attrs.type, 'error', `expected an error, got ${presence}`);
        const error = presence.getChild('error');

        assert.ok(error?.getChild('not-allowed', STANZAS_NS), `expected not-allowed: ${presence}`);
        assert.equal(error.getChildText('text', STANZAS_NS), 'Not allowed from a visitor node');
        await assert.rejects(presenceSeenBy(participant, room, nick), 'the participant saw the join');
    });

    it('closes the s2s stream when a stanza is from a host the stream is not authed for', async () => {
        const { room, participant } = await createMainRoom();

        // A message from the visitor muc component opens its stream to the main muc.
        await runLua(visitor, 'local st = require "util.stanza";'
            + ` prosody.core_route_stanza(prosody.hosts["${VISITOR_MUC}"],`
            + ` st.message({ from = "${VISITOR_MUC}", to = "${MAIN_MUC}" })); return "sent"`);
        await waitUntil(async () => await visitorMucStream() === 's2sout', 'the stream of the visitor muc');

        // The same stream, with a join from the client domain of the visitor node.
        await runLua(visitor, 'local st = require "util.stanza";'
            + ` local s = prosody.hosts["${VISITOR_MUC}"].s2sout["${MAIN_MUC}"];`
            + ` s.sends2s(st.presence({ from = "someone@v0.meet.jitsi/r", to = "${room}/other-host" })`
            + ':tag("x", { xmlns = "http://jabber.org/protocol/muc" })); return "sent"');

        await waitUntil(async () => await visitorMucStream() === 'none', 'the stream to be closed');
        await assert.rejects(presenceSeenBy(participant, room, 'other-host'), 'the participant saw the join');
    });

    it('refuses a join from a JID of the visitor muc component', async () => {
        const { room, participant } = await createMainRoom();

        await joinFromVisitorMuc(room, 'component');

        await assert.rejects(presenceSeenBy(participant, room, 'component'), 'the participant saw the join');
    });

    it('mod_fmuc refuses a mediated invite to a room of the visitor node', async () => {
        const room = `visitors-invite-${++_roomCounter}@${VISITOR_MUC}`;

        assert.equal(await runLua(visitor,
            `return prosody.hosts["${VISITOR_MUC}"].modules.muc.create_room("${room}") ~= nil`), 'true',
            'the room must be created');

        const sender = await connectVisitor();
        const invitee = await connectVisitor();

        // Prosody's own muc-pre-invite handler runs before the one of mod_fmuc. It refuses an invite from
        // a user who is not in the room (not-acceptable) and from a visitor (forbidden), and mod_fmuc
        // gives a client of the visitor node the visitor role. The sender joins and is made a moderator,
        // as a moderator of the main room is on the visitor node, so that only mod_fmuc refuses the invite.
        const presence = await sender.joinRoom(room);

        assert.notEqual(presence.attrs.type, 'error', 'the sender must join the room');
        assert.equal(await runLua(visitor,
            `return prosody.hosts["${VISITOR_MUC}"].modules.muc.get_room_from_jid("${room}")`
            + `:set_role(true, "${presence.attrs.from}", "moderator") == true`), 'true',
            'the sender must be made a moderator');

        await sender.sendRaw(xml('message', { to: room },
            xml('x', { xmlns: 'http://jabber.org/protocol/muc#user' }, xml('invite', { to: invitee.jid }))));

        const error = await sender.waitForMessage(s => s.attrs.type === 'error' && s.attrs.from === room);

        assert.ok(error.getChild('error')?.getChild('forbidden'), 'error condition must be forbidden');

        const delivered = await invitee.waitForMessage(
            s => Boolean(s.getChild('x', 'http://jabber.org/protocol/muc#user')?.getChild('invite')), 500)
            .then(() => true, () => false);

        assert.strictEqual(delivered, false, 'invite must not be delivered');
    });

    it('the visitor muc refuses an invalid occupant resource', async () => {
        const room = `visitors-resource-${++_roomCounter}@${VISITOR_MUC}`;

        assert.equal(await runLua(visitor,
            `return prosody.hosts["${VISITOR_MUC}"].modules.muc.create_room("${room}") ~= nil`), 'true',
            'the room must be created');

        const c = await connectVisitor();
        const nicks = {
            'invalid-nick': 'Invalid resource',
            'a"b': 'Invalid resource',
            'transcriber': 'Reserved resource'
        };

        for (const [ nick, text ] of Object.entries(nicks)) {
            const rejected = await c.joinRoom(room, nick);

            assert.equal(rejected.attrs.type, 'error', `resource ${nick} must be rejected`);

            const error = rejected.getChild('error');

            assert.ok(error?.getChild('not-allowed'), `error stanza for ${nick} must contain <not-allowed/>`);
            assert.equal(error.getChildText('text'), text, `the resource check must refuse ${nick}`);
        }

        const presence = await c.joinRoom(room);

        assert.notEqual(presence.attrs.type, 'error', 'a valid resource must be allowed');
    });

    it('the visitor node refuses a message to the JID of another client', async () => {
        const sender = await connectVisitor();
        const target = await connectVisitor();

        for (const to of [ target.jid, target.jid.split('/')[0] ]) {
            const id = await sender.sendDirectChat(to, 'direct');
            const reply = await sender.waitForMessage(s => s.attrs.id === id, 3000);

            assert.equal(reply.attrs.type, 'error', `the message to ${to} must be refused`);
            assert.ok(reply.getChild('error')?.getChild('not-allowed', STANZAS_NS),
                `expected not-allowed for ${to}: ${reply}`);

            const delivered = await target.waitForMessage(s => s.attrs.id === id, 500)
                .then(() => true, () => false);

            assert.strictEqual(delivered, false, `the message to ${to} must not be delivered`);
        }
    });

    describe('the chat of a visitor', () => {
        /**
         * Creates a main room, connects the visitor node to it and joins a visitor to the room on the
         * visitor node.
         *
         * @returns {Promise<{room: string, participant: object, visitorRoom: string, v: object}>}
         */
        async function joinVisitor() {
            const { room, participant } = await createMainRoom();
            const visitorRoom = await connectVisitorNode(room);
            const v = await connectVisitor();
            const presence = await v.joinRoom(visitorRoom);

            assert.notEqual(presence.attrs.type, 'error', `the visitor could not join: ${presence}`);

            return { room,
                participant,
                visitorRoom,
                v };
        }

        /**
         * Asserts that the reply is the error of the visitor node for a room action of a visitor.
         *
         * @param {object} reply - The reply.
         * @param {string} what - What was sent, for the assertion messages.
         * @returns {void}
         */
        function assertRefused(reply, what) {
            assert.equal(reply.attrs.type, 'error', `${what} must be refused: ${reply}`);
            const error = reply.getChild('error');

            assert.ok(error?.getChild('forbidden', STANZAS_NS), `expected forbidden for ${what}: ${reply}`);
            assert.equal(error.getChildText('text', STANZAS_NS), 'Not allowed for visitors');
        }

        /**
         * Resolves with whether the participant got a message with one of ROOM_ACTIONS.
         *
         * @param {object} participant - The participant in the main room.
         * @returns {Promise<boolean>}
         */
        function gotRoomAction(participant) {
            return participant.waitForMessage(hasRoomAction, 500).then(() => true, () => false);
        }

        it('reaches the participant of the main room from the main room jid', async () => {
            const { room, participant, visitorRoom, v } = await joinVisitor();
            const reflection = await v.sendGroupchat(visitorRoom, 'group text');

            assert.notEqual(reflection.attrs.type, 'error', `the visitor could not send: ${reflection}`);

            const groupchat = await participant.waitForMessage(
                s => s.attrs.type === 'groupchat' && s.getChildText('body') === 'group text');

            assert.equal(groupchat.attrs.from, room);

            await v.sendPrivateChat(visitorRoom, participant.nick, 'private text');

            const pm = await participant.waitForMessage(
                s => s.attrs.type === 'chat' && s.getChildText('body') === 'private text');

            assert.equal(pm.attrs.from, room);
        });

        it('the visitor node refuses a room action of a visitor', async () => {
            const { participant, visitorRoom, v } = await joinVisitor();

            for (const action of ROOM_ACTIONS) {
                assertRefused(await v.sendGroupchat(visitorRoom, undefined, [ action.xml() ]),
                    `${action.name} in a group message`);

                const id = `pm-${action.name}`;

                await v.sendRaw(xml('message', { to: `${visitorRoom}/${participant.nick}`,
                    type: 'chat',
                    id }, action.xml()));
                assertRefused(await v.waitForMessage(s => s.attrs.id === id), `${action.name} in a private message`);
            }

            // The muc of the visitor node removes an x of the muc#user namespace, and relays the rest.
            for (const action of MUC_USER_ACTIONS) {
                const text = `with ${action.name}`;

                await v.sendGroupchat(visitorRoom, text, [ action.xml() ]);
                await v.sendRaw(xml('message', { to: `${visitorRoom}/${participant.nick}`,
                    type: 'chat' }, xml('body', {}, text), action.xml()));

                for (const type of [ 'groupchat', 'chat' ]) {
                    const message = await participant.waitForMessage(
                        s => s.attrs.type === type && s.getChildText('body') === text);

                    assert.ok(!hasMucUserContent(message), `${action.name} in a ${type} message: ${message}`);
                }
            }

            // Sent after the others: when it arrives, none of the others is on its way.
            await v.sendGroupchat(visitorRoom, 'last');
            await participant.waitForMessage(s => s.getChildText('body') === 'last');
            assert.strictEqual(await gotRoomAction(participant), false, 'the participant got a room action');
        });

        // The visitor node in the setup refuses these (see above), this stands for one that relays them.
        it('the main room drops a room action that the visitor node relays', async () => {
            const { room, participant } = await createMainRoom();
            const visitorRoom = await connectVisitorNode(room);
            const from = `${visitorRoom}/visitor1`;
            const to = `${room}/${participant.nick}`;

            for (const action of [ ...ROOM_ACTIONS, ...MUC_USER_ACTIONS ]) {
                await relayFromVisitorNode(from, room, 'groupchat', action.lua);
                await relayFromVisitorNode(from, to, 'chat', action.lua);
            }

            // An x of another namespace is not a room action.
            await relayFromVisitorNode(from, to, 'chat',
                ':tag("body"):text("with oob"):up():tag("x", { xmlns = "jabber:x:oob" }):up()');

            const oob = await participant.waitForMessage(s => s.getChildText('body') === 'with oob');

            assert.ok(oob.getChild('x', 'jabber:x:oob'), `the x must be relayed: ${oob}`);

            // The muc of the visitor node adds an empty x of the muc#user namespace to each private message.
            await relayFromVisitorNode(from, to, 'chat',
                `:tag("body"):text("with empty x"):up():tag("x", { xmlns = "${MUC_USER_NS}" }):up()`);
            await participant.waitForMessage(s => s.getChildText('body') === 'with empty x');

            // Sent after the others, on the same stream: when they arrive, none of the others is on its way.
            await relayFromVisitorNode(from, room, 'groupchat', ':tag("body"):text("last"):up()');
            await relayFromVisitorNode(from, to, 'chat', ':tag("body"):text("last private"):up()');

            const groupchat = await participant.waitForMessage(s => s.getChildText('body') === 'last');

            assert.equal(groupchat.attrs.from, room);
            await participant.waitForMessage(s => s.getChildText('body') === 'last private');
            assert.strictEqual(await gotRoomAction(participant), false, 'the participant got a room action');
        });
    });

    describe('with mod_fmuc not loaded on the visitor node', () => {
        before(() => unloadModule(visitor, VISITOR_MUC, 'fmuc'));

        after(() => prosodyShell(`module:load("fmuc", "${VISITOR_MUC}")`, visitor));

        it('the main muc refuses the join of a client of the visitor node', async () => {
            const { room, participant } = await createMainRoom();
            const { nick, presence } = await joinFromVisitorNode(room);

            assert.equal(presence.attrs.type, 'error', `expected an error, got ${presence}`);
            assert.notEqual(presence.getChild('error')?.getChildText('text', STANZAS_NS),
                'Not allowed from a visitor node', 'mod_fmuc is still loaded');
            await assert.rejects(presenceSeenBy(participant, room, nick), 'the participant saw the join');
        });

        describe('with s2s_whitelist not loaded on the main muc', () => {
            before(() => unloadFromMainMuc('s2s_whitelist'));

            after(() => prosodyShell(`module:load("s2s_whitelist", "${MAIN_MUC}")`, main));

            it('token_verification refuses the join of a client of the visitor node', async () => {
                const { room, participant } = await createMainRoom();
                const { nick, presence } = await joinFromVisitorNode(room);

                assert.equal(presence.attrs.type, 'error', `expected an error, got ${presence}`);
                const error = presence.getChild('error');

                assert.ok(error?.getChild('not-allowed', STANZAS_NS), `expected not-allowed: ${presence}`);
                assert.equal(error.getChildText('text', STANZAS_NS), 'Joining over s2s is not allowed');
                await assert.rejects(presenceSeenBy(participant, room, nick), 'the participant saw the join');
            });

            describe('and token_verification not loaded', () => {
                before(() => unloadFromMainMuc('token_verification'));

                after(() => prosodyShell(`module:load("token_verification", "${MAIN_MUC}")`, main));

                // Shows that the tests above are refused by these two checks and by nothing else in the setup.
                it('lets a client of the visitor node join the main room', async () => {
                    const { room, participant } = await createMainRoom();
                    const { nick, presence } = await joinFromVisitorNode(room);

                    assert.notEqual(presence.attrs.type, 'error', `expected a join, got ${presence}`);
                    await presenceSeenBy(participant, room, nick);
                });
            });
        });

        describe('with token_verification not loaded on the main muc', () => {
            before(() => unloadFromMainMuc('token_verification'));

            after(() => prosodyShell(`module:load("token_verification", "${MAIN_MUC}")`, main));

            it('s2s_whitelist refuses the join of a client of the visitor node', async () => {
                const { room, participant } = await createMainRoom();
                const { nick, presence } = await joinFromVisitorNode(room);

                assert.equal(presence.attrs.type, 'error', `expected an error, got ${presence}`);
                await assert.rejects(presenceSeenBy(participant, room, nick), 'the participant saw the join');
            });

            // s2s_whitelist accepts the stream of the visitor muc component, so it is token_verification
            // that refuses this join (see 'refuses a join from a JID of the visitor muc component').
            it('lets a JID of the visitor muc component join the main room', async () => {
                const { room, participant } = await createMainRoom();

                await joinFromVisitorMuc(room, 'component');

                await presenceSeenBy(participant, room, 'component');
            });
        });
    });
});
