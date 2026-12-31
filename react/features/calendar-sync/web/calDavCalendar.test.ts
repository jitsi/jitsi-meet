// @vitest-environment jsdom
import { jitsiLocalStorage } from '@jitsi/js-utils';
import { AnyAction, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../../app/types';
import CONFIG_WHITELIST from '../../base/config/configWhitelist';
import MiddlewareRegistry from '../../base/redux/MiddlewareRegistry';
import PersistenceRegistry from '../../base/redux/PersistenceRegistry';
import ReducerRegistry from '../../base/redux/ReducerRegistry';
import { isEmbedded } from '../../base/util/embedUtils';
import {
    bootstrapCalendarIntegration,
    clearCalendarIntegration,
    refreshCalendar,
    setIntegrationReady,
    signIn
} from '../actions.web';
import { CALENDAR_TYPE, ERRORS } from '../constants';
import { isCalendarEnabled } from '../functions.web';
import logger from '../logger';
import '../middleware';
import '../reducer';

import { calDavCalendarApi } from './calDavCalendar';

vi.mock('../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../base/util/embedUtils', () => ({ isEmbedded: vi.fn(() => false) }));
vi.mock('../../google-api/googleApi.web', () => ({ default: {} }));
vi.mock('../../invite/functions', () => ({}));
vi.mock('../logger', () => ({
    default: {
        debug: vi.fn(),
        error: vi.fn(),
        warn: vi.fn()
    }
}));

const ORIGIN = 'https://cloud.example.com';
const SERVER_URL = `${ORIGIN}/dav/`;
const PASSWORD = 'pässwörd-secret';
const CREDENTIALS = {
    password: PASSWORD,
    serverUrl: SERVER_URL,
    username: 'jörg'
};
const AUTHORIZATION = `Basic ${Buffer.from(`jörg:${PASSWORD}`, 'utf8').toString('base64')}`;
const NAMESPACES = 'xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav"';

type Handler = (init: RequestInit) => any;

const server = new Map<string, Handler>();
const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    const handler = server.get(`${init.method} ${url}`);

    return handler ? handler(init) : new Response('', { status: 404 });
});

const multistatus = (body: string, namespaces = NAMESPACES) => () => new Response(
    `<?xml version="1.0"?>\n<d:multistatus ${namespaces}>${body}</d:multistatus>`, { status: 207 });
const resource = (href: string, props: string, status = 'HTTP/1.1 200 OK') => `<d:response>
    <d:href>${href}</d:href>
    <d:propstat><d:prop>${props}</d:prop><d:status>${status}</d:status></d:propstat>
</d:response>`;
const calendar = (href: string, components = '<cal:comp name="VEVENT"/>') => resource(href,
    `<d:resourcetype><d:collection/><cal:calendar/></d:resourcetype>
    <cal:supported-calendar-component-set>${components}</cal:supported-calendar-component-set>`);
const calendarData = (...events: string[][]) => multistatus(events.map((lines, index) => resource(`/dav/${index}.ics`,
    `<cal:calendar-data>${[ 'BEGIN:VCALENDAR', 'BEGIN:VEVENT', `UID:${index}`, ...lines, 'END:VEVENT',
        'END:VCALENDAR' ].join('\r\n')}</cal:calendar-data>`)).join(''));
const status = (code: number) => () => new Response('', { status: code });

const toUtc = (time: number) => new Date(time).toISOString().replace(/[-:]|\.\d+/g, '');
const meeting = (name: string, hours = 1) => [
    `SUMMARY:${name}`,
    `LOCATION:https://meet.example.com/${name}`,
    `DTSTART:${toUtc(Date.now() + (hours * 3600000))}`,
    'DURATION:PT1H'
];

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));
const requests = () => fetchMock.mock.calls.map(([ url, init ]) => `${init.method} ${url}`);

