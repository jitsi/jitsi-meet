// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';

import { updateCalendarEvent } from './actions.web';

const { updateEvent } = vi.hoisted(() => ({ updateEvent: vi.fn() }));

vi.mock('@jitsi/js-utils/random', () => ({ generateRoomWithoutSeparator: () => 'NewRoom' }));
vi.mock('../analytics/AnalyticsEvents', () => ({ createCalendarConnectedEvent: vi.fn() }));
vi.mock('../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../google-api/actions', () => ({ loadGoogleAPI: vi.fn() }));
vi.mock('./functions.web', () => ({
    _getCalendarIntegration: () => ({ updateCalendarEvent: updateEvent }),
    isCalendarEnabled: () => true
}));

describe('updateCalendarEvent', () => {
    const dispatch = vi.fn((action: any) => action);

    const update = (href: string) => updateCalendarEvent('event', 'calendar')(
        dispatch as unknown as IStore['dispatch'],
        (() => ({
            'features/base/connection': { locationURL: new URL(href) },
            'features/calendar-sync': {
                events: [ { calendarId: 'calendar', id: 'event' } ],
                integrationType: 'google'
            }
        })) as unknown as IStore['getState']);

    beforeEach(() => {
        dispatch.mockClear();
        updateEvent.mockReset().mockResolvedValue(undefined);
    });

    it.each([
        [ 'https://meet.example.com/', 'https://meet.example.com/NewRoom' ],
        [ 'https://meet.example.com/?lang=de', 'https://meet.example.com/NewRoom' ],
        [ 'https://meet.example.com/?jwt=a.b.c', 'https://meet.example.com/NewRoom' ],
        [ 'https://meet.example.com/#jwt=a.b.c&config.a=1', 'https://meet.example.com/NewRoom' ],
        [ 'https://meet.example.com/tenant?lang=de', 'https://meet.example.com/tenant/NewRoom' ]
    ])('creates the meeting link from %s without its params', async (href, expected) => {
        await update(href);

        expect(updateEvent).toHaveBeenCalledWith('event', 'calendar', expected);
        expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
            events: [ expect.objectContaining({ url: expected }) ]
        }));
    });
});
