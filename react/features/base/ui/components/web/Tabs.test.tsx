// @vitest-environment happy-dom
import React, { ReactElement } from 'react';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('tss-react/mui', () => {
    return {
        makeStyles: () => () => () => {
            return {
                classes: {
                    badge: 'badge',
                    container: 'container',
                    icon: 'icon',
                    tab: 'tab'
                },
                cx: (...args: Array<string | false | undefined>) => args.filter(Boolean).join(' ')
            };
        }
    };
});

import Tabs from './Tabs';

// @types/react is still on 17, which does not declare act.
const { act } = React as unknown as { act: (callback: () => void) => void; };

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean; }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

/**
 * Renders a Tabs instance into a mounted test container.
 *
 * @param {ReactElement} element - The element to render.
 * @returns {void}
 */
function renderTabs(element: ReactElement) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
        root.render(element);
    });
}

afterEach(() => {
    act(() => {
        root.unmount();
    });
    container.remove();
});

const BASE_TABS = [
    {
        accessibilityLabel: 'Chat',
        controlsId: 'chat-panel',
        id: 'chat',
        label: 'Chat'
    },
    {
        accessibilityLabel: 'Polls',
        controlsId: 'polls-panel',
        id: 'polls',
        label: 'Polls'
    },
    {
        accessibilityLabel: 'Files',
        controlsId: 'files-panel',
        id: 'files',
        label: 'Files'
    }
];

describe('Tabs', () => {
    it('calls the latest onChange handler on click and keyboard navigation after re-render', () => {
        const firstOnChange = vi.fn();
        const secondOnChange = vi.fn();

        renderTabs(
            <Tabs
                accessibilityLabel = 'Panel tabs'
                onChange = { firstOnChange }
                selected = 'chat'
                tabs = { BASE_TABS } />
        );

        act(() => {
            root.render(
                <Tabs
                    accessibilityLabel = 'Panel tabs'
                    onChange = { secondOnChange }
                    selected = 'chat'
                    tabs = { BASE_TABS } />
            );
        });

        const buttons = container.querySelectorAll('button');

        act(() => {
            buttons[1].click();
        });

        expect(firstOnChange).not.toHaveBeenCalled();
        expect(secondOnChange).toHaveBeenCalledWith('polls');

        secondOnChange.mockClear();

        act(() => {
            buttons[0].dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'ArrowRight'
            }));
        });

        expect(firstOnChange).not.toHaveBeenCalled();
        expect(secondOnChange).toHaveBeenCalledWith('polls');
    });

    it('skips disabled tabs on ArrowRight and ArrowLeft navigation', () => {
        const onChange = vi.fn();
        const tabsWithDisabled = [
            BASE_TABS[0],
            {
                ...BASE_TABS[1],
                disabled: true
            },
            BASE_TABS[2]
        ];

        renderTabs(
            <Tabs
                accessibilityLabel = 'Panel tabs'
                onChange = { onChange }
                selected = 'chat'
                tabs = { tabsWithDisabled } />
        );

        const buttons = container.querySelectorAll('button');

        act(() => {
            buttons[0].dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'ArrowRight'
            }));
        });

        expect(onChange).toHaveBeenCalledWith('files');

        onChange.mockClear();

        act(() => {
            buttons[2].dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'ArrowLeft'
            }));
        });

        expect(onChange).toHaveBeenCalledWith('chat');
    });

    it('does not call onChange when every other tab is disabled', () => {
        const onChange = vi.fn();
        const onlyOneEnabled = [
            BASE_TABS[0],
            {
                ...BASE_TABS[1],
                disabled: true
            }
        ];

        renderTabs(
            <Tabs
                accessibilityLabel = 'Panel tabs'
                onChange = { onChange }
                selected = 'chat'
                tabs = { onlyOneEnabled } />
        );

        const button = container.querySelector('button');

        act(() => {
            button?.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'ArrowRight'
            }));
        });

        expect(onChange).not.toHaveBeenCalled();
    });

    it('does not render a raw 0 when countBadge is 0', () => {
        const onChange = vi.fn();

        renderTabs(
            <Tabs
                accessibilityLabel = 'Panel tabs'
                onChange = { onChange }
                selected = 'chat'
                tabs = { [
                    {
                        ...BASE_TABS[0],
                        countBadge: 0
                    },
                    {
                        ...BASE_TABS[1],
                        countBadge: 3
                    }
                ] } />
        );

        const buttons = container.querySelectorAll('button');

        expect(buttons[0].textContent).toBe('Chat');
        expect(buttons[0].querySelector('.badge')).toBeNull();
        expect(buttons[1].querySelector('.badge')?.textContent).toBe('3');
    });

    it('does not submit an enclosing form when clicking a tab', () => {
        const onChange = vi.fn();
        const onSubmit = vi.fn((e: React.FormEvent<HTMLFormElement>) => e.preventDefault());

        renderTabs(
            <form onSubmit = { onSubmit }>
                <Tabs
                    accessibilityLabel = 'Panel tabs'
                    onChange = { onChange }
                    selected = 'chat'
                    tabs = { BASE_TABS } />
            </form>
        );

        const buttons = container.querySelectorAll('button');

        expect(buttons[1].getAttribute('type')).toBe('button');

        act(() => {
            buttons[1].click();
        });

        expect(onChange).toHaveBeenCalledWith('polls');
        expect(onSubmit).not.toHaveBeenCalled();
    });
});
