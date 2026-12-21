// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Dialog from './Dialog';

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
vi.mock('../../../dialog/actions', () => {
    return {
        hideDialog: () => ({ type: 'HIDE_DIALOG_TEST' })
    };
});
vi.mock('../../../icons/svg', async (importOriginal: () => Promise<object>) => {
    return {
        ...await importOriginal(),
        IconCloseLarge: () => null
    };
});

describe('Dialog', () => {
    let actions: AnyAction[];
    let container: HTMLDivElement;
    let onSubmit: Mock<() => void>;
    let root: Root;
    let store: ReturnType<typeof createStore>;

    /**
     * Renders the dialog.
     *
     * @param {boolean} disableAutoHideOnSubmit - Whether the dialog stays open on submit.
     * @param {boolean} okDisabled - Whether the OK button is disabled.
     * @returns {void}
     */
    function render(disableAutoHideOnSubmit: boolean, okDisabled = false) {
        flushSync(() => {
            root.render(
                <Provider store = { store }>
                    <Dialog
                        disableAutoHideOnSubmit = { disableAutoHideOnSubmit }
                        ok = {{ disabled: okDisabled, translationKey: 'dialog.Ok' }}
                        onSubmit = { onSubmit }
                        title = 'Test dialog'>
                        <input />
                    </Dialog>
                </Provider>
            );
        });
    }

    beforeEach(() => {
        actions = [];
        onSubmit = vi.fn();
        store = createStore((state = {}, action: AnyAction) => {
            actions.push(action);

            return state;
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('keeps the dialog open on Enter until the OK button is enabled', () => {
        render(false, true);
        const input = container.querySelector('input')!;

        input.focus();
        input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));

        expect(onSubmit).not.toHaveBeenCalled();
        expect(actions.map(action => action.type)).not.toContain('HIDE_DIALOG_TEST');

        render(false, false);
        input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));

        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(actions.map(action => action.type)).toContain('HIDE_DIALOG_TEST');
    });

    it('stays open on submit when disableAutoHideOnSubmit is turned on', () => {
        render(false);
        render(true);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(actions.map(action => action.type)).not.toContain('HIDE_DIALOG_TEST');
    });

    it('hides on submit when disableAutoHideOnSubmit is turned off', () => {
        render(true);
        render(false);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(actions.map(action => action.type)).toContain('HIDE_DIALOG_TEST');
    });
});