/**
 * Creates a store and records its actions.
 *
 * @param {Object} persistedState - The state restored from the local storage.
 * @returns {Object}
 */
function setUp(persistedState = {}) {
    const actions: AnyAction[] = [];
    const record = () => (next: Function) => (action: AnyAction) => {
        actions.push(action);

        return next(action);
    };
    const { dispatch, getState } = createStore(ReducerRegistry.combineReducers({
        'features/base/config': () => ({
            calDav: { enabled: true },
            enableCalendarIntegration: true
        }),
        'features/base/known-domains': () => [ 'meet.example.com' ]
    }), persistedState, MiddlewareRegistry.applyMiddleware(thunk, record as any));

    return {
        actions,
        dispatch: dispatch as IStore['dispatch'],
        getState: getState as IStore['getState'],
        state: () => getState()['features/calendar-sync']
    };
}

/**
 * Connects the calendar and waits for the first events.
 *
 * @returns {Object}
 */
async function connect() {
    const store = setUp();

    await store.dispatch(signIn(CALENDAR_TYPE.CALDAV, CREDENTIALS));
    await flushPromises();

    return store;
}

beforeEach(() => {
    server.clear();
    server.set(`PROPFIND ${SERVER_URL}`, multistatus(resource('/dav/',
        '<d:current-user-principal><d:href>/dav/principals/user/</d:href></d:current-user-principal>')));
    server.set(`PROPFIND ${ORIGIN}/dav/principals/user/`, multistatus(resource('/dav/principals/user/',
        '<cal:calendar-home-set><d:href>/dav/calendars/user/</d:href></cal:calendar-home-set>')));
    server.set(`PROPFIND ${ORIGIN}/dav/calendars/user/`, multistatus(
        resource('/dav/calendars/user/', '<d:resourcetype><d:collection/></d:resourcetype>')
        + calendar('/dav/calendars/user/work/')));
    server.set(`REPORT ${ORIGIN}/dav/calendars/user/work/`, calendarData(meeting('Standup')));
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
    // Forgets the connection, which is not part of the store.
    setUp().dispatch(clearCalendarIntegration());
    vi.mocked(isEmbedded).mockReturnValue(false);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();

    // The registry only writes a state which is different from the last one.
    PersistenceRegistry.persistState({});
    jitsiLocalStorage.clear();
});

describe('CalDAV configuration', () => {
    const isEnabled = (config: object) => isCalendarEnabled(
        (() => ({ 'features/base/config': config })) as unknown as IStore['getState']);

    it('is enabled without Google and Microsoft', () => {
        expect(isEnabled({ calDav: { enabled: true }, enableCalendarIntegration: true })).toBe(true);
        expect(isEnabled({ calDav: { enabled: true } })).toBe(false);
        expect(isEnabled({ calDav: { serverUrl: SERVER_URL }, enableCalendarIntegration: true })).toBe(false);
    });

    it('can not be changed by a link', () => {
        expect(CONFIG_WHITELIST).not.toContain('calDav');
    });
});

