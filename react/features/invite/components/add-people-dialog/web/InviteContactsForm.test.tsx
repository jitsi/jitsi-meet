// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, applyMiddleware, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Dialog from '../../../../base/ui/components/web/Dialog';
import { invite } from '../../../actions.any';

import InviteContactsForm from './InviteContactsForm';

const t = (key: string, options?: { name: string; }) => options?.name ? `${key}(${options.name})` : key;

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));
vi.mock('react-focus-on', () => ({
    FocusOn: ({ children }: { children: React.ReactNode; }) => <div>{ children }</div>
}));
vi.mock('../../../../popover/functions.web', () => ({ getPopoverTrigger: () => undefined }));
vi.mock('../../../../base/dialog/actions', () => ({ hideDialog: () => ({ type: 'HIDE_DIALOG_TEST' }) }));
vi.mock('../../../../base/i18n/functions', () => ({
    translate: (Component: React.ComponentType<any>) => () => <Component t = { t } />
}));
vi.mock('../../../../base/avatar/components/Avatar', () => ({ default: () => null }));
vi.mock('../../../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../../../base/icons/svg', () => ({ IconCloseLarge: null, IconPhoneRinging: null, IconUser: null }));
vi.mock('../../../../base/config/functions.any', () => ({ getMeetingRegion: () => '' }));
vi.mock('../../../../base/react/components/web/InlineDialogFailure', () => ({ default: () => null }));
vi.mock('../../../../analytics/AnalyticsEvents', () => ({ createInviteDialogEvent: vi.fn() }));
vi.mock('../../../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../../../notifications/actions', () => ({ showNotification: () => ({ type: 'NOTIFY' }) }));
vi.mock('../../../../jaas/functions', () => ({ isVpaasMeeting: () => false }));
vi.mock('../../../actions.any', () => ({ invite: vi.fn(() => async () => []) }));
vi.mock('../../../actions.web', () => ({ hideAddPeopleDialog: () => ({ type: 'HIDE' }) }));
vi.mock('../../../functions', () => ({
    getInviteResultsForQuery: async () => [ { id: 'alice', name: 'Alice', type: 'user' } ],
    getInviteTypeCounts: () => ({}),
    isAddPeopleEnabled: () => true,
    isDialOutEnabled: () => false,
    isSipInviteEnabled: () => false
}));

describe('InviteContactsForm', () => {
    let container: HTMLDivElement;
    let input: HTMLInputElement;
    let root: Root;
    const onAction = vi.fn();
    const onParentKeyDown = vi.fn();

    beforeEach(() => {
        const state = {
            'features/base/config': {},
            'features/base/jwt': {}
        };
        const store = createStore((_: object | undefined, action: AnyAction) => {
            onAction(action.type);

            return state;
        }, applyMiddleware(thunk));

        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        flushSync(() => root.render(
            <Provider store = { store }>
                <Dialog
                    cancel = {{ hidden: true }}
                    hideCloseButton = { true }
                    ok = {{ hidden: true }}
                    titleKey = 'addPeople.inviteMorePrompt'>
                    <div onKeyDown = { onParentKeyDown }>
                        <InviteContactsForm />
                    </div>
                </Dialog>
            </Provider>
        ));
        input = container.querySelector('input')!;
    });

    afterEach(() => {
        root.unmount();
        container.remove();
        vi.clearAllMocks();
    });

    /**
     * Dispatches Enter without simulating a native button's default click.
     *
     * @param {HTMLElement} target - The focused control.
     * @param {KeyboardEventInit} init - Additional keyboard event properties.
     * @returns {KeyboardEvent}
     */
    function enter(target: HTMLElement, init?: KeyboardEventInit) {
        const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', ...init });

        target.focus();
        flushSync(() => target.dispatchEvent(event));

        return event;
    }

    /**
     * Selects a contact from the search results with Enter.
     *
     * @returns {Promise<void>}
     */
    async function selectContact() {
        flushSync(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'Alice');
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });

        await vi.waitFor(() => expect(container.querySelector('[role="option"]')).not.toBeNull());
        enter(container.querySelector<HTMLElement>('[role="option"]')!);
        expect(document.activeElement).toBe(input);
    }

    /**
     * Presses Enter on whatever has the focus, with the click a browser fires for a button.
     *
     * @param {KeyboardEventInit} init - Additional keyboard event properties.
     * @returns {void}
     */
    function pressEnter(init?: KeyboardEventInit) {
        const target = document.activeElement as HTMLElement;
        const { defaultPrevented } = enter(target, init);

        if (target instanceof HTMLButtonElement && !defaultPrevented) {
            flushSync(() => target.click());
        }
    }

    it('leaves Enter on Remove, Cancel and Invite to the native buttons', async () => {
        await selectContact();
        const buttons = Array.from(container.querySelectorAll('button'));

        expect(buttons.map(button => button.getAttribute('aria-label') || button.textContent))
            .toEqual([ 'dialog.removeItem(Alice)', 'dialog.Cancel', 'addPeople.add' ]);

        for (const button of buttons) {
            expect(enter(button).defaultPrevented).toBe(false);
            expect(invite).not.toHaveBeenCalled();
        }
    });

    it('only submits on a fresh Enter in the search field', async () => {
        await selectContact();

        enter(input, { repeat: true });
        enter(input, { isComposing: true });
        enter(input, { keyCode: 229 });
        expect(invite).not.toHaveBeenCalled();

        enter(input);
        expect(invite).toHaveBeenCalledTimes(1);
        expect(onParentKeyDown).not.toHaveBeenCalled();
    });

    it.each([
        [ 'Cancel', 'dialog.Cancel' ],
        [ 'Remove', 'dialog.removeItem(Alice)' ]
    ])('returns the focus to the search field after %s and stays open when Enter is held or repeated', async (_, label) => {
        await selectContact();
        Array.from(container.querySelectorAll('button'))
            .find(button => (button.getAttribute('aria-label') || button.textContent) === label)!
            .focus();

        pressEnter();
        expect(container.querySelector('button')).toBeNull();
        expect(document.activeElement).toBe(input);

        pressEnter({ repeat: true });
        pressEnter({ repeat: true });
        pressEnter();
        expect(onAction).not.toHaveBeenCalledWith('HIDE_DIALOG_TEST');
        expect(invite).not.toHaveBeenCalled();
    });

    it('does not submit or dismiss the dialog on Enter without a selection', () => {
        enter(input);

        expect(invite).not.toHaveBeenCalled();
        expect(onParentKeyDown).not.toHaveBeenCalled();
        expect(onAction).not.toHaveBeenCalledWith('HIDE_DIALOG_TEST');
    });
});
