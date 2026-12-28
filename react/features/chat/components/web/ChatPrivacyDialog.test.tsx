// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ChatPrivacyDialog from './ChatPrivacyDialog';

vi.mock('react-focus-on', () => {
    return {
        FocusOn: ({ children, onClickOutside }: { children: React.ReactNode; onClickOutside: () => void; }) => (
            <div>
                <button
                    id = 'backdrop'
                    onClick = { onClickOutside } />
                { children }
            </div>
        )
    };
});
vi.mock('../../../base/dialog/actions', () => {
    return {
        hideDialog: () => ({ type: 'HIDE_DIALOG_TEST' })
    };
});
vi.mock('../../../base/i18n/functions', () => {
    return {
        translate: (component: React.ComponentType) => component
    };
});
vi.mock('../../../base/icons/svg', () => {
    return {
        IconCloseLarge: () => null
    };
});
vi.mock('../../../base/participants/functions', () => {
    return {
        getParticipantById: (_state: object, id: string) => ({ id })
    };
});
vi.mock('../../../base/popover/functions.web', () => {
    return {
        getPopoverTrigger: () => undefined
    };
});
vi.mock('../../actions', () => {
    return {
        sendMessage: (message: string) => ({
            message,
            type: 'SEND_MESSAGE_TEST'
        }),
        setPrivateMessageRecipient: (participant: { id: string; }) => ({
            recipientId: participant.id,
            type: 'SET_RECIPIENT_TEST'
        })
    };
});

/**
 * Returns the key instead of a translation.
 *
 * @param {string} key - The translation key.
 * @returns {string}
 */
function translateKey(key: string) {
    return key;
}

describe('ChatPrivacyDialog', () => {
    let actions: AnyAction[];
    let container: HTMLDivElement;
    let root: Root;

    const findButton = (label: string) =>
        Array.from(container.querySelectorAll('button')).find(button => button.textContent === label);

    beforeEach(() => {
        actions = [];
        const store = createStore((state = {}, action: AnyAction) => {
            actions.push(action);

            return state;
        });

        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        const Component = ChatPrivacyDialog as unknown as React.ComponentType<{
            message: string; participantID: string; t: (key: string) => string;
        }>;

        flushSync(() => {
            root.render(
                <Provider store = { store }>
                    <Component
                        message = 'secret'
                        participantID = 'bob'
                        t = { translateKey } />
                </Provider>
            );
        });
        actions.length = 0;
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
    });

    it('does not send the message when the user tries to close the dialog', () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        container.querySelector<HTMLElement>('#backdrop')?.click();

        expect(container.querySelector('#modal-header-close-button')).toBeNull();
        expect(actions).toEqual([]);
    });

    it('sends the message to the group only with its button', () => {
        findButton('dialog.sendPrivateMessageCancel')?.click();

        expect(actions).toEqual([
            { type: 'HIDE_DIALOG_TEST' },
            { message: 'secret', type: 'SEND_MESSAGE_TEST' }
        ]);
    });

    it('sends the message to the participant', () => {
        findButton('dialog.sendPrivateMessageOk')?.click();

        expect(actions).toEqual([
            { type: 'HIDE_DIALOG_TEST' },
            { recipientId: 'bob', type: 'SET_RECIPIENT_TEST' },
            { message: 'secret', type: 'SEND_MESSAGE_TEST' }
        ]);
    });
});
