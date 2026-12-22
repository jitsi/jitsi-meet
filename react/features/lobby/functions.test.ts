import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import {
    getIsLobbyVisible,
    getKnockingParticipants,
    getKnockingParticipantsById,
    getLobbyConfig,
    getLobbyEnabled,
    isEnablingLobbyAllowed,
    showLobbyChatButton
} from './functions';
import { IKnockingParticipant } from './types';

const mocks = vi.hoisted(() => ({
    getCurrentConference: vi.fn(),
    getVisitorsCount: vi.fn()
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: mocks.getCurrentConference
}));
vi.mock('../visitors/functions', () => ({
    getVisitorsCount: mocks.getVisitorsCount
}));

interface IStateOverrides {
    enableChat?: boolean;
    isLobbyChatActive?: boolean;
    knockingParticipants?: IKnockingParticipant[];
    lobbyEnabled?: boolean;
    lobbyMessageRecipient?: { id: string; };
    lobbyVisible?: boolean;
    omitLobbyConfig?: boolean;
}

/**
 * Builds a minimal Redux state for testing lobby functions.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    return {
        'features/base/config': overrides.omitLobbyConfig
            ? {}
            : {
                lobby: {
                    enableChat: overrides.enableChat
                }
            },
        'features/chat': {
            isLobbyChatActive: overrides.isLobbyChatActive ?? false,
            lobbyMessageRecipient: overrides.lobbyMessageRecipient
        },
        'features/lobby': {
            knockingParticipants: overrides.knockingParticipants ?? [],
            lobbyEnabled: overrides.lobbyEnabled ?? false,
            lobbyVisible: overrides.lobbyVisible ?? false
        }
    } as unknown as IReduxState;
}

describe('Lobby Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getCurrentConference.mockReturnValue({
            myLobbyUserId: () => 'mod-local'
        });
        mocks.getVisitorsCount.mockReturnValue(0);
    });

    describe('selectors', () => {
        it('reads lobbyEnabled, lobbyVisible, knockingParticipants, and knockingParticipantsById', () => {
            const participants: IKnockingParticipant[] = [
                { id: 'k1', name: 'Alice' },
                { id: 'k2', name: 'Bob' }
            ];
            const state = makeState({
                knockingParticipants: participants,
                lobbyEnabled: true,
                lobbyVisible: false
            });

            expect(getLobbyEnabled(state)).toBe(true);
            expect(getIsLobbyVisible(state)).toBe(false);
            expect(getKnockingParticipants(state)).toBe(participants);
            expect(getKnockingParticipantsById(state)).toEqual([ 'k1', 'k2' ]);
        });

        it('getLobbyConfig returns config.lobby or empty object fallback', () => {
            expect(getLobbyConfig(makeState({ enableChat: false }))).toEqual({ enableChat: false });
            expect(getLobbyConfig(makeState({ omitLobbyConfig: true }))).toEqual({});
        });
    });

    describe('showLobbyChatButton', () => {
        it('returns false when enableChat is false in config', () => {
            const participant: IKnockingParticipant = { id: 'k1', name: 'Alice' };

            expect(showLobbyChatButton(participant)(makeState({ enableChat: false }))).toBe(false);
        });

        it('handles undefined conference (undefined local lobby id)', () => {
            mocks.getCurrentConference.mockReturnValue(undefined);

            expect(showLobbyChatButton({ id: 'k1', name: 'Alice' })(makeState({ isLobbyChatActive: false }))).toBe(true);
            expect(showLobbyChatButton({
                id: 'k1',
                name: 'Alice',
                chattingWithModerator: 'mod-1'
            })(makeState({ isLobbyChatActive: false }))).toBe(false);
        });

        it.each<[string, IKnockingParticipant, IStateOverrides, boolean]>([
            [
                'lobby chat inactive and participant not chatting with any moderator',
                { id: 'k1', name: 'Alice' },
                { isLobbyChatActive: false, omitLobbyConfig: true },
                true
            ],
            [
                'lobby chat inactive and participant chatting with local moderator',
                { id: 'k1', name: 'Alice', chattingWithModerator: 'mod-local' },
                { isLobbyChatActive: false },
                true
            ],
            [
                'lobby chat inactive and participant chatting with another moderator',
                { id: 'k1', name: 'Alice', chattingWithModerator: 'mod-other' },
                { isLobbyChatActive: false },
                false
            ],
            [
                'lobby chat active with same recipient',
                { id: 'k1', name: 'Alice' },
                { isLobbyChatActive: true, lobbyMessageRecipient: { id: 'k1' } },
                false
            ],
            [
                'lobby chat active with no recipient',
                { id: 'k1', name: 'Alice' },
                { isLobbyChatActive: true, lobbyMessageRecipient: undefined },
                false
            ],
            [
                'lobby chat active with different recipient and free participant',
                { id: 'k1', name: 'Alice' },
                { isLobbyChatActive: true, lobbyMessageRecipient: { id: 'k2' } },
                true
            ],
            [
                'lobby chat active with different recipient but chatting with another moderator',
                { id: 'k1', name: 'Alice', chattingWithModerator: 'mod-other' },
                { isLobbyChatActive: true, lobbyMessageRecipient: { id: 'k2' } },
                false
            ]
        ])('returns expected visibility when %s', (_, participant, overrides, expected) => {
            expect(showLobbyChatButton(participant)(makeState(overrides))).toBe(expected);
        });
    });

    describe('isEnablingLobbyAllowed', () => {
        it.each([
            [ 0, true ],
            [ 1, false ],
            [ 5, false ]
        ])('for visitor count %i returns %s', (visitorsCount, expected) => {
            mocks.getVisitorsCount.mockReturnValue(visitorsCount);

            expect(isEnablingLobbyAllowed(makeState())).toBe(expected);
        });
    });
});
