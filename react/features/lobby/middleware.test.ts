import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../base/app/actionTypes';
import {
    CONFERENCE_FAILED,
    CONFERENCE_JOINED,
    CONFERENCE_LEFT,
    ENDPOINT_MESSAGE_RECEIVED
} from '../base/conference/actionTypes';
import { JitsiConferenceErrors, JitsiConferenceEvents } from '../base/lib-jitsi-meet';
import { getFirstLoadableAvatarUrl, getParticipantDisplayName } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { isTestModeEnabled } from '../base/testing/functions';
import { BUTTON_TYPES } from '../base/ui/constants.any';
import {
    LOBBY_NOTIFICATION_ID,
    NOTIFICATION_ICON,
    NOTIFICATION_TIMEOUT_TYPE,
    NOTIFICATION_TYPE
} from '../notifications/constants';
import { getParticipantsPaneOpen } from '../participants-pane/functions';
import { PREJOIN_JOINING_IN_PROGRESS } from '../prejoin/actionTypes';
import { isPrejoinEnabledInConfig, isPrejoinPageVisible, shouldAutoKnock } from '../prejoin/functions';

import {
    KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED,
    KNOCKING_PARTICIPANT_LEFT
} from './actionTypes';
import { KNOCKING_PARTICIPANT_SOUND_ID } from './constants';
import { getKnockingParticipants, showLobbyChatButton } from './functions';
import logger from './logger';
import './middleware';
import { KNOCKING_PARTICIPANT_FILE } from './sounds';
import { IKnockingParticipant } from './types';

const mocks = vi.hoisted(() => ({
    approveKnockingParticipant: vi.fn((id: string) => ({ id, type: 'APPROVE_KNOCKING_PARTICIPANT' })),
    arePollsDisabled: vi.fn(() => false),
    conferenceWillJoin: vi.fn((conference?: unknown) => ({ conference, type: 'CONFERENCE_WILL_JOIN' })),
    handleLobbyChatInitialized: vi.fn((id: string) => ({ id, type: 'HANDLE_LOBBY_CHAT_INITIALIZED' })),
    hideLobbyScreen: vi.fn(() => ({ type: 'HIDE_LOBBY_SCREEN' })),
    hideNotification: vi.fn((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid })),
    knockingParticipantLeft: vi.fn((id: string) => ({ id, type: 'KNOCKING_PARTICIPANT_LEFT' })),
    openChat: vi.fn((participant?: unknown, disablePolls?: boolean) => ({ disablePolls, participant, type: 'OPEN_CHAT' })),
    openLobbyScreen: vi.fn(() => ({ type: 'OPEN_LOBBY_SCREEN' })),
    openParticipantsPane: vi.fn(() => ({ type: 'OPEN_PARTICIPANTS_PANE' })),
    participantIsKnockingOrUpdated: vi.fn((participant: unknown) => ({
        participant,
        type: 'KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED'
    })),
    playSound: vi.fn((soundID: string) => ({ soundID, type: 'PLAY_SOUND' })),
    registerSound: vi.fn((soundID: string, file: string) => ({ file, soundID, type: 'REGISTER_SOUND' })),
    rejectKnockingParticipant: vi.fn((id: string) => ({ id, type: 'REJECT_KNOCKING_PARTICIPANT' })),
    removeLobbyChatParticipant: vi.fn(() => ({ type: 'REMOVE_LOBBY_CHAT_PARTICIPANT' })),
    setLobbyMessageListener: vi.fn(() => ({ type: 'SET_LOBBY_MESSAGE_LISTENER' })),
    setLobbyModeEnabled: vi.fn((enabled: boolean) => ({ enabled, type: 'SET_LOBBY_MODE_ENABLED' })),
    setPasswordJoinFailed: vi.fn((failed: boolean) => ({ failed, type: 'SET_PASSWORD_JOIN_FAILED' })),
    showNotification: vi.fn((props: unknown, timeout: unknown) => ({ props, timeout, type: 'SHOW_NOTIFICATION' })),
    startKnocking: vi.fn(() => ({ type: 'START_KNOCKING' })),
    unregisterSound: vi.fn((soundID: string) => ({ soundID, type: 'UNREGISTER_SOUND' })),
    updateLobbyParticipantOnLeave: vi.fn((id: string) => ({ id, type: 'UPDATE_LOBBY_PARTICIPANT_ON_LEAVE' }))
}));

