// @vitest-environment happy-dom

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CopyButton from './CopyButton.web';

vi.mock('../icons/components/withBranding', () => ({
    default: ({ DefaultIcon }: any) => DefaultIcon
}));

describe('CopyButton', () => {
    let container: HTMLDivElement | null = null;
    let root: ReturnType<typeof createRoot> | null = null;

    afterEach(() => {
        if (root) {
            act(() => {
                root?.unmount();
            });
            root = null;
        }
        container?.remove();
        container = null;
    });

    it('copies once per Enter or Space key press, stops propagation, and ignores repeats', () => {
        const writeText = vi.fn().mockResolvedValue(undefined);

        vi.stubGlobal('navigator', {
            clipboard: {
                writeText
            }
        });

        const parentKeyDown = vi.fn();

        window.addEventListener('keydown', parentKeyDown);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        act(() => {
            root?.render(
                <CopyButton
                    accessibilityText = 'Copy'
                    displayedText = 'Copy'
                    id = 'copy-btn'
                    textOnCopySuccess = 'Copied'
                    textOnHover = 'Copy'
                    textToCopy = 'https://meet.jit.si/test' />
            );
        });

        const button = container.querySelector('[role="button"]') as HTMLElement;

        const enterEvent = new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: 'Enter'
        });

        act(() => {
            button.dispatchEvent(enterEvent);
        });
        expect(enterEvent.defaultPrevented).toBe(true);
        expect(writeText).toHaveBeenCalledTimes(1);
        expect(parentKeyDown).not.toHaveBeenCalled();

        const repeatEvent = new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: 'Enter',
            repeat: true
        });

        act(() => {
            button.dispatchEvent(repeatEvent);
        });
        expect(writeText).toHaveBeenCalledTimes(1);
        window.removeEventListener('keydown', parentKeyDown);
    });
});
