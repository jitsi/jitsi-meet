// @vitest-environment happy-dom
import { createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { GOOGLE_API_STATES } from '../google-api/constants';

import { SET_CALENDAR_INTEGRATION } from './actionTypes';
import {
    bootstrapCalendarIntegration,
    clearCalendarIntegration,
    refreshCalendar,
    setCalendarAPIAuthState,
    setIntegrationReady
} from './actions.web';
import { CALENDAR_TYPE, ERRORS } from './constants';
import logger from './logger';
import { googleCalendarApi } from './web/googleCalendar';
import { microsoftCalendarApi } from './web/microsoftCalendar';
import './middleware';
import './reducer';

const getEntries = vi.hoisted(() => vi.fn());

vi.mock('../analytics/functions', () => ({}));
vi.mock('../invite/functions', () => ({}));
vi.mock('./logger', () => ({ default: { error: vi.fn() } }));
vi.mock('../google-api/googleApi.web', () => ({
    default: {
        _getCalendarEntries: getEntries,
        get: () => Promise.resolve(),
        isSignedIn: () => Promise.resolve(true)
    }
}));

// The middleware starts the refresh without returning its promise.
const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));
const event = {
    calendarId: 'primary',
    endDate: new Date(Date.now() + 3600000).toISOString(),
    id: 'meeting',
    startDate: new Date().toISOString()
};

/**
 * Creates a connected calendar and lets each refresh finish on demand.
 *
 * @returns {Object}
 */
function setUp() {
    const { dispatch, getState } = createStore(ReducerRegistry.combineReducers({
        'features/base/config': () => ({
            enableCalendarIntegration: true,
            googleApiApplicationClientID: 'google',
            microsoftApiApplicationClientID: 'microsoft'
        }),
        'features/base/known-domains': () => [],
        'features/google-api': () => ({ googleAPIState: GOOGLE_API_STATES.SIGNED_IN })
    }), MiddlewareRegistry.applyMiddleware(thunk));
    const refresh = async () => {
        const entries = Promise.withResolvers<object[]>();

        getEntries.mockReset().mockReturnValueOnce(entries.promise);
        dispatch(refreshCalendar());
        await flushPromises();
        expect(getEntries).toHaveBeenCalledOnce();

        return entries;
    };

    dispatch(setIntegrationReady(CALENDAR_TYPE.GOOGLE));

    return { calendar: () => getState()['features/calendar-sync'], dispatch: dispatch as IStore['dispatch'], refresh };
}

describe('calendar refresh', () => {
    afterEach(() => vi.restoreAllMocks());

    it('does not request events if disconnected while loading the provider', async () => {
        const { calendar, dispatch } = setUp();

        getEntries.mockClear();
        dispatch(refreshCalendar());
        expect(calendar().isLoadingEvents).toBe(true);
        dispatch(clearCalendarIntegration());
        await flushPromises();

        expect(getEntries).not.toHaveBeenCalled();
        expect(calendar().error).toBeUndefined();
    });

    it('does not restore events after disconnect', async () => {
        const { calendar, dispatch, refresh } = setUp();
        const pending = await refresh();

        dispatch(clearCalendarIntegration());
        pending.resolve([ event ]);
        await flushPromises();

        expect(calendar().events).toEqual([]);
        expect(calendar().integrationType).toBeUndefined();
    });

    it('stops loading if the provider changes without starting another refresh', async () => {
        const { calendar, dispatch, refresh } = setUp();
        const pending = await refresh();

        dispatch(setIntegrationReady(CALENDAR_TYPE.MICROSOFT));
        pending.resolve([ event ]);
        await flushPromises();

        expect(calendar().events).toEqual([]);
        expect(calendar().isLoadingEvents).toBeFalsy();
    });

    const success = '#access_token=renewed&expires_in=3600';
    const failure = '#error=invalid_grant';

    it.each([
        { expected: 'current', hash: success, reconnect: true },
        { expected: 'current', hash: failure, reconnect: true },
        { expected: 'renewed', hash: success, reconnect: false },
        { expected: undefined, hash: failure, reconnect: false }
    ])('handles Microsoft renewal $hash (reconnected: $reconnect)', async ({ expected, hash, reconnect }) => {
        const { calendar, dispatch } = setUp();
        const fetchEvents = vi.spyOn(microsoftCalendarApi, 'getCalendarEntries')
            .mockReturnValue(() => Promise.resolve([]));

        // Hold the renewal iframe off the page and deliver its result on demand.
        const append = vi.spyOn(document.body, 'appendChild').mockImplementation(child => child);

        dispatch(setIntegrationReady(CALENDAR_TYPE.MICROSOFT));
        dispatch(setCalendarAPIAuthState({ accessToken: 'old', tokenExpires: '1' }));
        dispatch(refreshCalendar());
        await flushPromises();

        const iframe = append.mock.calls[0][0] as HTMLIFrameElement;

        if (reconnect) {
            dispatch(clearCalendarIntegration());
            dispatch(setCalendarAPIAuthState({ accessToken: 'current' }));
            dispatch(setIntegrationReady(CALENDAR_TYPE.MICROSOFT));
        }

        Object.defineProperty(iframe, 'contentWindow', { value: { location: { hash } } });
        iframe.dispatchEvent(new Event('load'));
        await flushPromises();

        expect(calendar().msAuthState?.accessToken).toBe(expected);
        expect(calendar().error?.error).toBe(expected ? undefined : ERRORS.AUTH_FAILED);
        expect(calendar().isLoadingEvents).toBeFalsy();
        expect(fetchEvents).toHaveBeenCalledTimes(expected === 'renewed' ? 1 : 0);
    });

    it('logs an expired sign-in', async () => {
        const { calendar, dispatch } = setUp();

        vi.spyOn(googleCalendarApi, '_isSignedIn').mockReturnValue(() => Promise.resolve(false));
        dispatch(refreshCalendar());
        await flushPromises();

        const error = { error: ERRORS.AUTH_FAILED };

        expect(calendar().error).toEqual(error);
        expect(logger.error).toHaveBeenCalledWith('Error fetching calendar.', error);
    });

    it('keeps a new refresh pending when the previous connection fails', async () => {
        const { calendar, dispatch, refresh } = setUp();
        const previous = await refresh();

        dispatch(clearCalendarIntegration());
        dispatch(setIntegrationReady(CALENDAR_TYPE.GOOGLE));
        const current = await refresh();

        previous.reject(new Error('Old connection'));
        await flushPromises();

        expect(calendar().error).toBeUndefined();
        expect(calendar().isLoadingEvents).toBe(true);

        current.resolve([ event ]);
        await flushPromises();

        expect(calendar().events).toEqual([ expect.objectContaining({ id: event.id }) ]);
        expect(calendar().isLoadingEvents).toBe(false);
    });

    it('preserves a newer failure until a successful retry', async () => {
        const { calendar, refresh } = setUp();
        const previous = await refresh();
        const current = await refresh();
        const error = new Error('Network error');

        current.reject(error);
        await flushPromises();
        previous.resolve([ event ]);
        await flushPromises();

        expect(calendar().error).toBe(error);
        expect(calendar().events).toEqual([]);

        const retry = await refresh();

        retry.resolve([ event ]);
        await flushPromises();

        expect(calendar().error).toBeUndefined();
        expect(calendar().events).toHaveLength(1);
    });
});