describe('CalDAV sign in', () => {
    it('finds the calendars and loads the events', async () => {
        const { state } = await connect();

        expect(requests()).toEqual([
            `PROPFIND ${SERVER_URL}`,
            `PROPFIND ${ORIGIN}/dav/principals/user/`,
            `PROPFIND ${ORIGIN}/dav/calendars/user/`,
            `REPORT ${ORIGIN}/dav/calendars/user/work/`
        ]);
        expect(fetchMock.mock.calls.map(([ , { headers } ]) => (headers as any).Depth)).toEqual([ '0', '0', '1', '1' ]);

        for (const [ , init ] of fetchMock.mock.calls) {
            expect(init).toMatchObject({ credentials: 'omit', redirect: 'manual' });
            expect((init.headers as any).Authorization).toBe(AUTHORIZATION);
        }

        expect(state()).toMatchObject({
            calDav: { serverUrl: SERVER_URL, username: 'jörg' },
            integrationReady: true,
            integrationType: CALENDAR_TYPE.CALDAV,
            profileEmail: 'jörg'
        });
        expect(state().events).toEqual([ expect.objectContaining({
            calendarId: undefined,
            title: 'Standup',
            url: 'https://meet.example.com/Standup'
        }) ]);
    });

    it('asks the server to expand repeating events in the range', async () => {
        await connect();
        const body = fetchMock.mock.calls[3][1].body as string;
        const xml = new DOMParser().parseFromString(body, 'application/xml');
        const [ expand, range ] = [ 'expand', 'time-range' ].map(name =>
            xml.getElementsByTagNameNS('urn:ietf:params:xml:ns:caldav', name)[0]);

        expect(expand.getAttribute('start')).toMatch(/^\d{8}T\d{6}Z$/);
        expect(expand.getAttribute('end')).toMatch(/^\d{8}T\d{6}Z$/);
        expect(range.getAttribute('start')).toBe(expand.getAttribute('start'));
        expect(range.getAttribute('end')).toBe(expand.getAttribute('end'));
    });

    it('accepts absolute links, several home sets and other namespace prefixes', async () => {
        server.set(`PROPFIND ${SERVER_URL}`, () => new Response(`<multistatus xmlns="DAV:"><response><href>/dav/</href>
            <propstat><prop><current-user-principal><href>
                ${ORIGIN}/dav/principals/user/
            </href></current-user-principal></prop><status>HTTP/1.1 200 OK</status></propstat>
        </response></multistatus>`, { status: 207 }));
        server.set(`PROPFIND ${ORIGIN}/dav/principals/user/`, multistatus(resource('.',
            `<x:calendar-home-set xmlns:x="urn:ietf:params:xml:ns:caldav">
                <d:href>${ORIGIN}/dav/calendars/user/</d:href><d:href>../../shared/</d:href>
            </x:calendar-home-set>`)));
        server.set(`PROPFIND ${ORIGIN}/dav/shared/`, multistatus(calendar('team/')));
        server.set(`REPORT ${ORIGIN}/dav/shared/team/`, calendarData(meeting('Team', 2)));

        const { state } = await connect();

        expect(state().events.map((event: { url: string; }) => event.url)).toEqual(
            [ 'https://meet.example.com/Standup', 'https://meet.example.com/Team' ]);
    });

    it('uses only calendars which can contain events', async () => {
        server.set(`PROPFIND ${ORIGIN}/dav/calendars/user/`, multistatus([
            calendar('tasks/', '<cal:comp name="VTODO"/>'),
            calendar('both/', '<cal:comp name="VTODO"/><cal:comp name="VEVENT"/>'),
            resource('inbox/', '<d:resourcetype><d:collection/><cal:schedule-inbox/></d:resourcetype>'),
            `<d:response><d:href>unknown/</d:href>
                <d:propstat><d:prop><d:resourcetype><cal:calendar/></d:resourcetype></d:prop>
                    <d:status>HTTP/1.1 200 OK</d:status></d:propstat>
                <d:propstat><d:prop><cal:supported-calendar-component-set/></d:prop>
                    <d:status>HTTP/1.1 404 Not Found</d:status></d:propstat>
            </d:response>`
        ].join('')));
        await connect();

        expect(requests().filter(request => request.startsWith('REPORT'))).toEqual([
            `REPORT ${ORIGIN}/dav/calendars/user/both/`,
            `REPORT ${ORIGIN}/dav/calendars/user/unknown/`
        ]);
    });

    it.each([
        'cloud.example.com/dav/',
        'http://cloud.example.com/dav/',
        'javascript:alert(1)',
        `https://jörg:${PASSWORD}@cloud.example.com/dav/`,
        ''
    ])('does not send a request to the address "%s"', async serverUrl => {
        const { dispatch, state } = setUp();

        await expect(dispatch(signIn(CALENDAR_TYPE.CALDAV, { ...CREDENTIALS, serverUrl })))
            .rejects.toEqual({ error: ERRORS.CALDAV_INVALID_ADDRESS });
        expect(fetchMock).not.toHaveBeenCalled();
        expect(state().calDav).toBeUndefined();
    });

    it('allows http for a server on the same computer', async () => {
        const { dispatch } = setUp();

        await expect(dispatch(signIn(CALENDAR_TYPE.CALDAV, { ...CREDENTIALS, serverUrl: 'http://localhost:5232' })))
            .rejects.toEqual({ error: ERRORS.CALDAV_NO_CALENDAR, status: 404 });
        expect(requests()).toEqual([ 'PROPFIND http://localhost:5232/' ]);
    });

    const failures: Array<[string, Handler, object]> = [
        [ 'a wrong password', status(401), { error: ERRORS.AUTH_FAILED, status: 401 } ],
        [ 'a network or CORS failure', () => Promise.reject(new TypeError('Failed to fetch')),
            { error: ERRORS.CALDAV_UNREACHABLE } ],
        [ 'a redirect', () => ({ ok: false, status: 0, text: async () => '', type: 'opaqueredirect' }),
            { error: ERRORS.CALDAV_REDIRECT } ],
        [ 'a server error', status(503), { error: ERRORS.CALDAV_REQUEST_FAILED, status: 503 } ],
        [ 'a web page', () => new Response('<!doctype html><p>Hi', { status: 200 }),
            { error: ERRORS.CALDAV_NO_CALENDAR, status: 200 } ],
        [ 'invalid XML', () => new Response('<d:multistatus xmlns:d="DAV:"><d:response>', { status: 207 }),
            { error: ERRORS.CALDAV_NO_CALENDAR, status: 207 } ],
        [ 'no calendars', multistatus(''), { error: ERRORS.CALDAV_NO_CALENDAR } ]
    ];

    it.each(failures)('reports %s', async (_name, handler, error) => {
        const { dispatch, state } = setUp();

        server.set(`PROPFIND ${SERVER_URL}`, handler);
        await expect(dispatch(signIn(CALENDAR_TYPE.CALDAV, CREDENTIALS))).rejects.toEqual(error);

        expect(fetchMock).toHaveBeenCalledTimes(_name === 'no calendars' ? 2 : 1);
        expect(state().integrationReady).toBe(false);
        expect(state().calDav).toBeUndefined();
        expect(await dispatch(calDavCalendarApi._isSignedIn())).toBe(false);
    });

    it('reports a timeout, also while reading the response', async () => {
        vi.useFakeTimers();
        const { dispatch } = setUp();

        server.set(`PROPFIND ${SERVER_URL}`, ({ signal }) => ({
            text: () => new Promise((_resolve, reject) => {
                signal!.addEventListener('abort', () => reject(new Error('aborted')));
            })
        }));

        const result = expect(dispatch(signIn(CALENDAR_TYPE.CALDAV, CREDENTIALS)))
            .rejects.toEqual({ error: ERRORS.CALDAV_UNREACHABLE });

        await vi.advanceTimersByTimeAsync(15000);
        await result;
    });

    it.each([
        [ 'principal', SERVER_URL,
            '<d:current-user-principal><d:href>https://evil.example/</d:href></d:current-user-principal>' ],
        [ 'home set', `${ORIGIN}/dav/principals/user/`,
            '<cal:calendar-home-set><d:href>//evil.example/home/</d:href></cal:calendar-home-set>' ],
        [ 'calendar', `${ORIGIN}/dav/calendars/user/`, undefined ]
    ])('does not send the password to a %s on another origin', async (_name, url, props) => {
        const { dispatch } = setUp();

        server.set(`PROPFIND ${url}`, multistatus(
            props ? resource('/', props) : calendar(`${ORIGIN}:8443/dav/calendars/user/work/`)));
        await expect(dispatch(signIn(CALENDAR_TYPE.CALDAV, CREDENTIALS)))
            .rejects.toEqual({ error: ERRORS.CALDAV_OTHER_ORIGIN });

        expect(fetchMock.mock.calls.every(([ requestUrl ]) => new URL(requestUrl).origin === ORIGIN)).toBe(true);
    });

    it('does not connect if disconnected in the meantime', async () => {
        const { dispatch, state } = setUp();
        const pending = Promise.withResolvers<Response>();

        server.set(`PROPFIND ${ORIGIN}/dav/calendars/user/`, () => pending.promise);
        const result = dispatch(signIn(CALENDAR_TYPE.CALDAV, CREDENTIALS));

        await flushPromises();
        expect(fetchMock).toHaveBeenCalledTimes(3);
        dispatch(clearCalendarIntegration());
        pending.resolve(multistatus(calendar('work/'))());

        await expect(result).rejects.toEqual({ error: ERRORS.CALDAV_CANCELLED });
        expect(state().integrationType).toBeUndefined();
        expect(state().calDav).toBeUndefined();
        expect(await dispatch(calDavCalendarApi._isSignedIn())).toBe(false);
    });

    it('does not replace a calendar connected in the meantime', async () => {
        const { dispatch, state } = setUp();
        const pending = Promise.withResolvers<Response>();

        server.set(`PROPFIND ${ORIGIN}/dav/calendars/user/`, () => pending.promise);
        const result = dispatch(signIn(CALENDAR_TYPE.CALDAV, CREDENTIALS));

        await flushPromises();
        dispatch(setIntegrationReady(CALENDAR_TYPE.GOOGLE));
        pending.resolve(multistatus(calendar('work/'))());

        await expect(result).rejects.toEqual({ error: ERRORS.CALDAV_CANCELLED });
        expect(state().integrationType).toBe(CALENDAR_TYPE.GOOGLE);
        expect(await dispatch(calDavCalendarApi._isSignedIn())).toBe(false);
    });
});

