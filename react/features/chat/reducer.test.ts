import { Reducer } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { UPDATE_CONFERENCE_METADATA } from '../base/conference/actionTypes';
import { IParticipant } from '../base/participants/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { ADD_FILE, _FILE_LIST_RECEIVED, _FILE_REMOVED } from '../file-sharing/actionTypes';
import { IFileMetadata } from '../file-sharing/types';

import {
    ADD_MESSAGE,
    ADD_MESSAGE_REACTION,
    CLEAR_CHAT_SEARCH,
    CLEAR_CHAT_STATE,
    CLOSE_CHAT,
    EDIT_MESSAGE,
    MODERATE_MESSAGE,
    NOTIFY_PRIVATE_RECIPIENTS_CHANGED,
    OPEN_CHAT,
    REMOVE_LOBBY_CHAT_PARTICIPANT,
    RETRACT_MESSAGE,
    SET_CHAT_IS_RESIZING,
    SET_CHAT_SEARCH_MATCH_INDEX,
    SET_CHAT_SEARCH_QUERY,
    SET_CHAT_WIDTH,
    SET_FOCUSED_TAB,
    SET_LOBBY_CHAT_ACTIVE_STATE,
    SET_LOBBY_CHAT_RECIPIENT,
    SET_MESSAGE_DISPLAY_NAME,
    SET_MESSAGE_MODERATION_SUPPORTED,
    SET_PRIVATE_MESSAGE_RECIPIENT,
    SET_USER_CHAT_WIDTH
} from './actionTypes';
import { CHAT_SIZE, ChatTabs, MESSAGE_TYPE_ERROR, MESSAGE_TYPE_LOCAL, MESSAGE_TYPE_REMOTE } from './constants';
import { getUnreadCount } from './functions';
import './reducer';
import { IMessage } from './types';

// Keep the import graph away from browser-only i18n, lib-jitsi-meet globals, and unrelated features.
vi.mock('../base/i18n/dateUtil', () => ({}));
vi.mock('../base/i18n/i18next', () => ({ default: {} }));
vi.mock('../base/jwt/functions', () => ({}));
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../conference/functions.any', () => ({}));
vi.mock('../custom-panel/functions', () => ({}));
vi.mock('../file-sharing/functions.any', () => ({}));
vi.mock('../participants-pane/functions', () => ({}));
vi.mock('../subtitles/functions.any', () => ({}));

type IChatState = IReduxState['features/chat'];

const createMessage = (overrides: Partial<IMessage> = {}): IMessage => Object.freeze({
    displayName: 'Alice',
    isReaction: false,
    lobbyChat: false,
    message: 'Hello',
    messageId: 'msg-1',
    messageType: MESSAGE_TYPE_REMOTE,
    participantId: 'p1',
    privateMessage: false,
    reactions: new Map(),
    recipient: '',
    timestamp: 1000,
    ...overrides,
    ...(overrides.fileMetadata ? { fileMetadata: Object.freeze({ ...overrides.fileMetadata }) } : {})
});

