// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import BaseDialog from './BaseDialog';

vi.mock('react-focus-on', () => {
    return {
        FocusOn: ({ children }: { children: React.ReactNode; }) => <div>{ children }</div>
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

    it('submits on a new press of Enter, but not while the key which opened the dialog is held down', () => {
        render({});
        press('Enter', { repeat: true });
        press('Enter', { repeat: true });
        expect(submit).not.toHaveBeenCalled();

        press('Enter');
        expect(submit).toHaveBeenCalledTimes(1);
    });

    it('stops submitting on Enter when disableEnter is turned on', () => {
        render({ disableEnter: false });
        render({ disableEnter: true });
        press('Enter');

        expect(submit).not.toHaveBeenCalled();
    });
});