vi.mock('i18next', () => ({
    default: {
        t: vi.fn((key: string, opts?: { waitingParticipants?: number; }) =>
            `${key}:${opts?.waitingParticipants ?? ''}`)
    }
}));
vi.mock('react-redux', () => ({
    batch: (fn: () => void) => fn()
}));
vi.mock('../base/conference/actions', () => ({
    conferenceWillJoin: mocks.conferenceWillJoin
}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceErrors: {
        CONFERENCE_ACCESS_DENIED: 'conference.accessDenied',
        DISPLAY_NAME_REQUIRED: 'conference.displayNameRequired',
        MEMBERS_ONLY_ERROR: 'conference.membersOnly'
    },
    JitsiConferenceEvents: {
        LOBBY_USER_JOINED: 'conference.lobbyUserJoined',
        LOBBY_USER_LEFT: 'conference.lobbyUserLeft',
        LOBBY_USER_UPDATED: 'conference.lobbyUserUpdated',
        MEMBERS_ONLY_CHANGED: 'conference.membersOnlyChanged'
    }
}));
vi.mock('../base/participants/functions', () => ({
    getFirstLoadableAvatarUrl: vi.fn(() => Promise.resolve(undefined)),
    getParticipantDisplayName: vi.fn((_state: unknown, id: string) => `Name(${id})`)
}));
vi.mock('../base/sounds/actions', () => ({
    playSound: mocks.playSound,
    registerSound: mocks.registerSound,
    unregisterSound: mocks.unregisterSound
}));
vi.mock('../base/testing/functions', () => ({
    isTestModeEnabled: vi.fn(() => false)
}));
vi.mock('../chat/actions', () => ({
    openChat: mocks.openChat
}));
vi.mock('../chat/actions.any', () => ({
    handleLobbyChatInitialized: mocks.handleLobbyChatInitialized,
    removeLobbyChatParticipant: mocks.removeLobbyChatParticipant
}));
vi.mock('../conference/functions.any', () => ({
    arePollsDisabled: mocks.arePollsDisabled
}));
vi.mock('../notifications/actions', () => ({
    hideNotification: mocks.hideNotification,
    showNotification: mocks.showNotification
}));
vi.mock('../participants-pane/actions', () => ({
    open: mocks.openParticipantsPane
}));
vi.mock('../participants-pane/functions', () => ({
    getParticipantsPaneOpen: vi.fn(() => false)
}));
vi.mock('../prejoin/functions', () => ({
    isPrejoinEnabledInConfig: vi.fn(() => true),
    isPrejoinPageVisible: vi.fn(() => false),
    shouldAutoKnock: vi.fn(() => false)
}));
vi.mock('./actions', () => ({
    approveKnockingParticipant: mocks.approveKnockingParticipant,
    hideLobbyScreen: mocks.hideLobbyScreen,
    knockingParticipantLeft: mocks.knockingParticipantLeft,
    openLobbyScreen: mocks.openLobbyScreen,
    participantIsKnockingOrUpdated: mocks.participantIsKnockingOrUpdated,
    rejectKnockingParticipant: mocks.rejectKnockingParticipant,
    setLobbyMessageListener: mocks.setLobbyMessageListener,
    setLobbyModeEnabled: mocks.setLobbyModeEnabled,
    setPasswordJoinFailed: mocks.setPasswordJoinFailed,
    startKnocking: mocks.startKnocking
}));
vi.mock('./actions.any', () => ({
    updateLobbyParticipantOnLeave: mocks.updateLobbyParticipantOnLeave
}));
vi.mock('./functions', () => ({
    getKnockingParticipants: vi.fn(() => []),
    showLobbyChatButton: vi.fn(() => () => false)
}));
vi.mock('./logger', () => ({
    default: {
        warn: vi.fn()
    }
}));
vi.mock('./sounds', () => ({
    KNOCKING_PARTICIPANT_FILE: 'knock.mp3'
}));

