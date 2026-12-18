// @vitest-environment happy-dom

import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ToolboxItem from './ToolboxItem.web';

vi.mock('../../icons/components/Icon', () => ({
    default: () => <span />
}));

vi.mock('../../tooltip/components/Tooltip', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <>{ children }</>
}));

vi.mock('../../tooltip/components/DisabledReasonTooltip', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <>{ children }</>
}));

vi.mock('../../ui/components/web/ContextMenuItem', () => ({
    default: ({ disabled, onClick, onKeyPress, text }: any) => (
        <div
            aria-disabled = { disabled }
            onClick = { disabled ? undefined : onClick }
            onKeyPress = { disabled ? undefined : onKeyPress }
            role = 'button'
            tabIndex = { 0 }>{ text }</div>
    )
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

        button.dispatchEvent(new KeyboardEvent('keypress', {
            bubbles: true,
            cancelable: true,
            charCode: 13,
            key: 'Enter',
            keyCode: 13
        }));

        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('does not invoke onClick on Enter key press or click when disabled', () => {
        const { button, onClick, onKeyDown } = renderItem({ disabled: true });

        expect(button.getAttribute('aria-disabled')).toBe('true');
        expect(button.getAttribute('tabindex')).toBe('0');

        button.click();
        button.dispatchEvent(new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: 'Enter'
        }));
        button.dispatchEvent(new KeyboardEvent('keypress', {
            bubbles: true,
            cancelable: true,
            charCode: 13,
            key: 'Enter',
            keyCode: 13
        }));

        expect(onClick).not.toHaveBeenCalled();
        expect(onKeyDown).not.toHaveBeenCalled();
    });
});
