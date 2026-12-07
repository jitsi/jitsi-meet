import { AnyAction, Middleware, applyMiddleware, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../base/app/actionTypes';
import { IParticipant } from '../base/participants/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';

import {
    ADD_MESSAGE,
    CLEAR_CHAT_STATE,
    CLOSE_CHAT,
    OPEN_CHAT,
    SET_FOCUSED_TAB
} from './actionTypes';
import {
    ChatTabs,
    INCOMING_MSG_SOUND_ID,
    MESSAGE_TYPE_REMOTE
} from './constants';
import './middleware';
import { IMessage } from './types';

interface IStoreProvider {
    getState?: () => IReduxState;
}

interface ITestStoreOptions {
    subscribeListeners?: boolean;
}

type Stateful = IReduxState | (() => IReduxState) | IStoreProvider;

/**
 * Resolves either a plain state object, getState function, or Redux store to IReduxState.
 *
 * @param {Stateful} stateful - State, getState callback, or store.
 * @returns {IReduxState}
 */
function resolveState(stateful: Stateful): IReduxState {
    if (typeof stateful === 'function') {
        return stateful();
    }

    if (stateful && typeof (stateful as IStoreProvider).getState === 'function') {
        return (stateful as Required<IStoreProvider>).getState();
    }

    return stateful as IReduxState;
}

const mocks = vi.hoisted(() => ({
    addGif: vi.fn((participantId: string, gifUrl: string) => ({
        gifUrl,
        participantId,
        type: 'MOCK_ADD_GIF'
    })),
    arePollsDisabled: vi.fn(() => false),
    extractGifURL: vi.fn(() => 'https://example.com/cat.gif'),
    getGifDisplayMode: vi.fn(() => 'tile'),
    isCCTabEnabled: vi.fn(() => true),
    isFileSharingEnabled: vi.fn(() => true),
    isGifEnabled: vi.fn(() => false),
    isGifMessage: vi.fn(() => false),
    isJwtFeatureEnabled: vi.fn((_state: IReduxState, _feature: string, fallback = false) => fallback),
    isPrivateChatEnabled: vi.fn(() => true),
    openChat: vi.fn((participant?: Object, _disablePolls?: boolean) => ({ participant, type: OPEN_CHAT })),
    openDialog: vi.fn((_id: string, component: unknown, props?: Object) => ({
        component,
        props,
        type: 'MOCK_OPEN_DIALOG'
    })),
    playSound: vi.fn((soundId: string) => ({ soundId, type: 'MOCK_PLAY_SOUND' })),
    pushReactions: vi.fn((reactions: string[]) => ({ reactions, type: 'MOCK_PUSH_REACTIONS' })),
    registerSound: vi.fn((soundId: string, file: string) => ({ file, soundId, type: 'MOCK_REGISTER_SOUND' })),
    resetUnreadPollsCount: vi.fn(() => ({ type: 'MOCK_RESET_UNREAD_POLLS_COUNT' })),
    showMessageNotification: vi.fn((props: Object, timeout: number) => ({
        props,
        timeout,
        type: 'MOCK_SHOW_MESSAGE_NOTIFICATION'
    })),
    showToolbox: vi.fn((timeout?: number) => ({ timeout, type: 'MOCK_SHOW_TOOLBOX' })),
    unregisterSound: vi.fn((soundId: string) => ({ soundId, type: 'MOCK_UNREGISTER_SOUND' }))
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (stateful: Stateful) => resolveState(stateful)['features/base/conference']?.conference
}));

vi.mock('../base/dialog/actions', () => ({
    openDialog: mocks.openDialog
}));

vi.mock('../base/i18n/dateUtil', () => ({
    getLocalizedDateFormatter: () => ({
        format: () => '12:00'
    })
}));

vi.mock('../base/i18n/i18next', () => ({
    default: {
        t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key
    }
}));

vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: mocks.isJwtFeatureEnabled
}));

vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceErrors: {
        CHAT_ERROR: 'conference.chatError'
    },
    JitsiConferenceEvents: {
        CONFERENCE_ERROR: 'conference.error',
        MESSAGE_CORRECTED: 'conference.messageCorrected',
        MESSAGE_MODERATED: 'conference.messageModerated',
        MESSAGE_MODERATION_SUPPORTED_CHANGED: 'conference.messageModerationSupportedChanged',
        MESSAGE_RECEIVED: 'conference.messageReceived',
        MESSAGE_RETRACTED: 'conference.messageRetracted',
        PRIVATE_MESSAGE_RECEIVED: 'conference.privateMessageReceived',
        REACTION_RECEIVED: 'conference.reactionReceived'
    }
}));

vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: (stateful: Stateful) => resolveState(stateful)['features/base/participants']?.local,
    getParticipantById: (stateful: Stateful, id: string) => {
        const participants = resolveState(stateful)['features/base/participants'];

        if (participants?.local?.id === id) {
            return participants.local;
        }

        return participants?.remote?.get(id);
    },
    getParticipantDisplayName: (stateful: Stateful, id: string) => {
        const participants = resolveState(stateful)['features/base/participants'];
        const participant = participants?.local?.id === id
            ? participants.local
            : participants?.remote?.get(id);

        return participant?.name ?? 'Fellow Jitster';
    },
    isLocalParticipantModerator: (stateful: Stateful) =>
        resolveState(stateful)['features/base/participants']?.local?.role === 'moderator',
    isPrivateChatEnabled: mocks.isPrivateChatEnabled
}));

vi.mock('../base/sounds/actions', () => ({
    playSound: mocks.playSound,
    registerSound: mocks.registerSound,
    unregisterSound: mocks.unregisterSound
}));

vi.mock('../conference/functions.any', () => ({
    arePollsDisabled: mocks.arePollsDisabled
}));

vi.mock('../custom-panel/functions', () => ({
    getCustomPanelWidth: () => 0
}));

vi.mock('../file-sharing/functions.any', () => ({
    isFileSharingEnabled: mocks.isFileSharingEnabled
}));

vi.mock('../gifs/actions', () => ({
    addGif: mocks.addGif
}));

vi.mock('../gifs/function.any', () => ({
    extractGifURL: mocks.extractGifURL,
    getGifDisplayMode: mocks.getGifDisplayMode,
    isGifEnabled: mocks.isGifEnabled,
    isGifMessage: mocks.isGifMessage
}));

vi.mock('../notifications/actions', () => ({
    showMessageNotification: mocks.showMessageNotification
}));

vi.mock('../notifications/constants', () => ({
    NOTIFICATION_TIMEOUT_TYPE: {
        MEDIUM: 'medium'
    }
}));

vi.mock('../participants-pane/functions', () => ({
    getParticipantsPaneWidth: () => 0
}));

vi.mock('../polls/actions', () => ({
    resetUnreadPollsCount: mocks.resetUnreadPollsCount
}));

vi.mock('../reactions/actions.any', () => ({
    pushReactions: mocks.pushReactions
}));

vi.mock('../reactions/constants', () => ({
    ENDPOINT_REACTION_NAME: 'endpoint_reaction',
    REACTIONS: {
        clap: { message: ':clap:' },
        heart: { message: ':heart:' },
        joy: { message: ':joy:' },
        like: { message: ':+1:' }
    }
}));

vi.mock('../reactions/functions.any', () => ({
    getReactionMessageFromBuffer: (reactions: string[]) => reactions.join(' '),
    isReactionsEnabled: (stateful: Stateful) => !resolveState(stateful)['features/base/config']?.disableReactions
}));

vi.mock('../subtitles/functions.any', () => ({
    isCCTabEnabled: mocks.isCCTabEnabled
}));

vi.mock('../toolbox/actions', () => ({
    showToolbox: mocks.showToolbox
}));

vi.mock('../visitors/functions', () => ({
    getDisplayName: (_state: IReduxState, fallback?: string) => fallback ?? 'Visitor'
}));

vi.mock('./actions', async () => {
    const actualAny = await vi.importActual<typeof import('./actions.any')>('./actions.any');

    return {
        ...actualAny,
        openChat: mocks.openChat
    };
});

vi.mock('./components', () => ({
    ChatPrivacyDialog: 'ChatPrivacyDialog'
}));

vi.mock('./logger', () => ({
    default: {
        debug: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn()
    }
}));

vi.mock('./sounds', () => ({
    INCOMING_MSG_SOUND_FILE: 'incomingMessage.mp3'
}));

vi.mock('./subscriber', () => ({}));

type ConferenceListeners = Map<string, (...args: unknown[]) => unknown>;

/**
 * Creates a fake JitsiConference with inspectable methods and captured event listeners.
 *
 * @returns {Object} Conference mock and listener map.
 */
