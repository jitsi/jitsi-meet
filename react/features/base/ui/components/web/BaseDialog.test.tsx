// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import BaseDialog from './BaseDialog';

// The callback with which the dialog tells the focus lock whether to return the focus to the given opener.
let returnFocus: (opener: Element) => boolean;

vi.mock('react-focus-on', () => {
    return {
        FocusOn: (props: { children: React.ReactNode; returnFocus: typeof returnFocus; }) => {
            returnFocus = props.returnFocus;

            return <div>{ props.children }</div>;
        }
    };
});
vi.mock('../../../../popover/functions.web', () => {
    return {
        getPopoverTrigger: () => undefined
    };
});

describe('BaseDialog', () => {
    let container: HTMLDivElement;
    let root: Root;
    let onClose: Mock<() => void>;
    let submit: Mock<() => void>;

    /**
     * Renders the dialog.
     *
     * @param {Object} props - The props which may change between renders.
     * @returns {void}
     */
    function render(props: { disableEnter?: boolean; disableEscape?: boolean; }) {
        flushSync(() => {
            root.render(
                <BaseDialog
                    onClose = { onClose }
                    submit = { submit }
                    title = 'Test dialog'
                    { ...props }>
                    <p>Content</p>
                </BaseDialog>
            );
        });
    }

    /**
     * Presses a key in the window.
     *
     * @param {string} key - The key.
     * @param {KeyboardEventInit} init - Additional keyboard event properties.
     * @returns {void}
     */
    function press(key: string, init?: KeyboardEventInit) {
        window.dispatchEvent(new KeyboardEvent('keydown', { ...init, key }));
    }

    beforeEach(() => {
        onClose = vi.fn();
        submit = vi.fn();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it.each([ { isComposing: true }, { keyCode: 229 } ])('leaves Enter and Escape to the IME with %o', init => {
        render({});
        press('Enter', init);
        press('Escape', init);

        expect(submit).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('submits on Enter after composition ends', () => {
        render({});
        press('Enter', { isComposing: true });
        press('Enter');

        expect(submit).toHaveBeenCalledTimes(1);
    });

    it('stops closing on Escape when disableEscape is turned on', () => {
        render({ disableEscape: false });
        render({ disableEscape: true });
        press('Escape');

        expect(onClose).not.toHaveBeenCalled();
    });

    it('starts closing on Escape when disableEscape is turned off', () => {
        render({ disableEscape: true });
        render({ disableEscape: false });
        press('Escape');

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('stops submitting on Enter when disableEnter is turned on', () => {
        render({ disableEnter: false });
        render({ disableEnter: true });
        press('Enter');

        expect(submit).not.toHaveBeenCalled();
    });

    describe('returning the focus', () => {
        let opener: HTMLButtonElement;

        beforeEach(() => {
            opener = document.createElement('button');
            document.body.appendChild(opener);
            opener.focus();
            render({});
        });

        afterEach(() => {
            opener.remove();
        });

        it('lets the focus lock return it to an opener outside of the dialog', () => {
            expect(returnFocus(opener)).toBe(true);
        });

        it('returns it to the opener when the content took the focus before the lock', async () => {
            const content = container.querySelector<HTMLElement>('[role="dialog"]');

            content?.focus();
            expect(document.activeElement).toBe(content);
            expect(returnFocus(content?.firstElementChild as Element)).toBe(false);
            await Promise.resolve();

            expect(document.activeElement).toBe(opener);
        });

        it('returns it to the opener when the element seen by the lock is gone', async () => {
            opener.blur();
            expect(returnFocus(document.createElement('input'))).toBe(false);
            await Promise.resolve();

            expect(document.activeElement).toBe(opener);
        });
    });
});
