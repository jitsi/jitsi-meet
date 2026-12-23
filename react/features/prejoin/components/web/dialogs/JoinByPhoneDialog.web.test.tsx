// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import JoinByPhoneDialog from './JoinByPhoneDialog';

vi.mock('react-i18next', () => {
    return {
        useTranslation: () => {
            return { t: (key: string) => key };
        }
    };
});
vi.mock('tss-react/mui', () => {
    return {
        makeStyles: () => () => () => {
            return {
                classes: {},
                cx: (...args: Array<string | false | undefined>) => args.filter(Boolean).join(' ')
            };
        }
    };
});
vi.mock('../../../../invite/actions.web', () => {
    return { updateDialInNumbers: () => ({ type: 'FETCH' }) };
});
vi.mock('../../../../invite/functions', () => {
    return {
        getConferenceId: () => '1234',
        getDefaultDialInNumber: () => '+1 555 0100'
    };
});
vi.mock('../../../actions.web', () => {
    const action = () => ({ type: 'ACTION' });

    return {
        dialOut: action,
        joinByDialingIn: action,
        joinConferenceWithoutAudio: action,
        openDialInPage: action
    };
});
vi.mock('../../../functions', () => {
    return {
        getDialOutStatus: () => 'prejoin.dialing',
        getFullDialOutNumber: () => '+15550100'
    };
});
vi.mock('./CallingDialog', () => {
    return { default: () => <span>calling</span> };
});
vi.mock('./DialInDialog', () => {
    return { default: ({ onBack }: { onBack: () => void; }) => <button onClick = { onBack }>back</button> };
});
vi.mock('./DialOutDialog', () => {
    return {
        default: ({ onSubmit, onTextButtonClick }: { onSubmit: () => void; onTextButtonClick: () => void; }) => (
            <>
                <button onClick = { onSubmit }>call</button>
                <button onClick = { onTextButtonClick }>dial in</button>
            </>
        )
    };
});

describe('JoinByPhoneDialog', () => {
    let container: HTMLDivElement;
    let root: Root;
    const onClose = vi.fn();

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        flushSync(() => root.render(
            <Provider store = { createStore(() => ({}), applyMiddleware(thunk)) }>
                <JoinByPhoneDialog onClose = { onClose } />
            </Provider>
        ));
    });

    afterEach(() => {
        root.unmount();
        container.remove();
        onClose.mockClear();
    });

    /**
     * Returns the dialog element.
     *
     * @returns {HTMLElement | null}
     */
    function getDialog() {
        return container.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
    }

    /**
     * Focuses and activates the button with the given text.
     *
     * @param {string} text - The text of the button.
     * @returns {void}
     */
    function activate(text: string) {
        const button = Array.from(container.querySelectorAll('button')).find(b => b.textContent === text);

        button?.focus();
        expect(document.activeElement).toBe(button);
        flushSync(() => button?.click());
    }

    it('is a modal dialog named after its first step', () => {
        expect(getDialog()?.getAttribute('aria-label')).toBe('prejoin.startWithPhone');
    });

    it('closes on Escape', () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('keeps the focus in the dialog, renamed after the step, when switching steps', () => {
        activate('dial in');
        expect(document.activeElement).toBe(getDialog());
        expect(getDialog()?.getAttribute('aria-label')).toBe('prejoin.dialInMeeting');

        activate('back');
        expect(document.activeElement).toBe(getDialog());
        expect(getDialog()?.getAttribute('aria-label')).toBe('prejoin.startWithPhone');

        activate('call');
        expect(document.activeElement).toBe(getDialog());
        expect(getDialog()?.getAttribute('aria-label')).toBe('prejoin.calling');
    });
});
