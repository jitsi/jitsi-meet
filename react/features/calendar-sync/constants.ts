/**
 * An enumeration of support calendar integration types.
 *
 * @enum {string}
 */
export const CALENDAR_TYPE = {
    CALDAV: 'caldav',
    GOOGLE: 'google',
    MICROSOFT: 'microsoft'
};

/**
 * An enumeration of known errors that can occur while interacting with the
 * calendar integration.
 *
 * @enum {string}
 */
export const ERRORS = {
    AUTH_FAILED: 'sign_in_failed',
    CALDAV_CANCELLED: 'caldav_cancelled',
    CALDAV_INVALID_ADDRESS: 'caldav_invalid_address',
    CALDAV_NO_CALENDAR: 'caldav_no_calendar',
    CALDAV_OTHER_ORIGIN: 'caldav_other_origin',
    CALDAV_REDIRECT: 'caldav_redirect',
    CALDAV_REQUEST_FAILED: 'caldav_request_failed',
    CALDAV_UNREACHABLE: 'caldav_unreachable',
    CALDAV_UNREADABLE: 'caldav_unreadable',
    GOOGLE_APP_MISCONFIGURED: 'idpiframe_initialization_failed'
};

/**
 * The translation keys of the CalDAV errors a user can do something about.
 */
export const CALDAV_ERROR_KEYS: Record<string, string | undefined> = {
    [ERRORS.CALDAV_INVALID_ADDRESS]: 'calendarSync.error.calDavAddress',
    [ERRORS.CALDAV_NO_CALENDAR]: 'calendarSync.error.calDavNoCalendar',
    [ERRORS.CALDAV_OTHER_ORIGIN]: 'calendarSync.error.calDavOtherOrigin',
    [ERRORS.CALDAV_REDIRECT]: 'calendarSync.error.calDavRedirect',
    [ERRORS.CALDAV_UNREACHABLE]: 'calendarSync.error.calDavUnreachable',
    [ERRORS.CALDAV_UNREADABLE]: 'calendarSync.error.calDavUnreadable'
};

/**
 * The number of days to fetch.
 */
export const FETCH_END_DAYS = 10;

/**
 * The number of days to go back when fetching.
 */
export const FETCH_START_DAYS = -1;

/**
 * The max number of events to fetch from the calendar.
 */
export const MAX_LIST_LENGTH = 10;