describe('Chat Reducer Unit Tests', () => {
    const reducer: Reducer<IChatState> = ReducerRegistry._elements['features/chat'];
    const baseState = reducer(undefined, { type: 'UNKNOWN_ACTION' });

    const createState = (changes: Partial<IChatState> = {}): IChatState => {
        const frozenMessages = Object.freeze(
            (changes.messages ?? baseState.messages).map(message => {
                if (message.fileMetadata && !Object.isFrozen(message.fileMetadata)) {
                    Object.freeze(message.fileMetadata);
                }

                return Object.isFrozen(message) ? message : Object.freeze(message);
            })
        ) as IMessage[];

        return Object.freeze({
            ...baseState,
            pendingEdits: Object.freeze({ ...baseState.pendingEdits }),
            pendingModerations: Object.freeze({ ...baseState.pendingModerations }),
            width: Object.freeze({ ...baseState.width }),
            ...changes,
            messages: frozenMessages
        });
    };

    const addIncomingMessage = (state: IChatState): IChatState => reducer(createState(state), {
        displayName: 'Alice',
        isReaction: false,
        lobbyChat: false,
        message: 'Hello',
        messageId: 'message-1',
        messageType: MESSAGE_TYPE_REMOTE,
        participantId: 'participant-1',
        privateMessage: false,
        recipient: '',
        timestamp: 1,
        type: ADD_MESSAGE
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state for unknown action', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state.isOpen).toBe(false);
        expect(state.messages).toEqual([]);
        expect(state.unreadMessagesCount).toBe(0);
        expect(state.unreadFileIds).toEqual([]);
        expect(state.searchQuery).toBe('');
        expect(state.searchMatchIndex).toBe(0);
        expect(state.width).toEqual({
            current: CHAT_SIZE,
            userSet: null
        });
    });

    describe('ADD_MESSAGE', () => {
        it('appends message on web, sets hasLocalId when messageId missing, and increments unread when chat is closed', () => {
            const state = reducer(createState(), {
                displayName: 'Alice',
                message: 'Hello world',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'p1',
                timestamp: 1000,
                type: ADD_MESSAGE
            });

            expect(state.messages).toHaveLength(1);
            expect(state.messages[0].hasLocalId).toBe(true);
            expect(state.messages[0].messageId).toBeTruthy();
            expect(state.unreadMessagesCount).toBe(1);
            expect(state.lastReadMessage).toBeUndefined();
        });

        it('does not increment unreadMessagesCount when chat tab is open and focused and updates lastReadMessage when hasRead is true', () => {
            const openChatState = createState({ focusedTab: ChatTabs.CHAT, isOpen: true });
            const state = reducer(openChatState, {
                displayName: 'Bob',
                hasRead: true,
                message: 'Hi',
                messageId: 'msg-1',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'p2',
                timestamp: 2000,
                type: ADD_MESSAGE
            });

            expect(state.unreadMessagesCount).toBe(0);
            expect(state.messages[0].hasLocalId).toBe(false);
            expect(state.lastReadMessage).toBe(state.messages[0]);
        });

        it('prepends message when navigator.product is ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            let state = reducer(createState(), {
                displayName: 'Alice',
                message: 'First',
                messageId: 'msg-1',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'p1',
                timestamp: 1000,
                type: ADD_MESSAGE
            });

            state = reducer(createState(state), {
                displayName: 'Alice',
                message: 'Second',
                messageId: 'msg-2',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'p1',
                timestamp: 2000,
                type: ADD_MESSAGE
            });

            expect(state.messages.map(m => m.messageId)).toEqual([ 'msg-2', 'msg-1' ]);
        });

        it('applies cached pending edit when author matches and consumes it', () => {
            let state = reducer(createState(), {
                message: {
                    editedAt: 2500,
                    message: 'Edited before arrival',
                    messageId: 'msg-1',
                    participantId: 'p1'
                },
                type: EDIT_MESSAGE
            });

            expect(state.pendingEdits['msg-1']).toBeDefined();

            state = reducer(createState(state), {
                displayName: 'Alice',
                message: 'Original text',
                messageId: 'msg-1',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'p1',
                timestamp: 1000,
                type: ADD_MESSAGE
            });

            expect(state.messages[0].message).toBe('Edited before arrival');
            expect(state.messages[0].isEdited).toBe(true);
            expect(state.messages[0].editedAt).toBe(2500);
            expect(state.pendingEdits['msg-1']).toBeUndefined();
        });

        it('ignores pending edit when claimed author differs from arriving message author', () => {
            let state = reducer(createState(), {
                message: {
                    editedAt: 2500,
                    message: 'Edited by another participant',
                    messageId: 'msg-1',
                    participantId: 'p2'
                },
                type: EDIT_MESSAGE
            });

            state = reducer(createState(state), {
                displayName: 'Alice',
                message: 'Original message',
                messageId: 'msg-1',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'p1',
                timestamp: 1000,
                type: ADD_MESSAGE
            });

            expect(state.messages[0].message).toBe('Original message');
            expect(state.messages[0].isEdited).toBe(false);
            expect(state.pendingEdits['msg-1']).toBeDefined();
        });

        it('applies cached pending moderation when message arrives and retains pendingModeration entry', () => {
            let state = reducer(createState(), {
                messageId: 'msg-1',
                reason: 'spam',
                type: MODERATE_MESSAGE
            });

            state = reducer(createState(state), {
                displayName: 'Alice',
                message: 'Bad message',
                messageId: 'msg-1',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'p1',
                timestamp: 1000,
                type: ADD_MESSAGE
            });

            expect(state.messages[0].message).toBe('');
            expect(state.messages[0].isModerated).toBe(true);
            expect(state.messages[0].moderationReason).toBe('spam');
            expect(state.pendingModerations['msg-1']).toEqual({ reason: 'spam' });
        });

        it('does not match Object.prototype keys like __proto__ in pendingModerations', () => {
            const state = reducer(createState(), {
                displayName: 'Alice',
                message: 'Hello',
                messageId: '__proto__',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'p1',
                timestamp: 1000,
                type: ADD_MESSAGE
            });

            expect(state.messages[0].message).toBe('Hello');
            expect(state.messages[0].isModerated).toBeUndefined();
        });
    });

    describe('Unread message counting', () => {
        it('counts messages received after closing the chat while the chat tab remains focused', () => {
            let state = createState();

            state = reducer(createState(state), { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
            state = reducer(createState(state), { type: OPEN_CHAT });
            state = reducer(createState(state), { type: CLOSE_CHAT });

            expect(state.isOpen).toBe(false);
            expect(state.focusedTab).toBe(ChatTabs.CHAT);

            expect(addIncomingMessage(state).unreadMessagesCount).toBe(1);
        });

        it('does not count messages while the open chat tab is focused', () => {
            let state = createState();

            state = reducer(createState(state), { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
            state = reducer(createState(state), { type: OPEN_CHAT });

            expect(addIncomingMessage(state).unreadMessagesCount).toBe(0);
        });

        it('keeps unread count when reopening on another tab and clears it when switching to chat', () => {
            let state = createState();

            state = reducer(createState(state), { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
            state = reducer(createState(state), { type: OPEN_CHAT });
            state = reducer(createState(state), { type: CLOSE_CHAT });
            state = addIncomingMessage(state);

            expect(state.unreadMessagesCount).toBe(1);

            state = reducer(createState(state), { tabId: ChatTabs.POLLS, type: SET_FOCUSED_TAB });
            state = reducer(createState(state), { type: OPEN_CHAT });

            expect(state.unreadMessagesCount).toBe(1);

            state = reducer(createState(state), { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });

            expect(state.unreadMessagesCount).toBe(0);
            expect(state.lastReadMessage).toBe(state.messages[0]);
        });

        it.each([ ChatTabs.POLLS, ChatTabs.FILE_SHARING, ChatTabs.CLOSED_CAPTIONS ])(
            'keeps unread chat messages when the panel is closed from the %s tab',
            focusedTab => {
                const message = createMessage({ messageId: 'remote-1' });
                let state = reducer(createState({
                    focusedTab,
                    isOpen: true,
                    messages: [ message ],
                    unreadMessagesCount: 1
                }), { type: CLOSE_CHAT });

                expect(state.isOpen).toBe(false);
                expect(state.lastReadMessage).toBeUndefined();
                expect(state.unreadMessagesCount).toBe(1);
                expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(1);

                state = reducer(createState(state), { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
                state = reducer(createState(state), { type: OPEN_CHAT });

                expect(state.isOpen).toBe(true);
                expect(state.focusedTab).toBe(ChatTabs.CHAT);
                expect(state.unreadMessagesCount).toBe(0);
                expect(state.lastReadMessage).toBe(state.messages[0]);
                expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(0);
            });

        it('marks messages read when the panel is closed while the chat tab is visible', () => {
            const message = createMessage({ messageId: 'remote-1' });
            const state = reducer(createState({
                focusedTab: ChatTabs.CHAT,
                isOpen: true,
                messages: [ message ],
                unreadMessagesCount: 1
            }), { type: CLOSE_CHAT });

            expect(state.isOpen).toBe(false);
            expect(state.lastReadMessage).toBe(message);
            expect(state.unreadMessagesCount).toBe(0);
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(0);
        });

        it('keeps the read marker when close is dispatched again after the panel is already closed', () => {
            const message = createMessage({ messageId: 'remote-1' });
            const state = reducer(createState({
                focusedTab: ChatTabs.POLLS,
                isOpen: false,
                messages: [ message ],
                unreadMessagesCount: 1
            }), { type: CLOSE_CHAT });

            expect(state.lastReadMessage).toBeUndefined();
            expect(state.unreadMessagesCount).toBe(1);
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(1);
        });

        it('marks existing unread messages as read when reopening the chat tab', () => {
            let state = createState({ focusedTab: ChatTabs.CHAT });

            state = addIncomingMessage(state);
            expect(state.unreadMessagesCount).toBe(1);
            expect(state.lastReadMessage).toBeUndefined();

            state = reducer(createState(state), { type: OPEN_CHAT });

            expect(state.unreadMessagesCount).toBe(0);
            expect(state.lastReadMessage).toBe(state.messages[0]);
        });

        it('marks the newest native message as read when switching to the chat tab', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });
            const newest = createMessage({ messageId: 'newest' });
            const older = createMessage({ messageId: 'older' });
            const state = createState({
                focusedTab: ChatTabs.POLLS,
                isOpen: true,
                messages: [ newest, older ],
                unreadMessagesCount: 2
            });

            const chatState = reducer(state, { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });

            expect(chatState.unreadMessagesCount).toBe(0);
            expect(chatState.lastReadMessage).toBe(newest);
        });

        it('clears unread count when opening lobby chat on the chat tab', () => {
            let state = createState();

            state = reducer(createState(state), { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
            state = addIncomingMessage(state);

            expect(state.unreadMessagesCount).toBe(1);

            state = reducer(createState(state), {
                open: true,
                participant: { id: 'lobby-1', name: 'Lobby' },
                type: SET_LOBBY_CHAT_RECIPIENT
            });

            expect(state.isOpen).toBe(true);
            expect(state.unreadMessagesCount).toBe(0);
            expect(state.lastReadMessage).toBe(state.messages[0]);
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(0);
        });

        it('keeps unread messages when lobby chat opens on another tab', () => {
            const unread = createMessage({ messageId: 'remote-1' });
            const state = reducer(createState({
                focusedTab: ChatTabs.POLLS,
                isOpen: false,
                messages: [ unread ],
                unreadMessagesCount: 1
            }), {
                open: true,
                participant: { id: 'lobby-1', name: 'Lobby' },
                type: SET_LOBBY_CHAT_RECIPIENT
            });

            expect(state.isOpen).toBe(true);
            expect(state.unreadMessagesCount).toBe(1);
            expect(state.lastReadMessage).toBeUndefined();
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(1);
        });

        it('does not move the read marker when a lobby recipient is set without opening the panel', () => {
            const unread = createMessage({ messageId: 'remote-1' });
            const state = reducer(createState({
                focusedTab: ChatTabs.CHAT,
                isOpen: false,
                messages: [ unread ],
                unreadMessagesCount: 1
            }), {
                open: false,
                participant: { id: 'lobby-1', name: 'Lobby' },
                type: SET_LOBBY_CHAT_RECIPIENT
            });

            expect(state.isOpen).toBe(false);
            expect(state.unreadMessagesCount).toBe(1);
            expect(state.lastReadMessage).toBeUndefined();
        });

        it('marks messages read when lobby chat becomes active on the chat tab', () => {
            const unread = createMessage({ messageId: 'remote-1' });
            const state = reducer(createState({
                focusedTab: ChatTabs.CHAT,
                isOpen: false,
                messages: [ unread ],
                unreadMessagesCount: 1
            }), {
                payload: true,
                type: SET_LOBBY_CHAT_ACTIVE_STATE
            });

            expect(state.isOpen).toBe(true);
            expect(state.isLobbyChatActive).toBe(true);
            expect(state.unreadMessagesCount).toBe(0);
            expect(state.lastReadMessage).toBe(state.messages[0]);
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(0);
        });

        it('keeps unread messages when lobby chat becomes active on another tab', () => {
            const unread = createMessage({ messageId: 'remote-1' });
            const state = reducer(createState({
                focusedTab: ChatTabs.FILE_SHARING,
                isOpen: true,
                messages: [ unread ],
                unreadMessagesCount: 1
            }), {
                payload: true,
                type: SET_LOBBY_CHAT_ACTIVE_STATE
            });

            expect(state.unreadMessagesCount).toBe(1);
            expect(state.lastReadMessage).toBeUndefined();
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(1);
        });

        it('marks the newest native message read when lobby chat becomes active on the chat tab', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            const newest = createMessage({ messageId: 'newest', timestamp: 2 });
            const older = createMessage({ messageId: 'older', timestamp: 1 });
            const state = reducer(createState({
                focusedTab: ChatTabs.CHAT,
                isOpen: false,
                messages: [ newest, older ],
                unreadMessagesCount: 2
            }), {
                payload: true,
                type: SET_LOBBY_CHAT_ACTIVE_STATE
            });

            expect(state.unreadMessagesCount).toBe(0);
            expect(state.lastReadMessage).toBe(newest);
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(0);
        });

        it('keeps unread messages when the panel opens directly on file sharing', () => {
            // Dragging a file in while the panel is closed calls openChatTab(FILE_SHARING),
            // which focuses Files and then opens the panel. Chat is never focused.
            const first = createMessage({ messageId: 'm1', timestamp: 1 });
            const second = createMessage({ messageId: 'm2', timestamp: 2 });
            let state = createState({
                focusedTab: undefined,
                isOpen: false,
                messages: [ first, second ],
                unreadMessagesCount: 2
            });

            state = reducer(createState(state), { tabId: ChatTabs.FILE_SHARING, type: SET_FOCUSED_TAB });
            state = reducer(createState(state), { type: OPEN_CHAT });

            expect(state.isOpen).toBe(true);
            expect(state.focusedTab).toBe(ChatTabs.FILE_SHARING);
            expect(state.unreadMessagesCount).toBe(2);
            expect(state.lastReadMessage).toBeUndefined();
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(2);
        });

        it('does not count local, error, or reaction messages when chat is closed', () => {
            let state = reducer(createState(), { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });

            state = reducer(createState(state), {
                displayName: 'Alice',
                hasRead: true,
                isReaction: false,
                lobbyChat: false,
                message: 'Local',
                messageId: 'message-2',
                messageType: MESSAGE_TYPE_LOCAL,
                participantId: 'participant-1',
                privateMessage: false,
                recipient: '',
                timestamp: 2,
                type: ADD_MESSAGE
            });

            expect(state.unreadMessagesCount).toBe(0);
            expect(state.lastReadMessage).toBeUndefined();

            state = reducer(createState(state), {
                displayName: 'System',
                hasRead: false,
                isReaction: false,
                lobbyChat: false,
                message: 'Error',
                messageId: 'message-3',
                messageType: MESSAGE_TYPE_ERROR,
                participantId: 'participant-1',
                privateMessage: false,
                recipient: '',
                timestamp: 3,
                type: ADD_MESSAGE
            });

            expect(state.unreadMessagesCount).toBe(0);

            state = reducer(createState(state), {
                displayName: 'Alice',
                hasRead: false,
                isReaction: true,
                lobbyChat: false,
                message: '👍',
                messageId: 'message-4',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'participant-1',
                privateMessage: false,
                recipient: '',
                timestamp: 4,
                type: ADD_MESSAGE
            });

            expect(state.unreadMessagesCount).toBe(0);
        });

        it('does not mark earlier messages read when a local message arrives on another tab', () => {
            const unread = createMessage({ messageId: 'remote-1' });
            const state = reducer(createState({
                focusedTab: ChatTabs.POLLS,
                isOpen: true,
                messages: [ unread ],
                unreadMessagesCount: 1
            }), {
                displayName: 'Local',
                hasRead: true,
                message: 'Sent while polls is open',
                messageId: 'local-1',
                messageType: MESSAGE_TYPE_LOCAL,
                participantId: 'local-1',
                timestamp: 2,
                type: ADD_MESSAGE
            });

            expect(state.messages).toHaveLength(2);
            expect(state.lastReadMessage).toBeUndefined();
            expect(state.unreadMessagesCount).toBe(1);
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(1);
        });

        it('does not mark earlier messages read when a local file message arrives on the files tab', () => {
            const unread = createMessage({ messageId: 'remote-1' });
            const state = reducer(createState({
                focusedTab: ChatTabs.FILE_SHARING,
                isOpen: true,
                messages: [ unread ],
                unreadMessagesCount: 1
            }), {
                displayName: 'Local',
                fileMetadata: {
                    authorParticipantId: 'local-1',
                    fileId: 'file-1',
                    fileName: 'notes.txt'
                } as IFileMetadata,
                hasRead: true,
                message: '',
                messageId: 'file-1',
                messageType: MESSAGE_TYPE_LOCAL,
                participantId: 'local-1',
                timestamp: 2,
                type: ADD_MESSAGE
            });

            expect(state.lastReadMessage).toBeUndefined();
            expect(state.unreadMessagesCount).toBe(1);
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(1);
        });

        it.each([ ChatTabs.FILE_SHARING, ChatTabs.POLLS ])(
            'keeps unread messages when a chat error arrives on the %s tab and clears them when chat opens',
            focusedTab => {
                const first = createMessage({ messageId: 'm1', timestamp: 1 });
                const second = createMessage({ messageId: 'm2', timestamp: 2 });
                let state = reducer(createState({
                    focusedTab,
                    isOpen: true,
                    messages: [ first, second ],
                    unreadMessagesCount: 2
                }), {
                    hasRead: true,
                    message: 'Rate limit exceeded',
                    messageId: 'error-1',
                    messageType: MESSAGE_TYPE_ERROR,
                    privateMessage: false,
                    timestamp: 3,
                    type: ADD_MESSAGE
                });

                expect(state.messages).toHaveLength(3);
                expect(state.lastReadMessage).toBeUndefined();
                expect(state.unreadMessagesCount).toBe(2);
                expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(2);

                state = reducer(createState(state), { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });

                expect(state.unreadMessagesCount).toBe(0);
                expect(state.lastReadMessage).toBe(state.messages[2]);
                expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(0);
            });

        it('moves the read marker when a chat error arrives while the chat tab is visible', () => {
            const unread = createMessage({ messageId: 'remote-1' });
            const state = reducer(createState({
                focusedTab: ChatTabs.CHAT,
                isOpen: true,
                messages: [ unread ],
                unreadMessagesCount: 0
            }), {
                hasRead: true,
                message: 'Rate limit exceeded',
                messageId: 'error-1',
                messageType: MESSAGE_TYPE_ERROR,
                privateMessage: false,
                timestamp: 2,
                type: ADD_MESSAGE
            });

            expect(state.lastReadMessage).toBe(state.messages[1]);
            expect(state.unreadMessagesCount).toBe(0);
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(0);
        });

        it('moves the read marker when a local message arrives while the chat tab is visible', () => {
            const unread = createMessage({ messageId: 'remote-1' });
            const state = reducer(createState({
                focusedTab: ChatTabs.CHAT,
                isOpen: true,
                messages: [ unread ],
                unreadMessagesCount: 0
            }), {
                displayName: 'Local',
                hasRead: true,
                message: 'Sent while looking at chat',
                messageId: 'local-1',
                messageType: MESSAGE_TYPE_LOCAL,
                participantId: 'local-1',
                timestamp: 2,
                type: ADD_MESSAGE
            });

            expect(state.lastReadMessage).toBe(state.messages[1]);
            expect(state.unreadMessagesCount).toBe(0);
            expect(getUnreadCount({ 'features/chat': state } as IReduxState)).toBe(0);
        });

        it('counts remote messages with hasRead when chat is open on another tab', () => {
            let state = reducer(createState(), { type: OPEN_CHAT });

            state = reducer(createState(state), { tabId: ChatTabs.POLLS, type: SET_FOCUSED_TAB });
            state = reducer(createState(state), {
                displayName: 'Alice',
                hasRead: true,
                isReaction: false,
                lobbyChat: false,
                message: 'Hello',
                messageId: 'message-5',
                messageType: MESSAGE_TYPE_REMOTE,
                participantId: 'participant-1',
                privateMessage: false,
                recipient: '',
                timestamp: 5,
                type: ADD_MESSAGE
            });

            expect(state.unreadMessagesCount).toBe(1);
        });
    });

    describe('ADD_MESSAGE_REACTION', () => {
        it('adds reaction participants to matching active message and updates lastReadMessage reference', () => {
            const initialMsg = createMessage({ messageId: 'msg-1' });
            const stateWithMsg = createState({
                lastReadMessage: initialMsg,
                messages: [ initialMsg ]
            });

            const nextState = reducer(stateWithMsg, {
                messageId: 'msg-1',
                participantId: 'p2',
                reactionList: [ '👍', '🔥' ],
                type: ADD_MESSAGE_REACTION
            });

            expect(nextState.messages[0].reactions.get('👍')?.has('p2')).toBe(true);
            expect(nextState.messages[0].reactions.get('🔥')?.has('p2')).toBe(true);
            expect(nextState.lastReadMessage).toBe(nextState.messages[0]);
        });

        it('ignores reactions on deleted or moderated messages', () => {
            const deletedMsg = createMessage({ isDeleted: true, messageId: 'msg-del' });
            const moderatedMsg = createMessage({ isModerated: true, messageId: 'msg-mod' });
            const state = createState({
                messages: [ deletedMsg, moderatedMsg ]
            });

            let nextState = reducer(state, {
                messageId: 'msg-del',
                participantId: 'p2',
                reactionList: [ '👍' ],
                type: ADD_MESSAGE_REACTION
            });

            nextState = reducer(createState(nextState), {
                messageId: 'msg-mod',
                participantId: 'p2',
                reactionList: [ '👍' ],
                type: ADD_MESSAGE_REACTION
            });

            expect(nextState.messages[0].reactions.size).toBe(0);
            expect(nextState.messages[1].reactions.size).toBe(0);
        });
    });

    describe('EDIT_MESSAGE, MODERATE_MESSAGE, RETRACT_MESSAGE, SET_MESSAGE_DISPLAY_NAME', () => {
        it('edits existing message from same author and updates lastReadMessage reference', () => {
            const initialMsg = createMessage({ messageId: 'msg-1', participantId: 'p1' });
            const stateWithMsg = createState({
                lastReadMessage: initialMsg,
                messages: [ initialMsg ]
            });

            const nextState = reducer(stateWithMsg, {
                message: {
                    editedAt: 5000,
                    message: 'Updated text',
                    messageId: 'msg-1',
                    participantId: 'p1'
                },
                type: EDIT_MESSAGE
            });

            expect(nextState.messages[0].message).toBe('Updated text');
            expect(nextState.messages[0].isEdited).toBe(true);
            expect(nextState.messages[0].editedAt).toBe(5000);
            expect(nextState.lastReadMessage).toBe(nextState.messages[0]);
        });

        it('returns same state when edit lacks participantId, author mismatches, or message is deleted/moderated', () => {
            const msg = createMessage({ messageId: 'msg-1', participantId: 'p1' });
            const deletedMsg = createMessage({ isDeleted: true, messageId: 'msg-2', participantId: 'p1' });
            const moderatedMsg = createMessage({ isModerated: true, messageId: 'msg-3', participantId: 'p1' });
            const state = createState({
                messages: [ msg, deletedMsg, moderatedMsg ]
            });

            expect(reducer(state, {
                message: { editedAt: 2000, message: 'X', messageId: 'msg-1' },
                type: EDIT_MESSAGE
            })).toBe(state);

            expect(reducer(state, {
                message: { editedAt: 2000, message: 'X', messageId: 'msg-1', participantId: 'p2' },
                type: EDIT_MESSAGE
            })).toBe(state);

            expect(reducer(state, {
                message: { editedAt: 2000, message: 'X', messageId: 'msg-2', participantId: 'p1' },
                type: EDIT_MESSAGE
            })).toBe(state);

            expect(reducer(state, {
                message: { editedAt: 2000, message: 'X', messageId: 'msg-3', participantId: 'p1' },
                type: EDIT_MESSAGE
            })).toBe(state);
        });

        it('moderates existing message, clears text, caches pendingModeration, and updates lastReadMessage', () => {
            const msg = createMessage({ messageId: 'msg-1' });
            const state = createState({
                lastReadMessage: msg,
                messages: [ msg ]
            });

            const nextState = reducer(state, {
                messageId: 'msg-1',
                reason: 'policy',
                type: MODERATE_MESSAGE
            });

            expect(nextState.messages[0].message).toBe('');
            expect(nextState.messages[0].isModerated).toBe(true);
            expect(nextState.messages[0].moderationReason).toBe('policy');
            expect(nextState.pendingModerations['msg-1']).toEqual({ reason: 'policy' });
            expect(nextState.lastReadMessage).toBe(nextState.messages[0]);
        });

        it('retracts message only when retractedBy matches participantId', () => {
            const msg = createMessage({ messageId: 'msg-1', participantId: 'p1' });
            const state = createState({
                lastReadMessage: msg,
                messages: [ msg ]
            });

            expect(reducer(state, {
                messageId: 'msg-1',
                retractedBy: 'other',
                type: RETRACT_MESSAGE
            })).toBe(state);

            const retractedState = reducer(state, {
                messageId: 'msg-1',
                retractedBy: 'p1',
                type: RETRACT_MESSAGE
            });

            expect(retractedState.messages[0].message).toBe('');
            expect(retractedState.messages[0].isDeleted).toBe(true);
            expect(retractedState.messages[0].retractedBy).toBe('p1');
            expect(retractedState.lastReadMessage).toBe(retractedState.messages[0]);
        });

        it('updates message displayName only when changed', () => {
            const msg = createMessage({ displayName: 'Alice', messageId: 'msg-1' });
            const state = createState({
                lastReadMessage: msg,
                messages: [ msg ]
            });

            expect(reducer(state, {
                displayName: 'Alice',
                messageId: 'msg-1',
                type: SET_MESSAGE_DISPLAY_NAME
            })).toBe(state);

            const nextState = reducer(state, {
                displayName: 'Alice Updated',
                messageId: 'msg-1',
                type: SET_MESSAGE_DISPLAY_NAME
            });

            expect(nextState.messages[0].displayName).toBe('Alice Updated');
            expect(nextState.lastReadMessage).toBe(nextState.messages[0]);
        });
    });

    describe('Chat window, tabs, search, lobby, and permissions', () => {
        it('opens chat and sets private recipient on OPEN_CHAT', () => {
            const recipient = Object.freeze({ id: 'p2', name: 'Bob' }) as IParticipant;
            const state = reducer(createState(), { participant: recipient, type: OPEN_CHAT });

            expect(state.isOpen).toBe(true);
            expect(state.privateMessageRecipient).toBe(recipient);
        });

        it('updates privateMessageRecipient on SET_PRIVATE_MESSAGE_RECIPIENT', () => {
            const recipient = Object.freeze({ id: 'p2', name: 'Bob' }) as IParticipant;
            const state = reducer(createState(), {
                participant: recipient,
                type: SET_PRIVATE_MESSAGE_RECIPIENT
            });

            expect(state.privateMessageRecipient).toBe(recipient);
        });

        it('closes chat and marks last message as read on web on CLOSE_CHAT', () => {
            const msg1 = createMessage({ messageId: 'msg-1' });
            const msg2 = createMessage({ messageId: 'msg-2' });
            const state = createState({
                focusedTab: ChatTabs.CHAT,
                isLobbyChatActive: true,
                isOpen: true,
                messages: [ msg1, msg2 ],
                searchMatchIndex: 2,
                searchQuery: 'hello',
                unreadMessagesCount: 3
            });

            const closedState = reducer(state, { type: CLOSE_CHAT });

            expect(closedState.isOpen).toBe(false);
            expect(closedState.lastReadMessage).toBe(msg2);
            expect(closedState.isLobbyChatActive).toBe(false);
            expect(closedState.searchQuery).toBe('');
            expect(closedState.searchMatchIndex).toBe(0);
            expect(closedState.unreadMessagesCount).toBe(0);
        });

        it('marks messages[0] as lastReadMessage on CLOSE_CHAT when navigator.product is ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            const newestMsg = createMessage({ messageId: 'msg-newest', timestamp: 2000 });
            const olderMsg = createMessage({ messageId: 'msg-older', timestamp: 1000 });
            const state = createState({
                focusedTab: ChatTabs.POLLS,
                isOpen: true,
                messages: [ newestMsg, olderMsg ],
                unreadMessagesCount: 2
            });

            const closedState = reducer(state, { type: CLOSE_CHAT });

            expect(closedState.isOpen).toBe(false);
            expect(closedState.lastReadMessage).toBe(newestMsg);
            expect(closedState.unreadMessagesCount).toBe(0);
            expect(getUnreadCount({ 'features/chat': closedState } as IReduxState)).toBe(0);
        });

        it('sets lobby recipient and activates lobby chat on SET_LOBBY_CHAT_RECIPIENT', () => {
            const lobbyRecipient = Object.freeze({ id: 'knocker-1', name: 'Knocker' });
            const state = reducer(createState({ privateMessageRecipient: { id: 'p2', name: 'Bob' } as IParticipant }), {
                open: true,
                participant: lobbyRecipient,
                type: SET_LOBBY_CHAT_RECIPIENT
            });

            expect(state.isLobbyChatActive).toBe(true);
            expect(state.lobbyMessageRecipient).toBe(lobbyRecipient);
            expect(state.privateMessageRecipient).toBeUndefined();
            expect(state.isOpen).toBe(true);
        });

        it('updates lobby active state and opens chat when enabled on SET_LOBBY_CHAT_ACTIVE_STATE', () => {
            const state = reducer(createState({ isOpen: false }), {
                payload: true,
                type: SET_LOBBY_CHAT_ACTIVE_STATE
            });

            expect(state.isLobbyChatActive).toBe(true);
            expect(state.isOpen).toBe(true);
        });

        it('removes lobby messages on web and falls back lastReadMessage to older kept message on REMOVE_LOBBY_CHAT_PARTICIPANT', () => {
            const regularMsg = createMessage({ lobbyChat: false, messageId: 'm1' });
            const lobbyMsg = createMessage({ lobbyChat: true, messageId: 'm2' });
            const state = createState({
                isLobbyChatActive: true,
                isOpen: true,
                lastReadMessage: lobbyMsg,
                lobbyMessageRecipient: { id: 'knocker-1', name: 'Knocker' },
                messages: [ regularMsg, lobbyMsg ]
            });

            const afterRemoval = reducer(state, {
                removeLobbyChatMessages: true,
                type: REMOVE_LOBBY_CHAT_PARTICIPANT
            });

            expect(afterRemoval.messages).toEqual([ regularMsg ]);
            expect(afterRemoval.lastReadMessage).toBe(regularMsg);
            expect(afterRemoval.isOpen).toBe(false);
            expect(afterRemoval.isLobbyChatActive).toBe(false);
            expect(afterRemoval.lobbyMessageRecipient).toBeUndefined();
        });

        it('walks forward to older kept message on REMOVE_LOBBY_CHAT_PARTICIPANT when navigator.product is ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            const newestLobbyMsg = createMessage({ lobbyChat: true, messageId: 'm-lobby', timestamp: 3000 });
            const olderRegularMsg = createMessage({ lobbyChat: false, messageId: 'm-older', timestamp: 2000 });
            const oldestRegularMsg = createMessage({ lobbyChat: false, messageId: 'm-oldest', timestamp: 1000 });
            const state = createState({
                isLobbyChatActive: true,
                isOpen: true,
                lastReadMessage: newestLobbyMsg,
                messages: [ newestLobbyMsg, olderRegularMsg, oldestRegularMsg ]
            });

            const afterRemoval = reducer(state, {
                removeLobbyChatMessages: true,
                type: REMOVE_LOBBY_CHAT_PARTICIPANT
            });

            expect(afterRemoval.messages).toEqual([ olderRegularMsg, oldestRegularMsg ]);
            expect(afterRemoval.lastReadMessage).toBe(olderRegularMsg);
        });

        it('resets unreadMessagesCount when switching focus to ChatTabs.CHAT', () => {
            const state = createState({
                unreadFileIds: [ 'f1', 'f2', 'f3' ],
                unreadMessagesCount: 5
            });

            const chatTabState = reducer(state, {
                tabId: ChatTabs.CHAT,
                type: SET_FOCUSED_TAB
            });

            expect(chatTabState.focusedTab).toBe(ChatTabs.CHAT);
            expect(chatTabState.unreadMessagesCount).toBe(0);
            expect(chatTabState.unreadFileIds).toEqual([ 'f1', 'f2', 'f3' ]);
        });

        it('resets unreadFileIds when switching focus to ChatTabs.FILE_SHARING', () => {
            const state = createState({
                unreadFileIds: [ 'f1', 'f2', 'f3' ],
                unreadMessagesCount: 5
            });

            const fileTabState = reducer(state, {
                tabId: ChatTabs.FILE_SHARING,
                type: SET_FOCUSED_TAB
            });

            expect(fileTabState.focusedTab).toBe(ChatTabs.FILE_SHARING);
            expect(fileTabState.unreadFileIds).toEqual([]);
            expect(fileTabState.unreadMessagesCount).toBe(5);
        });

        it('updates searchMatchIndex on SET_CHAT_SEARCH_MATCH_INDEX', () => {
            const state = reducer(createState(), { index: 3, type: SET_CHAT_SEARCH_MATCH_INDEX });

            expect(state.searchMatchIndex).toBe(3);
        });

        it('sets searchQuery and resets searchMatchIndex on SET_CHAT_SEARCH_QUERY', () => {
            const state = reducer(createState({ searchMatchIndex: 3 }), {
                query: 'meeting',
                type: SET_CHAT_SEARCH_QUERY
            });

            expect(state.searchQuery).toBe('meeting');
            expect(state.searchMatchIndex).toBe(0);
        });

        it('resets search state on CLEAR_CHAT_SEARCH', () => {
            const state = reducer(createState({ searchMatchIndex: 2, searchQuery: 'meeting' }), {
                type: CLEAR_CHAT_SEARCH
            });

            expect(state.searchQuery).toBe('');
            expect(state.searchMatchIndex).toBe(0);
        });

        it('resets chat state while preserving user width on CLEAR_CHAT_STATE', () => {
            const message = createMessage({ messageId: 'm1' });
            const state = createState({
                isOpen: true,
                lastReadMessage: message,
                messages: [ message ],
                unreadMessagesCount: 4,
                width: { current: 420, userSet: 420 }
            });

            const cleared = reducer(state, { type: CLEAR_CHAT_STATE });

            expect(cleared.isOpen).toBe(false);
            expect(cleared.messages).toEqual([]);
            expect(cleared.lastReadMessage).toBeUndefined();
            expect(cleared.unreadMessagesCount).toBe(0);
            expect(getUnreadCount({ 'features/chat': cleared } as IReduxState)).toBe(0);
            expect(cleared.width).toEqual({ current: 420, userSet: 420 });
        });

        it('updates chat permissions on UPDATE_CONFERENCE_METADATA', () => {
            const state = reducer(createState(), {
                metadata: {
                    permissions: {
                        groupChatRestricted: true,
                        privateChatRestricted: true
                    }
                },
                type: UPDATE_CONFERENCE_METADATA
            });

            expect(state.groupChatWithPermissions).toBe(true);
            expect(state.privateChatWithPermissions).toBe(true);
        });

        it('returns the same state on UPDATE_CONFERENCE_METADATA when permissions are absent', () => {
            const state = createState({ groupChatWithPermissions: true });

            expect(reducer(state, { metadata: {}, type: UPDATE_CONFERENCE_METADATA })).toBe(state);
        });

        it('sets current width on SET_CHAT_WIDTH', () => {
            const state = reducer(createState(), { width: 380, type: SET_CHAT_WIDTH });

            expect(state.width).toEqual({ current: 380, userSet: null });
        });

        it('sets current and userSet width on SET_USER_CHAT_WIDTH', () => {
            const state = reducer(createState(), { width: 420, type: SET_USER_CHAT_WIDTH });

            expect(state.width).toEqual({ current: 420, userSet: 420 });
        });

        it('updates isResizing on SET_CHAT_IS_RESIZING', () => {
            const state = reducer(createState(), { resizing: true, type: SET_CHAT_IS_RESIZING });

            expect(state.isResizing).toBe(true);
        });

        it('updates messageModerationSupported on SET_MESSAGE_MODERATION_SUPPORTED', () => {
            const state = reducer(createState(), { supported: true, type: SET_MESSAGE_MODERATION_SUPPORTED });

            expect(state.messageModerationSupported).toBe(true);
        });

        it('updates notifyPrivateRecipientsChangedTimestamp on NOTIFY_PRIVATE_RECIPIENTS_CHANGED', () => {
            const state = reducer(createState(), { payload: 99999, type: NOTIFY_PRIVATE_RECIPIENTS_CHANGED });

            expect(state.notifyPrivateRecipientsChangedTimestamp).toBe(99999);
        });
    });

    describe('File sharing unread counts and removals', () => {
        it('counts a file on ADD_FILE only when shouldIncrementUnread is true', () => {
            const file = { fileId: 'f1', fileName: 'notes.pdf', fileSize: 100 } as IFileMetadata;
            let state = reducer(createState(), { file, shouldIncrementUnread: false, type: ADD_FILE });

            expect(state.unreadFileIds).toEqual([]);

            state = reducer(createState(state), { file, shouldIncrementUnread: true, type: ADD_FILE });
            expect(state.unreadFileIds).toEqual([ 'f1' ]);
        });

        it('counts a repeated file id once', () => {
            const file = { fileId: 'f1', fileName: 'notes.pdf', fileSize: 100 } as IFileMetadata;
            const added = reducer(createState(), { file, shouldIncrementUnread: true, type: ADD_FILE });
            const repeated = reducer(createState(added), { file, shouldIncrementUnread: true, type: ADD_FILE });
            const listed = reducer(createState(repeated), { newRemoteFileIds: [ 'f1' ], type: _FILE_LIST_RECEIVED });

            expect(listed.unreadFileIds).toEqual([ 'f1' ]);

            const removed = reducer(createState(listed), { fileId: 'f1', type: _FILE_REMOVED });

            expect(removed.unreadFileIds).toEqual([]);
        });

        it.each([
            { expected: 0, isOpen: true, tab: ChatTabs.FILE_SHARING },
            { expected: 2, isOpen: false, tab: ChatTabs.FILE_SHARING },
            { expected: 2, isOpen: true, tab: ChatTabs.CHAT }
        ])('counts a file list with tab $tab and isOpen=$isOpen', ({ expected, isOpen, tab }) => {
            const state = createState({ focusedTab: tab, isOpen, unreadMessagesCount: 3 });
            const received = reducer(state, { newRemoteFileIds: [ 'f1', 'f2' ], type: _FILE_LIST_RECEIVED });
            const repeated = reducer(received, { newRemoteFileIds: [], type: _FILE_LIST_RECEIVED });

            expect(received.unreadFileIds).toHaveLength(expected);
            expect(repeated.unreadFileIds).toHaveLength(expected);
            expect(repeated.unreadMessagesCount).toBe(3);
        });

        it('adds new remote files to the existing unread count on _FILE_LIST_RECEIVED', () => {
            const state = reducer(createState({ unreadFileIds: [ 'f1', 'f2', 'f3' ] }), {
                newRemoteFileIds: [ 'f4', 'f5' ],
                type: _FILE_LIST_RECEIVED
            });

            expect(state.unreadFileIds).toEqual([ 'f1', 'f2', 'f3', 'f4', 'f5' ]);
        });

        it('marks matching file message deleted on _FILE_REMOVED and ignores already deleted files', () => {
            const fileMsg = createMessage({
                fileMetadata: { fileId: 'f1', fileName: 'notes.pdf', fileSize: 100 } as IFileMetadata,
                messageId: 'f1'
            });
            const state = createState({
                lastReadMessage: fileMsg,
                messages: [ fileMsg ]
            });

            const nextState = reducer(state, { fileId: 'f1', type: _FILE_REMOVED });

            expect(nextState.messages[0].fileMetadata?.isDeleted).toBe(true);
            expect(nextState.lastReadMessage).toBe(nextState.messages[0]);

            const frozenNextState = createState(nextState);

            expect(reducer(frozenNextState, { fileId: 'f1', type: _FILE_REMOVED })).toBe(frozenNextState);
        });

        it('stops counting an unread file that is removed before it is seen', () => {
            const file = { fileId: 'f1', fileName: 'notes.pdf', fileSize: 100 } as IFileMetadata;
            const added = reducer(createState(), { file, shouldIncrementUnread: true, type: ADD_FILE });

            expect(added.unreadFileIds).toEqual([ 'f1' ]);

            const removed = reducer(createState(added), { fileId: 'f1', type: _FILE_REMOVED });

            expect(removed.unreadFileIds).toEqual([]);
        });

        it('stops counting an unread file from the received list when it is removed', () => {
            const received = reducer(createState(), {
                newRemoteFileIds: [ 'f1', 'f2' ],
                type: _FILE_LIST_RECEIVED
            });

            expect(received.unreadFileIds).toEqual([ 'f1', 'f2' ]);

            const removed = reducer(createState(received), { fileId: 'f2', type: _FILE_REMOVED });

            expect(removed.unreadFileIds).toEqual([ 'f1' ]);
        });

        it('keeps the unread count when a file that is not unread is removed', () => {
            const fileMsg = createMessage({
                fileMetadata: { fileId: 'f2', fileName: 'notes.pdf', fileSize: 100 } as IFileMetadata,
                messageId: 'f2'
            });
            const state = createState({
                messages: [ fileMsg ],
                unreadFileIds: [ 'f1' ]
            });

            const removed = reducer(state, { fileId: 'f2', type: _FILE_REMOVED });

            expect(removed.messages[0].fileMetadata?.isDeleted).toBe(true);
            expect(removed.unreadFileIds).toEqual([ 'f1' ]);
        });
    });
});
