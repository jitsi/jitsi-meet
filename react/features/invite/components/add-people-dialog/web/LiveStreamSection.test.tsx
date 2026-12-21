// @vitest-environment happy-dom

import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import LiveStreamSection from './LiveStreamSection';

const STREAM_URL = 'https://stream.example.com/watch';

const mockT = (key: string) => key;

vi.mock('../../../../base/i18n/functions', () => ({
    translate: (Component: any) => (props: any) => (
        <Component
            { ...props }
            t = { mockT } />
    )
}));

vi.mock('../../../../base/icons/components/Icon', () => ({
    default: () => null
}));

describe('LiveStreamSection', () => {
    let container: HTMLDivElement | null = null;
    let root: ReturnType<typeof createRoot> | null = null;
    let windowKeyDownHandler: ((e: KeyboardEvent) => void) | null = null;

    /**
     * Renders the section and returns the copy control.
     *
     * @returns {HTMLElement}
     */
    function renderSection() {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        flushSync(() => {
            root?.render(<LiveStreamSection liveStreamViewURL = { STREAM_URL } />);
        });

        return container.querySelector('[role="button"]') as HTMLElement;
    }

    afterEach(() => {
        if (windowKeyDownHandler) {
            window.removeEventListener('keydown', windowKeyDownHandler);
            windowKeyDownHandler = null;
        }
        if (root) {
            flushSync(() => {
                root?.unmount();
            });
            root = null;
        }
        container?.remove();
        container = null;
        vi.unstubAllGlobals();
    });

    it('puts the copy control in the tab order with a label', () => {
        const button = renderSection();

        expect(button).not.toBeNull();
        expect(button.getAttribute('tabindex')).toBe('0');
        expect(button.getAttribute('aria-label')).toBe('addPeople.copyStream');
    });

    it('keeps the stream URL reachable as the control description', () => {
        const button = renderSection();
        const describedBy = button.getAttribute('aria-describedby');

        expect(describedBy).not.toBeNull();

        const description = container?.querySelector(`#${describedBy}`);

        expect(description?.textContent?.trim()).toBe(STREAM_URL);
    });

    it('announces the copy result', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);

        vi.stubGlobal('navigator', {
            clipboard: {
                writeText
            }
        });

        const button = renderSection();

        flushSync(() => {
            button.click();
        });

        await vi.waitFor(() => expect(container?.querySelector('[role="alert"]')?.textContent)
            .toBe('addPeople.linkCopied'));
    });

    it.each([ 'Enter', ' ' ])(
        'copies the stream URL once per %s press, stops propagation and ignores repeats',
        key => {
            const writeText = vi.fn().mockResolvedValue(undefined);

            vi.stubGlobal('navigator', {
                clipboard: {
                    writeText
                }
            });

            const parentKeyDown = vi.fn();

            windowKeyDownHandler = parentKeyDown;
            window.addEventListener('keydown', parentKeyDown);

            const button = renderSection();
            const event = new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key
            });

            flushSync(() => {
                button.dispatchEvent(event);
            });

            expect(event.defaultPrevented).toBe(true);
            expect(writeText).toHaveBeenCalledTimes(1);
            expect(writeText).toHaveBeenCalledWith(STREAM_URL);
            expect(parentKeyDown).not.toHaveBeenCalled();

            const repeatEvent = new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key,
                repeat: true
            });

            flushSync(() => {
                button.dispatchEvent(repeatEvent);
            });

            expect(writeText).toHaveBeenCalledTimes(1);
            expect(parentKeyDown).not.toHaveBeenCalled();
        }
    );
});
