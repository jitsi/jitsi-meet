import { AnyAction, Middleware, Reducer, applyMiddleware, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../base/app/actionTypes';
import {
    CONFERENCE_JOINED,
    ENDPOINT_MESSAGE_RECEIVED,
    NON_PARTICIPANT_MESSAGE_RECEIVED
} from '../base/conference/actionTypes';
import {
    PARTICIPANT_JOINED,
    PARTICIPANT_LEFT,
    PARTICIPANT_UPDATED
} from '../base/participants/actionTypes';
import { FakeParticipant, IParticipant } from '../base/participants/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { ADD_REACTION_MESSAGE } from '../reactions/actionTypes';

import {
    ADD_MESSAGE,
    ADD_MESSAGE_REACTION,
    CLEAR_CHAT_STATE,
    CLOSE_CHAT,
    EDIT_MESSAGE,
    MODERATE_MESSAGE,
    NOTIFY_PRIVATE_RECIPIENTS_CHANGED,
    OPEN_CHAT,
    RETRACT_MESSAGE,
    SEND_MESSAGE,
    SEND_MESSAGE_EDIT,
    SEND_MESSAGE_MODERATION,
    SEND_MESSAGE_RETRACTION,
    SEND_REACTION,
    SET_FOCUSED_TAB,
    SET_MESSAGE_MODERATION_SUPPORTED,
    SET_PRIVATE_MESSAGE_RECIPIENT
} from './actionTypes';
import {
    CHAR_LIMIT,
    ChatTabs,
    INCOMING_MSG_SOUND_ID,
    LOBBY_CHAT_MESSAGE,
    MESSAGE_TYPE_ERROR,
    MESSAGE_TYPE_LOCAL,
    MESSAGE_TYPE_REMOTE,
    MESSAGE_TYPE_SYSTEM,
    MODERATE_CHAT_MESSAGE
} from './constants';
import { getUnreadCount } from './functions';
import { handleLobbyMessageReceived, handleLobbyMessageRetracted } from './middleware';
import './reducer';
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
    isPrivateChatEnabled: mocks.isPrivateChatEnabled,
    isVoiceAgentParticipant: (participant?: IParticipant) => participant?.fakeParticipant === FakeParticipant.Agent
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
    let notifyReceivedChatMessage: ReturnType<typeof vi.fn>;
    let notifySendingChatMessage: ReturnType<typeof vi.fn>;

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
        notifyReceivedChatMessage = vi.fn();
        notifySendingChatMessage = vi.fn();
        vi.stubGlobal('APP', {
            API: {
                notifyChatUpdated,
                notifyReceivedChatMessage,
                notifySendingChatMessage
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
                message: '👍',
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

        const createChatStore = (chatOverrides: Partial<IReduxState['features/chat']>) => {
            const chatReducer: Reducer<IReduxState['features/chat']> = ReducerRegistry._elements['features/chat'];
            const baseChat = chatReducer(undefined, { type: '@@INIT' });
            const initialState = {
                'features/base/config': {},
                'features/chat': {
                    ...baseChat,
                    ...chatOverrides
                },
                'features/dynamic-branding': {
                    groupChatRequiresPermission: false
                }
            } as IReduxState;
            const reducer = (state = initialState, action: AnyAction) => ({
                ...state,
                'features/chat': chatReducer(state['features/chat'], action)
            });

            return createStore(reducer, initialState, applyMiddleware(...MiddlewareRegistry._elements));
        };

        it.each([ ChatTabs.POLLS, ChatTabs.FILE_SHARING ])(
            'reports the remaining unread count when the panel is closed from the %s tab',
            focusedTab => {
                const message = createMessage({ messageId: 'remote-1' });
                const store = createChatStore({
                    focusedTab,
                    isOpen: true,
                    messages: [ message ],
                    unreadMessagesCount: 1
                });

                store.dispatch({ type: CLOSE_CHAT });

                const chatState = store.getState()['features/chat'];

                expect(chatState.isOpen).toBe(false);
                expect(chatState.lastReadMessage).toBeUndefined();
                expect(chatState.unreadMessagesCount).toBe(1);
                expect(getUnreadCount(store.getState())).toBe(1);
                expect(notifyChatUpdated).toHaveBeenLastCalledWith(1, false);

                store.dispatch({ tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
                store.dispatch({ type: OPEN_CHAT });

                expect(store.getState()['features/chat'].unreadMessagesCount).toBe(0);
                expect(getUnreadCount(store.getState())).toBe(0);
                expect(notifyChatUpdated).toHaveBeenLastCalledWith(0, true);
            });

        it('reports zero unread messages when the panel is closed while the chat tab is visible', () => {
            const message = createMessage({ messageId: 'remote-1' });
            const store = createChatStore({
                focusedTab: ChatTabs.CHAT,
                isOpen: true,
                messages: [ message ],
                unreadMessagesCount: 1
            });

            store.dispatch({ type: CLOSE_CHAT });

            expect(store.getState()['features/chat'].unreadMessagesCount).toBe(0);
            expect(store.getState()['features/chat'].lastReadMessage).toBe(message);
            expect(getUnreadCount(store.getState())).toBe(0);
            expect(notifyChatUpdated).toHaveBeenLastCalledWith(0, false);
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

    describe('ENDPOINT_MESSAGE_RECEIVED & NON_PARTICIPANT_MESSAGE_RECEIVED', () => {
        it('moderates message on MODERATE_CHAT_MESSAGE only from moderator and truncates reason to CHAR_LIMIT', () => {
            const { passedToNext, store } = createTestStore();

            store.dispatch({
                data: { messageId: 'msg-1', reason: 'ignored', type: MODERATE_CHAT_MESSAGE },
                participant: { isModerator: () => false },
                type: ENDPOINT_MESSAGE_RECEIVED
            });
            expect(passedToNext.filter(a => a.type === MODERATE_MESSAGE)).toHaveLength(0);

            const longReason = 'x'.repeat(CHAR_LIMIT + 50);

            store.dispatch({
                data: { messageId: 'msg-1', reason: longReason, type: MODERATE_CHAT_MESSAGE },
                participant: { isModerator: () => true },
                type: ENDPOINT_MESSAGE_RECEIVED
            });

            expect(passedToNext).toContainEqual({
                messageId: 'msg-1',
                reason: 'x'.repeat(CHAR_LIMIT),
                type: MODERATE_MESSAGE
            });
        });

        it('deduplicates and caps endpoint reactions at 3 while ignoring disabled reactions', () => {
            const remoteUser = { id: 'user-1', name: 'Alice', role: 'participant' } as IParticipant;
            const endpointSender = {
                getId: () => 'user-1',
                isModerator: () => false
            };

            const disabledStore = createTestStore({
                'features/base/config': {
                    disableReactions: true
                } as unknown as IReduxState['features/base/config']
            });

            disabledStore.store.dispatch({
                data: { name: 'endpoint_reaction', reactions: [ 'joy' ], timestamp: 123 },
                participant: endpointSender,
                type: ENDPOINT_MESSAGE_RECEIVED
            });
            expect(mocks.pushReactions).not.toHaveBeenCalled();

            const { passedToNext, store } = createTestStore({
                'features/base/participants': {
                    local: { id: 'local-1', local: true },
                    remote: new Map([ [ 'user-1', remoteUser ] ])
                } as unknown as IReduxState['features/base/participants']
            });

            store.dispatch({
                data: {
                    name: 'endpoint_reaction',
                    reactions: [ 'joy', 'joy', 'invalid', 'like', 'clap', 'heart' ],
                    timestamp: 123
                },
                participant: endpointSender,
                type: ENDPOINT_MESSAGE_RECEIVED
            });

            expect(mocks.pushReactions).toHaveBeenCalledWith([ 'joy', 'like', 'clap' ]);
            expect(passedToNext.some(a => a.type === ADD_MESSAGE
                && a.isReaction === true
                && a.message === 'joy like clap')).toBe(true);
        });

        it('suppresses endpoint reaction chat message for non-moderators when group chat is restricted', () => {
            const remoteUser = { id: 'user-1', name: 'Alice', role: 'participant' } as IParticipant;
            const { passedToNext, store } = createTestStore({
                'features/base/participants': {
                    local: { id: 'local-1', local: true },
                    remote: new Map([ [ 'user-1', remoteUser ] ])
                } as unknown as IReduxState['features/base/participants'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    groupChatWithPermissions: true,
                    messages: []
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({
                data: { name: 'endpoint_reaction', reactions: [ 'joy' ], timestamp: 123 },
                participant: { getId: () => 'user-1', isModerator: () => false },
                type: ENDPOINT_MESSAGE_RECEIVED
            });

            expect(mocks.pushReactions).toHaveBeenCalledWith([ 'joy' ]);
            expect(passedToNext.filter(a => a.type === ADD_MESSAGE)).toHaveLength(0);

            store.dispatch({
                data: { name: 'endpoint_reaction', reactions: [ 'like' ], timestamp: 124 },
                participant: { getId: () => 'user-1', isModerator: () => true },
                type: ENDPOINT_MESSAGE_RECEIVED
            });

            expect(passedToNext.some(a => a.type === ADD_MESSAGE
                && a.isReaction === true
                && a.message === 'like')).toBe(true);
        });

        it('handles NON_PARTICIPANT_MESSAGE_RECEIVED for system messages and ignores MODERATE_CHAT_MESSAGE', () => {
            const { passedToNext, store } = createTestStore();

            store.dispatch({
                json: { messageId: 'm1', reason: 'spam', type: MODERATE_CHAT_MESSAGE },
                participantId: 'sys-1',
                type: NON_PARTICIPANT_MESSAGE_RECEIVED
            });
            expect(passedToNext.filter(a => a.type === MODERATE_MESSAGE)).toHaveLength(0);

            store.dispatch({
                json: { message: 'Welcome announcement', type: MESSAGE_TYPE_SYSTEM },
                participantId: 'sys-1',
                type: NON_PARTICIPANT_MESSAGE_RECEIVED
            });

            expect(passedToNext.some(a => a.type === ADD_MESSAGE
                && a.message === 'Welcome announcement'
                && a.messageType === MESSAGE_TYPE_REMOTE
                && a.privateMessage === true)).toBe(true);
        });
    });

    describe('PARTICIPANT_JOINED, PARTICIPANT_LEFT, and PARTICIPANT_UPDATED', () => {
        it('clears privateMessageRecipient on PARTICIPANT_LEFT when matching and notifies change', () => {
            const recipient = { id: 'p-2', name: 'Bob' } as IParticipant;
            const { passedToNext, store } = createTestStore({
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    messages: [],
                    privateMessageRecipient: recipient
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({
                participant: { id: 'p-2' },
                type: PARTICIPANT_LEFT
            });

            expect(passedToNext).toContainEqual({
                participant: undefined,
                type: SET_PRIVATE_MESSAGE_RECIPIENT
            });
            expect(passedToNext.some(a => a.type === NOTIFY_PRIVATE_RECIPIENTS_CHANGED)).toBe(true);
        });

        it('notifies private recipients changed on PARTICIPANT_UPDATED only when display name differs', () => {
            const { passedToNext, store } = createTestStore({
                'features/base/participants': {
                    local: { id: 'local-1', local: true, name: 'Local User' } as IParticipant,
                    remote: new Map([ [ 'p-2', { id: 'p-2', name: 'Bob' } as IParticipant ] ])
                } as unknown as IReduxState['features/base/participants']
            });

            store.dispatch({
                participant: { id: 'p-2', name: 'Bob' },
                type: PARTICIPANT_UPDATED
            });
            expect(passedToNext.filter(a => a.type === NOTIFY_PRIVATE_RECIPIENTS_CHANGED)).toHaveLength(0);

            store.dispatch({
                participant: { id: 'p-2', name: 'Bob Renamed' },
                type: PARTICIPANT_UPDATED
            });
            expect(passedToNext.filter(a => a.type === NOTIFY_PRIVATE_RECIPIENTS_CHANGED)).toHaveLength(1);
        });

        it('replays moderated messages after delay and retries on failure when local moderator sees participant join', () => {
            vi.useFakeTimers();
            const { conference } = createMockConference();

            conference.sendPrivateTextMessage.mockImplementationOnce(() => {
                throw new Error('transient');
            });

            const moderatedMsg = createMessage({
                isModerated: true,
                messageId: 'msg-delayed',
                moderationReason: 'spam'
            });
            const { passedToNext, store } = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/base/participants': {
                    local: { id: 'local-1', local: true, role: 'moderator' } as IParticipant,
                    remote: new Map()
                } as unknown as IReduxState['features/base/participants'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    messages: [ moderatedMsg ]
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({
                participant: { id: 'p-new', name: 'Newcomer' },
                type: PARTICIPANT_JOINED
            });

            expect(passedToNext.some(a => a.type === NOTIFY_PRIVATE_RECIPIENTS_CHANGED)).toBe(true);
            expect(conference.sendPrivateTextMessage).not.toHaveBeenCalled();

            vi.advanceTimersByTime(3000);
            expect(conference.sendPrivateTextMessage).toHaveBeenCalledTimes(1);

            vi.advanceTimersByTime(1000);
            expect(conference.sendPrivateTextMessage).toHaveBeenCalledTimes(2);
            expect(conference.sendPrivateTextMessage).toHaveBeenLastCalledWith(
                'p-new',
                JSON.stringify({
                    type: MODERATE_CHAT_MESSAGE,
                    messageId: 'msg-delayed',
                    reason: 'spam'
                }),
                'json-message'
            );
        });

        it('replays no moderated message to a voice agent', () => {
            vi.useFakeTimers();
            const { conference } = createMockConference();
            const { store } = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/base/participants': {
                    local: { id: 'local-1', local: true, role: 'moderator' } as IParticipant,
                    remote: new Map()
                } as unknown as IReduxState['features/base/participants'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    messages: [ createMessage({ isModerated: true, messageId: 'msg-1' }) ]
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({ participant: { id: 'p-new' }, type: PARTICIPANT_JOINED });
            store.dispatch({
                participant: { fakeParticipant: FakeParticipant.Agent, id: 'agent-support' },
                type: PARTICIPANT_JOINED
            });
            vi.advanceTimersByTime(3000);

            expect(conference.sendPrivateTextMessage.mock.calls.map(([ id ]) => id)).toEqual([ 'p-new' ]);
        });
    });

    describe('SEND_MESSAGE, SEND_MESSAGE_RETRACTION, SEND_MESSAGE_EDIT, SEND_REACTION, SEND_MESSAGE_MODERATION', () => {
        it('opens ChatPrivacyDialog before sending group message right after receiving a private message', () => {
            const { conference } = createMockConference();
            const { store } = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/base/participants': {
                    local: { id: 'local-1', local: true, name: 'Local User', role: 'participant' } as IParticipant,
                    remote: new Map([ [ 'remote-1', { id: 'remote-1', name: 'Remote User' } as IParticipant ] ])
                } as unknown as IReduxState['features/base/participants'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    messages: [
                        createMessage({
                            messageId: 'pm-1',
                            messageType: MESSAGE_TYPE_REMOTE,
                            participantId: 'remote-1',
                            privateMessage: true
                        })
                    ],
                    privateMessageRecipient: undefined
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({
                ignorePrivacy: false,
                message: 'Accidental public reply?',
                type: SEND_MESSAGE
            });

            expect(mocks.openDialog).toHaveBeenCalledWith(
                'ChatPrivacyDialog',
                'ChatPrivacyDialog',
                {
                    displayName: 'Remote User',
                    isFromVisitor: false,
                    message: 'Accidental public reply?',
                    participantID: 'remote-1'
                }
            );
            expect(conference.sendTextMessage).not.toHaveBeenCalled();

            store.dispatch({
                ignorePrivacy: true,
                message: 'Intentional public reply',
                type: SEND_MESSAGE
            });
            expect(notifySendingChatMessage).toHaveBeenCalledWith('Intentional public reply', false);
            expect(conference.sendTextMessage).toHaveBeenCalledWith(
                'Intentional public reply',
                undefined,
                undefined,
                expect.any(String)
            );
        });

        it('sends lobby and private messages and persists local private entries', () => {
            const { conference } = createMockConference();
            const recipient = { id: 'p-2', name: 'Bob' } as IParticipant;

            // Lobby chat
            const lobbyStore = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    isLobbyChatActive: true,
                    lobbyMessageRecipient: { id: 'lobby-user-1', name: 'Knocker' },
                    messages: []
                } as unknown as IReduxState['features/chat']
            });

            lobbyStore.store.dispatch({ ignorePrivacy: false, message: 'Hi knocker', type: SEND_MESSAGE });
            expect(conference.sendLobbyMessage).toHaveBeenCalledWith(
                {
                    message: 'Hi knocker',
                    messageId: expect.any(String),
                    type: LOBBY_CHAT_MESSAGE
                },
                'lobby-user-1'
            );
            expect(lobbyStore.passedToNext.some(a => a.type === ADD_MESSAGE && a.lobbyChat === true)).toBe(true);

            // Private chat
            const privateStore = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/base/participants': {
                    local: { id: 'local-1', local: true, name: 'Local User', role: 'participant' } as IParticipant,
                    remote: new Map([ [ 'p-2', recipient ] ])
                } as unknown as IReduxState['features/base/participants'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    messages: [],
                    privateMessageRecipient: recipient
                } as unknown as IReduxState['features/chat']
            });

            privateStore.store.dispatch({ ignorePrivacy: false, message: 'Secret DM', type: SEND_MESSAGE });
            expect(notifySendingChatMessage).toHaveBeenCalledWith('Secret DM', true);
            expect(conference.sendPrivateTextMessage).toHaveBeenCalledWith(
                'p-2',
                'Secret DM',
                'body',
                false,
                undefined,
                expect.any(String)
            );
            expect(privateStore.passedToNext.some(a => a.type === ADD_MESSAGE
                && a.privateMessage === true
                && a.recipient === 'Bob')).toBe(true);
        });

        it('handles SEND_MESSAGE_RETRACTION for group, private, and lobby messages and rejects foreign messages', () => {
            const { conference } = createMockConference();
            const { passedToNext, store } = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference']
            });

            // Foreign message ignored
            store.dispatch({
                message: createMessage({ messageId: 'm-foreign', participantId: 'someone-else' }),
                type: SEND_MESSAGE_RETRACTION
            });
            expect(conference.sendMessageRetraction).not.toHaveBeenCalled();

            // Group message retraction delegates to server echo without immediate local retractMessage
            store.dispatch({
                message: createMessage({ messageId: 'm-group', participantId: 'local-1' }),
                type: SEND_MESSAGE_RETRACTION
            });
            expect(conference.sendMessageRetraction).toHaveBeenCalledWith('m-group', undefined, undefined);
            expect(passedToNext.filter(a => a.type === RETRACT_MESSAGE)).toHaveLength(0);

            // Private message retraction retracts locally and sends via conference
            store.dispatch({
                message: createMessage({
                    messageId: 'm-priv',
                    participantId: 'local-1',
                    privateMessage: true,
                    recipientId: 'p-2',
                    sentToVisitor: false
                }),
                type: SEND_MESSAGE_RETRACTION
            });
            expect(conference.sendMessageRetraction).toHaveBeenCalledWith('m-priv', 'p-2', false);
            expect(passedToNext).toContainEqual({
                messageId: 'm-priv',
                retractedBy: 'local-1',
                type: RETRACT_MESSAGE
            });

            // Lobby message retraction sends lobby retraction and retracts locally
            store.dispatch({
                message: createMessage({
                    lobbyChat: true,
                    messageId: 'm-lobby',
                    participantId: 'local-1',
                    recipientId: 'knocker-1'
                }),
                type: SEND_MESSAGE_RETRACTION
            });
            expect(conference.sendLobbyMessageRetraction).toHaveBeenCalledWith('m-lobby', 'knocker-1');
            expect(passedToNext).toContainEqual({
                messageId: 'm-lobby',
                retractedBy: 'local-1',
                type: RETRACT_MESSAGE
            });
        });

        it('handles SEND_MESSAGE_EDIT for group and private messages while rejecting invalid edits', () => {
            const { conference } = createMockConference();
            const groupMsg = createMessage({
                message: 'Initial text',
                messageId: 'm-1',
                messageType: MESSAGE_TYPE_LOCAL,
                participantId: 'local-1'
            });
            const privateMsg = createMessage({
                message: 'Secret old',
                messageId: 'm-2',
                messageType: MESSAGE_TYPE_LOCAL,
                participantId: 'local-1',
                privateMessage: true,
                recipientId: 'p-2',
                sentToVisitor: false
            });
            const visitorMsg = createMessage({
                isFromVisitor: true,
                message: 'Visitor',
                messageId: 'm-3',
                messageType: MESSAGE_TYPE_LOCAL,
                participantId: 'local-1'
            });

            const { passedToNext, store } = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    messages: [ groupMsg, privateMsg, visitorMsg ]
                } as unknown as IReduxState['features/chat']
            });

            // Visitor message and unchanged text should be ignored
            store.dispatch({ message: 'Edited', messageId: 'm-3', type: SEND_MESSAGE_EDIT });
            store.dispatch({ message: '  Initial text  ', messageId: 'm-1', type: SEND_MESSAGE_EDIT });
            expect(conference.sendMessageCorrection).not.toHaveBeenCalled();

            // Valid group edit
            store.dispatch({ message: '  Updated group text  ', messageId: 'm-1', type: SEND_MESSAGE_EDIT });
            expect(conference.sendMessageCorrection).toHaveBeenCalledWith('m-1', 'Updated group text');
            expect(passedToNext).toContainEqual({
                message: {
                    editedAt: expect.any(Number),
                    message: 'Updated group text',
                    messageId: 'm-1',
                    participantId: 'local-1'
                },
                type: EDIT_MESSAGE
            });

            // Valid private edit uses 4 arguments including recipientId and sentToVisitor
            store.dispatch({ message: 'Updated private', messageId: 'm-2', type: SEND_MESSAGE_EDIT });
            expect(conference.sendMessageCorrection).toHaveBeenCalledWith(
                'm-2',
                'Updated private',
                'p-2',
                false
            );
            expect(passedToNext).toContainEqual({
                message: {
                    editedAt: expect.any(Number),
                    message: 'Updated private',
                    messageId: 'm-2',
                    participantId: 'local-1'
                },
                type: EDIT_MESSAGE
            });
        });

        it('handles SEND_REACTION and enforces moderation permission on SEND_MESSAGE_MODERATION', () => {
            const { conference } = createMockConference();
            const targetMsg = createMessage({
                messageId: 'm-target',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'remote-1'
            });

            const nonModStore = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    messageModerationSupported: true,
                    messages: [ targetMsg ]
                } as unknown as IReduxState['features/chat']
            });

            nonModStore.store.dispatch({
                message: targetMsg,
                reason: 'spam',
                type: SEND_MESSAGE_MODERATION
            });
            expect(conference.moderateMessage).not.toHaveBeenCalled();

            const modStore = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/base/participants': {
                    local: { id: 'local-1', local: true, role: 'moderator' } as IParticipant,
                    remote: new Map()
                } as unknown as IReduxState['features/base/participants'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    messageModerationSupported: true,
                    messages: [ targetMsg ]
                } as unknown as IReduxState['features/chat']
            });

            modStore.store.dispatch({
                messageId: 'm-target',
                reaction: '❤️',
                receiverId: 'remote-1',
                type: SEND_REACTION
            });
            expect(conference.sendReaction).toHaveBeenCalledWith('❤️', 'm-target', 'remote-1');

            modStore.store.dispatch({
                message: targetMsg,
                reason: 'bad content',
                type: SEND_MESSAGE_MODERATION
            });
            expect(conference.moderateMessage).toHaveBeenCalledWith('m-target', 'bad content');
        });

        it('dispatches reaction message on ADD_REACTION_MESSAGE', () => {
            const { passedToNext, store } = createTestStore();

            store.dispatch({
                message: '🔥',
                participantId: 'local-1',
                type: ADD_REACTION_MESSAGE
            });

            expect(passedToNext.some(a => a.type === ADD_MESSAGE
                && a.isReaction === true
                && a.message === '🔥')).toBe(true);
        });
    });

    describe('CONFERENCE_JOINED, conference listeners & lobby helpers', () => {
        it('registers conference listeners on join and skips them for recorders', () => {
            const { conference, listeners } = createMockConference();

            const recorderStore = createTestStore({
                'features/base/config': { iAmRecorder: true } as unknown as IReduxState['features/base/config']
            });

            recorderStore.store.dispatch({ conference, type: CONFERENCE_JOINED });
            expect(conference.on).not.toHaveBeenCalled();

            const regularStore = createTestStore();

            regularStore.store.dispatch({ conference, type: CONFERENCE_JOINED });
            expect(conference.on).toHaveBeenCalled();
            expect(listeners.has('conference.messageReceived')).toBe(true);
            expect(listeners.has('conference.privateMessageReceived')).toBe(true);
            expect(listeners.has('conference.messageCorrected')).toBe(true);
            expect(listeners.has('conference.messageModerated')).toBe(true);
            expect(listeners.has('conference.messageRetracted')).toBe(true);
            expect(listeners.has('conference.error')).toBe(true);
        });

        const setupConferenceListeners = (
                chatOverrides: Partial<IReduxState['features/chat']> = {}
        ) => {
            const { conference, listeners } = createMockConference();
            const remoteParticipant = { id: 'p-2', name: 'Bob' } as IParticipant;
            const existingMsg = createMessage({ messageId: 'msg-1', participantId: 'p-2' });
            const testStore = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/base/participants': {
                    local: { id: 'local-1', local: true, name: 'Local' } as IParticipant,
                    remote: new Map([ [ 'p-2', remoteParticipant ] ])
                } as unknown as IReduxState['features/base/participants'],
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    isOpen: false,
                    messages: [ existingMsg ],
                    moderatedMessages: new Map(),
                    pendingModerations: {},
                    privateMessageRecipient: undefined,
                    ...chatOverrides
                } as unknown as IReduxState['features/chat']
            });

            testStore.store.dispatch({ conference, type: CONFERENCE_JOINED });

            return {
                ...testStore,
                conference,
                listeners,
                remoteParticipant
            };
        };

        it('adds incoming group message, notifies external API, shows notification, and plays sound', () => {
            const { listeners, passedToNext } = setupConferenceListeners();

            listeners.get('conference.messageReceived')?.('p-2', 'Hey everyone', undefined, 'Bob', false, 'msg-live', 'token');

            expect(passedToNext.some(a => a.type === ADD_MESSAGE && a.message === 'Hey everyone')).toBe(true);
            expect(notifyReceivedChatMessage).toHaveBeenCalledWith({
                body: 'Hey everyone',
                from: 'p-2',
                messageId: 'msg-live',
                nick: 'Bob',
                privateMessage: false,
                replyToMessageId: undefined,
                ts: undefined
            });
            expect(mocks.showMessageNotification).toHaveBeenCalled();
            expect(mocks.playSound).toHaveBeenCalledWith(INCOMING_MSG_SOUND_ID);
        });

        it.each([ ChatTabs.POLLS, ChatTabs.FILE_SHARING, ChatTabs.CLOSED_CAPTIONS ])(
            'counts an incoming message as unread while the %s tab is open',
            focusedTab => {
                const { listeners, passedToNext } = setupConferenceListeners({
                    focusedTab,
                    isOpen: true,
                    messages: []
                });

                listeners.get('conference.messageReceived')?.(
                    'p-2', 'New message', undefined, 'Bob', false, 'msg-live', 'token');

                const action = passedToNext.find(a => a.type === ADD_MESSAGE)!;
                const reducer: Reducer<IReduxState['features/chat']> = ReducerRegistry._elements['features/chat'];
                const initialState = reducer(undefined, { type: '@@INIT' });
                const chatState = reducer({ ...initialState, focusedTab, isOpen: true }, action);

                expect(action.hasRead).toBe(false);
                expect(chatState.unreadMessagesCount).toBe(1);
                expect(getUnreadCount({ 'features/chat': chatState } as IReduxState)).toBe(1);
                expect(notifyChatUpdated).toHaveBeenLastCalledWith(1, true);
            });

        it('marks an incoming message as read when the chat tab is visible', () => {
            const { listeners, passedToNext } = setupConferenceListeners({
                focusedTab: ChatTabs.CHAT,
                isOpen: true,
                messages: []
            });

            listeners.get('conference.messageReceived')?.('p-2', 'New message', undefined, 'Bob', false, 'msg-live', 'token');

            expect(passedToNext.find(a => a.type === ADD_MESSAGE)?.hasRead).toBe(true);
            expect(notifyChatUpdated).toHaveBeenLastCalledWith(0, true);
            expect(mocks.playSound).not.toHaveBeenCalled();
            expect(mocks.showMessageNotification).not.toHaveBeenCalled();
        });

        it.each([ ChatTabs.POLLS, ChatTabs.FILE_SHARING, ChatTabs.CLOSED_CAPTIONS ])(
            'plays the incoming message sound and shows a notification while the %s tab is open',
            focusedTab => {
                const { listeners } = setupConferenceListeners({
                    focusedTab,
                    isOpen: true,
                    messages: []
                });

                listeners.get('conference.messageReceived')?.(
                    'p-2', 'New message', undefined, 'Bob', false, 'msg-live', 'token');

                expect(mocks.playSound).toHaveBeenCalledWith(INCOMING_MSG_SOUND_ID);
                expect(mocks.showMessageNotification).toHaveBeenCalled();
            });

        it.each([ ChatTabs.POLLS, ChatTabs.FILE_SHARING, ChatTabs.CLOSED_CAPTIONS ])(
            'keeps earlier unread messages when the local user sends a chat message on the %s tab',
            focusedTab => {
                const unread = createMessage({ messageId: 'remote-1' });
                const { listeners, passedToNext } = setupConferenceListeners({
                    focusedTab,
                    isOpen: true,
                    messages: [ unread ]
                });

                listeners.get('conference.messageReceived')?.(
                    'local-1', 'Sent from another tab', undefined, 'Local', false, 'msg-local', 'token');

                const action = passedToNext.find(a => a.type === ADD_MESSAGE && a.message === 'Sent from another tab')!;
                const reducer: Reducer<IReduxState['features/chat']> = ReducerRegistry._elements['features/chat'];
                const initialState = reducer(undefined, { type: '@@INIT' });
                const chatState = reducer({
                    ...initialState,
                    focusedTab,
                    isOpen: true,
                    messages: [ unread ],
                    unreadMessagesCount: 1
                }, action);

                expect(action.hasRead).toBe(true);
                expect(action.messageType).toBe(MESSAGE_TYPE_LOCAL);
                expect(chatState.lastReadMessage).toBeUndefined();
                expect(chatState.unreadMessagesCount).toBe(1);
                expect(getUnreadCount({ 'features/chat': chatState } as IReduxState)).toBe(1);
                expect(notifyChatUpdated).toHaveBeenLastCalledWith(1, true);
                expect(mocks.playSound).not.toHaveBeenCalled();
                expect(mocks.showMessageNotification).not.toHaveBeenCalled();
            });

        it('keeps the unread count when a private message is sent while another tab is open', () => {
            const { conference } = createMockConference();
            const unread = createMessage({ messageId: 'remote-1' });
            const recipient = { id: 'p-2', name: 'Bob' } as IParticipant;
            const { passedToNext, store } = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/base/participants': {
                    local: { id: 'local-1', local: true, name: 'Local User', role: 'participant' } as IParticipant,
                    remote: new Map([ [ 'p-2', recipient ] ])
                } as unknown as IReduxState['features/base/participants'],
                'features/chat': {
                    focusedTab: ChatTabs.POLLS,
                    isOpen: true,
                    messages: [ unread ],
                    privateMessageRecipient: recipient
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({ ignorePrivacy: true, message: 'Sent from polls', type: SEND_MESSAGE });

            const action = passedToNext.find(a => a.type === ADD_MESSAGE)!;
            const reducer: Reducer<IReduxState['features/chat']> = ReducerRegistry._elements['features/chat'];
            const initialState = reducer(undefined, { type: '@@INIT' });
            const chatState = reducer({
                ...initialState,
                focusedTab: ChatTabs.POLLS,
                isOpen: true,
                messages: [ unread ],
                unreadMessagesCount: 1
            }, action);

            expect(action.hasRead).toBe(true);
            expect(action.messageType).toBe(MESSAGE_TYPE_LOCAL);
            expect(chatState.lastReadMessage).toBeUndefined();
            expect(getUnreadCount({ 'features/chat': chatState } as IReduxState)).toBe(1);
            expect(notifyChatUpdated).toHaveBeenLastCalledWith(1, true);
        });

        it('keeps the unread count when a local file message is added while the files tab is open', () => {
            const unread = createMessage({ messageId: 'remote-1' });
            const { passedToNext, store } = createTestStore({
                'features/chat': {
                    focusedTab: ChatTabs.FILE_SHARING,
                    isOpen: true,
                    messages: [ unread ]
                } as unknown as IReduxState['features/chat']
            });

            // Same shape as the local file message added by file-sharing/middleware.web.ts.
            store.dispatch({
                displayName: 'Local User',
                fileMetadata: {
                    authorParticipantId: 'local-1',
                    fileId: 'file-1',
                    fileName: 'notes.txt'
                },
                hasRead: true,
                isReaction: false,
                lobbyChat: false,
                message: '',
                messageId: 'file-1',
                messageType: MESSAGE_TYPE_LOCAL,
                participantId: 'local-1',
                privateMessage: false,
                timestamp: 2,
                type: ADD_MESSAGE
            });

            const action = passedToNext.find(a => a.type === ADD_MESSAGE && a.messageId === 'file-1')!;
            const reducer: Reducer<IReduxState['features/chat']> = ReducerRegistry._elements['features/chat'];
            const initialState = reducer(undefined, { type: '@@INIT' });
            const chatState = reducer({
                ...initialState,
                focusedTab: ChatTabs.FILE_SHARING,
                isOpen: true,
                messages: [ unread ],
                unreadMessagesCount: 1
            }, action);

            expect(chatState.lastReadMessage).toBeUndefined();
            expect(chatState.unreadMessagesCount).toBe(1);
            expect(getUnreadCount({ 'features/chat': chatState } as IReduxState)).toBe(1);
            expect(notifyChatUpdated).toHaveBeenLastCalledWith(1, true);
        });

        it('reports the existing unread count when the panel opens directly on file sharing', () => {
            const first = createMessage({ messageId: 'm1' });
            const second = createMessage({ messageId: 'm2' });
            const { store, updateState } = createTestStore({
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    isOpen: false,
                    messages: [ first, second ]
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({ tabId: ChatTabs.FILE_SHARING, type: SET_FOCUSED_TAB });
            updateState({
                'features/chat': {
                    focusedTab: ChatTabs.FILE_SHARING,
                    isOpen: false,
                    messages: [ first, second ]
                } as unknown as IReduxState['features/chat']
            });
            store.dispatch({ type: OPEN_CHAT });

            expect(notifyChatUpdated).toHaveBeenLastCalledWith(2, true);
        });

        it.each([ ChatTabs.FILE_SHARING, ChatTabs.POLLS ])(
            'keeps the unread count when a chat error arrives while the %s tab is open',
            focusedTab => {
                const first = createMessage({ messageId: 'm1' });
                const second = createMessage({ messageId: 'm2' });
                const { listeners, passedToNext, store, updateState } = setupConferenceListeners({
                    focusedTab,
                    isOpen: true,
                    messages: [ first, second ]
                });

                listeners.get('conference.error')?.('conference.chatError', 'Rate limit exceeded');

                const action = passedToNext.find(a => a.type === ADD_MESSAGE
                    && a.messageType === MESSAGE_TYPE_ERROR)!;
                const reducer: Reducer<IReduxState['features/chat']> = ReducerRegistry._elements['features/chat'];
                const initialState = reducer(undefined, { type: '@@INIT' });
                const chatState = reducer({
                    ...initialState,
                    focusedTab,
                    isOpen: true,
                    messages: [ first, second ],
                    unreadMessagesCount: 2
                }, action);

                expect(action.hasRead).toBe(true);
                expect(chatState.lastReadMessage).toBeUndefined();
                expect(chatState.unreadMessagesCount).toBe(2);
                expect(getUnreadCount({ 'features/chat': chatState } as IReduxState)).toBe(2);
                expect(notifyChatUpdated).toHaveBeenLastCalledWith(2, true);

                updateState({
                    'features/chat': {
                        focusedTab,
                        isOpen: true,
                        lastReadMessage: chatState.lastReadMessage,
                        messages: chatState.messages,
                        unreadMessagesCount: chatState.unreadMessagesCount
                    } as unknown as IReduxState['features/chat']
                });
                store.dispatch({ tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });

                expect(notifyChatUpdated).toHaveBeenLastCalledWith(0, true);
            });

        it('reports zero unread messages when a chat error arrives while the chat tab is visible', () => {
            const read = createMessage({ messageId: 'remote-1' });
            const { listeners } = setupConferenceListeners({
                focusedTab: ChatTabs.CHAT,
                isOpen: true,
                lastReadMessage: read,
                messages: [ read ]
            });

            listeners.get('conference.error')?.('conference.chatError', 'Rate limit exceeded');

            expect(notifyChatUpdated).toHaveBeenLastCalledWith(0, true);
        });

        it('reports zero unread messages when a local message is sent while the chat tab is visible', () => {
            const unread = createMessage({ messageId: 'remote-1' });
            const { store } = createTestStore({
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    isOpen: true,
                    messages: [ unread ]
                } as unknown as IReduxState['features/chat']
            });

            store.dispatch({
                hasRead: true,
                isReaction: false,
                message: 'Looking at chat',
                messageType: MESSAGE_TYPE_LOCAL,
                type: ADD_MESSAGE
            });

            expect(notifyChatUpdated).toHaveBeenLastCalledWith(0, true);
        });

        it('sets privateMessageRecipient on MESSAGE_RECEIVED when group chat is restricted and private chat is enabled', () => {
            const { listeners, passedToNext, remoteParticipant } = setupConferenceListeners({
                groupChatWithPermissions: true,
                privateChatWithPermissions: false
            });

            listeners.get('conference.messageReceived')?.('p-2', 'Group msg', undefined, 'Bob', false, 'msg-grp', 'token');

            expect(passedToNext).toContainEqual({
                participant: remoteParticipant,
                type: SET_PRIVATE_MESSAGE_RECIPIENT
            });
        });

        it('handles GIF message in tile mode without adding a chat message', () => {
            mocks.isGifEnabled.mockReturnValue(true);
            mocks.isGifMessage.mockReturnValue(true);

            const { listeners } = setupConferenceListeners();

            listeners.get('conference.messageReceived')?.('p-2', 'gif://cat', 2000, 'Bob', false, 'msg-gif', 'token');

            expect(mocks.addGif).toHaveBeenCalledWith('p-2', 'https://example.com/cat.gif');
            expect(notifyReceivedChatMessage).not.toHaveBeenCalled();
        });

        it('redacts body and suppresses notification for pre-moderated incoming messages', () => {
            const { listeners } = setupConferenceListeners({
                pendingModerations: { 'msg-premod': { reason: 'policy' } }
            });

            listeners.get('conference.messageReceived')?.('p-2', 'Blocked', undefined, 'Bob', false, 'msg-premod', 'token');

            expect(notifyReceivedChatMessage).toHaveBeenCalledWith(expect.objectContaining({
                body: 'chat.moderatedMessage',
                messageId: 'msg-premod'
            }));
            expect(mocks.showMessageNotification).not.toHaveBeenCalled();
        });

        it('adds incoming private message on PRIVATE_MESSAGE_RECEIVED', () => {
            const { listeners, passedToNext } = setupConferenceListeners();

            listeners.get('conference.privateMessageReceived')?.('p-2', 'DM hi', 4000, 'msg-dm', 'Bob', false);

            expect(passedToNext.some(a => a.type === ADD_MESSAGE
                && a.message === 'DM hi'
                && a.privateMessage === true)).toBe(true);
        });

        it('dispatches EDIT_MESSAGE on MESSAGE_CORRECTED', () => {
            const { listeners, passedToNext } = setupConferenceListeners();

            listeners.get('conference.messageCorrected')?.('p-2', 'msg-1', 'Corrected text', '2026-01-01T00:00:00.000Z');

            expect(passedToNext).toContainEqual({
                message: {
                    editedAt: new Date('2026-01-01T00:00:00.000Z').getTime(),
                    message: 'Corrected text',
                    messageId: 'msg-1',
                    participantId: 'p-2'
                },
                type: EDIT_MESSAGE
            });
        });

        it('dispatches MODERATE_MESSAGE on MESSAGE_MODERATED', () => {
            const { listeners, passedToNext } = setupConferenceListeners();

            listeners.get('conference.messageModerated')?.('msg-1', 'spam');

            expect(passedToNext).toContainEqual({
                messageId: 'msg-1',
                reason: 'spam',
                type: MODERATE_MESSAGE
            });
        });

        it('dispatches RETRACT_MESSAGE on MESSAGE_RETRACTED only when participantId matches author', () => {
            const { listeners, passedToNext } = setupConferenceListeners();

            listeners.get('conference.messageRetracted')?.('wrong-user', 'msg-1');
            expect(passedToNext.filter(a => a.type === RETRACT_MESSAGE)).toHaveLength(0);

            listeners.get('conference.messageRetracted')?.('p-2', 'msg-1');
            expect(passedToNext).toContainEqual({
                messageId: 'msg-1',
                retractedBy: 'p-2',
                type: RETRACT_MESSAGE
            });
        });

        it('dispatches SET_MESSAGE_MODERATION_SUPPORTED on MESSAGE_MODERATION_SUPPORTED_CHANGED', () => {
            const { listeners, passedToNext } = setupConferenceListeners();

            listeners.get('conference.messageModerationSupportedChanged')?.(true);

            expect(passedToNext).toContainEqual({
                supported: true,
                type: SET_MESSAGE_MODERATION_SUPPORTED
            });
        });

        it('dispatches ADD_MESSAGE_REACTION on REACTION_RECEIVED', () => {
            const { listeners, passedToNext } = setupConferenceListeners();

            listeners.get('conference.reactionReceived')?.('p-2', [ '👍', '🎉' ], 'msg-1');

            expect(passedToNext).toContainEqual({
                messageId: 'msg-1',
                participantId: 'p-2',
                reactionList: [ '👍', '🎉' ],
                type: ADD_MESSAGE_REACTION
            });
        });

        it('adds error message on CONFERENCE_ERROR with CHAT_ERROR', () => {
            const { listeners, passedToNext } = setupConferenceListeners();

            listeners.get('conference.error')?.('conference.chatError', 'Rate limit exceeded');

            expect(passedToNext.some(a => a.type === ADD_MESSAGE
                && a.messageType === MESSAGE_TYPE_ERROR
                && a.message === 'Rate limit exceeded')).toBe(true);
        });

        it('handles exported lobby message receive and retract thunks', async () => {
            const lobbyMsg = createMessage({
                lobbyChat: true,
                messageId: 'lobby-msg-1',
                participantId: 'knocker-1'
            });
            const { passedToNext, store } = createTestStore({
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    isOpen: false,
                    lobbyMessageRecipient: { id: 'knocker-1', name: 'Knocker' },
                    messages: [ lobbyMsg ],
                    pendingModerations: {}
                } as unknown as IReduxState['features/chat']
            });

            await handleLobbyMessageReceived('Let me in', 'knocker-1', 'lobby-msg-2')(
                store.dispatch,
                store.getState as () => IReduxState
            );
            expect(passedToNext.some(a => a.type === ADD_MESSAGE
                && a.lobbyChat === true
                && a.displayName === 'Knocker'
                && a.message === 'Let me in')).toBe(true);

            handleLobbyMessageRetracted('lobby-msg-1', 'knocker-1')(
                store.dispatch,
                store.getState as () => IReduxState
            );
            expect(passedToNext).toContainEqual({
                messageId: 'lobby-msg-1',
                retractedBy: 'knocker-1',
                type: RETRACT_MESSAGE
            });
        });
    });

    describe('StateListenerRegistry subscriptions', () => {
        it('clears chat state without dispatching CLOSE_CHAT when conference changes while chat is closed', () => {
            const { conference: conf1 } = createMockConference();
            const { conference: conf2 } = createMockConference();
            const { passedToNext, updateState } = createTestStore(
                {
                    'features/base/conference': {
                        conference: conf1
                    } as unknown as IReduxState['features/base/conference'],
                    'features/chat': {
                        focusedTab: ChatTabs.CHAT,
                        isOpen: false,
                        messages: [],
                        pendingModerations: {}
                    } as unknown as IReduxState['features/chat']
                },
                { subscribeListeners: true }
            );

            updateState({
                'features/base/conference': {
                    conference: conf2
                } as unknown as IReduxState['features/base/conference']
            });

            expect(passedToNext).toContainEqual({ type: CLEAR_CHAT_STATE });
            expect(passedToNext.filter(a => a.type === CLOSE_CHAT)).toHaveLength(0);
        });

        it('closes chat and clears chat state when conference changes while chat is open', () => {
            const { conference: conf1 } = createMockConference();
            const { conference: conf2 } = createMockConference();
            const { passedToNext, updateState } = createTestStore(
                {
                    'features/base/conference': {
                        conference: conf1
                    } as unknown as IReduxState['features/base/conference'],
                    'features/chat': {
                        focusedTab: ChatTabs.CHAT,
                        isOpen: true,
                        messages: [],
                        pendingModerations: {}
                    } as unknown as IReduxState['features/chat']
                },
                { subscribeListeners: true }
            );

            updateState({
                'features/base/conference': {
                    conference: conf2
                } as unknown as IReduxState['features/base/conference']
            });

            expect(passedToNext).toContainEqual({ type: CLOSE_CHAT });
            expect(passedToNext).toContainEqual({ type: CLEAR_CHAT_STATE });
        });

        const createConferenceChangeStore = (
                chatOverrides: Partial<IReduxState['features/chat']>,
                conference: Object
        ) => {
            const chatReducer: Reducer<IReduxState['features/chat']> = ReducerRegistry._elements['features/chat'];
            const baseChat = chatReducer(undefined, { type: '@@INIT' });
            const initialState = {
                'features/base/conference': { conference },
                'features/base/config': {},
                'features/chat': {
                    ...baseChat,
                    ...chatOverrides
                },
                'features/dynamic-branding': {
                    groupChatRequiresPermission: false
                }
            } as IReduxState;
            const reducer = (state = initialState, action: AnyAction) => {
                if (action.type === 'TEST_SET_CONFERENCE') {
                    return {
                        ...state,
                        'features/base/conference': {
                            conference: action.conference
                        }
                    } as IReduxState;
                }

                return {
                    ...state,
                    'features/chat': chatReducer(state['features/chat'], action)
                };
            };
            const store = createStore(
                reducer,
                initialState,
                applyMiddleware(...MiddlewareRegistry._elements)
            );

            StateListenerRegistry.subscribe(store);

            return store;
        };

        it.each([ ChatTabs.POLLS, ChatTabs.FILE_SHARING ])(
            'resets chatUpdated to 0 after closing and clearing when the conference changes on the %s tab',
            focusedTab => {
                const message = createMessage({ messageId: 'remote-1' });
                const store = createConferenceChangeStore({
                    focusedTab,
                    isOpen: true,
                    messages: [ message ],
                    unreadMessagesCount: 1
                }, { id: 'room-a' });

                notifyChatUpdated.mockClear();
                store.dispatch({
                    conference: { id: 'room-b' },
                    type: 'TEST_SET_CONFERENCE'
                });

                const chatState = store.getState()['features/chat'];

                expect(notifyChatUpdated).toHaveBeenNthCalledWith(1, 1, false);
                expect(notifyChatUpdated).toHaveBeenLastCalledWith(0, false);
                expect(chatState.isOpen).toBe(false);
                expect(chatState.messages).toEqual([]);
                expect(chatState.lastReadMessage).toBeUndefined();
                expect(chatState.unreadMessagesCount).toBe(0);
                expect(getUnreadCount(store.getState())).toBe(0);
            });

        it('sends chatUpdated with 0 when a closed panel is cleared on conference change', () => {
            const message = createMessage({ messageId: 'remote-1' });
            const store = createConferenceChangeStore({
                focusedTab: ChatTabs.POLLS,
                isOpen: false,
                messages: [ message ],
                unreadMessagesCount: 1
            }, { id: 'room-a' });

            notifyChatUpdated.mockClear();
            store.dispatch({
                conference: { id: 'room-b' },
                type: 'TEST_SET_CONFERENCE'
            });

            const chatState = store.getState()['features/chat'];

            expect(notifyChatUpdated).toHaveBeenCalledTimes(1);
            expect(notifyChatUpdated).toHaveBeenCalledWith(0, false);
            expect(chatState.isOpen).toBe(false);
            expect(chatState.messages).toEqual([]);
            expect(chatState.unreadMessagesCount).toBe(0);
            expect(getUnreadCount(store.getState())).toBe(0);
        });

        it('shows toolbox when chat opens', () => {
            const { updateState } = createTestStore(
                {
                    'features/chat': {
                        focusedTab: ChatTabs.CHAT,
                        isOpen: false,
                        messages: [],
                        pendingModerations: {}
                    } as unknown as IReduxState['features/chat']
                },
                { subscribeListeners: true }
            );

            updateState({
                'features/chat': {
                    focusedTab: ChatTabs.CHAT,
                    isOpen: true,
                    messages: [],
                    pendingModerations: {}
                } as unknown as IReduxState['features/chat']
            });

            expect(mocks.showToolbox).toHaveBeenCalledTimes(1);
        });
    });

    describe('group messages from visitors', () => {
        const setupVisitorChat = () => {
            const { conference, listeners } = createMockConference();
            const remote = new Map<string, IParticipant>([
                [ 'a1b2c3d4', { id: 'a1b2c3d4', name: 'Alice Host' } as IParticipant ]
            ]);
            const { passedToNext, store } = createTestStore({
                'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
                'features/base/participants': {
                    local: { id: 'e5f6a7b8', local: true, name: 'Bob Local' } as IParticipant,
                    remote
                } as unknown as IReduxState['features/base/participants']
            });

            store.dispatch({ conference, type: CONFERENCE_JOINED });

            return {
                listener: listeners.get('conference.messageReceived')!,
                passedToNext
            };
        };

        it('keeps the visitor display name and uses an id that is not a participant id', () => {
            const { listener, passedToNext } = setupVisitorChat();

            listener(null, 'hello', undefined, 'a1b2c3d4', true, 'message-1');

            expect(passedToNext).toContainEqual(expect.objectContaining({
                displayName: 'a1b2c3d4',
                isFromVisitor: true,
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'visitor:a1b2c3d4',
                type: ADD_MESSAGE
            }));
        });

        it('does not mark the message as local when the display name is the local participant id', () => {
            const { listener, passedToNext } = setupVisitorChat();

            listener(null, 'hello', undefined, 'e5f6a7b8', true, 'message-1');

            expect(passedToNext).toContainEqual(expect.objectContaining({
                displayName: 'e5f6a7b8',
                hasRead: false,
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'visitor:e5f6a7b8',
                type: ADD_MESSAGE
            }));
        });

        it('shows a GIF from a visitor with the visitor id', () => {
            mocks.isGifEnabled.mockReturnValue(true);
            mocks.isGifMessage.mockReturnValue(true);
            mocks.extractGifURL.mockReturnValue('hello');

            const { listener } = setupVisitorChat();

            listener(null, 'hello', undefined, 'a1b2c3d4', true, 'message-1');

            expect(mocks.addGif).toHaveBeenCalledWith('visitor:a1b2c3d4', 'hello');
        });

        it('uses the participant display name for a message from a participant', () => {
            const { listener, passedToNext } = setupVisitorChat();

            listener('a1b2c3d4', 'hello', undefined, 'a1b2c3d4', false, 'message-1');
            listener('e5f6a7b8', 'hello', undefined, 'Bob Local', false, 'message-2');

            expect(passedToNext).toContainEqual(expect.objectContaining({
                displayName: 'Alice Host',
                isFromVisitor: false,
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'a1b2c3d4',
                type: ADD_MESSAGE
            }));
            expect(passedToNext).toContainEqual(expect.objectContaining({
                messageType: MESSAGE_TYPE_LOCAL,
                participantId: 'e5f6a7b8',
                type: ADD_MESSAGE
            }));
        });
    });

    describe('messages from voice agents', () => {
        const setupAgentChat = (participants: IParticipant[] = [], chat: Partial<IReduxState['features/chat']> = {}) => {
            const { conference, listeners } = createMockConference();
            const { passedToNext, store } = createTestStore({
                'features/base/conference': {
                    conference,
                    metadata: { agents: { 'agent-support': { displayName: 'Gretchen', state: 'active' } } }
                } as unknown as IReduxState['features/base/conference'],
                'features/base/participants': {
                    local: { id: 'local-1', local: true, name: 'Local' } as IParticipant,
                    remote: new Map(participants.map(p => [ p.id, p ]))
                } as unknown as IReduxState['features/base/participants'],
                'features/chat': chat as IReduxState['features/chat']
            });

            store.dispatch({ conference, type: CONFERENCE_JOINED });

            return {
                listener: listeners.get('conference.messageReceived')!,
                passedToNext,
                privateListener: listeners.get('conference.privateMessageReceived')!,
                store
            };
        };
        const agent = { fakeParticipant: FakeParticipant.Agent, id: 'agent-support', name: 'Gretchen' } as IParticipant;

        it('shows a live message, which has no display name, under the name of an agent that is not on the roster', () => {
            const { listener, passedToNext } = setupAgentChat();

            listener('agent-support', 'hello', undefined, undefined, false, 'message-1');

            expect(passedToNext).toContainEqual(expect.objectContaining({
                displayName: 'Gretchen',
                isFromAgent: true,
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'agent-support',
                type: ADD_MESSAGE
            }));
            expect(notifyReceivedChatMessage).toHaveBeenCalledWith(expect.objectContaining({
                from: 'agent-support',
                nick: expect.stringMatching(/^Gretchen +voiceAgents\.chatIndicator$/)
            }));
        });

        it('shows a message of an allowed agent the same way', () => {
            const { listener, passedToNext } = setupAgentChat([ agent ]);

            listener('agent-support', 'hello', undefined, undefined, false, 'message-1');

            expect(passedToNext).toContainEqual(expect.objectContaining({
                displayName: 'Gretchen',
                isFromAgent: true,
                type: ADD_MESSAGE
            }));
        });

        it('shows a message from the history under the name that it was written with', () => {
            const { listener, passedToNext } = setupAgentChat();

            listener('agent-notes', 'hello', 1000, 'Notes', false, 'message-1', 'agent');
            listener('agent-support', 'hello', 1000, 'Gretchen the First', false, 'message-2', 'agent');

            expect(passedToNext.filter(a => a.type === ADD_MESSAGE)).toEqual([
                expect.objectContaining({ displayName: 'Notes', isFromAgent: true }),
                expect.objectContaining({ displayName: 'Gretchen the First', isFromAgent: true })
            ]);
        });

        it('does not mark the message of a participant', () => {
            const { listener, passedToNext } = setupAgentChat([ { id: 'a1b2c3d4', name: 'Alice' } as IParticipant ]);

            listener('a1b2c3d4', 'hello', undefined, 'Alice', false, 'message-1');

            expect(passedToNext).toContainEqual(expect.objectContaining({ isFromAgent: false, type: ADD_MESSAGE }));
        });

        it('does not take a lobby or private message from the id of an agent for one of the agent', async () => {
            const { passedToNext, privateListener, store } = setupAgentChat();

            await handleLobbyMessageReceived('Let me in', 'agent-support', 'message-1')(
                store.dispatch,
                store.getState as () => IReduxState
            );
            privateListener('agent-support', 'psst', undefined, 'message-2', 'Gretchen', false);

            const added = passedToNext.filter(a => a.type === ADD_MESSAGE);

            expect(added.map(a => a.message)).toEqual([ 'Let me in', 'psst' ]);
            expect(added.some(a => a.isFromAgent)).toBe(false);
        });

        it('steers no reply into a private message to the agent when group chat is restricted', () => {
            const restricted = { groupChatWithPermissions: true, privateChatWithPermissions: false };

            for (const participants of [ [], [ agent ] ]) {
                const { listener, passedToNext } = setupAgentChat(participants, restricted);

                listener('agent-support', 'hello', undefined, undefined, false, 'message-1');

                expect(passedToNext.some(a => a.type === ADD_MESSAGE)).toBe(true);
                expect(passedToNext.some(a => a.type === SET_PRIVATE_MESSAGE_RECIPIENT)).toBe(false);
            }
        });
    });
});
