// @vitest-environment happy-dom

import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ToolboxItem from './ToolboxItem.web';

vi.mock('react-redux', () => ({
    useSelector: () => false
}));

vi.mock('../../../toolbox/functions.web', () => ({
    showOverflowDrawer: () => false
}));

vi.mock('../../icons/components/Icon', () => ({
    default: () => <span />
}));

vi.mock('../../tooltip/components/Tooltip', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <>{ children }</>
}));

describe('ToolboxItem', () => {
    let container: HTMLDivElement | null = null;
    let root: ReturnType<typeof createRoot> | null = null;

    afterEach(() => {
        if (root) {
            flushSync(() => {
                root?.unmount();
            });
            root = null;
        }
        container?.remove();
        container = null;
    });

    const pressEnter = (element: HTMLElement, type: 'keydown' | 'keypress' = 'keypress') => {
        element.dispatchEvent(new KeyboardEvent(type, {
            bubbles: true,
            cancelable: true,
            charCode: type === 'keypress' ? 13 : 0,
            key: 'Enter',
            keyCode: 13
        }));
    };

    const renderItem = (props: Partial<React.ComponentProps<typeof ToolboxItem>> = {}) => {
        const onClick = vi.fn();
        const onKeyDown = vi.fn();
        const icon = vi.fn();
        const i18n = {} as unknown as React.ComponentProps<typeof ToolboxItem>['i18n'];
        const labelProps = {};
        const t = ((key: string) => key) as unknown as React.ComponentProps<typeof ToolboxItem>['t'];

        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        flushSync(() => {
            root?.render(
                <ToolboxItem
                    accessibilityLabel = 'Mute'
                    disabled = { false }
                    i18n = { i18n }
                    icon = { icon }
                    labelProps = { labelProps }
                    onClick = { onClick }
                    onKeyDown = { onKeyDown }
                    showLabel = { false }
                    t = { t }
                    tReady = { true }
                    toggled = { false }
                    { ...props } />
            );
        });

        const button = container.querySelector('[role="button"]') as HTMLElement;

        return {
            button,
            onClick,
            onKeyDown
        };
    };

    it('invokes onClick on Enter key press when enabled', () => {
        const { button, onClick } = renderItem();

        expect(button.getAttribute('aria-disabled')).toBe('false');
        expect(button.getAttribute('tabindex')).toBe('0');

        pressEnter(button);

        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('does not invoke onClick on Enter key press or click when disabled', () => {
        const { button, onClick, onKeyDown } = renderItem({ disabled: true });

        expect(button.getAttribute('aria-disabled')).toBe('true');
        expect(button.getAttribute('tabindex')).toBe('0');

        button.click();
        pressEnter(button, 'keydown');
        pressEnter(button, 'keypress');

        expect(onClick).not.toHaveBeenCalled();
        expect(onKeyDown).not.toHaveBeenCalled();
    });

    it('invokes onClick on Enter key press when enabled in a contextMenu', () => {
        const { button, onClick } = renderItem({
            contextMenu: true,
            disabled: false,
            showLabel: true
        });

        expect(button.getAttribute('aria-disabled')).toBe('false');

        pressEnter(button);

        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('does not invoke onClick on Enter key press when disabled in a contextMenu', () => {
        const { button, onClick, onKeyDown } = renderItem({
            contextMenu: true,
            disabled: true,
            showLabel: true
        });

        expect(button.getAttribute('aria-disabled')).toBe('true');

        button.click();
        pressEnter(button, 'keydown');
        pressEnter(button, 'keypress');

        expect(onClick).not.toHaveBeenCalled();
        expect(onKeyDown).not.toHaveBeenCalled();
    });
});
