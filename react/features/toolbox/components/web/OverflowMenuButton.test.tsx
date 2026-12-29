// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let capturedPopoverProps: Record<string, any> | undefined;

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key })
}));

vi.mock('../../../analytics/AnalyticsEvents', () => ({
    createToolbarEvent: () => ({})
}));

vi.mock('../../../analytics/functions', () => ({
    sendAnalytics: vi.fn()
}));

vi.mock('../../../base/popover/components/Popover.web', () => ({
    default: (props: Record<string, any>) => {
        capturedPopoverProps = props;

        return (
            <div>
                { props.children }
                { props.visible && props.content }
            </div>
        );
    }
}));

vi.mock('../../../gifs/actions', () => ({
    setGifMenuVisibility: () => ({ type: 'SET_GIF_MENU_VISIBILITY' })
}));

vi.mock('../../../gifs/functions.web', () => ({
    isGifsMenuOpen: () => false
}));

vi.mock('../../../reactions/components/web/ReactionEmoji', () => ({
    default: () => null
}));

vi.mock('../../../reactions/components/web/ReactionsMenu', () => ({
    default: () => null
}));

vi.mock('../../../reactions/functions.any', () => ({
    getReactionsQueue: () => []
}));

vi.mock('../../functions.web', () => ({
    showOverflowDrawer: () => false
}));

vi.mock('./Drawer', () => ({
    default: () => null
}));

vi.mock('./JitsiPortal', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <>{ children }</>
}));

vi.mock('./OverflowToggleButton', () => ({
    default: ({ onKeyDown }: { onKeyDown?: (e?: React.KeyboardEvent) => void; }) => (
        <div
            data-testid = 'overflow-toggle'
            onKeyDown = { onKeyDown }
            role = 'button'
            tabIndex = { 0 }>
            More actions
        </div>
    )
}));

import ContextMenuItem from '../../../base/ui/components/web/ContextMenuItem';

import OverflowMenuButton from './OverflowMenuButton';

const MockMenuItem = ({ buttonKey }: { buttonKey?: string; }) => (
    <ContextMenuItem
        id = { `overflow-item-${buttonKey}` }
        onClick = { vi.fn() }
        role = 'menuitem'
        text = { buttonKey } />
);

const createTestStore = () => createStore(() => ({
    'features/base/responsive-ui': { clientWidth: 1200, clientHeight: 800 },
    'features/base/config': {},
    'features/toolbox': {},
    'features/base/settings': {}
}));

describe('OverflowMenuButton', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        capturedPopoverProps = undefined;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
    });

    it('labels the popover with headingLabel instead of pointing aria-labelledby at the whole menu', () => {
        flushSync(() => {
            root.render(
                <Provider store = { createTestStore() }>
                    <OverflowMenuButton
                        ariaControls = 'overflow-menu'
                        buttons = { [ [
                            { Content: MockMenuItem, group: 1, key: 'settings' },
                            { Content: MockMenuItem, group: 1, key: 'fullscreen' }
                        ] ] }
                        isOpen = { true }
                        onToolboxEscKey = { vi.fn() }
                        onVisibilityChange = { vi.fn() }
                        showRaiseHandInReactionsMenu = { false }
                        showReactionsMenu = { false } />
                </Provider>
            );
        });

        expect(capturedPopoverProps?.headingId).toBeUndefined();
        expect(capturedPopoverProps?.headingLabel).toBe('toolbar.accessibilityLabel.moreActionsMenu');
        expect(capturedPopoverProps?.role).toBe('menu');

        // Focus lock activation moves focus directly onto the first enabled menuitem.
        flushSync(() => {
            capturedPopoverProps?.onFocusLockActivation?.();
        });
        expect(document.activeElement).toBe(container.querySelector('#overflow-item-settings'));
    });

    it('closes the open overflow menu when Escape is pressed on the toggle button after opening', () => {
        const onVisibilityChange = vi.fn();
        const store = createTestStore();

        const renderMenu = (isOpen: boolean) => {
            flushSync(() => {
                root.render(
                    <Provider store = { store }>
                        <OverflowMenuButton
                            ariaControls = 'overflow-menu'
                            buttons = { [ [
                                { Content: MockMenuItem, group: 1, key: 'settings' }
                            ] ] }
                            isOpen = { isOpen }
                            onToolboxEscKey = { vi.fn() }
                            onVisibilityChange = { onVisibilityChange }
                            showRaiseHandInReactionsMenu = { false }
                            showReactionsMenu = { false } />
                    </Provider>
                );
            });
        };

        // Start closed, then transition to open so stale closures over isOpen would fail.
        renderMenu(false);
        renderMenu(true);

        const toggle = container.querySelector('[data-testid="overflow-toggle"]') as HTMLElement;

        flushSync(() => {
            toggle.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'Escape'
            }));
        });

        expect(onVisibilityChange).toHaveBeenCalledWith(false);
    });

    it('calls onToolboxEscKey and restores focus to the trigger when Escape is pressed inside the menu', () => {
        const onToolboxEscKey = vi.fn();
        const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
            cb(0);

            return 0;
        });

        try {
            flushSync(() => {
                root.render(
                    <Provider store = { createTestStore() }>
                        <OverflowMenuButton
                            ariaControls = 'overflow-menu'
                            buttons = { [ [
                                { Content: MockMenuItem, group: 1, key: 'settings' }
                            ] ] }
                            isOpen = { true }
                            onToolboxEscKey = { onToolboxEscKey }
                            onVisibilityChange = { vi.fn() }
                            showRaiseHandInReactionsMenu = { false }
                            showReactionsMenu = { false } />
                    </Provider>
                );
            });

            const settings = container.querySelector('#overflow-item-settings') as HTMLElement;
            const toggle = container.querySelector('[data-testid="overflow-toggle"]') as HTMLElement;

            settings.focus();
            flushSync(() => {
                settings.dispatchEvent(new KeyboardEvent('keydown', {
                    bubbles: true,
                    cancelable: true,
                    key: 'Escape'
                }));
            });

            expect(onToolboxEscKey).toHaveBeenCalledTimes(1);
            expect(document.activeElement).toBe(toggle);
        } finally {
            rafSpy.mockRestore();
        }
    });

    it('moves focus between overflow menu items with ArrowDown and ArrowUp', () => {
        const onToolboxEscKey = vi.fn();

        flushSync(() => {
            root.render(
                <Provider store = { createTestStore() }>
                    <OverflowMenuButton
                        ariaControls = 'overflow-menu'
                        buttons = { [ [
                            { Content: MockMenuItem, group: 1, key: 'settings' },
                            { Content: MockMenuItem, group: 1, key: 'fullscreen' }
                        ] ] }
                        isOpen = { true }
                        onToolboxEscKey = { onToolboxEscKey }
                        onVisibilityChange = { vi.fn() }
                        showRaiseHandInReactionsMenu = { false }
                        showReactionsMenu = { false } />
                </Provider>
            );
        });

        const settings = container.querySelector('#overflow-item-settings') as HTMLElement;
        const fullscreen = container.querySelector('#overflow-item-fullscreen') as HTMLElement;

        settings.focus();
        expect(document.activeElement).toBe(settings);

        flushSync(() => {
            settings.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'ArrowDown'
            }));
        });
        expect(document.activeElement).toBe(fullscreen);

        flushSync(() => {
            fullscreen.dispatchEvent(new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'ArrowUp'
            }));
        });
        expect(document.activeElement).toBe(settings);
    });
});