const createState = (overrides: {
    'features/base/conference'?: Partial<IReduxState['features/base/conference']>;
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/base/settings'?: Partial<IReduxState['features/base/settings']>;
    'features/lobby'?: Partial<IReduxState['features/lobby']>;
} = {}): IReduxState => ({
    'features/base/conference': {
        ...overrides['features/base/conference']
    },
    'features/base/config': {
        ...overrides['features/base/config']
    },
    'features/base/settings': {
        ...overrides['features/base/settings']
    },
    'features/lobby': {
        knockingParticipants: [],
        lobbyEnabled: false,
        lobbyVisible: false,
        ...overrides['features/lobby']
    }
}) as unknown as IReduxState;

const createTestStore = (
        initialOverrides: Parameters<typeof createState>[0] = {},
        subscribeListeners = false
) => {
    let currentState = createState(initialOverrides);
    const dispatched: Array<AnyAction> = [];
    const passedToNext: Array<AnyAction> = [];

    const captureMiddleware = () => (next: Function) => (action: AnyAction) => {
        passedToNext.push(action);

        return next(action);
    };

    const store = createStore(
        (state = currentState, action: AnyAction) => {
            if (action.type === '__SET_STATE') {
                currentState = action.state;

                return currentState;
            }
            dispatched.push(action);

            return state;
        },
        currentState,
        MiddlewareRegistry.applyMiddleware(captureMiddleware)
    );

    if (subscribeListeners) {
        StateListenerRegistry.subscribe(store);
    }

    return {
        dispatched,
        passedToNext,
        store,
        updateState: (nextOverrides: Parameters<typeof createState>[0]) => {
            store.dispatch({ state: createState(nextOverrides), type: '__SET_STATE' });
        }
    };
};

