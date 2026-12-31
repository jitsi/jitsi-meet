// @vitest-environment happy-dom
import { AnyAction, Reducer, createStore } from 'redux';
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
import { getFirstLoadableAvatarUrl } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { isTestModeEnabled } from '../base/testing/functions';
import { BUTTON_TYPES } from '../base/ui/constants.any';
import { REMOVE_LOBBY_CHAT_PARTICIPANT, SET_LOBBY_CHAT_RECIPIENT } from '../chat/actionTypes';
import '../chat/reducer';
import {
    LOBBY_NOTIFICATION_ID,
    NOTIFICATION_ICON,
    NOTIFICATION_TIMEOUT_TYPE,
    NOTIFICATION_TYPE
} from '../notifications/constants';
import { INotificationProps } from '../notifications/types';
import { getParticipantsPaneOpen } from '../participants-pane/functions';
import { PREJOIN_JOINING_IN_PROGRESS } from '../prejoin/actionTypes';
import { isPrejoinEnabledInConfig, isPrejoinPageVisible, shouldAutoKnock } from '../prejoin/functions';

import {
    KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED,
    KNOCKING_PARTICIPANT_LEFT
} from './actionTypes';
import { KNOCKING_PARTICIPANT_SOUND_ID } from './constants';
import { showLobbyChatButton } from './functions';
import logger from './logger';
import './middleware';
import type { ILobbyState } from './reducer';
// eslint-disable-next-line no-duplicate-imports
import './reducer';
import { KNOCKING_PARTICIPANT_FILE } from './sounds';
import { IKnockingParticipant } from './types';

