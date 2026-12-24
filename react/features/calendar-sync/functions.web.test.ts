import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
    mockGoogleApi,
    mockMicrosoftApi,
    mockSetCalendarError,
    mockSetCalendarEvents,
    mockSetLoadingCalendarEvents
} = vi.hoisted(() => ({
    mockGoogleApi: {
        _isSignedIn: vi.fn(),
        getCalendarEntries: vi.fn(),
        load: vi.fn()
    },
    mockMicrosoftApi: {
        _isSignedIn: vi.fn(),
        getCalendarEntries: vi.fn(),
        load: vi.fn()
    },
    mockSetCalendarError: vi.fn((error?: any) => ({ type: 'SET_CALENDAR_ERROR', error })),
    mockSetCalendarEvents: vi.fn((events: any[]) => ({ type: 'SET_CALENDAR_EVENTS', events })),
    mockSetLoadingCalendarEvents: vi.fn((isLoadingEvents: boolean) => ({
        type: 'SET_LOADING_CALENDAR_EVENTS',
        isLoadingEvents
    }))
}));

vi.mock('./web/googleCalendar', () => ({
    googleCalendarApi: mockGoogleApi
}));

vi.mock('./web/microsoftCalendar', () => ({
    microsoftCalendarApi: mockMicrosoftApi
}));

vi.mock('./actions', () => ({
    setCalendarEvents: mockSetCalendarEvents
}));

vi.mock('./actions.web', () => ({
    setCalendarError: mockSetCalendarError,
    setCalendarEvents: mockSetCalendarEvents,
    setLoadingCalendarEvents: mockSetLoadingCalendarEvents
}));

import { CALENDAR_TYPE, ERRORS, MAX_LIST_LENGTH } from './constants';
import {
    _fetchCalendarEntries,
    _getCalendarIntegration,
    _updateCalendarEntries,
    isCalendarEnabled
} from './functions.web';

