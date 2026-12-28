import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LOBBY_CHAT_MESSAGE } from '../chat/constants';

import { REMOVE_LOBBY_CHAT_WITH_MODERATOR, SET_LOBBY_PARTICIPANT_CHAT_STATE } from './actionTypes';
import { setLobbyMessageListener, toggleLobbyMode } from './actions.any';
import { LOBBY_CHAT_INITIALIZED, MODERATOR_IN_CHAT_WITH_LEFT } from './constants';

const mocks = vi.hoisted(() => {
    return {
        conference: {
            addLobbyMessageListener: vi.fn(),
            addLobbyMessageRetractionListener: vi.fn(),
            disableLobby: vi.fn(),
            enableLobby: vi.fn(),
            getRole: () => 'moderator',
            myLobbyUserId: () => 'moderator-1'
        },
        handleLobbyMessageReceived: vi.fn((...args: any[]) => ({ args, type: 'LOBBY_MESSAGE_RECEIVED' })),
        isInBreakoutRoom: vi.fn(),
        onLobbyChatInitialized: vi.fn((payload: any) => ({ payload, type: 'ON_LOBBY_CHAT_INITIALIZED' })),
        visitorsCount: vi.fn()
    };
});

// Keep the import graph away from i18n and the app, which need a browser.
vi.mock('../base/conference/actions', () => ({}));
vi.mock('../base/conference/functions', () => ({ getCurrentConference: () => mocks.conference }));
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../breakout-rooms/functions', () => ({ isInBreakoutRoom: mocks.isInBreakoutRoom }));
vi.mock('../chat/actions.any', () => ({ onLobbyChatInitialized: mocks.onLobbyChatInitialized }));
vi.mock('../chat/middleware', () => ({ handleLobbyMessageReceived: mocks.handleLobbyMessageReceived }));
vi.mock('../notifications/actions', () => ({}));
vi.mock('../prejoin/actions', () => ({}));
vi.mock('../visitors/functions', () => ({ getVisitorsCount: mocks.visitorsCount }));
vi.mock('./logger', () => ({ default: { info: vi.fn(), warn: vi.fn() } }));

const toggle = (enabled?: boolean, lobbyEnabled = false) =>
    toggleLobbyMode(enabled)(vi.fn(), () => ({ 'features/lobby': { lobbyEnabled } }) as any);

describe('toggleLobbyMode', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.isInBreakoutRoom.mockReturnValue(false);
        mocks.visitorsCount.mockReturnValue(0);
    });

    it('enables the lobby in the main room', async () => {
        await toggle(true);

        expect(mocks.conference.enableLobby).toHaveBeenCalledTimes(1);
    });

    it('does not enable the lobby in a breakout room', async () => {
        mocks.isInBreakoutRoom.mockReturnValue(true);

        await toggle(true);
        await toggle();

        expect(mocks.conference.enableLobby).not.toHaveBeenCalled();
        expect(mocks.conference.disableLobby).not.toHaveBeenCalled();
    });

    it('disables the lobby in a breakout room', async () => {
        mocks.isInBreakoutRoom.mockReturnValue(true);

        await toggle(false);

        expect(mocks.conference.disableLobby).toHaveBeenCalledTimes(1);
        expect(mocks.conference.enableLobby).not.toHaveBeenCalled();
    });

    it('does not enable the lobby when there are visitors', async () => {
        mocks.visitorsCount.mockReturnValue(1);

        await toggle(true);

        expect(mocks.conference.enableLobby).not.toHaveBeenCalled();
    });

    it('disables the lobby', async () => {
        await toggle(false);
        await toggle(undefined, true);

        expect(mocks.conference.disableLobby).toHaveBeenCalledTimes(2);
        expect(mocks.conference.enableLobby).not.toHaveBeenCalled();
    });
});

describe('setLobbyMessageListener', () => {
    const GUEST = 'guest-1';
    const MODERATOR = 'moderator-1';
    const OTHER_MODERATOR = 'moderator-2';

    /**
     * Sets the listener and passes a message to it.
     *
     * @param {Object} message - The lobby message.
     * @param {string} from - The lobby id of the sender.
     * @param {Array<Object>} knockingParticipants - The participants that wait in the lobby.
     * @returns {Array<Object>} The plain actions dispatched for the message.
     */
    function receive(message: any, from: string, knockingParticipants = [ { id: GUEST } ]) {
        const actions: any[] = [];
        const state = {
            'features/base/conference': { conference: mocks.conference },
            'features/base/config': {},
            'features/chat': {},
            'features/lobby': { knocking: false,
                knockingParticipants }
        } as any;
        const dispatch: any = (action: any) =>
            typeof action === 'function' ? action(dispatch, () => state) : actions.push(action);

        dispatch(setLobbyMessageListener());
        mocks.conference.addLobbyMessageListener.mock.calls[0][0](message, from);

        return actions;
    }

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('handles a chat message from a waiting participant', () => {
        const actions = receive({ message: 'hi', messageId: 'id-1', type: LOBBY_CHAT_MESSAGE }, GUEST);

        expect(actions).toEqual([ { args: [ 'hi', GUEST, 'id-1' ], type: 'LOBBY_MESSAGE_RECEIVED' } ]);
    });

    it('ignores a chat start from a waiting participant, whatever ids it has', () => {
        const attendee = { id: GUEST };
        const moderator = { id: MODERATOR };

        expect(receive({ attendee, moderator, type: LOBBY_CHAT_INITIALIZED }, GUEST)).toEqual([]);
        vi.clearAllMocks();
        expect(receive({ attendee: moderator, moderator: attendee, type: LOBBY_CHAT_INITIALIZED }, GUEST)).toEqual([]);
        expect(mocks.onLobbyChatInitialized).not.toHaveBeenCalled();
    });

    it('ignores a chat end from a waiting participant', () => {
        expect(receive({ moderatorId: MODERATOR, type: MODERATOR_IN_CHAT_WITH_LEFT }, GUEST)).toEqual([]);
    });

    it('handles a chat start and a chat end from another moderator', () => {
        const start = {
            attendee: { id: 'guest-2' },
            moderator: { id: OTHER_MODERATOR },
            type: LOBBY_CHAT_INITIALIZED
        };

        expect(receive(start, OTHER_MODERATOR)).toEqual([
            { moderator: start.moderator, participant: start.attendee, type: SET_LOBBY_PARTICIPANT_CHAT_STATE },
            { payload: start, type: 'ON_LOBBY_CHAT_INITIALIZED' }
        ]);
        vi.clearAllMocks();
        expect(receive({ moderatorId: OTHER_MODERATOR, type: MODERATOR_IN_CHAT_WITH_LEFT }, OTHER_MODERATOR))
            .toEqual([ { moderatorId: OTHER_MODERATOR, type: REMOVE_LOBBY_CHAT_WITH_MODERATOR } ]);
    });

    it('handles a chat start from a moderator on the side of the waiting participant', () => {
        const start = {
            attendee: { id: GUEST },
            moderator: { id: MODERATOR },
            type: LOBBY_CHAT_INITIALIZED
        };

        // A waiting participant does not know about the others that wait.
        receive(start, MODERATOR, []);
        expect(mocks.onLobbyChatInitialized).toHaveBeenCalledWith(start);
    });
});
