import assert from 'assert';

import { prosodyShell } from './helpers/prosody_shell.js';
import { createTestContext } from './helpers/test_context.js';
import { getRoomState } from './helpers/test_observer.js';

const CONFERENCE = 'conference.localhost';
const LOBBY = 'lobby.conference.localhost';

let _roomCounter = 0;
const room = () => `persistent-lobby-${++_roomCounter}@${CONFERENCE}`;

/**
 * Returns the lobby room JID of a main room.
 *
 * @param {string} roomJid - The main room JID.
 * @returns {string}
 */
const lobbyOf = roomJid => `${roomJid.split('@')[0]}@${LOBBY}`;

/**
 * Returns how many times muc-room-destroyed fired for a room, as counted by the
 * handler that the spec adds. mod_test_observer cannot count it: for a
 * persistent room Prosody's tombstone handler stops the event before it.
 *
 * @param {string} roomJid - The main room JID.
 * @returns {Promise<number>}
 */
async function destroyCount(roomJid) {
    const output = await prosodyShell(
        `>print("destroyed:" .. tostring(prosody.test_persistent_lobby_destroyed["${roomJid}"] or 0))`);

    return Number(output.match(/destroyed:(\d+)/)[1]);
}

describe('mod_persistent_lobby', () => {

    let ctx;

    before(() => prosodyShell('>prosody.test_persistent_lobby_destroyed = {};'
        + ' prosody.test_persistent_lobby_handler = function(event)'
        + ' local counts = prosody.test_persistent_lobby_destroyed;'
        + ' counts[event.room.jid] = (counts[event.room.jid] or 0) + 1 end;'
        + ` prosody.hosts["${CONFERENCE}"].events.add_handler("muc-room-destroyed",`
        + ' prosody.test_persistent_lobby_handler, 1000)'));

    after(() => prosodyShell(`>prosody.hosts["${CONFERENCE}"].events.remove_handler("muc-room-destroyed",`
        + ' prosody.test_persistent_lobby_handler)').catch(() => { /* best effort */ }));

    beforeEach(() => {
        ctx = createTestContext();
    });

    afterEach(() => ctx.cleanup());

    /**
     * Creates a room with focus in it, gives it a persistent lobby, and puts a
     * guest in the lobby.
     *
     * @returns {Promise<object>} the room JID, the focus client and the guest client.
     */
    async function roomWithGuestInPersistentLobby() {
        const r = room();
        const focus = await ctx.connectFocus(r);

        await prosodyShell('>prosody.events.fire_event("create-persistent-lobby-room", { room = '
            + `prosody.hosts["${CONFERENCE}"].modules.muc.get_room_from_jid("${r}") })`);

        const guest = await ctx.connect();
        const joined = await guest.joinRoom(lobbyOf(r), undefined, { displayName: 'Guest' });

        assert.notEqual(joined.attrs.type, 'error', 'the guest must get into the lobby');

        return { r,
            focus,
            guest };
    }

    it('destroys the main room once when it is destroyed with a guest in the lobby', async () => {
        const { r, focus } = await roomWithGuestInPersistentLobby();

        await focus.destroyRoom(r);

        assert.equal(await destroyCount(r), 1, 'muc-room-destroyed must fire once for the main room');
    });

    it('destroys the main room when the last guest leaves the lobby of an empty room', async () => {
        const { r, focus, guest } = await roomWithGuestInPersistentLobby();

        await focus.leaveRoom(r);

        assert.notEqual(await getRoomState(r), null, 'the main room must stay while a guest waits in the lobby');

        await guest.leaveRoom(lobbyOf(r));

        assert.equal(await getRoomState(r), null, 'the main room must be gone');
        assert.equal(await destroyCount(r), 1, 'muc-room-destroyed must fire once for the main room');
    });
});
