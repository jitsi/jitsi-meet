// @vitest-environment happy-dom

import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { ADD_MESSAGE, CLOSE_CHAT, OPEN_CHAT, SET_FOCUSED_TAB, SET_LOBBY_CHAT_RECIPIENT } from './actionTypes';
import { ChatTabs, MESSAGE_TYPE_ERROR, MESSAGE_TYPE_LOCAL, MESSAGE_TYPE_REMOTE } from './constants';
import './reducer';

vi.mock('./functions', () => ({
    addPendingEntry: vi.fn()
}));

type IChatState = IReduxState['features/chat'];

const reducer: Reducer<IChatState> = ReducerRegistry._elements['features/chat'];

function addIncomingMessage(state: IChatState): IChatState {
    return reducer(state, {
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
}

describe('Chat reducer', () => {
    it('counts messages received after closing the chat while the chat tab remains focused', () => {
        let state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        state = reducer(state, { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
        state = reducer(state, { type: OPEN_CHAT });
        state = reducer(state, { type: CLOSE_CHAT });

        expect(state.isOpen).toBe(false);
        expect(state.focusedTab).toBe(ChatTabs.CHAT);

        expect(addIncomingMessage(state).unreadMessagesCount).toBe(1);
    });

    it('does not count messages while the open chat tab is focused', () => {
        let state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        state = reducer(state, { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
        state = reducer(state, { type: OPEN_CHAT });

        expect(addIncomingMessage(state).unreadMessagesCount).toBe(0);
    });

    it('keeps unread count when reopening on another tab and clears it when switching to chat', () => {
        let state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        state = reducer(state, { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
        state = reducer(state, { type: OPEN_CHAT });
        state = reducer(state, { type: CLOSE_CHAT });
        state = addIncomingMessage(state);

        expect(state.unreadMessagesCount).toBe(1);

        state = reducer(state, { tabId: ChatTabs.POLLS, type: SET_FOCUSED_TAB });
        state = reducer(state, { type: OPEN_CHAT });

        expect(state.unreadMessagesCount).toBe(1);

        state = reducer(state, { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });

        expect(state.unreadMessagesCount).toBe(0);
    });

    it('clears unread count when opening lobby chat on the chat tab', () => {
        let state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        state = reducer(state, { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
        state = addIncomingMessage(state);

        expect(state.unreadMessagesCount).toBe(1);

        state = reducer(state, { open: true, participant: { id: 'lobby-1', name: 'Lobby' }, type: SET_LOBBY_CHAT_RECIPIENT });

        expect(state.isOpen).toBe(true);
        expect(state.unreadMessagesCount).toBe(0);
    });

    it('does not count local, error, or reaction messages when chat is closed', () => {
        let state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        state = reducer(state, { tabId: ChatTabs.CHAT, type: SET_FOCUSED_TAB });
        state = reducer(state, {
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

        state = reducer(state, {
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

        state = reducer(state, {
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

    it('counts remote messages with hasRead when chat is open on another tab', () => {
        let state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        state = reducer(state, { type: OPEN_CHAT });
        state = reducer(state, { tabId: ChatTabs.POLLS, type: SET_FOCUSED_TAB });
        state = reducer(state, {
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
