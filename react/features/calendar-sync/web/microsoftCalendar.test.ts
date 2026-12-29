// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';
import { getShareInfoText } from '../../invite/functions';
import { setCalendarAPIAuthState } from '../actions.web';

import { MicrosoftPopupBlockedError, microsoftCalendarApi } from './microsoftCalendar';

vi.mock('../../invite/functions', () => ({ getShareInfoText: vi.fn() }));
vi.mock('../actions.web', () => ({ setCalendarAPIAuthState: vi.fn() }));

const CALENDARS_PATH = '/v1.0/me/calendars';
const GRAPH_ORIGIN = 'https://graph.microsoft.com';

const calendarEvent = (id: string) => ({
    body: { content: `${id} description` },
    end: { dateTime: '2026-12-02T10:30:00' },
    id,
    location: { displayName: '' },
    start: { dateTime: '2026-12-02T10:00:00' },
    subject: id
});

const jsonResponse = (body: object, status = 200) => new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
    status
});

describe('Microsoft calendar paging', () => {
    const responses = new Map<string, Response>();
    const fetchMock = vi.fn(async (input: string, _options?: RequestInit) => {
        const url = new URL(input);
        const skipToken = url.searchParams.get('$skiptoken');
        const page = skipToken ? `${url.pathname}?${skipToken}` : url.pathname;
        const response = responses.get(page);

        if (!response) {
            throw new Error(`Unexpected Graph request for ${page}`);
        }

        return response;
    });

    const getCalendarEntries = () => microsoftCalendarApi.getCalendarEntries(-1, 1)(vi.fn(), () => ({
        'features/calendar-sync': { msAuthState: { accessToken: 'test-token' } }
    } as IReduxState));

    beforeEach(() => {
        responses.clear();
        fetchMock.mockClear();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => vi.unstubAllGlobals());

    it('loads each calendar and all its event pages with the Outlook timezone header', async () => {
        const calendarNext = `${GRAPH_ORIGIN}${CALENDARS_PATH}?$skiptoken=calendar%2Bpage%2F2%3D`;
        const eventsAPath = `${CALENDARS_PATH}/a/events`;
        const eventNext = `${GRAPH_ORIGIN}${eventsAPath}?$skiptoken=event%2Bpage%2F2%3D`;

        responses.set(CALENDARS_PATH, jsonResponse({ '@odata.nextLink': calendarNext, value: [ { id: 'a' } ] }));
        responses.set(`${CALENDARS_PATH}?calendar+page/2=`, jsonResponse({ value: [ { id: 'b' } ] }));
        responses.set(eventsAPath, jsonResponse({ '@odata.nextLink': eventNext, value: [ calendarEvent('a1') ] }));
        responses.set(`${eventsAPath}?event+page/2=`, jsonResponse({ value: [ calendarEvent('a2') ] }));
        responses.set(`${CALENDARS_PATH}/b/events`, jsonResponse({ value: [ calendarEvent('b1') ] }));

        const entries = await getCalendarEntries();

        expect(entries).toMatchObject([
            { calendarId: 'a', id: 'a1', startDate: '2026-12-02T10:00:00' },
            { calendarId: 'a', id: 'a2', startDate: '2026-12-02T10:00:00' },
            { calendarId: 'b', id: 'b1', startDate: '2026-12-02T10:00:00' }
        ]);

        const firstEventPage = fetchMock.mock.calls.find(([ url ]) => new URL(url).pathname === eventsAPath);
        const continuation = fetchMock.mock.calls.find(([ url ]) => url === eventNext);
        const timezone = new Headers(firstEventPage?.[1]?.headers).get('Prefer');

        expect(fetchMock.mock.calls.some(([ url ]) => url === calendarNext)).toBe(true);
        expect(new URL(firstEventPage![0]).searchParams.get('$select')).toBe('id,subject,start,end,location,body');
        expect(timezone).toMatch(/^outlook\.timezone=".+"$/);
        expect(new Headers(continuation?.[1]?.headers).get('Prefer')).toBe(timezone);
    });

    it('fetches only the two initial requests for a calendar with no events', async () => {
        responses.set(CALENDARS_PATH, jsonResponse({ value: [ { id: 'a' } ] }));
        responses.set(`${CALENDARS_PATH}/a/events`, jsonResponse({ value: [] }));

        await expect(getCalendarEntries()).resolves.toEqual([]);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('propagates a failed continuation request without returning a partial calendar', async () => {
        const eventPath = `${CALENDARS_PATH}/a/events`;
        const nextLink = `${GRAPH_ORIGIN}${eventPath}?$skiptoken=expired`;

        responses.set(CALENDARS_PATH, jsonResponse({ value: [ { id: 'a' } ] }));
        responses.set(eventPath, jsonResponse({ '@odata.nextLink': nextLink, value: [ calendarEvent('a1') ] }));
        responses.set(`${eventPath}?expired`, jsonResponse({
            error: { code: 'BadRequest', message: 'Calendar page expired' }
        }, 400));

        await expect(getCalendarEntries()).rejects.toThrow('Calendar page expired');
    });
});

describe('Microsoft calendar sign in', () => {
    afterEach(() => vi.restoreAllMocks());

    it('rejects without changing auth state when the popup is blocked', async () => {
        vi.spyOn(window, 'open').mockReturnValue(null);
        const dispatch = vi.fn();
        const getState = () => ({
            'features/base/config': { microsoftApiApplicationClientID: 'test-client-id' }
        } as IReduxState);

        await expect(microsoftCalendarApi.signIn()(dispatch, getState))
            .rejects.toBeInstanceOf(MicrosoftPopupBlockedError);

        expect(setCalendarAPIAuthState).not.toHaveBeenCalled();
    });
});

describe('Microsoft calendar token renewal', () => {
    afterEach(() => vi.restoreAllMocks());

    it('reports signed out and drops the expired token when the renewal page cannot be read', async () => {
        const getState = () => ({
            'features/base/config': { microsoftApiApplicationClientID: 'test-client-id' },
            'features/calendar-sync': { msAuthState: { accessToken: 'expired-token', tokenExpires: '1' } }
        } as unknown as IReduxState);
        const dispatch = vi.fn((action: any) => typeof action === 'function' ? action(dispatch, getState) : action);

        // A page that failed to load, or that refuses to be framed, is cross-origin for us.
        vi.spyOn(document.body, 'appendChild').mockImplementation(node => {
            const iframe = node as HTMLIFrameElement;

            Object.defineProperty(iframe, 'contentWindow', {
                value: {
                    get location() {
                        throw new DOMException('Blocked a frame from accessing a cross-origin frame.', 'SecurityError');
                    }
                }
            });
            queueMicrotask(() => {
                try {
                    iframe.onload?.(new Event('load'));
                } catch {
                    // The browser only logs an error thrown by an event handler.
                }
            });

            return node;
        });

        await expect(microsoftCalendarApi._isSignedIn()(dispatch, getState)).resolves.toBe(false);
        expect(setCalendarAPIAuthState).toHaveBeenCalledExactlyOnceWith(undefined);
    }, 1000);
});

describe('Microsoft calendar event update', () => {
    const INVITE = 'Join the meeting:<br>https://meet.example/room';
    let requests: { body?: string; method?: string; path: string; }[];

    /**
     * Adds the invite to an event whose description Graph returns as the given body, and returns the PATCH request.
     *
     * @param {string} content - The event's body.content.
     * @param {string} bodyPreview - The event's plain-text preview.
     * @returns {Promise<Object>}
     */
    async function updateEvent(content: string, bodyPreview: string) {
        vi.mocked(getShareInfoText).mockResolvedValue('Join the meeting:\nhttps://meet.example/room');
        vi.stubGlobal('fetch', vi.fn(async (input: string, options?: RequestInit) => {
            requests.push({ body: options?.body as string, method: options?.method, path: new URL(input).pathname });

            return jsonResponse({ body: { content, contentType: 'html' }, bodyPreview });
        }));

        await microsoftCalendarApi.updateCalendarEvent('event', 'calendar', 'https://meet.example/room')(vi.fn(), () => ({
            'features/calendar-sync': { msAuthState: { accessToken: 'test-token' } }
        } as IReduxState));

        const patch = requests.find(request => request.method === 'PATCH');

        expect(patch?.path).toBe('/v1.0/me/calendar/events/event');

        return JSON.parse(patch?.body ?? '{}');
    }

    beforeEach(() => {
        requests = [];
    });

    afterEach(() => vi.unstubAllGlobals());

    it('keeps the whole formatted description and adds the invite before </body>', async () => {
        const description = '<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"></head>'
            + '<body><p>Agenda: <b>budget</b></p><ol><li>Budget</li><li><a href="https://example.com/doc">Doc</a>'
            + '</li></ol></body></html>';

        // bodyPreview is a short plain-text preview of the description, not the description itself.
        const patch = await updateEvent(description, 'Agenda: budget Budg');

        expect(patch).toEqual({
            body: {
                content: '<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"></head>'
                    + '<body><p>Agenda: <b>budget</b></p><ol><li>Budget</li><li><a href="https://example.com/doc">Doc'
                    + `</a></li></ol><br><br>${INVITE}</body></html>`,
                contentType: 'html'
            },
            location: { displayName: 'https://meet.example/room' }
        });
        expect(requests.map(({ method, path }) => `${method ?? 'GET'} ${path}`)).toEqual([
            'GET /v1.0/me/events/event',
            'PATCH /v1.0/me/calendar/events/event'
        ]);
    });

    it.each([
        {
            name: 'a </body> in a comment and in forwarded email HTML',
            content: '<html><body><p>Intro</p><!-- </body> --><blockquote><html><body><p>Forwarded</p></body></html>'
                + '</blockquote><p>Outro</p></body></html>',
            bodyPreview: 'Intro Forwarded Outro',
            expected: '<html><body><p>Intro</p><!-- </body> --><blockquote><html><body><p>Forwarded</p></body></html>'
                + `</blockquote><p>Outro</p><br><br>${INVITE}</body></html>`
        },
        {
            name: 'text that gets longer when lowercased',
            content: '<html><body><p>\u0130stanbul office</p></body></html>',
            bodyPreview: '\u0130stanbul office',
            expected: `<html><body><p>\u0130stanbul office</p><br><br>${INVITE}</body></html>`
        },
        {
            name: 'an image-only description with an empty preview',
            content: '<html><head></head><body><img src="cid:logo"></body></html>',
            bodyPreview: '',
            expected: `<html><head></head><body><img src="cid:logo"><br><br>${INVITE}</body></html>`
        },
        {
            name: 'mixed-case tags and body attributes',
            content: '<HTML><HEAD></HEAD><BODY dir="ltr" class="Msg"><IMG src="cid:logo"></BODY></HTML>',
            bodyPreview: '',
            expected: `<HTML><HEAD></HEAD><BODY dir="ltr" class="Msg"><IMG src="cid:logo"><br><br>${INVITE}</BODY></HTML>`
        },
        {
            name: 'a fragment without </body>',
            content: '<p>Agenda</p>',
            bodyPreview: 'Agenda',
            expected: `<p>Agenda</p><br><br>${INVITE}`
        },
        {
            name: 'an image-only fragment with an empty preview',
            content: '<img src="cid:logo">',
            bodyPreview: '',
            expected: `<img src="cid:logo"><br><br>${INVITE}`
        },
        {
            name: 'an empty body with head content',
            content: '<html><head><style>p { margin: 0; }</style></head><body></body></html>',
            bodyPreview: '',
            expected: `<html><head><style>p { margin: 0; }</style></head><body>${INVITE}</body></html>`
        },
        {
            name: 'a whitespace-only body with attributes',
            content: '<html><head></head><Body Dir="ltr">\r\n  \r\n</Body></html>',
            bodyPreview: '',
            expected: `<html><head></head><Body Dir="ltr">\r\n  \r\n${INVITE}</Body></html>`
        },
        {
            name: 'an empty description',
            content: '',
            bodyPreview: '',
            expected: INVITE
        }
    ])('adds the invite in the right place for $name', async ({ bodyPreview, content, expected }) => {
        const patch = await updateEvent(content, bodyPreview);

        expect(patch.body).toEqual({ content: expected, contentType: 'html' });
    });
});
