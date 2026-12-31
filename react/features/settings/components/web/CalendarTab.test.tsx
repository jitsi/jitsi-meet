// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../../../app/types';
import MiddlewareRegistry from '../../../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../../../base/redux/ReducerRegistry';
import { SET_CALDAV_ACCOUNT, SET_CALENDAR_INTEGRATION } from '../../../calendar-sync/actionTypes';
import { setIntegrationReady } from '../../../calendar-sync/actions.web';
import { CALENDAR_TYPE } from '../../../calendar-sync/constants';
import '../../../calendar-sync/reducer';

import CalendarTab from './CalendarTab';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../../base/i18n/functions', () => {
    const t = (key: string) => key;

    return {
        translate: (C: React.ComponentType<any>) => (props: any) => <C { ...{ ...props, t } } />
    };
});
vi.mock('../../../base/icons/components/Icon', () => ({ default: () => <span /> }));
vi.mock('../../../base/icons/svg', () => ({}));
vi.mock('../../../base/environment/utils', () => ({ isMobileBrowser: () => false }));
vi.mock('../../../base/ui/components/web/Spinner', () => ({ default: () => <span /> }));
vi.mock('../../../calendar-sync/components/MicrosoftSignInButton', () => ({ default: () => <i id = 'microsoft' /> }));
vi.mock('../../../google-api/components/GoogleSignInButton', () => ({ default: () => <i id = 'google' /> }));
vi.mock('../../../google-api/googleApi.web', () => ({ default: { get: () => Promise.resolve() } }));
vi.mock('../../../invite/functions', () => ({}));

let container: HTMLDivElement;
let root: Root;

const getPassword = () => container.querySelector('#caldav-password') as HTMLInputElement;

/**
 * Renders the tab and waits until it is bootstrapped.
 *
 * @param {Object} config - The config.
 * @param {Array<Object>} actions - The actions to dispatch first.
 * @returns {Object} The store.
 */
async function render(config: object, ...actions: any[]) {
    const store = createStore(ReducerRegistry.combineReducers({
        'features/base/config': () => ({ enableCalendarIntegration: true, ...config }),
        'features/google-api': () => ({ googleAPIState: 0 })
    }), MiddlewareRegistry.applyMiddleware(thunk)) as unknown as IStore;

    actions.forEach(action => store.dispatch(action));
    flushSync(() => root.render(<Provider store = { store as any }><CalendarTab /></Provider>));
    await vi.waitFor(() => expect(container.textContent).not.toBe(''));

    return store;
}

beforeEach(() => {
    vi.stubGlobal('interfaceConfig', { APP_NAME: 'Jitsi Meet' });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    flushSync(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

describe('CalendarTab', () => {
    it('shows the CalDAV form only if it is enabled', async () => {
        await render({ microsoftApiApplicationClientID: 'microsoft' });
        expect(getPassword()).toBeNull();
        expect(container.querySelector('#microsoft')).not.toBeNull();
    });

    it('shows the CalDAV form without the other calendars', async () => {
        await render({ calDav: { enabled: true } });
        expect(getPassword()).not.toBeNull();
        expect(container.querySelector('#google, #microsoft, #calendar_logout')).toBeNull();
    });

    it('shows the form again if the password is refused', async () => {
        const store = await render({ calDav: { enabled: true } }, setIntegrationReady(CALENDAR_TYPE.CALDAV));

        expect(getPassword()).toBeNull();
        flushSync(() => store.dispatch({
            type: SET_CALENDAR_INTEGRATION,
            integrationReady: false,
            integrationType: CALENDAR_TYPE.CALDAV
        }));
        expect(getPassword()).not.toBeNull();
    });

    it('clears the form on disconnect', async () => {
        await render({ calDav: { enabled: true } }, {
            type: SET_CALDAV_ACCOUNT,
            calDav: { serverUrl: 'https://cloud.example.com/', username: 'jane' }
        }, {
            type: SET_CALENDAR_INTEGRATION,
            integrationReady: false,
            integrationType: CALENDAR_TYPE.CALDAV
        });
        const password = getPassword();

        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(password, 'secret');
        flushSync(() => password.dispatchEvent(new Event('input', { bubbles: true })));
        expect(getPassword().value).toBe('secret');

        flushSync(() => (container.querySelector('#calendar_logout') as HTMLElement).click());
        expect([ 'address', 'username', 'password' ].map(name =>
            (container.querySelector(`#caldav-${name}`) as HTMLInputElement).value)).toEqual([ '', '', '' ]);
    });
});
