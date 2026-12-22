import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../../app/types';
import { updateCalendarEvent } from '../actions.native';

const mocks = vi.hoisted(() => ({
    addLinkToCalendarEntry: vi.fn(),
    loggerError: vi.fn(),
    refreshCalendar: vi.fn(() => ({ type: 'REFRESH_CALENDAR' })),
    showErrorNotification: vi.fn(() => ({ type: 'SHOW_ERROR_NOTIFICATION' }))
}));

vi.mock('@jitsi/js-utils/random', () => ({ generateRoomWithoutSeparator: () => 'TestRoom' }));
vi.mock('../../app/functions', () => ({ getDefaultURL: () => 'https://meet.example' }));
vi.mock('../../base/dialog/actions', () => ({ openDialog: vi.fn() }));
vi.mock('../../notifications/actions', () => ({ showErrorNotification: mocks.showErrorNotification }));
vi.mock('../actions', () => ({ refreshCalendar: mocks.refreshCalendar }));
vi.mock('../components/UpdateCalendarEventDialog.native', () => ({ default: () => null }));
vi.mock('../functions.native', () => ({ addLinkToCalendarEntry: mocks.addLinkToCalendarEntry }));
vi.mock('../logger', () => ({ default: { error: mocks.loggerError } }));

describe('updateCalendarEvent on native', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('notifies the user and refreshes when adding the link fails', async () => {
        const error = new Error('Calendar event could not be updated');
        const dispatch = vi.fn((action: unknown) => action);
        const getState = vi.fn(() => ({} as ReturnType<IStore['getState']>));

        mocks.addLinkToCalendarEntry.mockRejectedValue(error);

        await updateCalendarEvent('event-1')(
            dispatch as unknown as IStore['dispatch'],
            getState as unknown as IStore['getState']);

        expect(mocks.loggerError).toHaveBeenCalledWith(
            'Failed to add a meeting URL to a calendar event', error);
        expect(mocks.showErrorNotification).toHaveBeenCalledWith({
            titleKey: 'calendarSync.error.addMeetingURLFailed'
        });
        expect(mocks.refreshCalendar).toHaveBeenCalledWith(false, false);
        expect(dispatch).toHaveBeenCalledTimes(2);
    });
});