describe('calendar-sync functions', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('isCalendarEnabled', () => {
        it('requires enableCalendarIntegration and at least one client ID', () => {
            expect(isCalendarEnabled({ 'features/base/config': {} } as any)).toBe(false);
            expect(isCalendarEnabled({
                'features/base/config': { enableCalendarIntegration: true }
            } as any)).toBe(false);
            expect(isCalendarEnabled({
                'features/base/config': {
                    enableCalendarIntegration: false,
                    googleApiApplicationClientID: 'g-id'
                }
            } as any)).toBe(false);
            expect(isCalendarEnabled({
                'features/base/config': {
                    enableCalendarIntegration: true,
                    googleApiApplicationClientID: 'g-id'
                }
            } as any)).toBe(true);
            expect(isCalendarEnabled(() => ({
                'features/base/config': {
                    enableCalendarIntegration: true,
                    microsoftApiApplicationClientID: 'ms-id'
                }
            }) as any)).toBe(true);
        });
    });

    describe('_getCalendarIntegration', () => {
        it('returns Google or Microsoft API and undefined for unknown types', () => {
            expect(_getCalendarIntegration(CALENDAR_TYPE.GOOGLE)).toBe(mockGoogleApi);
            expect(_getCalendarIntegration(CALENDAR_TYPE.MICROSOFT)).toBe(mockMicrosoftApi);
            expect(_getCalendarIntegration('unknown')).toBeUndefined();
        });
    });

    describe('_updateCalendarEntries', () => {
        const now = Date.now();
        const futureStart = new Date(now + 60 * 60 * 1000).toISOString();
        const futureEnd = new Date(now + 2 * 60 * 60 * 1000).toISOString();
        const pastStart = new Date(now - 2 * 60 * 60 * 1000).toISOString();
        const pastEnd = new Date(now - 60 * 60 * 1000).toISOString();

        const createStore = (knownDomains = [ 'meet.jit.si' ]) => ({
            dispatch: vi.fn(),
            getState: () => ({
                'features/base/known-domains': knownDomains
            })
        });

        it('extracts meeting URLs, excludes /static/ links, past events, and solo all-day events', () => {
            const store = createStore();

            _updateCalendarEntries.call(store, [
                {
                    id: 'valid-desc',
                    title: 'Standup',
                    description: 'Join https://meet.jit.si/daily-standup now',
                    startDate: futureStart,
                    endDate: futureEnd
                },
                {
                    id: 'static-only',
                    title: 'Ignored static',
                    location: 'https://meet.jit.si/static/info.html',
                    startDate: futureStart,
                    endDate: futureEnd
                },
                {
                    id: 'past-event',
                    title: 'Old meeting',
                    url: 'https://meet.jit.si/old',
                    startDate: pastStart,
                    endDate: pastEnd
                },
                {
                    id: 'solo-all-day',
                    title: 'OOO',
                    allDay: true,
                    attendees: [ { email: 'a@b.com' } ],
                    url: 'https://meet.jit.si/ooo',
                    startDate: futureStart,
                    endDate: futureEnd
                },
                {
                    id: 'group-all-day',
                    title: 'Hackathon',
                    allDay: true,
                    attendees: [ { email: 'a@b.com' }, { email: 'c@d.com' } ],
                    url: 'https://meet.jit.si/hackathon',
                    startDate: new Date(now + 30 * 60 * 1000).toISOString(),
                    endDate: new Date(now + 26 * 60 * 60 * 1000).toISOString()
                }
            ]);

            expect(mockSetCalendarEvents).toHaveBeenCalledTimes(1);
            const dispatchedEvents = mockSetCalendarEvents.mock.calls[0][0];

            expect(dispatchedEvents.map((e: any) => e.id)).toEqual([ 'group-all-day', 'valid-desc' ]);
            expect(dispatchedEvents[1].url).toBe('https://meet.jit.si/daily-standup');
        });

        it('deduplicates recurring events keeping earliest occurrence and caps at MAX_LIST_LENGTH', () => {
            const store = createStore();
            const day1Start = new Date(now + 60 * 60 * 1000);
            const day1End = new Date(now + 2 * 60 * 60 * 1000);
            const day2Start = new Date(day1Start.getTime() + 24 * 60 * 60 * 1000);
            const day2End = new Date(day1End.getTime() + 24 * 60 * 60 * 1000);

            const events: any[] = [
                {
                    id: 'rec-later',
                    title: 'Weekly Sync',
                    url: 'https://meet.jit.si/weekly',
                    startDate: day2Start.toISOString(),
                    endDate: day2End.toISOString()
                },
                {
                    id: 'rec-earlier',
                    title: 'Weekly Sync',
                    url: 'https://meet.jit.si/weekly',
                    startDate: day1Start.toISOString(),
                    endDate: day1End.toISOString()
                }
            ];

            for (let i = 0; i < MAX_LIST_LENGTH + 3; i++) {
                events.push({
                    id: `extra-${i}`,
                    title: `Meeting ${i}`,
                    url: `https://meet.jit.si/room-${i}`,
                    startDate: new Date(now + (i + 90) * 60 * 1000).toISOString(),
                    endDate: new Date(now + (i + 150) * 60 * 1000).toISOString()
                });
            }

            _updateCalendarEntries.call(store, events);

            const dispatchedEvents = mockSetCalendarEvents.mock.calls[0][0];

            expect(dispatchedEvents).toHaveLength(MAX_LIST_LENGTH);
            expect(dispatchedEvents.some((e: any) => e.id === 'rec-earlier')).toBe(true);
            expect(dispatchedEvents.some((e: any) => e.id === 'rec-later')).toBe(false);
        });
    });

    describe('_fetchCalendarEntries', () => {
        it('dispatches AUTH_FAILED when user is not signed in and clears loading flag', async () => {
            const state = {
                'features/base/known-domains': [ 'meet.jit.si' ],
                'features/calendar-sync': {
                    integrationType: CALENDAR_TYPE.GOOGLE,
                    isLoadingEvents: false
                }
            };
            const store = {
                dispatch: vi.fn((action: any) => {
                    if (action.type === 'SET_LOADING_CALENDAR_EVENTS') {
                        state['features/calendar-sync'].isLoadingEvents = action.isLoadingEvents;
                    }

                    return action;
                }),
                getState: () => state
            };

            mockGoogleApi.load.mockReturnValue(Promise.resolve());
            mockGoogleApi._isSignedIn.mockReturnValue(Promise.resolve(false));

            await _fetchCalendarEntries(store as any, false);

            expect(mockSetCalendarError).toHaveBeenCalledWith({ error: ERRORS.AUTH_FAILED });
            expect(state['features/calendar-sync'].isLoadingEvents).toBe(false);
        });

        it('fetches and updates calendar entries on success', async () => {
            const futureStart = new Date(Date.now() + 60 * 60 * 1000).toISOString();
            const futureEnd = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
            const state = {
                'features/base/known-domains': [ 'meet.jit.si' ],
                'features/calendar-sync': {
                    integrationType: CALENDAR_TYPE.MICROSOFT,
                    isLoadingEvents: false
                }
            };
            const store = {
                dispatch: vi.fn((action: any) => {
                    if (action.type === 'SET_LOADING_CALENDAR_EVENTS') {
                        state['features/calendar-sync'].isLoadingEvents = action.isLoadingEvents;
                    }

                    return action;
                }),
                getState: () => state
            };

            mockMicrosoftApi.load.mockReturnValue(Promise.resolve());
            mockMicrosoftApi._isSignedIn.mockReturnValue(Promise.resolve(true));
            mockMicrosoftApi.getCalendarEntries.mockReturnValue(Promise.resolve([
                {
                    id: 'ms-1',
                    title: 'MS Call',
                    url: 'https://meet.jit.si/ms-room',
                    startDate: futureStart,
                    endDate: futureEnd
                }
            ]));

            await _fetchCalendarEntries(store as any, false);

            expect(mockSetCalendarEvents).toHaveBeenCalledWith([
                expect.objectContaining({ id: 'ms-1', url: 'https://meet.jit.si/ms-room' })
            ]);
            expect(mockSetCalendarError).toHaveBeenCalledWith();
            expect(state['features/calendar-sync'].isLoadingEvents).toBe(false);
        });
    });
});
