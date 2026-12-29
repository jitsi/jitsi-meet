// @vitest-environment happy-dom
import React from 'react';
import { Root, createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Popover from './Popover.web';

let focusLockEnabled: boolean | undefined;
let onPortalVisible: (() => void) | undefined;

vi.mock('react-redux', () => {
    return { connect: () => (component: React.ComponentType) => component };
});

vi.mock('react-focus-on', () => {
    return {
        FocusOn: ({ children, enabled }: { children: React.ReactNode; enabled: boolean; }) => {
            focusLockEnabled = enabled;

            return <>{ children }</>;
        }
    };
});

vi.mock('../../../toolbox/components/web/DialogPortal', async () => {
    const { useEffect } = await import('react');

    return {
        default: ({ children, getRef, onVisible, setSize }: {
            children: React.ReactNode;
            getRef: (ref: HTMLElement | null) => void;
            onVisible?: () => void;
            setSize: (size: DOMRectReadOnly) => void;
        }) => {
            onPortalVisible = onVisible;

            useEffect(() => {
                getRef(document.body.appendChild(document.createElement('div')));

                // The size is reported, and the popover positioned, while the portal is still hidden.
                setSize(new DOMRect(0, 0, 10, 10));

                return () => getRef(null);
            }, []);

            return <>{ children }</>;
        }
    };
});

vi.mock('../../../toolbox/components/web/Drawer', () => {
    return { default: () => null };
});

vi.mock('../../../toolbox/components/web/JitsiPortal', () => {
    return { default: () => null };
});

describe('Popover focus lock', () => {
    let root: Root;

    const render = (visible: boolean) => act(() => root.render(
        <Popover
            content = { <button type = 'button'>content</button> }
            onPopoverClose = { vi.fn() }
            position = 'bottom'
            trigger = 'click'
            visible = { visible }>
            <button type = 'button'>trigger</button>
        </Popover>
    ));

    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        focusLockEnabled = undefined;
        onPortalVisible = undefined;
        root = createRoot(document.body.appendChild(document.createElement('div')));
    });

    afterEach(() => {
        act(() => root.unmount());
        document.body.innerHTML = '';
        vi.unstubAllGlobals();
    });

    it('is enabled once the portal is visible', () => {
        render(true);
        expect(focusLockEnabled).toBe(false);

        act(() => onPortalVisible?.());
        expect(focusLockEnabled).toBe(true);
    });

    it('is not enabled early on the next opening when the portal reports visible after the popover closed', () => {
        render(true);
        const lateOnVisible = onPortalVisible;

        render(false);
        act(() => lateOnVisible?.());

        render(true);
        expect(focusLockEnabled).toBe(false);

        act(() => onPortalVisible?.());
        expect(focusLockEnabled).toBe(true);
    });

    it('applies aria-label without aria-modal when rendered with role="menu" and headingLabel', () => {
        act(() => root.render(
            <Popover
                content = { <div role = 'menuitem'>item</div> }
                headingLabel = 'More actions menu'
                onPopoverClose = { vi.fn() }
                position = 'top'
                role = 'menu'
                trigger = 'click'
                visible = { true }>
                <button type = 'button'>trigger</button>
            </Popover>
        ));

        act(() => onPortalVisible?.());

        const popoverContent = document.querySelector('.popover-content') as HTMLElement;

        expect(popoverContent.getAttribute('role')).toBe('menu');
        expect(popoverContent.getAttribute('aria-label')).toBe('More actions menu');
        expect(popoverContent.getAttribute('aria-modal')).toBeNull();
    });
});
