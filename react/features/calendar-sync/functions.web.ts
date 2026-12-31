import { IStore } from '../app/types';
import { IStateful } from '../base/app/types';
import { toState } from '../base/redux/functions';

import {
    setCalendarError,
    setLoadingCalendarEvents
} from './actions.web';
export * from './functions.any';
import {
    CALENDAR_TYPE,
    ERRORS,
    FETCH_END_DAYS,
    FETCH_START_DAYS
} from './constants';
import { _updateCalendarEntries } from './functions.web';
import logger from './logger';
import { calDavCalendarApi } from './web/calDavCalendar';
import { googleCalendarApi } from './web/googleCalendar';
import { microsoftCalendarApi } from './web/microsoftCalendar';

const pendingRefreshes = new WeakMap<IStore, symbol>();

/**
 * Determines whether the calendar feature is enabled by the web.
 *
 * @param {Function|Object} stateful - The redux store or {@code getState}
 * function.
 * @returns {boolean} If the app has enabled the calendar feature, {@code true};
 * otherwise, {@code false}.
 */
export function isCalendarEnabled(stateful: IStateful) {
    const {
        calDav,
        enableCalendarIntegration,
        googleApiApplicationClientID,
        microsoftApiApplicationClientID
    } = toState(stateful)['features/base/config'] || {};

    return Boolean(enableCalendarIntegration
        && (googleApiApplicationClientID || microsoftApiApplicationClientID || calDav?.enabled));
}

/**
 * Reads the user's calendar and updates the stored entries if need be.
 *
 * @param {Object} store - The redux store.
 * @param {boolean} _maybePromptForPermission - Flag to tell the app if it should
 * prompt for a calendar permission if it wasn't granted yet.
 * @param {boolean|undefined} _forcePermission - Whether to force to re-ask for
 * the permission or not.
 * @private
 * @returns {Promise<void>}
 */
export async function _fetchCalendarEntries(
        store: IStore,
        _maybePromptForPermission: boolean,
        _forcePermission?: boolean) {
    const { dispatch, getState } = store;

    const { integrationType = '' } = getState()['features/calendar-sync'];
    const integration = _getCalendarIntegration(integrationType);

    if (!integration) {
        logger.debug('No calendar type available');

        return;
    }

    // Disconnect clears the loading flag. A new refresh can set it again,
    // even if the user reconnects to the same provider.
    const refresh = Symbol();
    const isPending = () => pendingRefreshes.get(store) === refresh
        && Boolean(getState()['features/calendar-sync'].isLoadingEvents);
    const isCurrent = () => isPending() && getState()['features/calendar-sync'].integrationType === integrationType;

    pendingRefreshes.set(store, refresh);
    dispatch(setLoadingCalendarEvents(true));

    try {
        await dispatch(integration.load());

        if (!isCurrent()) {
            return;
        }

        const signedIn = await dispatch(integration._isSignedIn(isCurrent));

        if (!isCurrent()) {
            return;
        }

        if (!signedIn) {
            const error = { error: ERRORS.AUTH_FAILED };

            logger.error('Error fetching calendar.', error);

            // Keep the selected integration so the user only has to sign in again.
            dispatch(setCalendarError(error));

            return;
        }

        const result = await dispatch(integration.getCalendarEntries(FETCH_START_DAYS, FETCH_END_DAYS));

        if (isCurrent()) {
            // CalDAV also returns an error if some events are missing. It is displayed only if the list is empty.
            _updateCalendarEntries.call(store, result?.events ?? result);
            dispatch(setCalendarError(result?.error));
        }
    } catch (error: any) {
        if (isCurrent()) {
            logger.error('Error fetching calendar.', error);
            dispatch(setCalendarError(error));
        }
    } finally {
        if (isPending()) {
            pendingRefreshes.delete(store);
            dispatch(setLoadingCalendarEvents(false));
        }
    }
}

/**
 * Returns the calendar API implementation by specified type.
 *
 * @param {string} calendarType - The calendar type API as defined in
 * the constant {@link CALENDAR_TYPE}.
 * @private
 * @returns {Object|undefined}
 */
export function _getCalendarIntegration(calendarType: string) {
    switch (calendarType) {
    case CALENDAR_TYPE.CALDAV:
        return calDavCalendarApi;
    case CALENDAR_TYPE.GOOGLE:
        return googleCalendarApi;
    case CALENDAR_TYPE.MICROSOFT:
        return microsoftCalendarApi;
    }
}