describe('calendar bootstrap', () => {
    afterEach(() => vi.restoreAllMocks());

    /**
     * Creates a calendar as it is after a page load: selected, but not ready yet.
     *
     * @param {string} integrationType - The selected calendar.
     * @returns {Object}
     */
    function setUpSelected(integrationType: string) {
        const { calendar, dispatch } = setUp();

        dispatch({ type: SET_CALENDAR_INTEGRATION, integrationReady: false, integrationType });

        return { calendar, dispatch };
    }

    /**
     * Bootstraps a Microsoft calendar with an expired token and lets the renewal finish on demand.
     *
     * @returns {Object}
     */
    async function renewToken() {
        const { calendar, dispatch } = setUpSelected(CALENDAR_TYPE.MICROSOFT);
        const append = vi.spyOn(document.body, 'appendChild').mockImplementation(child => child);

        dispatch(setCalendarAPIAuthState({ accessToken: 'old', tokenExpires: '1' }));

        const bootstrap = dispatch(bootstrapCalendarIntegration());

        await flushPromises();

        const iframe = append.mock.calls[0][0] as HTMLIFrameElement;
        const finish = (hash: string) => {
            Object.defineProperty(iframe, 'contentWindow', { value: { location: { hash } } });
            iframe.dispatchEvent(new Event('load'));

            return bootstrap;
        };

        return { calendar, dispatch, finish };
    }

    const success = '#access_token=renewed&expires_in=3600';
    const failure = '#error=invalid_grant';

    it.each([
        { hash: success, ready: true, token: 'renewed' },
        { hash: failure, ready: false, token: undefined }
    ])('applies the Microsoft renewal $hash', async ({ hash, ready, token }) => {
        const { calendar, finish } = await renewToken();

        await finish(hash);

        expect(calendar().integrationReady).toBe(ready);
        expect(calendar().integrationType).toBe(CALENDAR_TYPE.MICROSOFT);
        expect(calendar().msAuthState?.accessToken).toBe(token);
    });

    it.each([
        { hash: success, reconnect: false },
        { hash: failure, reconnect: false },
        { hash: success, reconnect: true },
        { hash: failure, reconnect: true }
    ])('ignores the late Microsoft renewal $hash (reconnected: $reconnect)', async ({ hash, reconnect }) => {
        const { calendar, dispatch, finish } = await renewToken();

        dispatch(clearCalendarIntegration());
        if (reconnect) {
            dispatch(setCalendarAPIAuthState({ accessToken: 'current' }));
            dispatch(setIntegrationReady(CALENDAR_TYPE.MICROSOFT));
        }

        const state = calendar();

        await finish(hash);

        expect(calendar()).toEqual(state);
    });

    it('does not restore the integration if disconnected while loading the Google API', async () => {
        const { calendar, dispatch } = setUpSelected(CALENDAR_TYPE.GOOGLE);
        const bootstrap = dispatch(bootstrapCalendarIntegration());

        dispatch(clearCalendarIntegration());
        await bootstrap;

        expect(calendar().integrationReady).toBe(false);
        expect(calendar().integrationType).toBeUndefined();
    });

    it('does not restore the integration if disconnected during the sign-in check', async () => {
        const { calendar, dispatch } = setUpSelected(CALENDAR_TYPE.GOOGLE);
        const signedIn = Promise.withResolvers<boolean>();
        const check = vi.spyOn(googleCalendarApi, '_isSignedIn').mockReturnValue(() => signedIn.promise);
        const bootstrap = dispatch(bootstrapCalendarIntegration());

        await flushPromises();
        expect(check).toHaveBeenCalledOnce();
        dispatch(clearCalendarIntegration());
        signedIn.resolve(true);
        await bootstrap;

        expect(calendar().integrationReady).toBe(false);
        expect(calendar().integrationType).toBeUndefined();
    });
});
