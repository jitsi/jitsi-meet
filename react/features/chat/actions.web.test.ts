import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';

import { OPEN_CHAT, SET_FOCUSED_TAB } from './actionTypes';
import { openChatTab } from './actions.web';
import { ChatTabs } from './constants';
import { getFocusedTab, isChatTabEnabled } from './functions';

vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({ default: {} }));
vi.mock('./actions.any', () => ({
    setFocusedTab: (tabId: ChatTabs) => ({ type: SET_FOCUSED_TAB, tabId })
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
