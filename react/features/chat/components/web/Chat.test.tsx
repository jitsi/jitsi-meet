// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toggleChat } from '../../actions.web';
import { CHAT_HEADER_ID, ChatTabs } from '../../constants';

import Chat from './Chat';

const t = (key: string) => key;
let enabledTabs: ChatTabs[];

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
vi.mock('../../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../../conference/functions.any', () => ({
    arePollsDisabled: () => !enabledTabs.includes(ChatTabs.POLLS)
}));
vi.mock('../../../file-sharing/components/web/FileSharing', () => ({ default: () => null }));
vi.mock('../../../file-sharing/functions.any', () => ({
    isFileSharingEnabled: () => enabledTabs.includes(ChatTabs.FILE_SHARING)
}));
vi.mock('../../../polls/components/web/PollsPane', () => ({ default: () => null }));
vi.mock('../../../subtitles/functions.any', () => ({
    isCCTabEnabled: () => enabledTabs.includes(ChatTabs.CLOSED_CAPTIONS)
}));
vi.mock('../../actions.web', () => ({
    setChatIsResizing: vi.fn(),
    setUserChatWidth: vi.fn(),
    toggleChat: vi.fn(() => ({ type: 'TOGGLE' }))
}));
vi.mock('../../functions', () => ({
    getChatMaxSize: () => 500,
    getFocusedTab: () => enabledTabs[0],
    isChatDisabled: () => !enabledTabs.includes(ChatTabs.CHAT)
}));
vi.mock('./ChatHeader', () => ({ default: () => <span id = { CHAT_HEADER_ID }>Chat</span> }));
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

    /**
     * Renders the panel with the specified enabled features.
     *
     * @param {ChatTabs[]} tabs - The available tabs.
     * @returns {void}
     */
    function renderChat(tabs = [ ChatTabs.CHAT ]) {
        enabledTabs = tabs;
        const store = createStore(() => ({
            'features/base/config': {},
            'features/base/responsive-ui': {},
            'features/chat': { isOpen: true, messages: [] },
            'features/polls': {}
        }));

        flushSync(() => root.render(
            <Provider store = { store }>
                <div onKeyDown = { onParentKeyDown }>
                    <Chat />
                </div>
            </Provider>
        ));
    }

    beforeEach(() => {
        onParentKeyDown = vi.fn();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderChat();
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
        vi.clearAllMocks();
    });

    it.each(Object.values(ChatTabs))('renders a named region instead of tabs with only %s', tab => {
        renderChat([ tab ]);

        expect(container.querySelector('[role="tablist"]')).toBeNull();
        expect(container.querySelector('[role="tabpanel"]')).toBeNull();

        const panel = container.querySelector(`#${tab}-panel`);

        expect(panel?.getAttribute('role')).toBe('region');
        expect(panel?.getAttribute('aria-labelledby')).toBe(CHAT_HEADER_ID);
        expect(container.querySelector(`#${CHAT_HEADER_ID}`)).not.toBeNull();
        expect(panel?.getAttribute('tabindex')).toBe('0');
    });

    it('preserves linked tabs and tabpanels when multiple features are enabled', () => {
        const tabs = Object.values(ChatTabs);

        renderChat(tabs);

        expect(container.querySelectorAll('[role="tablist"]')).toHaveLength(1);
        expect(container.querySelectorAll('[role="tab"]')).toHaveLength(tabs.length);
        expect(container.querySelectorAll('[role="tabpanel"]')).toHaveLength(tabs.length);

        for (const tab of tabs) {
            const button = container.querySelector(`#${tab}`);
            const panel = container.querySelector(`#${tab}-panel`);

            expect(button?.getAttribute('aria-controls')).toBe(`${tab}-panel`);
            expect(panel?.getAttribute('aria-labelledby')).toBe(tab);
            expect(panel?.getAttribute('tabindex')).toBe('0');
        }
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
