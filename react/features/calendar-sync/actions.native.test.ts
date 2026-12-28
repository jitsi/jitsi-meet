import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { IStore } from '../app/types';

import { updateCalendarEvent } from './actions.native';

const mocks = vi.hoisted(() => ({
    findEventById: vi.fn(),
    getDefaultURL: vi.fn(() => 'https://meet.example'),
    getShareInfoText: vi.fn(),
    loggerError: vi.fn(),
    openDialog: vi.fn(() => ({ type: 'OPEN_DIALOG' })),
    refreshCalendar: vi.fn(() => ({ type: 'REFRESH_CALENDAR' })),
    saveEvent: vi.fn(),
    alertDialog: vi.fn()
}));

vi.mock('@jitsi/js-utils/random', () => ({ generateRoomWithoutSeparator: () => 'TestRoom' }));
vi.mock('../app/functions', () => ({ getDefaultURL: mocks.getDefaultURL }));
vi.mock('../base/dialog/actions', () => ({ openDialog: mocks.openDialog }));
vi.mock('../base/dialog/components/native/AlertDialog', () => ({ default: mocks.alertDialog }));
vi.mock('../invite/functions', () => ({ getShareInfoText: mocks.getShareInfoText }));
vi.mock('react-native', () => ({
    NativeModules: { AppInfo: {} },
    Platform: { select: (platforms: { android?: object; ios?: object; }) => platforms.android }
}));
vi.mock('react-native-calendar-events', () => ({
    default: {
        findEventById: mocks.findEventById,
        saveEvent: mocks.saveEvent
    }
}));
vi.mock('./actions', () => ({ refreshCalendar: mocks.refreshCalendar }));
vi.mock('./components/UpdateCalendarEventDialog.native', () => ({ default: () => null }));
vi.mock('./logger', () => ({ default: { error: mocks.loggerError } }));

describe('updateCalendarEvent on native', () => {
    const dispatch = vi.fn((action: unknown) => action);
    const getState = vi.fn(() => ({} as ReturnType<IStore['getState']>));

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getShareInfoText.mockResolvedValue('Join the meeting: https://meet.example/TestRoom');
    });

    it.each([
        [ 'https://meet.example', 'https://meet.example/TestRoom' ],
        [ 'https://meet.example/', 'https://meet.example/TestRoom' ],
        [ 'https://meet.example/tenant/', 'https://meet.example/tenant/TestRoom' ]
    ])('adds a link to a room on the default server %s', async (defaultURL, expected) => {
        mocks.getDefaultURL.mockReturnValueOnce(defaultURL);
        mocks.findEventById.mockResolvedValue({
            id: 'event-1',
            title: 'Test event'
        });
        mocks.saveEvent.mockResolvedValue('event-1');

        await updateCalendarEvent('event-1')(
            dispatch as unknown as IStore['dispatch'],
            getState as unknown as IStore['getState']);

        expect(mocks.getShareInfoText).toHaveBeenCalledWith(expect.anything(), expected, true);
        expect(mocks.openDialog).not.toHaveBeenCalled();
    });

    it('shows a missing-event dialog and refreshes when the event no longer exists', async () => {
        mocks.findEventById.mockResolvedValue(null);

        await updateCalendarEvent('event-1')(
            dispatch as unknown as IStore['dispatch'],
            getState as unknown as IStore['getState']);

        expect(mocks.saveEvent).not.toHaveBeenCalled();
        expect(mocks.openDialog).toHaveBeenCalledWith('AlertDialog', mocks.alertDialog, {
            contentKey: 'calendarSync.error.eventNotFound'
        });
        expect(mocks.refreshCalendar).toHaveBeenCalledWith(false, false);
    });

    it('shows the generic error dialog and refreshes when saving the event fails', async () => {
        const error = new Error('Calendar event could not be updated');

        mocks.findEventById.mockResolvedValue({
            description: 'Existing event description',
            id: 'event-1',
            title: 'Test event'
        });
        mocks.saveEvent.mockRejectedValue(error);

        await updateCalendarEvent('event-1')(
            dispatch as unknown as IStore['dispatch'],
            getState as unknown as IStore['getState']);

        expect(mocks.loggerError).toHaveBeenCalledWith(
            'Failed to add a meeting URL to a calendar event', error);
        expect(mocks.openDialog).toHaveBeenCalledWith('AlertDialog', mocks.alertDialog, {
            contentKey: 'calendarSync.error.addMeetingURLFailed'
        });
        expect(mocks.refreshCalendar).toHaveBeenCalledWith(false, false);
    });
});
