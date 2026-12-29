// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The drawer path needs the whole app (i18next, interfaceConfig). It is not the
// path under test: showOverflowDrawer is false, so the inline menu renders.
vi.mock('../../../../toolbox/components/web/Drawer', () => ({ default: () => null }));
vi.mock('../../../../toolbox/components/web/JitsiPortal', () => ({ default: () => null }));
vi.mock('../../../../toolbox/functions.web', () => ({ showOverflowDrawer: () => false }));

import ContextMenu from './ContextMenu';
import ContextMenuItem from './ContextMenuItem';
import ContextMenuItemGroup from './ContextMenuItemGroup';

const state = {
    'features/base/responsive-ui': { clientWidth: 1200, clientHeight: 800 },
    'features/base/config': {},
    'features/toolbox': {},
    'features/base/settings': {}
};

const PANE_HEIGHT = 600;
const MENU_HEIGHT = 200;

describe('ContextMenu', () => {
    let container: HTMLDivElement;
    let root: Root;
    let pane: HTMLDivElement;
    let trigger: HTMLButtonElement;
    let divOffsetParent: PropertyDescriptor | undefined;
    let divOffsetHeight: PropertyDescriptor | undefined;
    const realGetComputedStyle = window.getComputedStyle;

    beforeEach(() => {
        pane = document.createElement('div');
        document.body.appendChild(pane);

        container = document.createElement('div');
        pane.appendChild(container);

        trigger = document.createElement('button');
        pane.appendChild(trigger);

        divOffsetParent = Object.getOwnPropertyDescriptor(HTMLDivElement.prototype, 'offsetParent');
        divOffsetHeight = Object.getOwnPropertyDescriptor(HTMLDivElement.prototype, 'offsetHeight');

        // There is no layout in the test environment, so describe a pane 600px
        // tall, scrolled to the top, with the trigger row 320px down it, a menu
        // 200px tall and no resolved margins.
        window.getComputedStyle = (...args: Parameters<typeof realGetComputedStyle>) => {
            const style = realGetComputedStyle.apply(window, args);
            const getPropertyValue = style.getPropertyValue.bind(style);

            style.getPropertyValue = (name: string) => getPropertyValue(name) || '0px';

            return style;
        };
        Object.defineProperty(HTMLDivElement.prototype, 'offsetParent', {
            configurable: true,
            get: () => pane
        });
        Object.defineProperty(HTMLDivElement.prototype, 'offsetHeight', {
            configurable: true,
            get: () => MENU_HEIGHT
        });
        Object.defineProperty(pane, 'offsetHeight', { configurable: true,
            value: PANE_HEIGHT });
        Object.defineProperty(pane, 'scrollTop', { configurable: true,
            value: 0 });
        Object.defineProperty(trigger, 'offsetParent', { configurable: true,
            get: () => pane });
        Object.defineProperty(trigger, 'offsetTop', { configurable: true,
            value: 320 });

        root = createRoot(container);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        pane.remove();
        window.getComputedStyle = realGetComputedStyle;

        if (divOffsetParent) {
            Object.defineProperty(HTMLDivElement.prototype, 'offsetParent', divOffsetParent);
        } else {
            Reflect.deleteProperty(HTMLDivElement.prototype, 'offsetParent');
        }

        if (divOffsetHeight) {
            Object.defineProperty(HTMLDivElement.prototype, 'offsetHeight', divOffsetHeight);
        } else {
            Reflect.deleteProperty(HTMLDivElement.prototype, 'offsetHeight');
        }
    });

    const render = () => {
        flushSync(() => {
            root.render(
                <Provider store = { createStore(() => state) }>
                    <ContextMenu
                        entity = {{ id: 'p1' }}
                        offsetTarget = { trigger }>
                        <div>item</div>
                    </ContextMenu>
                </Provider>
            );
        });

        return container.querySelector('div[class*="contextMenu"]') as HTMLElement;
    };

    it('positions the menu against the row that opened it', () => {
        const menu = render();

        expect(menu).toBeTruthy();
        expect(menu.style.top).toBe('320px');
    });

    it('follows the row, rather than settling at a fixed offset', () => {
        Object.defineProperty(trigger, 'offsetTop', { configurable: true,
            value: 120 });

        const menu = render();

        expect(menu.style.top).toBe('120px');
    });

    it('flips the menu above the row when it would not fit below', () => {
        Object.defineProperty(trigger, 'offsetTop', { configurable: true,
            value: 500 });

        const menu = render();

        expect(menu.style.top).toBe('252px');
    });

    it('keeps ArrowDown and ArrowUp navigation working when an external onKeyDown handler is passed', () => {
        const externalKeyDown = vi.fn((e?: React.KeyboardEvent) => {
            if (e?.key === 'Escape') {
                e.stopPropagation();
            }
        });

        flushSync(() => {
            root.render(
                <Provider store = { createStore(() => state) }>
                    <ContextMenu
                        hidden = { false }
                        onKeyDown = { externalKeyDown }>
                        <div>
                            <ContextMenuItemGroup>
                                <ContextMenuItem
                                    id = 'item-1'
                                    onClick = { vi.fn() }
                                    text = 'First' />
                                <ContextMenuItem
                                    disabled = { true }
                                    id = 'item-2'
                                    onClick = { vi.fn() }
                                    text = 'Disabled' />
                                <ContextMenuItem
                                    id = 'item-3'
                                    onClick = { vi.fn() }
                                    text = 'Third' />
                            </ContextMenuItemGroup>
                        </div>
                    </ContextMenu>
                </Provider>
            );
        });

        const menu = container.querySelector('div[class*="contextMenu"]') as HTMLElement;
        const first = container.querySelector('#item-1') as HTMLElement;
        const third = container.querySelector('#item-3') as HTMLElement;

        first.focus();
        expect(document.activeElement).toBe(first);

        // ArrowDown skips the disabled item and lands on Third.
        flushSync(() => {
            first.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'ArrowDown'
            }));
        });
        expect(document.activeElement).toBe(third);

        // ArrowUp skips the disabled item and returns to First.
        flushSync(() => {
            third.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'ArrowUp'
            }));
        });
        expect(document.activeElement).toBe(first);

        // Escape still invokes the external handler without hiding a parent-controlled menu.
        flushSync(() => {
            first.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'Escape'
            }));
        });
        expect(externalKeyDown).toHaveBeenCalled();
        expect(menu.className).not.toContain('contextMenuHidden');
    });

    it('skips built-in arrow navigation if the external onKeyDown handler prevents default', () => {
        const externalKeyDown = vi.fn((e?: React.KeyboardEvent) => {
            e?.preventDefault();
        });

        flushSync(() => {
            root.render(
                <Provider store = { createStore(() => state) }>
                    <ContextMenu
                        hidden = { false }
                        onKeyDown = { externalKeyDown }>
                        <ContextMenuItemGroup>
                            <ContextMenuItem
                                id = 'item-a'
                                onClick = { vi.fn() }
                                text = 'A' />
                            <ContextMenuItem
                                id = 'item-b'
                                onClick = { vi.fn() }
                                text = 'B' />
                        </ContextMenuItemGroup>
                    </ContextMenu>
                </Provider>
            );
        });

        const first = container.querySelector('#item-a') as HTMLElement;

        first.focus();
        flushSync(() => {
            first.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'ArrowDown'
            }));
        });

        expect(externalKeyDown).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe(first);
    });

    it('does not steal ArrowDown/ArrowUp focus from an input inside the menu', () => {
        flushSync(() => {
            root.render(
                <Provider store = { createStore(() => state) }>
                    <ContextMenu
                        hidden = { false }
                        onKeyDown = { vi.fn() }>
                        <ContextMenuItemGroup>
                            <ContextMenuItem
                                id = 'item-before'
                                onClick = { vi.fn() }
                                text = 'Before' />
                        </ContextMenuItemGroup>
                        <input
                            id = 'menu-search'
                            type = 'text' />
                    </ContextMenu>
                </Provider>
            );
        });

        const input = container.querySelector('#menu-search') as HTMLInputElement;

        input.focus();
        flushSync(() => {
            input.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'ArrowDown'
            }));
        });

        expect(document.activeElement).toBe(input);
    });
});
