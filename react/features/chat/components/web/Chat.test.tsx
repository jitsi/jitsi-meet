// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toggleChat } from '../../actions.web';
import { ChatTabs } from '../../constants';

import Chat from './Chat';

const t = (key: string) => key;

vi.mock('tss-react/mui', () => ({
    makeStyles: () => () => () => ({
        classes: {},
        cx: (...names: string[]) => names.filter(Boolean).join(' ')
    })
}));
vi.mock('../../../base/i18n/functions.web', () => ({
    translate: (Component: React.ComponentType<any>) => () => <Component t = { t } />
}));
vi.mock('../../../base/participants/functions', () => ({
    getLocalParticipant: () => ({ name: 'Alice' }),
    getRemoteParticipants: () => undefined,
    isPrivateChatEnabledSelf: () => false
}));
vi.mock('../../../conference/functions.any', () => ({ arePollsDisabled: () => true }));
vi.mock('../../../file-sharing/components/web/FileSharing', () => ({ default: () => null }));
vi.mock('../../../file-sharing/functions.any', () => ({ isFileSharingEnabled: () => false }));
vi.mock('../../../polls/components/web/PollsPane', () => ({ default: () => null }));
vi.mock('../../../subtitles/functions.any', () => ({ isCCTabEnabled: () => false }));
vi.mock('../../actions.web', () => ({
    setChatIsResizing: vi.fn(),
    setUserChatWidth: vi.fn(),
    toggleChat: vi.fn(() => ({ type: 'TOGGLE' }))
}));
vi.mock('../../functions', () => ({
    getChatMaxSize: () => 500,
    getFocusedTab: () => ChatTabs.CHAT,
    isChatDisabled: () => false
}));
vi.mock('./ChatHeader', () => ({ default: () => null }));
vi.mock('./ChatInput', () => ({ default: () => <textarea /> }));
vi.mock('./ClosedCaptionsTab', () => ({ default: () => null }));
vi.mock('./DisplayNameForm', () => ({ default: () => null }));
vi.mock('./KeyboardAvoider', () => ({ default: () => null }));
vi.mock('./MessageContainer', () => ({ default: () => null }));
vi.mock('./MessageRecipient', () => ({ default: () => null }));

describe('Chat', () => {
    let container: HTMLDivElement;
    let onParentKeyDown: Mock<() => void>;
    let root: Root;

    /**
     * Presses a key in the message input.
     *
     * @param {string} key - The key.
     * @param {KeyboardEventInit} init - Additional keyboard event properties.
     * @returns {KeyboardEvent}
     */
    function press(key: string, init?: KeyboardEventInit) {
        const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init, key });

        flushSync(() => {
            (container.querySelector('textarea') as HTMLTextAreaElement).dispatchEvent(event);
        });

        return event;
    }

    beforeEach(() => {
        const store = createStore(() => ({
            'features/base/config': {},
            'features/base/responsive-ui': {},
            'features/chat': { isOpen: true, messages: [] },
            'features/polls': {}
        }));

        onParentKeyDown = vi.fn();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        flushSync(() => root.render(
            <Provider store = { store }>
                <div onKeyDown = { onParentKeyDown }>
                    <Chat />
                </div>
            </Provider>
        ));
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
        vi.clearAllMocks();
    });

    it.each([ { isComposing: true }, { keyCode: 229 } ])('leaves Escape to the IME with %o', init => {
        expect(press('Escape', init).defaultPrevented).toBe(false);
        expect(toggleChat).not.toHaveBeenCalled();
    });

    it('closes the panel on Escape after composition ends', () => {
        press('Escape', { isComposing: true });
        onParentKeyDown.mockClear();

        expect(press('Escape').defaultPrevented).toBe(true);
        expect(toggleChat).toHaveBeenCalledTimes(1);
        expect(onParentKeyDown).not.toHaveBeenCalled();
    });

    it('lets other keys through', () => {
        expect(press('Enter').defaultPrevented).toBe(false);
        expect(toggleChat).not.toHaveBeenCalled();
        expect(onParentKeyDown).toHaveBeenCalledTimes(1);
    });
});
