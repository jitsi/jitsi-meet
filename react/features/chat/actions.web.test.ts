import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';

import { OPEN_CHAT, SEND_MESSAGE, SET_FOCUSED_TAB, SET_PRIVATE_MESSAGE_RECIPIENT } from './actionTypes';
import { openChatTab, sendMessageTo } from './actions.web';
import { ChatTabs } from './constants';
import { getFocusedTab, isChatTabEnabled } from './functions';

vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({ default: {} }));
vi.mock('./actions.any', () => ({
    sendMessage: (message: string, ignorePrivacy: boolean) => ({ type: SEND_MESSAGE, ignorePrivacy, message }),
    setFocusedTab: (tabId: ChatTabs) => ({ type: SET_FOCUSED_TAB, tabId }),
    setPrivateMessageRecipient: (participant?: object) => ({ type: SET_PRIVATE_MESSAGE_RECIPIENT, participant })
}));
vi.mock('./functions', () => ({
    getFocusedTab: vi.fn(),
    isChatDisabled: vi.fn(),
    isChatTabEnabled: vi.fn()
}));

describe('openChatTab', () => {
    const dispatch = vi.fn();

    const run = (isOpen: boolean, tab: ChatTabs) => {
        const state = { 'features/chat': { isOpen, privateMessageRecipient: { id: 'recipient-id' } } };

        openChatTab(tab)(dispatch, () => state as ReturnType<IStore['getState']>);
    };

    beforeEach(() => {
        dispatch.mockClear();
        vi.mocked(getFocusedTab).mockReturnValue(ChatTabs.CHAT);
        vi.mocked(isChatTabEnabled).mockReturnValue(true);
    });

    it.each(Object.values(ChatTabs))('opens a closed panel on %s', tab => {
        run(false, tab);

        expect(dispatch.mock.calls).toEqual([
            [ { type: SET_FOCUSED_TAB, tabId: tab } ],
            [ { type: OPEN_CHAT } ]
        ]);
    });

    it('switches tabs without reopening the panel and resetting the private chat recipient', () => {
        run(true, ChatTabs.POLLS);

        expect(dispatch.mock.calls).toEqual([
            [ { type: SET_FOCUSED_TAB, tabId: ChatTabs.POLLS } ]
        ]);
    });

    it('does nothing if the tab is already selected', () => {
        run(true, ChatTabs.CHAT);

        expect(dispatch).not.toHaveBeenCalled();
    });

    it('does nothing if the requested tab is disabled', () => {
        vi.mocked(isChatTabEnabled).mockReturnValue(false);
        run(false, ChatTabs.POLLS);

        expect(dispatch).not.toHaveBeenCalled();
    });
});

describe('sendMessageTo', () => {
    const bob = { id: 'bob' };
    const carol = { id: 'carol' };

    it.each([
        { name: 'to everyone during a private chat', chosen: bob, to: undefined, ignorePrivacy: true },
        { name: 'to another participant during a private chat', chosen: bob, to: carol, ignorePrivacy: true },
        { name: 'to a participant while everyone is chosen', chosen: undefined, to: carol, ignorePrivacy: false }
    ])('sends $name and keeps the recipient the user has chosen', ({ chosen, ignorePrivacy, to }) => {
        const dispatch = vi.fn();
        const state = { 'features/chat': { privateMessageRecipient: chosen } };

        sendMessageTo('hello', to)(dispatch, () => state as ReturnType<IStore['getState']>);

        expect(dispatch.mock.calls).toEqual([
            [ { type: SET_PRIVATE_MESSAGE_RECIPIENT, participant: to } ],
            [ { type: SEND_MESSAGE, ignorePrivacy, message: 'hello' } ],
            [ { type: SET_PRIVATE_MESSAGE_RECIPIENT, participant: chosen } ]
        ]);
    });
});