describe('CalDAV password', () => {
    // The ways in which the password could be written down.
    const secrets = [ PASSWORD, AUTHORIZATION, AUTHORIZATION.slice(6), encodeURIComponent(PASSWORD) ];
    const expectNoSecret = (value: unknown) => {
        const text = JSON.stringify(value, (_key, item) => item instanceof Error ? `${item} ${item.stack}` : item);

        secrets.forEach(secret => expect(text).not.toContain(secret));
    };

    it('never reaches redux, the local storage or the logs', async () => {
        const { actions, dispatch, getState, state } = await connect();

        PersistenceRegistry.persistState(getState());
        expect(JSON.parse(jitsiLocalStorage.getItem('features/calendar-sync') ?? '')).toEqual({
            calDav: { serverUrl: SERVER_URL, username: 'jörg' },
            integrationType: CALENDAR_TYPE.CALDAV
        });

        // Browsers put the URL into the error, here with a password.
        server.set(`REPORT ${ORIGIN}/dav/calendars/user/work/`, () => Promise.reject(new TypeError(PASSWORD)));
        dispatch(refreshCalendar());
        await flushPromises();
        expect(state().error).toEqual({ error: ERRORS.CALDAV_UNREACHABLE });

        await dispatch(signIn(CALENDAR_TYPE.CALDAV, {
            ...CREDENTIALS,
            serverUrl: `https://jörg:${PASSWORD}@cloud.example.com/`
        })).catch(expectNoSecret);

        expect(actions.length).toBeGreaterThan(0);
        expect(logger.error).toHaveBeenCalled();
        expectNoSecret(actions);
        expectNoSecret(getState());
        expectNoSecret(Object.values(logger).flatMap(log => vi.mocked(log as any).mock.calls));
        expectNoSecret(Object.keys(localStorage).map(key => localStorage.getItem(key)));
        expectNoSecret(jitsiLocalStorage.serialize());
    });

    it('does not store the account if embedded', async () => {
        vi.mocked(isEmbedded).mockReturnValue(true);
        const { state } = await connect();

        expect(state().integrationReady).toBe(true);
        expect(state().profileEmail).toBe('jörg');
        expect(state().calDav).toBeUndefined();
    });

    it('is asked for again after a reload', async () => {
        const { getState } = await connect();

        PersistenceRegistry.persistState(getState());

        // The state of a module does not survive a page load.
        vi.resetModules();
        const { calDavCalendarApi: reloaded } = await import('./calDavCalendar');

        expect(await reloaded._isSignedIn()()).toBe(false);
        setUp().dispatch(clearCalendarIntegration());

        const store = setUp(PersistenceRegistry.getPersistedState());

        fetchMock.mockClear();
        await store.dispatch(bootstrapCalendarIntegration());
        store.dispatch(refreshCalendar());
        await flushPromises();

        expect(fetchMock).not.toHaveBeenCalled();
        expect(store.state()).toMatchObject({
            calDav: { serverUrl: SERVER_URL, username: 'jörg' },
            error: { error: ERRORS.AUTH_FAILED },
            integrationReady: false,
            integrationType: CALENDAR_TYPE.CALDAV
        });
    });

    it('is forgotten after disconnecting', async () => {
        const { dispatch, state } = await connect();

        dispatch(clearCalendarIntegration());

        expect(await dispatch(calDavCalendarApi._isSignedIn())).toBe(false);
        expect(await dispatch(calDavCalendarApi.getCurrentEmail())).toBe('');
        expect(state().calDav).toBeUndefined();
        expect(state().events).toEqual([]);
        await expect(dispatch(calDavCalendarApi.getCalendarEntries(-1, 10)))
            .rejects.toEqual({ error: ERRORS.AUTH_FAILED });
    });
});