describe('Lobby Middleware Unit Tests', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(getFirstLoadableAvatarUrl).mockResolvedValue(undefined as never);
        vi.mocked(getParticipantDisplayName).mockImplementation((_state, id) => `Name(${id})`);
        vi.mocked(isTestModeEnabled).mockReturnValue(false);
        vi.mocked(getParticipantsPaneOpen).mockReturnValue(false);
        vi.mocked(isPrejoinEnabledInConfig).mockReturnValue(true);
        vi.mocked(isPrejoinPageVisible).mockReturnValue(false);
        vi.mocked(shouldAutoKnock).mockReturnValue(false);
        vi.mocked(getKnockingParticipants).mockReturnValue([]);
        vi.mocked(showLobbyChatButton).mockImplementation(() => () => false);
        mocks.arePollsDisabled.mockReturnValue(false);
        mocks.approveKnockingParticipant.mockImplementation((id: string) => ({ id, type: 'APPROVE_KNOCKING_PARTICIPANT' }));
        mocks.conferenceWillJoin.mockImplementation((conference?: unknown) => ({ conference, type: 'CONFERENCE_WILL_JOIN' }));
        mocks.handleLobbyChatInitialized.mockImplementation((id: string) => ({ id, type: 'HANDLE_LOBBY_CHAT_INITIALIZED' }));
        mocks.hideLobbyScreen.mockImplementation(() => ({ type: 'HIDE_LOBBY_SCREEN' }));
        mocks.hideNotification.mockImplementation((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid }));
        mocks.knockingParticipantLeft.mockImplementation((id: string) => ({ id, type: 'KNOCKING_PARTICIPANT_LEFT' }));
        mocks.openChat.mockImplementation((participant?: unknown, disablePolls?: boolean) => ({
            disablePolls,
            participant,
            type: 'OPEN_CHAT'
        }));
        mocks.openLobbyScreen.mockImplementation(() => ({ type: 'OPEN_LOBBY_SCREEN' }));
        mocks.openParticipantsPane.mockImplementation(() => ({ type: 'OPEN_PARTICIPANTS_PANE' }));
        mocks.participantIsKnockingOrUpdated.mockImplementation((participant: unknown) => ({
            participant,
            type: 'KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED'
        }));
        mocks.playSound.mockImplementation((soundID: string) => ({ soundID, type: 'PLAY_SOUND' }));
        mocks.registerSound.mockImplementation((soundID: string, file: string) => ({
            file,
            soundID,
            type: 'REGISTER_SOUND'
        }));
        mocks.rejectKnockingParticipant.mockImplementation((id: string) => ({ id, type: 'REJECT_KNOCKING_PARTICIPANT' }));
        mocks.removeLobbyChatParticipant.mockImplementation(() => ({ type: 'REMOVE_LOBBY_CHAT_PARTICIPANT' }));
        mocks.setLobbyMessageListener.mockImplementation(() => ({ type: 'SET_LOBBY_MESSAGE_LISTENER' }));
        mocks.setLobbyModeEnabled.mockImplementation((enabled: boolean) => ({ enabled, type: 'SET_LOBBY_MODE_ENABLED' }));
        mocks.setPasswordJoinFailed.mockImplementation((failed: boolean) => ({ failed, type: 'SET_PASSWORD_JOIN_FAILED' }));
        mocks.showNotification.mockImplementation((props: unknown, timeout: unknown) => ({
            props,
            timeout,
            type: 'SHOW_NOTIFICATION'
        }));
        mocks.startKnocking.mockImplementation(() => ({ type: 'START_KNOCKING' }));
        mocks.unregisterSound.mockImplementation((soundID: string) => ({ soundID, type: 'UNREGISTER_SOUND' }));
        mocks.updateLobbyParticipantOnLeave.mockImplementation((id: string) => ({
            id,
            type: 'UPDATE_LOBBY_PARTICIPANT_ON_LEAVE'
        }));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('APP_WILL_MOUNT & APP_WILL_UNMOUNT', () => {
        it('registers and unregisters knocking participant sound', () => {
            const { store } = createTestStore();

            store.dispatch({ type: APP_WILL_MOUNT });
            expect(mocks.registerSound).toHaveBeenCalledWith(KNOCKING_PARTICIPANT_SOUND_ID, KNOCKING_PARTICIPANT_FILE);

            store.dispatch({ type: APP_WILL_UNMOUNT });
            expect(mocks.unregisterSound).toHaveBeenCalledWith(KNOCKING_PARTICIPANT_SOUND_ID);
        });
    });

    describe('CONFERENCE_JOINED, CONFERENCE_LEFT, PREJOIN_JOINING_IN_PROGRESS', () => {
        it('hides lobby screen on CONFERENCE_JOINED', () => {
            const { store } = createTestStore();

            store.dispatch({ type: CONFERENCE_JOINED });

            expect(mocks.hideLobbyScreen).toHaveBeenCalledTimes(1);
        });

        it('hides lobby notification on CONFERENCE_LEFT only when knocking participants exist', () => {
            const { store } = createTestStore();

            store.dispatch({ type: CONFERENCE_LEFT });
            expect(mocks.hideNotification).not.toHaveBeenCalled();

            vi.mocked(getKnockingParticipants).mockReturnValue([ { id: 'p1', name: 'Alice' } as IKnockingParticipant ]);
            store.dispatch({ type: CONFERENCE_LEFT });
            expect(mocks.hideNotification).toHaveBeenCalledWith(LOBBY_NOTIFICATION_ID);
        });

        it('hides lobby notification on PREJOIN_JOINING_IN_PROGRESS when value is true', () => {
            const { store } = createTestStore();

            store.dispatch({ type: PREJOIN_JOINING_IN_PROGRESS, value: false });
            expect(mocks.hideNotification).not.toHaveBeenCalled();

            store.dispatch({ type: PREJOIN_JOINING_IN_PROGRESS, value: true });
            expect(mocks.hideNotification).toHaveBeenCalledWith(LOBBY_NOTIFICATION_ID);
        });
    });

    describe('CONFERENCE_FAILED', () => {
        it('handles MEMBERS_ONLY_ERROR: opens lobby, sets recoverable, auto-knocks, and retries password on subsequent failure', () => {
            const membersOnly = { id: 'conf-1' } as unknown as IReduxState['features/base/conference']['membersOnly'];

            vi.mocked(shouldAutoKnock).mockReturnValue(true);

            const { store } = createTestStore({
                'features/base/conference': { membersOnly }
            });
            const error = { name: JitsiConferenceErrors.MEMBERS_ONLY_ERROR, params: [ 'lobby@muc', false ] } as {
                name: string;
                params: Array<unknown>;
                recoverable?: boolean;
            };

            store.dispatch({ error, type: CONFERENCE_FAILED });

            expect(error.recoverable).toBe(true);
            expect(mocks.openLobbyScreen).toHaveBeenCalledTimes(1);
            expect(mocks.startKnocking).toHaveBeenCalledTimes(1);
            expect(mocks.conferenceWillJoin).toHaveBeenCalledWith(membersOnly);
            expect(mocks.setPasswordJoinFailed).toHaveBeenCalledWith(true);
        });

        it('handles DISPLAY_NAME_REQUIRED when lobby is enabled and prejoin is hidden', () => {
            const { store } = createTestStore();

            store.dispatch({
                error: { name: JitsiConferenceErrors.DISPLAY_NAME_REQUIRED, params: [ true ] },
                type: CONFERENCE_FAILED
            });

            expect(mocks.openLobbyScreen).toHaveBeenCalledTimes(1);
        });

        it('handles CONFERENCE_ACCESS_DENIED by hiding lobby and showing sticky error notification', () => {
            const { store } = createTestStore();

            store.dispatch({
                error: { name: JitsiConferenceErrors.CONFERENCE_ACCESS_DENIED, params: [] },
                type: CONFERENCE_FAILED
            });

            expect(mocks.hideLobbyScreen).toHaveBeenCalledTimes(1);
            expect(mocks.showNotification).toHaveBeenCalledWith({
                appearance: NOTIFICATION_TYPE.ERROR,
                descriptionKey: 'lobby.joinRejectedMessage',
                hideErrorSupportLink: true,
                titleKey: 'lobby.joinRejectedTitle',
                uid: LOBBY_NOTIFICATION_ID
            }, NOTIFICATION_TIMEOUT_TYPE.STICKY);
        });
    });

    describe('KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED & KNOCKING_PARTICIPANT_LEFT', () => {
        it('shows single-participant notification with chat action when showLobbyChatButton is true', async () => {
            const participant = { id: 'k1', name: 'Alice' } as IKnockingParticipant;

            vi.mocked(getKnockingParticipants).mockReturnValue([ participant ]);
            vi.mocked(showLobbyChatButton).mockImplementation(() => () => true);
            vi.mocked(getFirstLoadableAvatarUrl).mockResolvedValue({
                isUsingCORS: true,
                src: 'https://example.com/avatar.png'
            } as never);

            const { store } = createTestStore({
                'features/lobby': { knockingParticipants: [ participant ] }
            });

            store.dispatch({ participant, type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED });

            await Promise.resolve();

            expect(mocks.showNotification).toHaveBeenCalledWith(expect.objectContaining({
                customActionNameKey: [
                    'participantsPane.actions.admit',
                    'lobby.chat',
                    'participantsPane.actions.reject'
                ],
                customActionType: [
                    BUTTON_TYPES.PRIMARY,
                    BUTTON_TYPES.SECONDARY,
                    BUTTON_TYPES.DESTRUCTIVE
                ],
                descriptionKey: 'notify.participantWantsToJoin',
                icon: NOTIFICATION_ICON.PARTICIPANT,
                title: 'Alice',
                uid: LOBBY_NOTIFICATION_ID
            }), NOTIFICATION_TIMEOUT_TYPE.STICKY);

            expect(mocks.participantIsKnockingOrUpdated).toHaveBeenCalledWith({
                id: 'k1',
                isUsingCORS: true,
                loadableAvatarUrl: 'https://example.com/avatar.png'
            });
        });

        it('shows multi-participant notification and hides notification when last participant leaves', () => {
            const participants = [
                { id: 'k1', name: 'Alice' } as IKnockingParticipant,
                { id: 'k2', name: 'Bob' } as IKnockingParticipant
            ];

            vi.mocked(getKnockingParticipants).mockReturnValue(participants);

            const { store } = createTestStore();

            store.dispatch({ participant: participants[1], type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED });

            expect(mocks.showNotification).toHaveBeenCalledWith(expect.objectContaining({
                customActionNameKey: [ 'notify.viewLobby' ],
                customActionType: [ BUTTON_TYPES.PRIMARY ],
                descriptionKey: 'notify.participantsWantToJoin',
                icon: NOTIFICATION_ICON.PARTICIPANTS,
                title: 'notify.waitingParticipants:2',
                uid: LOBBY_NOTIFICATION_ID
            }), NOTIFICATION_TIMEOUT_TYPE.STICKY);

            vi.mocked(getKnockingParticipants).mockReturnValue([]);
            store.dispatch({ id: 'k1', type: KNOCKING_PARTICIPANT_LEFT });

            expect(mocks.hideNotification).toHaveBeenCalledWith(LOBBY_NOTIFICATION_ID);
        });
    });

    describe('ENDPOINT_MESSAGE_RECEIVED', () => {
        it('ignores non-lobby messages and warns on non-moderator senders', () => {
            const { store } = createTestStore();

            store.dispatch({
                data: { type: 'other' },
                participant: { _id: 'p1', isModerator: () => true },
                type: ENDPOINT_MESSAGE_RECEIVED
            });
            expect(mocks.showNotification).not.toHaveBeenCalled();

            store.dispatch({
                data: { event: 'LOBBY-ENABLED', type: 'lobby-notify', value: true },
                participant: { _id: 'p1', isModerator: () => false },
                type: ENDPOINT_MESSAGE_RECEIVED
            });
            expect(logger.warn).toHaveBeenCalledWith('Ignoring a lobby notification from a non-moderator: p1');
            expect(mocks.showNotification).not.toHaveBeenCalled();
        });

        it('shows lobby notifications for moderator events and uses STICKY timeout in test mode', () => {
            vi.mocked(isTestModeEnabled).mockReturnValue(true);
            const { store } = createTestStore();

            store.dispatch({
                data: { event: 'LOBBY-ACCESS-GRANTED', name: 'Bob', type: 'lobby-notify' },
                participant: { _id: 'mod-1', isModerator: () => true },
                type: ENDPOINT_MESSAGE_RECEIVED
            });

            expect(mocks.showNotification).toHaveBeenCalledWith({
                descriptionArguments: {
                    originParticipantName: 'Name(mod-1)',
                    targetParticipantName: 'Bob'
                },
                descriptionKey: 'lobby.notificationLobbyAccessGranted',
                titleKey: 'lobby.notificationTitle'
            }, NOTIFICATION_TIMEOUT_TYPE.STICKY);
        });
    });

    describe('StateListenerRegistry conference listeners', () => {
        it('registers lobby listeners on conference change and handles lobby events', () => {
            const listeners = new Map<string, Function>();
            const conference = {
                on: vi.fn((event: string, cb: Function) => {
                    listeners.set(event, cb);
                })
            } as unknown as IReduxState['features/base/conference']['conference'];

            const { updateState } = createTestStore({}, true);

            updateState({
                'features/base/conference': { conference },
                'features/base/settings': { soundsParticipantKnocking: true }
            });

            expect(listeners.has(JitsiConferenceEvents.MEMBERS_ONLY_CHANGED)).toBe(true);
            expect(listeners.has(JitsiConferenceEvents.LOBBY_USER_JOINED)).toBe(true);
            expect(listeners.has(JitsiConferenceEvents.LOBBY_USER_UPDATED)).toBe(true);
            expect(listeners.has(JitsiConferenceEvents.LOBBY_USER_LEFT)).toBe(true);

            listeners.get(JitsiConferenceEvents.MEMBERS_ONLY_CHANGED)?.(true);
            expect(mocks.setLobbyModeEnabled).toHaveBeenCalledWith(true);
            expect(mocks.setLobbyMessageListener).toHaveBeenCalledTimes(1);

            listeners.get(JitsiConferenceEvents.LOBBY_USER_JOINED)?.('k1', 'Alice');
            expect(mocks.participantIsKnockingOrUpdated).toHaveBeenCalledWith({ id: 'k1', name: 'Alice' });
            expect(mocks.playSound).toHaveBeenCalledWith(KNOCKING_PARTICIPANT_SOUND_ID);

            listeners.get(JitsiConferenceEvents.LOBBY_USER_LEFT)?.('k1');
            expect(mocks.knockingParticipantLeft).toHaveBeenCalledWith('k1');
            expect(mocks.removeLobbyChatParticipant).toHaveBeenCalledTimes(1);
            expect(mocks.updateLobbyParticipantOnLeave).toHaveBeenCalledWith('k1');
        });
    });
});
