// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isEmbedded } from '../../base/util/embedUtils';
import { signIn } from '../actions.web';
import { CALENDAR_TYPE, ERRORS } from '../constants';

import CalDavForm from './CalDavForm.web';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../base/icons/components/Icon', () => ({ default: () => <span /> }));
vi.mock('../../base/icons/svg', () => ({}));
vi.mock('../../base/environment/utils', () => ({ isMobileBrowser: () => false }));
vi.mock('../../base/util/embedUtils', () => ({ isEmbedded: vi.fn() }));
vi.mock('../actions.web', () => ({ signIn: vi.fn() }));

const ACCOUNT = {
    serverUrl: 'https://saved.example.com/dav/',
    username: 'jane'
};
const DEFAULT_URL = 'https://cloud.example.com/dav/';

let container: HTMLDivElement;
let root: Root;
let pending: PromiseWithResolvers<void>;

const getInput = (name: string) => container.querySelector(`#caldav-${name}`) as HTMLInputElement;
const getButton = () => container.querySelector('button') as HTMLButtonElement;

/**
 * Renders the form.
 *
 * @param {Object} calDav - The stored account.
 * @returns {void}
 */
function render(calDav?: typeof ACCOUNT) {
    const store = createStore(() => ({
        'features/base/config': { calDav: { enabled: true, serverUrl: DEFAULT_URL } },
        'features/calendar-sync': { calDav }
    }), applyMiddleware(thunk));

    flushSync(() => root.render(<Provider store = { store }><CalDavForm /></Provider>));
}

/**
 * Types into a field, as a user would.
 *
 * @param {string} name - The name of the field.
 * @param {string} value - The text.
 * @returns {void}
 */
function type(name: string, value: string) {
    const input = getInput(name);

    // React overrides the setter of the element to detect changes.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    flushSync(() => input.dispatchEvent(new Event('input', { bubbles: true })));
}

/**
 * Submits the form, which is also what Enter does.
 *
 * @returns {void}
 */
function submit() {
    flushSync(() => container.querySelector('form')!.requestSubmit());
}

beforeEach(() => {
    pending = Promise.withResolvers();
    vi.mocked(signIn).mockReset().mockImplementation(() => () => pending.promise);
    vi.mocked(isEmbedded).mockReturnValue(false);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    flushSync(() => root.unmount());
    container.remove();
});

describe('CalDavForm', () => {
    it('has labelled fields a password manager can fill', () => {
        render();

        for (const [ name, autoComplete ] of [
            [ 'address', 'url' ], [ 'username', 'username' ], [ 'password', 'current-password' ]
        ]) {
            expect(getInput(name).labels).toHaveLength(1);
            expect(getInput(name).autocomplete).toBe(autoComplete);
            expect(getInput(name).required).toBe(true);
        }

        expect(getInput('password').type).toBe('password');
        expect(getButton().type).toBe('submit');
    });

    it('starts with the configured address', () => {
        render();

        expect(getInput('address').value).toBe(DEFAULT_URL);
        expect(getInput('username').value).toBe('');
    });

    it('only needs the password if the account is stored', () => {
        render(ACCOUNT);

        expect(getInput('address').value).toBe(ACCOUNT.serverUrl);
        expect(getInput('username').value).toBe(ACCOUNT.username);
        expect(getInput('password').value).toBe('');

        // The arrow keys have to stay on the tabs of the settings.
        expect(document.activeElement).toBe(document.body);
    });

    it('ignores the stored account if embedded', () => {
        vi.mocked(isEmbedded).mockReturnValue(true);
        render(ACCOUNT);

        expect(getInput('address').value).toBe(DEFAULT_URL);
        expect(getInput('username').value).toBe('');
    });

    it('signs in once with all fields', () => {
        render();
        type('address', ACCOUNT.serverUrl);
        type('username', ' jane ');
        type('password', ' secret ');
        submit();

        expect(signIn).toHaveBeenCalledExactlyOnceWith(CALENDAR_TYPE.CALDAV, {
            ...ACCOUNT,
            password: ' secret '
        });
        expect(getButton().disabled).toBe(true);
        expect(getInput('password').readOnly).toBe(true);

        container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        expect(signIn).toHaveBeenCalledOnce();
    });

    it.each([
        [ ERRORS.AUTH_FAILED, 'calendarSync.error.calDavAuth', 'password' ],
        [ ERRORS.CALDAV_UNREACHABLE, 'calendarSync.error.calDavUnreachable', 'address' ],
        [ ERRORS.CALDAV_REQUEST_FAILED, 'calendarSync.error.generic', 'address' ]
    ])('announces the error %s and keeps the form', async (error, message, focused) => {
        render(ACCOUNT);
        type('password', 'secret');
        submit();
        pending.reject({ error });

        await vi.waitFor(() => expect(getButton().disabled).toBe(false));
        expect(container.querySelector('[role="alert"]')?.textContent).toBe(message);
        expect(document.activeElement).toBe(getInput(focused));
        expect(getInput('password').value).toBe('secret');
        expect(getInput('password').readOnly).toBe(false);
    });
});
