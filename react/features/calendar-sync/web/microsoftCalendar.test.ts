// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';
import { getShareInfoText } from '../../invite/functions';

import { microsoftCalendarApi } from './microsoftCalendar';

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

describe('Microsoft calendar event update', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('adds the invite at the end of the whole event description', async () => {
        const description = '<html><head></head><body><p>Agenda</p><ol><li>Budget</li><li>Hiring</li></ol></body></html>';
        const requests: { body?: string; method?: string; path: string; }[] = [];

        vi.mocked(getShareInfoText).mockResolvedValue('Join the meeting:\nhttps://meet.example/room');
        vi.stubGlobal('fetch', vi.fn(async (input: string, options?: RequestInit) => {
            requests.push({ body: options?.body as string, method: options?.method, path: new URL(input).pathname });

            // bodyPreview is a short plain-text preview of the description, not the description itself.
            return jsonResponse({ body: { content: description, contentType: 'html' }, bodyPreview: 'Agenda Budg' });
        }));

        await microsoftCalendarApi.updateCalendarEvent('event', 'calendar', 'https://meet.example/room')(vi.fn(), () => ({
            'features/calendar-sync': { msAuthState: { accessToken: 'test-token' } }
        } as IReduxState));

        const patch = requests.find(request => request.method === 'PATCH');

        expect(patch?.path).toBe('/v1.0/me/calendar/events/event');
        expect(JSON.parse(patch?.body ?? '{}').body.content).toBe('<html><head></head><body><p>Agenda</p>'
            + '<ol><li>Budget</li><li>Hiring</li></ol><br><br>Join the meeting:<br>https://meet.example/room</body></html>');
    });
});