function createMockConference() {
    const listeners: ConferenceListeners = new Map();
    const conference = {
        getParticipantById: vi.fn(),
        isModerationSupported: vi.fn(() => false),
        moderateMessage: vi.fn(),
        myLobbyUserId: vi.fn(() => 'lobby-local-id'),
        on: vi.fn((event: string, listener: (...args: unknown[]) => unknown) => {
            listeners.set(event, listener);
        }),
        sendLobbyMessage: vi.fn(),
        sendLobbyMessageRetraction: vi.fn(),
        sendMessageCorrection: vi.fn(),
        sendMessageRetraction: vi.fn(),
        sendPrivateTextMessage: vi.fn(),
        sendReaction: vi.fn(),
        sendTextMessage: vi.fn()
    };

    return {
        conference,
        listeners
    };
}

/**
 * Creates a Redux test store wired with MiddlewareRegistry and optional StateListenerRegistry.
 *
 * @param {Partial<IReduxState>} initialState - Initial state slices for testing.
 * @param {ITestStoreOptions} options - Test store configuration.
 * @returns {Object} Store helpers for dispatching and inspecting passed actions.
 */
function createTestStore(
        initialState: Partial<IReduxState> = {},
        options: ITestStoreOptions = {}
) {
    const passedToNext: AnyAction[] = [];
    const defaultState: Partial<IReduxState> = {
        'features/base/conference': { conference: undefined } as unknown as IReduxState['features/base/conference'],
        'features/base/config': {} as unknown as IReduxState['features/base/config'],
        'features/base/jwt': {} as unknown as IReduxState['features/base/jwt'],
        'features/base/participants': {
            local: { id: 'local-1', local: true, name: 'Local User', role: 'participant' } as IParticipant,
            remote: new Map()
        } as unknown as IReduxState['features/base/participants'],
        'features/base/settings': {
            soundsIncomingMessage: true,
            userSelectedNotifications: {
                'notify.chatMessages': true
            }
        } as unknown as IReduxState['features/base/settings'],
        'features/chat': {
            focusedTab: ChatTabs.CHAT,
            isLobbyChatActive: false,
            isOpen: false,
            lastPrivateMessageId: '',
            lastReadMessage: undefined,
            lobbyMessageRecipient: undefined,
            messageModerationSupported: false,
            messages: [],
            moderatedMessages: new Map(),
            nbUnreadMessages: 0,
            pendingModerations: {},
            privateMessageRecipient: undefined
        } as unknown as IReduxState['features/chat'],
        'features/dynamic-branding': {
            groupChatRequiresPermission: false
        } as unknown as IReduxState['features/dynamic-branding'],
        'features/lobby': {
            knockingParticipants: []
        } as unknown as IReduxState['features/lobby'],
        'features/polls': { unreadMessagesCount: 0 } as unknown as IReduxState['features/polls']
    };

    let currentState: Partial<IReduxState> = {
        ...defaultState,
        ...initialState,
        'features/chat': {
            ...defaultState['features/chat'],
            ...initialState['features/chat']
        } as unknown as IReduxState['features/chat']
    };

    const thunkMiddleware: Middleware = ({ dispatch, getState }) => next => action => {
        if (typeof action === 'function') {
            return action(dispatch, getState);
        }

        return next(action);
    };

    const recorderMiddleware: Middleware = () => next => action => {
        passedToNext.push(action as AnyAction);

        return next(action);
    };

    const reducer = (state: Partial<IReduxState> = currentState, action: AnyAction) => {
        if (action.type === 'TEST_SET_STATE') {
            currentState = {
                ...state,
                ...action.state
            };

            return currentState;
        }

        return state;
    };

    const store = createStore(
        reducer,
        currentState,
        applyMiddleware(thunkMiddleware, ...MiddlewareRegistry._elements, recorderMiddleware)
    );

    if (options.subscribeListeners) {
        StateListenerRegistry.subscribe(store);
    }

    return {
        passedToNext,
        store,
        updateState: (patch: Partial<IReduxState>) => {
            store.dispatch({
                state: patch,
                type: 'TEST_SET_STATE'
            });
        }
    };
}

/**
 * Creates a chat message fixture for middleware tests.
 *
 * @param {Partial<IMessage>} overrides - Properties to override.
 * @returns {IMessage}
 */
