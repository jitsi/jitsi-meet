// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHAT_HEADER_ID, ChatTabs } from '../../constants';

const { chatState, dispatch } = vi.hoisted(() => {
    const state = {
        focusedTab: 'chat-tab',
        matches: [] as string[],
        query: ''
    };

    return {
        chatState: state,
        dispatch: vi.fn((action: { query?: string; type: string; }) => {
            if (action.type === 'clear') {
                state.query = '';
            } else if (action.type === 'set-query') {
                state.query = action.query ?? '';
            }
        })
    };
});

vi.mock('react-redux', () => ({
    useDispatch: () => dispatch,
    useSelector: (selector: (state: typeof chatState) => unknown) => selector(chatState)
}));

vi.mock('tss-react/mui', () => ({
    makeStyles: () => () => () => ({
        classes: new Proxy({}, { get: (_target, name) => String(name) }),
        cx: (...names: string[]) => names.filter(Boolean).join(' ')
    })
}));

vi.mock('../../../base/icons/components/Icon', () => ({
    default: ({ ariaLabel, containerId, onClick, role, tabIndex }: {
        ariaLabel?: string;
        containerId?: string;
        onClick?: () => void;
        role?: string;
        tabIndex?: number;
    }) => (
        <button
            aria-label = { ariaLabel }
            id = { containerId }
            onClick = { onClick }
            role = { role }
            tabIndex = { tabIndex } />
    )
}));

vi.mock('../../../base/icons/svg', () => ({
    IconArrowDown: 'arrow-down',
    IconArrowUp: 'arrow-up',
    IconCloseCircle: 'close-circle',
    IconCloseLarge: 'close-large',
    IconSearch: 'search'
}));

vi.mock('../../../base/ui/components/web/Input', () => ({
    default: function MockInput({ id, onChange, value }: {
        id: string;
        onChange: (value: string) => void;
        value: string;
    }) {
        function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
            onChange(event.target.value);
        }

        return (
            <input
                aria-label = 'chat-search'
                id = { id }
                // eslint-disable-next-line react/jsx-no-bind
                onChange = { handleChange }
                value = { value } />
        );
    }
}));

vi.mock('../../../file-sharing/functions.any', () => ({
    isFileSharingEnabled: () => false
}));

vi.mock('../../actions.web', () => ({
    clearChatSearch: () => ({ type: 'clear' }),
    setChatSearchMatchIndex: (index: number) => ({ index, type: 'set-match-index' }),
    setChatSearchQuery: (query: string) => ({ query, type: 'set-query' }),
    toggleChat: () => ({ type: 'toggle-chat' })
}));

vi.mock('../../functions', () => ({
    getChatSearchMatchIndex: () => 0,
    getChatSearchMatches: () => chatState.matches,
    getChatSearchQuery: () => chatState.query,
    getFocusedTab: () => chatState.focusedTab,
    isChatDisabled: () => false
}));

import ChatHeader from './ChatHeader';

let container: HTMLDivElement;
let root: Root;

/**
 * Renders the header with its current Redux-backed test state.
 *
 * @returns {void}
 */
function renderHeader() {
    flushSync(() => root.render(
        <ChatHeader
            className = ''
            isCCTabEnabled = { false }
            isPollsEnabled = { true }
            onCancel = { vi.fn() } />
    ));
}

beforeEach(() => {
    vi.useFakeTimers();
    chatState.focusedTab = ChatTabs.CHAT;
    chatState.matches = [];
    chatState.query = '';
    dispatch.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    renderHeader();
});

afterEach(() => {
    flushSync(() => root.unmount());
    container.remove();
    vi.useRealTimers();
});

describe('ChatHeader search debounce', () => {
    it('does not restore a pending query after switching away from Chat', () => {
        flushSync(() => {
            (container.querySelector('[aria-label="chat.search.open"]') as HTMLButtonElement).click();
        });

        const input = container.querySelector('[aria-label="chat-search"]') as HTMLInputElement;

        flushSync(() => {
            const valueSetter = Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                'value'
            )?.set;

            valueSetter?.call(input, 'meeting');
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });

        expect(dispatch).not.toHaveBeenCalledWith({ query: 'meeting', type: 'set-query' });

        chatState.focusedTab = ChatTabs.POLLS;
        renderHeader();

        expect(chatState.query).toBe('');

        flushSync(() => vi.advanceTimersByTime(200));

        expect(chatState.query).toBe('');
        expect(dispatch).not.toHaveBeenCalledWith({ query: 'meeting', type: 'set-query' });
    });
});

describe('ChatHeader search keyboard handling', () => {
    let input: HTMLInputElement;

    /**
     * Presses a key in the search input.
     *
     * @param {string} key - The key.
     * @param {KeyboardEventInit} init - Additional keyboard event properties.
     * @returns {KeyboardEvent}
     */
    function press(key: string, init?: KeyboardEventInit) {
        const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init, key });

        flushSync(() => {
            input.dispatchEvent(event);
        });

        return event;
    }

    beforeEach(() => {
        chatState.matches = [ 'first', 'second', 'third' ];
        flushSync(() => {
            (container.querySelector('[aria-label="chat.search.open"]') as HTMLButtonElement).click();
        });
        input = container.querySelector('[aria-label="chat-search"]') as HTMLInputElement;
    });

    it.each([ { isComposing: true }, { keyCode: 229 } ])('leaves Enter and Escape to the IME with %o', init => {
        expect(press('Enter', init).defaultPrevented).toBe(false);
        expect(press('Enter', { ...init, shiftKey: true }).defaultPrevented).toBe(false);
        expect(press('Escape', init).defaultPrevented).toBe(false);

        expect(dispatch).not.toHaveBeenCalled();
        expect(container.contains(input)).toBe(true);
    });

    it('moves between the matches with Enter and Shift+Enter', () => {
        press('Enter');
        expect(dispatch).toHaveBeenLastCalledWith({ index: 1, type: 'set-match-index' });

        press('Enter', { shiftKey: true });
        expect(dispatch).toHaveBeenLastCalledWith({ index: 2, type: 'set-match-index' });
    });

    it('closes the search with Escape', () => {
        press('Escape');

        expect(dispatch).toHaveBeenCalledWith({ type: 'clear' });
        expect(container.contains(input)).toBe(false);
    });

    it('returns the focus to the search toggle after Escape', () => {
        input.focus();
        press('Escape');

        const toggle = container.querySelector('[aria-label="chat.search.open"]');

        expect(toggle).not.toBeNull();
        expect(document.activeElement).toBe(toggle);
    });

    it('ignores other keys', () => {
        expect(press('a').defaultPrevented).toBe(false);
        expect(dispatch).not.toHaveBeenCalled();
    });
});

describe('ChatHeader title', () => {
    it('gives the title the id the message log is labelled by', () => {
        const heading = container.querySelector('[role="heading"]');

        expect(heading?.id).toBe(CHAT_HEADER_ID);
    });

    it('keeps the id the message log is labelled by while the search is open', () => {
        flushSync(() => {
            (container.querySelector('[aria-label="chat.search.open"]') as HTMLButtonElement).click();
        });

        const label = container.querySelectorAll(`#${CHAT_HEADER_ID}`);

        expect(container.querySelector('[role="heading"]')).toBeNull();
        expect(label).toHaveLength(1);
        expect(label[0].textContent).toBe('chat.tabs.chat');
        expect(label[0].className).toBe('sr-only');
    });
});