const mocks = vi.hoisted(() => ({
    approveKnockingParticipant: vi.fn((id: string) => ({ id, type: 'APPROVE_KNOCKING_PARTICIPANT' })),
    arePollsDisabled: vi.fn(() => false),
    conferenceWillJoin: vi.fn((conference?: unknown) => ({ conference, type: 'CONFERENCE_WILL_JOIN' })),
    handleLobbyChatInitialized: vi.fn((id: string) => ({ id, type: 'HANDLE_LOBBY_CHAT_INITIALIZED' })),
    hideLobbyScreen: vi.fn(() => ({ type: 'HIDE_LOBBY_SCREEN' })),
    hideNotification: vi.fn((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid })),
    knockingParticipantLeft: vi.fn((id: string) => ({ id, type: KNOCKING_PARTICIPANT_LEFT })),
    openChat: vi.fn((participant?: unknown, disablePolls?: boolean) => ({ disablePolls, participant, type: 'OPEN_CHAT' })),
    openLobbyScreen: vi.fn(() => ({ type: 'OPEN_LOBBY_SCREEN' })),
    openParticipantsPane: vi.fn(() => ({ type: 'OPEN_PARTICIPANTS_PANE' })),
    participantIsKnockingOrUpdated: vi.fn((participant: unknown) => ({
        participant,
        type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED
    })),
    playSound: vi.fn((soundID: string) => ({ soundID, type: 'PLAY_SOUND' })),
    registerSound: vi.fn((soundID: string, file: string) => ({ file, soundID, type: 'REGISTER_SOUND' })),
    rejectKnockingParticipant: vi.fn((id: string) => ({ id, type: 'REJECT_KNOCKING_PARTICIPANT' })),
    removeLobbyChatParticipant: vi.fn(() => ({ type: REMOVE_LOBBY_CHAT_PARTICIPANT })),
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
vi.mock('../base/i18n/i18next', () => ({}));
vi.mock('../base/i18n/languageDetector', () => ({ default: {} }));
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
    },
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            ON: 'on',
            PENDING: 'pending'
        }
    }
}));
vi.mock('../base/lib-jitsi-meet/_', () => ({
    default: {
        errors: {
            conference: {},
            connection: {}
        },
        events: {
            track: {}
        }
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
vi.mock('../chat/functions', () => ({}));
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
vi.mock('./functions', async importOriginal => {
    const actual = await importOriginal<typeof import('./functions')>();

    return {
        ...actual,
        showLobbyChatButton: vi.fn(() => () => false)
    };
});
vi.mock('./logger', () => ({
    default: {
        warn: vi.fn()
    }
}));
vi.mock('./sounds', () => ({
    KNOCKING_PARTICIPANT_FILE: 'knock.mp3'
}));

const chatReducer: Reducer<IReduxState['features/chat']> = ReducerRegistry._elements['features/chat'];
const lobbyReducer: Reducer<ILobbyState> = ReducerRegistry._elements['features/lobby'];

const createState = (overrides: {
    'features/base/conference'?: Partial<IReduxState['features/base/conference']>;
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/base/settings'?: Partial<IReduxState['features/base/settings']>;
    'features/lobby'?: Partial<ILobbyState>;
    'features/notifications'?: Pick<IReduxState['features/notifications'], 'notifications'>;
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
    'features/chat': chatReducer(undefined, { type: 'INIT' }),
    'features/lobby': {
        ...lobbyReducer(undefined, { type: 'INIT' }),
        ...overrides['features/lobby']
    },
    'features/notifications': {
        notifications: [],
        ...overrides['features/notifications']
    }
}) as unknown as IReduxState;

const createNotification = (props: INotificationProps) => ({
    component: 'Notification',
    props,
    timeout: 0,
    uid: LOBBY_NOTIFICATION_ID
}) as IReduxState['features/notifications']['notifications'][number];

/**
 * Keeps track of the notifications on the screen.
 *
 * @param {Object} state - The notifications state.
 * @param {AnyAction} action - The action to reduce.
 * @returns {Object}
 */
const notificationsReducer = (state: IReduxState['features/notifications'], action: AnyAction) => {
    switch (action.type) {
    case 'SHOW_NOTIFICATION':
        return { ...state, notifications: [ createNotification(action.props) ] };
    case 'HIDE_NOTIFICATION':
        return { ...state, notifications: [] };
    }

    return state;
};

const createTestStore = (
        initialOverrides: Parameters<typeof createState>[0] = {},
        subscribeListeners = false
) => {
    const initialState = createState(initialOverrides);
    const passedToNext: Array<AnyAction> = [];

    const captureMiddleware = () => (next: Function) => (action: AnyAction) => {
        passedToNext.push(action);

        return next(action);
    };

    const store = createStore(
        (state: IReduxState = initialState, action: AnyAction): IReduxState => {
            if (action.type === '__SET_STATE') {
                return action.state;
            }

            return {
                ...state,
                'features/chat': chatReducer(state['features/chat'], action),
                'features/lobby': lobbyReducer(state['features/lobby'], action),
                'features/notifications': notificationsReducer(state['features/notifications'], action)
            };
        },
        initialState,
        MiddlewareRegistry.applyMiddleware(captureMiddleware)
    );

    if (subscribeListeners) {
        StateListenerRegistry.subscribe(store);
    }

    return {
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
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('APP_WILL_MOUNT & APP_WILL_UNMOUNT', () => {
        it('registers and unregisters knocking participant sound and forwards actions', () => {
            const { passedToNext, store } = createTestStore();

            store.dispatch({ type: APP_WILL_MOUNT });
            expect(mocks.registerSound).toHaveBeenCalledWith(KNOCKING_PARTICIPANT_SOUND_ID, KNOCKING_PARTICIPANT_FILE);
            expect(passedToNext).toContainEqual({ type: APP_WILL_MOUNT });

            store.dispatch({ type: APP_WILL_UNMOUNT });
            expect(mocks.unregisterSound).toHaveBeenCalledWith(KNOCKING_PARTICIPANT_SOUND_ID);
            expect(passedToNext).toContainEqual({ type: APP_WILL_UNMOUNT });
        });
    });

    describe('CONFERENCE_JOINED, CONFERENCE_LEFT, PREJOIN_JOINING_IN_PROGRESS', () => {
        it('hides lobby screen on CONFERENCE_JOINED and forwards action', () => {
            const { passedToNext, store } = createTestStore();

            store.dispatch({ type: CONFERENCE_JOINED });

            expect(mocks.hideLobbyScreen).toHaveBeenCalledTimes(1);
            expect(passedToNext).toContainEqual({ type: CONFERENCE_JOINED });
        });

        it('hides lobby notification on CONFERENCE_LEFT only when knocking participants exist', () => {
            const emptyStore = createTestStore();

            emptyStore.store.dispatch({ type: CONFERENCE_LEFT });
            expect(mocks.hideNotification).not.toHaveBeenCalled();

            const nonEmptyStore = createTestStore({
                'features/lobby': {
                    knockingParticipants: [ { id: 'p1', name: 'Alice' } as IKnockingParticipant ]
                }
            });

            nonEmptyStore.store.dispatch({ type: CONFERENCE_LEFT });
            expect(mocks.hideNotification).toHaveBeenCalledWith(LOBBY_NOTIFICATION_ID);
            expect(nonEmptyStore.passedToNext).toContainEqual({ type: CONFERENCE_LEFT });
        });

        it('hides lobby notification on PREJOIN_JOINING_IN_PROGRESS when value is true', () => {
            const { passedToNext, store } = createTestStore();

            store.dispatch({ type: PREJOIN_JOINING_IN_PROGRESS, value: false });
            expect(mocks.hideNotification).not.toHaveBeenCalled();

            store.dispatch({ type: PREJOIN_JOINING_IN_PROGRESS, value: true });
            expect(mocks.hideNotification).toHaveBeenCalledWith(LOBBY_NOTIFICATION_ID);
            expect(passedToNext).toContainEqual({ type: PREJOIN_JOINING_IN_PROGRESS, value: true });
        });
    });

    describe('CONFERENCE_FAILED', () => {
        it('handles first MEMBERS_ONLY_ERROR without auto-knock or conferenceWillJoin', () => {
            const { passedToNext, store } = createTestStore();
            const error = { name: JitsiConferenceErrors.MEMBERS_ONLY_ERROR, params: [ 'lobby@muc', false ] } as {
                name: string;
                params: Array<unknown>;
                recoverable?: boolean;
            };

            store.dispatch({ error, type: CONFERENCE_FAILED });

            expect(error.recoverable).toBe(true);
            expect(mocks.openLobbyScreen).toHaveBeenCalledTimes(1);
            expect(mocks.startKnocking).not.toHaveBeenCalled();
            expect(mocks.conferenceWillJoin).not.toHaveBeenCalled();
            expect(mocks.setPasswordJoinFailed).toHaveBeenCalledWith(false);
            expect(passedToNext).toContainEqual({ error, type: CONFERENCE_FAILED });
        });

        it('retries password and triggers startKnocking on subsequent failure or auto-knock conditions', () => {
            const membersOnly = { id: 'conf-1' } as unknown as IReduxState['features/base/conference']['membersOnly'];

            vi.mocked(shouldAutoKnock).mockReturnValue(true);

            const { store } = createTestStore({
                'features/base/conference': { membersOnly }
            });

            store.dispatch({
                error: { name: JitsiConferenceErrors.MEMBERS_ONLY_ERROR, params: [ 'lobby@muc', false ] },
                type: CONFERENCE_FAILED
            });

            expect(mocks.startKnocking).toHaveBeenCalledTimes(1);
            expect(mocks.conferenceWillJoin).toHaveBeenCalledWith(membersOnly);
            expect(mocks.setPasswordJoinFailed).toHaveBeenCalledWith(true);

            vi.clearAllMocks();
            vi.mocked(shouldAutoKnock).mockReturnValue(false);

            const waitingStore = createTestStore();

            waitingStore.store.dispatch({
                error: { name: JitsiConferenceErrors.MEMBERS_ONLY_ERROR, params: [ 'lobby@muc', true ] },
                type: CONFERENCE_FAILED
            });
            expect(mocks.startKnocking).toHaveBeenCalledTimes(1);

            vi.clearAllMocks();
            vi.mocked(isPrejoinEnabledInConfig).mockReturnValue(false);

            const lobbyErrStore = createTestStore({
                'features/base/conference': {
                    lobbyError: 'display name required' as unknown as IReduxState['features/base/conference']['lobbyError']
                }
            });

            lobbyErrStore.store.dispatch({
                error: { name: JitsiConferenceErrors.MEMBERS_ONLY_ERROR, params: [ 'lobby@muc', false ] },
                type: CONFERENCE_FAILED
            });
            expect(mocks.startKnocking).toHaveBeenCalledTimes(1);
        });

        it('handles DISPLAY_NAME_REQUIRED based on prejoin visibility', () => {
            const { store } = createTestStore();

            store.dispatch({
                error: { name: JitsiConferenceErrors.DISPLAY_NAME_REQUIRED, params: [ true ] },
                type: CONFERENCE_FAILED
            });
            expect(mocks.openLobbyScreen).toHaveBeenCalledTimes(1);

            vi.clearAllMocks();
            vi.mocked(isPrejoinPageVisible).mockReturnValue(true);

            store.dispatch({
                error: { name: JitsiConferenceErrors.DISPLAY_NAME_REQUIRED, params: [ true ] },
                type: CONFERENCE_FAILED
            });
            expect(mocks.openLobbyScreen).not.toHaveBeenCalled();
        });

        it('handles CONFERENCE_ACCESS_DENIED by hiding lobby and showing sticky error notification', () => {
            const { passedToNext, store } = createTestStore();
            const action = {
                error: { name: JitsiConferenceErrors.CONFERENCE_ACCESS_DENIED, params: [] },
                type: CONFERENCE_FAILED
            };

            store.dispatch(action);

            expect(mocks.hideLobbyScreen).toHaveBeenCalledTimes(1);
            expect(mocks.showNotification).toHaveBeenCalledWith({
                appearance: NOTIFICATION_TYPE.ERROR,
                descriptionKey: 'lobby.joinRejectedMessage',
                hideErrorSupportLink: true,
                titleKey: 'lobby.joinRejectedTitle',
                uid: LOBBY_NOTIFICATION_ID
            }, NOTIFICATION_TIMEOUT_TYPE.STICKY);
            expect(passedToNext).toContainEqual(action);
        });
    });

    describe('KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED & KNOCKING_PARTICIPANT_LEFT', () => {
        const bob = { id: 'bob', name: 'Bob', email: 'bob@example.com' };
        const avatar = { isUsingCORS: true, src: 'https://example.com/bob.png' };

        it('does not restore a departed participant or replace the remaining lobby notification', async () => {
            const charlie = { id: 'charlie', name: 'Charlie' };
            const { store } = createTestStore({
                'features/lobby': { knockingParticipants: [ charlie ] }
            });

            vi.mocked(getFirstLoadableAvatarUrl).mockResolvedValueOnce(avatar);
            store.dispatch({ type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED, participant: bob });
            store.dispatch({ type: KNOCKING_PARTICIPANT_LEFT, id: bob.id });
            mocks.showNotification.mockClear();

            await Promise.resolve();

            expect(store.getState()['features/lobby'].knockingParticipants).toEqual([ charlie ]);
            expect(mocks.showNotification).not.toHaveBeenCalled();
        });

        it('ignores an avatar that resolves after leaving the conference', async () => {
            const { store } = createTestStore();

            vi.mocked(getFirstLoadableAvatarUrl).mockResolvedValueOnce(avatar);
            store.dispatch({ type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED, participant: bob });
            store.dispatch({ type: CONFERENCE_LEFT });

            await Promise.resolve();

            expect(store.getState()['features/lobby'].knockingParticipants).toEqual([]);
        });

        it('drops the result of a lookup with the old email', async () => {
            const { store } = createTestStore();
            const updatedBob = { ...bob, email: 'new@example.com' };
            const newAvatar = 'https://example.com/new.png';

            vi.mocked(getFirstLoadableAvatarUrl)
                .mockResolvedValueOnce(avatar)
                .mockResolvedValueOnce({ ...avatar, src: newAvatar });
            store.dispatch({ type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED, participant: bob });
            store.dispatch({ type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED, participant: updatedBob });

            await Promise.resolve();

            expect(mocks.participantIsKnockingOrUpdated).toHaveBeenCalledTimes(1);
            expect(store.getState()['features/lobby'].knockingParticipants).toEqual([ {
                ...updatedBob,
                isUsingCORS: true,
                loadableAvatarUrl: newAvatar
            } ]);
        });

        it('updates store first, shows single-participant notification with chat/admit/reject handlers, and resolves avatar', async () => {
            const participant = { id: 'k1', name: 'Alice' } as IKnockingParticipant;

            vi.mocked(showLobbyChatButton).mockImplementation(() => () => true);
            vi.mocked(getFirstLoadableAvatarUrl).mockResolvedValue({
                isUsingCORS: true,
                src: 'https://example.com/avatar.png'
            } as never);

            const { passedToNext, store } = createTestStore();

            store.dispatch({ participant, type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED });

            await Promise.resolve();

            expect(passedToNext).toContainEqual({ participant, type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED });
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

            const notificationProps = mocks.showNotification.mock.calls[0][0] as {
                customActionHandler: Array<() => void>;
            };

            // Admit handler
            notificationProps.customActionHandler[0]();
            expect(mocks.hideNotification).toHaveBeenCalledWith(LOBBY_NOTIFICATION_ID);
            expect(mocks.approveKnockingParticipant).toHaveBeenCalledWith('k1');

            // Chat handler
            notificationProps.customActionHandler[1]();
            expect(mocks.handleLobbyChatInitialized).toHaveBeenCalledWith('k1');
            expect(mocks.openChat).toHaveBeenCalledWith({}, false);

            // Reject handler
            notificationProps.customActionHandler[2]();
            expect(mocks.rejectKnockingParticipant).toHaveBeenCalledWith('k1');

            expect(mocks.participantIsKnockingOrUpdated).toHaveBeenCalledWith({
                id: 'k1',
                isUsingCORS: true,
                loadableAvatarUrl: 'https://example.com/avatar.png'
            });
        });

        it('omits chat button when showLobbyChatButton is false', () => {
            const participant = { id: 'k1', name: 'Alice' } as IKnockingParticipant;
            const { store } = createTestStore();

            store.dispatch({ participant, type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED });

            expect(mocks.showNotification).toHaveBeenCalledWith(expect.objectContaining({
                customActionNameKey: [
                    'participantsPane.actions.admit',
                    'participantsPane.actions.reject'
                ]
            }), NOTIFICATION_TIMEOUT_TYPE.STICKY);
        });

        it('shows multi-participant notification with viewLobby handler and hides notification when last participant leaves', () => {
            const p1 = { id: 'k1', name: 'Alice' } as IKnockingParticipant;
            const p2 = { id: 'k2', name: 'Bob' } as IKnockingParticipant;

            const { passedToNext, store } = createTestStore({
                'features/lobby': { knockingParticipants: [ p1 ] }
            });

            store.dispatch({ participant: p2, type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED });

            expect(mocks.showNotification).toHaveBeenCalledWith(expect.objectContaining({
                customActionNameKey: [ 'notify.viewLobby' ],
                customActionType: [ BUTTON_TYPES.PRIMARY ],
                descriptionKey: 'notify.participantsWantToJoin',
                icon: NOTIFICATION_ICON.PARTICIPANTS,
                title: 'notify.waitingParticipants:2',
                uid: LOBBY_NOTIFICATION_ID
            }), NOTIFICATION_TIMEOUT_TYPE.STICKY);

            const multiProps = mocks.showNotification.mock.calls[0][0] as {
                customActionHandler: Array<() => void>;
            };

            multiProps.customActionHandler[0]();
            expect(mocks.hideNotification).toHaveBeenCalledWith(LOBBY_NOTIFICATION_ID);
            expect(mocks.openParticipantsPane).toHaveBeenCalledTimes(1);

            // Viewing the lobby closed the notification, so it doesn't come back for the one who still waits.
            store.dispatch({ id: 'k1', type: KNOCKING_PARTICIPANT_LEFT });
            expect(mocks.showNotification).toHaveBeenCalledTimes(1);

            mocks.hideNotification.mockClear();
            store.dispatch({ id: 'k2', type: KNOCKING_PARTICIPANT_LEFT });
            expect(passedToNext).toContainEqual({ id: 'k2', type: KNOCKING_PARTICIPANT_LEFT });
            expect(mocks.hideNotification).toHaveBeenLastCalledWith(LOBBY_NOTIFICATION_ID);
        });

        describe('with two participants waiting', () => {
            const alice = { id: 'k1', name: 'Alice' };
            const carol = { id: 'k2', name: 'Carol' };
            const waiting = { 'features/lobby': { knockingParticipants: [ alice, carol ] } };
            const pending = {
                ...waiting,
                'features/notifications': { notifications: [ createNotification({}) ] }
            };

            it.each([
                [ 'leaves', { id: alice.id, type: KNOCKING_PARTICIPANT_LEFT }, 'Carol' ],
                [
                    'is updated',
                    { participant: { ...alice, name: 'Alicia' }, type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED },
                    'notify.waitingParticipants:2'
                ]
            ])('updates a pending notification but does not reopen a dismissed one when one %s', (_name, action, title) => {
                createTestStore(waiting).store.dispatch(action);
                expect(mocks.showNotification).not.toHaveBeenCalled();

                createTestStore(pending).store.dispatch(action);
                expect(mocks.showNotification).toHaveBeenCalledExactlyOnceWith(
                    expect.objectContaining({ title }), NOTIFICATION_TIMEOUT_TYPE.STICKY);
            });

            it.each([
                [ 'web', false, 1 ],
                [ 'web', true, 0 ],
                [ 'ReactNative', true, 1 ]
            ])('handles a new participant on %s with the participants pane open: %s', (product, paneOpen, shown) => {
                vi.stubGlobal('navigator', { product });
                vi.mocked(getParticipantsPaneOpen).mockReturnValue(paneOpen);

                createTestStore(waiting).store.dispatch({
                    participant: { id: 'k3', name: 'Dave' },
                    type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED
                });

                expect(mocks.showNotification).toHaveBeenCalledTimes(shown);
            });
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

        it.each([
            [ 'LOBBY-ENABLED', true, 'lobby.notificationLobbyEnabled' ],
            [ 'LOBBY-ENABLED', false, 'lobby.notificationLobbyDisabled' ],
            [ 'LOBBY-ACCESS-GRANTED', undefined, 'lobby.notificationLobbyAccessGranted' ],
            [ 'LOBBY-ACCESS-DENIED', undefined, 'lobby.notificationLobbyAccessDenied' ]
        ])('shows notification for %s (value=%s) with MEDIUM timeout outside test mode', (event, value, descriptionKey) => {
            const { store } = createTestStore();

            store.dispatch({
                data: { event, name: 'Bob', type: 'lobby-notify', value },
                participant: { _id: 'mod-1', isModerator: () => true },
                type: ENDPOINT_MESSAGE_RECEIVED
            });

            expect(mocks.showNotification).toHaveBeenCalledWith({
                descriptionArguments: {
                    originParticipantName: 'Name(mod-1)',
                    targetParticipantName: 'Bob'
                },
                descriptionKey,
                titleKey: 'lobby.notificationTitle'
            }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM);
        });

        it('uses STICKY timeout in test mode', () => {
            vi.mocked(isTestModeEnabled).mockReturnValue(true);
            const { store } = createTestStore();

            store.dispatch({
                data: { event: 'LOBBY-ACCESS-GRANTED', name: 'Bob', type: 'lobby-notify' },
                participant: { _id: 'mod-1', isModerator: () => true },
                type: ENDPOINT_MESSAGE_RECEIVED
            });

            expect(mocks.showNotification).toHaveBeenCalledWith(
                expect.objectContaining({ descriptionKey: 'lobby.notificationLobbyAccessGranted' }),
                NOTIFICATION_TIMEOUT_TYPE.STICKY
            );
        });
    });

    describe('StateListenerRegistry conference listeners', () => {
        const createConference = () => {
            const listeners = new Map<string, Function>();
            const conference = {
                on: vi.fn((event: string, cb: Function) => listeners.set(event, cb))
            } as unknown as NonNullable<IReduxState['features/base/conference']['conference']>;

            return { conference, listeners };
        };

        it('registers lobby listeners once on a conference that directly replaces another', () => {
            const first = createConference().conference;
            const second = createConference().conference;
            const { updateState } = createTestStore({}, true);

            updateState({ 'features/base/conference': { conference: first } });
            updateState({ 'features/base/conference': { conference: second } });
            expect(second.on).toHaveBeenCalledTimes(4);

            updateState({ 'features/base/conference': { conference: undefined } });
            updateState({ 'features/base/conference': { conference: first } });
            expect(first.on).toHaveBeenCalledTimes(4);
        });

        it.each([
            [ 'left', undefined ],
            [ 'replaced', createConference().conference ]
        ])('ignores events from a conference that was %s', (_label, current) => {
            const notifyKnockingParticipant = vi.fn();

            vi.stubGlobal('APP', { API: { notifyKnockingParticipant } });

            const { conference, listeners } = createConference();
            const { passedToNext, store, updateState } = createTestStore({}, true);
            const bob = { id: 'bob', name: 'Bob' };

            updateState({ 'features/base/conference': { conference } });
            updateState({
                'features/base/conference': { conference: current },
                'features/base/settings': { soundsParticipantKnocking: true },
                'features/lobby': { knockingParticipants: [ bob ] }
            });
            passedToNext.length = 0;

            listeners.get(JitsiConferenceEvents.MEMBERS_ONLY_CHANGED)?.(true);
            listeners.get(JitsiConferenceEvents.LOBBY_USER_JOINED)?.('stale', 'Stale');
            listeners.get(JitsiConferenceEvents.LOBBY_USER_UPDATED)?.('bob', { name: 'Stale' });
            listeners.get(JitsiConferenceEvents.LOBBY_USER_LEFT)?.('bob');

            expect(listeners.size).toBe(4);
            expect(passedToNext).toEqual([]);
            expect(notifyKnockingParticipant).not.toHaveBeenCalled();
            expect(store.getState()['features/lobby'].knockingParticipants).toEqual([ bob ]);
        });

        it('keeps the lobby chat open until its recipient leaves', () => {
            const { conference, listeners } = createConference();
            const { store, updateState } = createTestStore({}, true);
            const bob = { id: 'bob', name: 'Bob' };

            updateState({
                'features/base/conference': { conference },
                'features/lobby': { knockingParticipants: [ bob, { id: 'charlie', name: 'Charlie' } ] }
            });
            store.dispatch({ type: SET_LOBBY_CHAT_RECIPIENT, participant: bob, open: true });

            const leave = listeners.get(JitsiConferenceEvents.LOBBY_USER_LEFT);

            leave?.('charlie');
            leave?.('charlie');
            expect(store.getState()['features/lobby'].knockingParticipants).toEqual([ bob ]);
            expect(store.getState()['features/chat']).toMatchObject({
                isLobbyChatActive: true,
                isOpen: true,
                lobbyMessageRecipient: bob
            });
            expect(mocks.updateLobbyParticipantOnLeave).toHaveBeenCalledWith('charlie');

            leave?.('bob');
            expect(store.getState()['features/chat']).toMatchObject({
                isLobbyChatActive: false,
                isOpen: false,
                lobbyMessageRecipient: undefined
            });
        });

        it('registers lobby listeners on conference change and handles all lobby events', () => {
            const notifyKnockingParticipant = vi.fn();

            vi.stubGlobal('APP', { API: { notifyKnockingParticipant } });

            const { conference, listeners } = createConference();
            const { updateState } = createTestStore({}, true);

            updateState({
                'features/base/conference': { conference },
                'features/base/settings': { soundsParticipantKnocking: true }
            });

            listeners.get(JitsiConferenceEvents.MEMBERS_ONLY_CHANGED)?.(true);
            expect(mocks.setLobbyModeEnabled).toHaveBeenCalledWith(true);
            expect(mocks.setLobbyMessageListener).toHaveBeenCalledTimes(1);

            listeners.get(JitsiConferenceEvents.MEMBERS_ONLY_CHANGED)?.(false);
            expect(mocks.setLobbyModeEnabled).toHaveBeenCalledWith(false);
            expect(mocks.setLobbyMessageListener).toHaveBeenCalledTimes(1);

            listeners.get(JitsiConferenceEvents.LOBBY_USER_JOINED)?.('k1', 'Alice');
            expect(mocks.participantIsKnockingOrUpdated).toHaveBeenCalledWith({ id: 'k1', name: 'Alice' });
            expect(mocks.playSound).toHaveBeenCalledWith(KNOCKING_PARTICIPANT_SOUND_ID);
            expect(notifyKnockingParticipant).toHaveBeenCalledWith({ id: 'k1', name: 'Alice' });
            expect(mocks.showNotification).toHaveBeenCalledTimes(1);
            expect(mocks.showNotification).toHaveBeenCalledWith(
                expect.objectContaining({ title: 'Alice' }),
                NOTIFICATION_TIMEOUT_TYPE.STICKY
            );

            vi.clearAllMocks();
            vi.mocked(getParticipantsPaneOpen).mockReturnValue(true);
            updateState({
                'features/base/conference': { conference },
                'features/base/settings': { soundsParticipantKnocking: false }
            });

            listeners.get(JitsiConferenceEvents.LOBBY_USER_JOINED)?.('k2', 'Bob');
            expect(mocks.playSound).not.toHaveBeenCalled();
            expect(mocks.showNotification).not.toHaveBeenCalled();

            listeners.get(JitsiConferenceEvents.LOBBY_USER_UPDATED)?.('k1', { name: 'Alice Updated' });
            expect(mocks.participantIsKnockingOrUpdated).toHaveBeenCalledWith({
                id: 'k1',
                name: 'Alice Updated'
            });

            listeners.get(JitsiConferenceEvents.LOBBY_USER_LEFT)?.('k1');
            expect(mocks.knockingParticipantLeft).toHaveBeenCalledWith('k1');
            expect(mocks.removeLobbyChatParticipant).not.toHaveBeenCalled();
            expect(mocks.updateLobbyParticipantOnLeave).toHaveBeenCalledWith('k1');
        });
    });
});