function createMessage(overrides: Partial<IMessage> = {}): IMessage {
    return {
        displayName: 'Remote User',
        isReaction: false,
        lobbyChat: false,
        message: 'Hello',
        messageId: 'msg-1',
        messageType: MESSAGE_TYPE_REMOTE,
        participantId: 'remote-1',
        privateMessage: false,
        reactions: new Map(),
        recipient: 'Local User',
        timestamp: 1000,
        ...overrides
    };
}

describe('chat/middleware', () => {
    let notifyChatUpdated: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.arePollsDisabled.mockReturnValue(false);
        mocks.isCCTabEnabled.mockReturnValue(true);
        mocks.isFileSharingEnabled.mockReturnValue(true);
        mocks.isGifEnabled.mockReturnValue(false);
        mocks.isGifMessage.mockReturnValue(false);
        mocks.getGifDisplayMode.mockReturnValue('tile');
        mocks.isJwtFeatureEnabled.mockImplementation((_s, _f, fallback = false) => fallback);
        mocks.isPrivateChatEnabled.mockReturnValue(true);

        notifyChatUpdated = vi.fn();
        vi.stubGlobal('APP', {
            API: {
                notifyChatUpdated,
                notifyReceivedChatMessage: vi.fn(),
                notifySendingChatMessage: vi.fn()
            }
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    describe('ADD_MESSAGE, APP_WILL_MOUNT, APP_WILL_UNMOUNT & CLOSE_CHAT', () => {
        it('forces hasRead=false for reaction messages and updates unread count via APP.API', () => {
            const { passedToNext, store } = createTestStore({
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    isOpen: false,
                    messages: [ createMessage({ messageId: 'm0' }) ]
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({
                displayName: 'Alice',
                hasRead: true,
                isReaction: true,
                message: 'ðŸ‘',
                messageType: MESSAGE_TYPE_REMOTE,
                type: ADD_MESSAGE
            });

            const passed = passedToNext.find(a => a.type === ADD_MESSAGE);

            expect(passed?.hasRead).toBe(false);
            expect(notifyChatUpdated).toHaveBeenCalledWith(1, false);
        });

        it('increments unread count for unread regular messages and resets to 0 when read', () => {
            const { store } = createTestStore({
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    isOpen: false,
                    messages: [ createMessage({ messageId: 'm0' }) ]
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({
                hasRead: false,
                isReaction: false,
                message: 'Second',
                type: ADD_MESSAGE
            });
            expect(notifyChatUpdated).toHaveBeenCalledWith(2, false);

            store.dispatch({
                hasRead: true,
                isReaction: false,
                message: 'Read',
                type: ADD_MESSAGE
            });
            expect(notifyChatUpdated).toHaveBeenLastCalledWith(0, false);
        });

        it('registers and unregisters the incoming message sound on mount and unmount', () => {
            const { store } = createTestStore();

            store.dispatch({ type: APP_WILL_MOUNT });
            expect(mocks.registerSound).toHaveBeenCalledWith(INCOMING_MSG_SOUND_ID, 'incomingMessage.mp3');

            store.dispatch({ type: APP_WILL_UNMOUNT });
            expect(mocks.unregisterSound).toHaveBeenCalledWith(INCOMING_MSG_SOUND_ID);
        });

        it('resets unread polls count on CLOSE_CHAT only when POLLS tab is focused', () => {
            const pollsStore = createTestStore({
                'features/chat': {
                    focusedTab: ChatTabs.POLLS,
                    isOpen: true,
                    messages: []
                } as unknown as IReduxState['features/chat']
            });

            pollsStore.store.dispatch({ type: CLOSE_CHAT });

            expect(mocks.resetUnreadPollsCount).toHaveBeenCalledTimes(1);
            expect(notifyChatUpdated).toHaveBeenCalledWith(0, false);

            vi.clearAllMocks();

            const chatStore = createTestStore({
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    isOpen: true,
                    messages: []
                } as unknown as IReduxState['features/chat']
            });

            chatStore.store.dispatch({ type: CLOSE_CHAT });

            expect(mocks.resetUnreadPollsCount).not.toHaveBeenCalled();
            expect(notifyChatUpdated).toHaveBeenCalledWith(0, false);
        });
    });

    describe('SET_FOCUSED_TAB & OPEN_CHAT', () => {
        it('skips tab side effects when SET_FOCUSED_TAB targets disabled tabs', () => {
            mocks.arePollsDisabled.mockReturnValue(true);
            mocks.isFileSharingEnabled.mockReturnValue(false);
            mocks.isCCTabEnabled.mockReturnValue(false);
            mocks.isPrivateChatEnabled.mockReturnValue(false);

            const { store } = createTestStore({
                'features/base/config': {
                    disableChat: true
                } as unknown as IReduxState['features/base/config']
            });

            store.dispatch({ tabId: ChatTabs.POLLS, type: SET_FOCUSED_TAB });
            store.dispatch({ tabId: ChatTabs.FILE_SHARING, type: SET_FOCUSED_TAB });
            store.dispatch({ tabId: ChatTabs.CLOSED_CAPTIONS, type: SET_FOCUSED_TAB });
            store.dispatch({ tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });

            expect(mocks.resetUnreadPollsCount).not.toHaveBeenCalled();
            expect(notifyChatUpdated).not.toHaveBeenCalled();
        });

        it('switches to enabled tab and resets polls count when POLLS is focused', () => {
            const { passedToNext, store } = createTestStore();

            store.dispatch({ tabId: ChatTabs.POLLS, type: SET_FOCUSED_TAB });

            expect(passedToNext).toContainEqual({ tabId: ChatTabs.POLLS, type: SET_FOCUSED_TAB });
            expect(mocks.resetUnreadPollsCount).toHaveBeenCalledTimes(1);
        });

        it('skips OPEN_CHAT notification when CHAT tab is disabled', () => {
            mocks.arePollsDisabled.mockReturnValue(true);
            mocks.isPrivateChatEnabled.mockReturnValue(false);

            const { store } = createTestStore({
                'features/base/config': {
                    disableChat: true
                } as unknown as IReduxState['features/base/config']
            });

            store.dispatch({ type: OPEN_CHAT });

            expect(notifyChatUpdated).not.toHaveBeenCalled();
        });

        it('attaches existing privateMessageRecipient on OPEN_CHAT when group chat is restricted and private chat is enabled', () => {
            const recipient = { id: 'p-2', name: 'Bob' } as IParticipant;
            const { passedToNext, store } = createTestStore({
                'features/base/participants': {
                    local: { id: 'local-1', local: true, name: 'Local User', role: 'participant' } as IParticipant,
                    remote: new Map([ [ 'p-2', recipient ] ])
                } as unknown as IReduxState['features/base/participants'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    groupChatWithPermissions: true,
                    messages: [],
                    privateChatWithPermissions: false,
                    privateMessageRecipient: recipient
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({ type: OPEN_CHAT });

            expect(passedToNext).toContainEqual({
                participant: recipient,
                type: OPEN_CHAT
            });
            expect(notifyChatUpdated).toHaveBeenCalledWith(0, true);
        });

        it('opens POLLS tab on OPEN_CHAT and notifies with unread chat count', () => {
            const { passedToNext, store } = createTestStore({
                'features/chat': {
                    focusedTab: ChatTabs.POLLS,
                    messages: [ createMessage({ messageId: 'unread-1' }) ]
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({ type: OPEN_CHAT });

            expect(passedToNext).toContainEqual({ type: OPEN_CHAT });
            expect(mocks.resetUnreadPollsCount).toHaveBeenCalledTimes(1);
            expect(notifyChatUpdated).toHaveBeenCalledWith(1, true);
        });
    });

    describe('StateListenerRegistry subscriptions', () => {
        it('clears chat state and closes chat when current conference changes, and shows toolbox when chat opens', () => {
            const { conference: conf1 } = createMockConference();
            const { conference: conf2 } = createMockConference();
            const { passedToNext, updateState } = createTestStore(
                {
                    'features/base/conference': {
                        conference: conf1
                    } as unknown as IReduxState['features/base/conference']
                },
                { subscribeListeners: true }
            );

            updateState({
                'features/base/conference': {
                    conference: conf2
                } as unknown as IReduxState['features/base/conference'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    isOpen: true,
                    messages: [],
                    pendingModerations: {}
                } as unknown as IReduxState['features/chat']
            });

            expect(passedToNext).toContainEqual({ type: CLOSE_CHAT });
            expect(passedToNext).toContainEqual({ type: CLEAR_CHAT_STATE });
            expect(mocks.showToolbox).toHaveBeenCalledTimes(1);
        });
    });
});
