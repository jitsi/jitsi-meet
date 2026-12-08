// @vitest-environment happy-dom

import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { ADD_MESSAGE, CLOSE_CHAT, OPEN_CHAT, SET_FOCUSED_TAB } from './actionTypes';
import { ChatTabs, MESSAGE_TYPE_REMOTE } from './constants';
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
});
