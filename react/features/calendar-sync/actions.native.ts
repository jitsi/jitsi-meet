import { generateRoomWithoutSeparator } from '@jitsi/js-utils/random';

import { getDefaultURL } from '../app/functions';
import { IStore } from '../app/types';
import { openDialog } from '../base/dialog/actions';
import AlertDialog from '../base/dialog/components/native/AlertDialog';

import { refreshCalendar } from './actions';
import UpdateCalendarEventDialog from './components/UpdateCalendarEventDialog.native';
import { CalendarEventNotFoundError, addLinkToCalendarEntry } from './functions.native';
import logger from './logger';

export * from './actions.any';

/**
 * Asks confirmation from the user to add a Jitsi link to the calendar event.
 *
 * @param {string} eventId - The event id.
 * @returns {{
 *     type: OPEN_DIALOG,
 *     component: React.Component,
 *     componentProps: (Object | undefined)
 * }}
 */
export function openUpdateCalendarEventDialog(eventId: string) {
    return openDialog('UpdateCalendarEventDialog', UpdateCalendarEventDialog, { eventId });
}

/**
 * Updates calendar event by generating new invite URL and editing the event
 * adding some descriptive text and location.
 *
 * @param {string} eventId - The event id.
 * @returns {Function}
 */
export function updateCalendarEvent(eventId: string) {
    return (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        const defaultUrl = getDefaultURL(getState).replace(/\/$/, '');
        const roomName = generateRoomWithoutSeparator();

        return addLinkToCalendarEntry(getState(), eventId, `${defaultUrl}/${roomName}`)
            .catch(error => {
                logger.error('Failed to add a meeting URL to a calendar event', error);
                dispatch(openDialog('AlertDialog', AlertDialog, {
                    contentKey: error instanceof CalendarEventNotFoundError
                        ? 'calendarSync.error.eventNotFound'
                        : 'calendarSync.error.addMeetingURLFailed'
                }));
            })
            .finally(() => {
                dispatch(refreshCalendar(false, false));
            });
    };
}