describe('CalDAV events', () => {
    const REPORT = `REPORT ${ORIGIN}/dav/calendars/user/work/`;
    const refresh = async ({ dispatch }: { dispatch: IStore['dispatch']; }) => {
        dispatch(refreshCalendar());
        await flushPromises();
    };

    it('hides events without a meeting link, as they can not be edited', async () => {
        server.set(REPORT, calendarData(meeting('Standup'), [ 'SUMMARY:Lunch', ...meeting('x').slice(2) ]));
        const { dispatch, state } = await connect();

        expect(state().events).toHaveLength(1);
        await expect(dispatch(calDavCalendarApi.updateCalendarEvent())).rejects.toBeDefined();
    });

    it('skips repeating events which are not expanded', async () => {
        server.set(REPORT, calendarData(meeting('Standup'), [ ...meeting('Daily'), 'RRULE:FREQ=DAILY' ]));
        const { state } = await connect();

        expect(state().events).toHaveLength(1);
        expect(logger.warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), 1);
    });

    it.each([
        [ 'repeating', [ ...meeting('Daily'), 'RRULE:FREQ=DAILY' ] ],
        [ 'unreadable', [ ...meeting('Daily').slice(0, 2), 'DTSTART;TZID=Custom:20260310T090000' ] ]
    ])('reports a skipped %s event next to one without a meeting link', async (_name, event) => {
        server.set(REPORT, calendarData(event, [ 'SUMMARY:Lunch', ...meeting('x').slice(2) ]));
        const store = await connect();

        expect(store.state().events).toEqual([]);
        expect(store.state().error).toEqual({ error: ERRORS.CALDAV_UNREADABLE });

        server.set(REPORT, calendarData(meeting('Standup')));
        await refresh(store);
        expect(store.state().error).toBeUndefined();
    });

    it('reads an event once if the response is nested', async () => {
        const { dispatch } = await connect();
        const data = `<cal:calendar-data>${[ 'BEGIN:VEVENT', ...meeting('Standup'), 'END:VEVENT' ].join('\n')}
            </cal:calendar-data>`;
        const nested = resource('b', resource('c', data));

        server.set(REPORT, multistatus(resource('a', data + nested)));
        expect((await dispatch(calDavCalendarApi.getCalendarEntries(-1, 10))).events).toHaveLength(1);
    });

    it('does not select CalDAV again if its password is refused after connecting another calendar', async () => {
        const { dispatch, state } = await connect();

        server.set(REPORT, status(401));
        const result = dispatch(calDavCalendarApi.getCalendarEntries(-1, 10));

        // A Google sign in which was started earlier.
        dispatch(setIntegrationReady(CALENDAR_TYPE.GOOGLE));
        await expect(result).rejects.toEqual({ error: ERRORS.AUTH_FAILED });
        expect(state()).toMatchObject({ integrationReady: true, integrationType: CALENDAR_TYPE.GOOGLE });
    });

    describe('with two calendars', () => {
        beforeEach(() => server.set(`PROPFIND ${ORIGIN}/dav/calendars/user/`,
            multistatus(calendar('work/') + calendar('broken/'))));

        it('shows the events of the other calendars if one fails', async () => {
            server.set(`REPORT ${ORIGIN}/dav/calendars/user/broken/`, status(400));
            const { state } = await connect();

            expect(state().events).toHaveLength(1);
            expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
                expect.any(String), [ { error: ERRORS.CALDAV_REQUEST_FAILED, status: 400 } ]);
        });

        it('does not look empty if one fails and the others have no meetings', async () => {
            server.set(`REPORT ${ORIGIN}/dav/calendars/user/broken/`, multistatus(''));
            const store = await connect();

            server.set(REPORT, status(503));
            await refresh(store);

            expect(store.state().events).toEqual([]);
            expect(store.state().error).toEqual({ error: ERRORS.CALDAV_REQUEST_FAILED, status: 503 });
        });

        it('fails if all calendars fail', async () => {
            server.set(REPORT, status(500));
            server.set(`REPORT ${ORIGIN}/dav/calendars/user/broken/`, status(500));
            const { state } = await connect();

            expect(state().error).toEqual({ error: ERRORS.CALDAV_REQUEST_FAILED, status: 500 });
            expect(state().integrationReady).toBe(true);
        });

        it('asks for the password again if it is refused', async () => {
            const store = await connect();

            server.set(`REPORT ${ORIGIN}/dav/calendars/user/broken/`, status(401));
            await refresh(store);

            expect(store.state()).toMatchObject({
                calDav: { serverUrl: SERVER_URL, username: 'jörg' },
                error: { error: ERRORS.AUTH_FAILED },
                integrationReady: false,
                integrationType: CALENDAR_TYPE.CALDAV,
                isLoadingEvents: false
            });
            expect(await store.dispatch(calDavCalendarApi._isSignedIn())).toBe(false);
        });
    });

    it.each([
        [ 'events', calendarData(meeting('Old')) ],
        [ 'a refused password', status(401) ]
    ])('ignores %s of the previous connection', async (_name, response) => {
        const { dispatch, state } = await connect();
        const pending = Promise.withResolvers<Response>();

        server.set(REPORT, () => pending.promise);
        dispatch(refreshCalendar());
        await flushPromises();
        dispatch(clearCalendarIntegration());

        server.set(REPORT, calendarData(meeting('New')));
        await dispatch(signIn(CALENDAR_TYPE.CALDAV, CREDENTIALS));
        await flushPromises();
        pending.resolve(response());
        await flushPromises();

        expect(state()).toMatchObject({
            events: [ { title: 'New' } ],
            integrationReady: true
        });
        expect(state().error).toBeUndefined();
        expect(await dispatch(calDavCalendarApi._isSignedIn())).toBe(true);
    });
});
