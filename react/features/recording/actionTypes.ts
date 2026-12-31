/**
 * The type of Redux action which clears all the data of every sessions.
 *
 * {
 *     type: CLEAR_RECORDING_SESSIONS
 * }
 * @public
 */
export const CLEAR_RECORDING_SESSIONS = 'CLEAR_RECORDING_SESSIONS';

/**
 * The type of Redux action which marks a session ID as consent requested.
 *
 * {
 *     type: MARK_CONSENT_REQUESTED,
 *     sessionId: string
 * }
 */
export const MARK_CONSENT_REQUESTED = 'MARK_CONSENT_REQUESTED';

/**
 * The type of Redux action which stores the recording consent request the user has not answered yet, or clears it.
 *
 * {
 *     type: SET_PENDING_CONSENT,
 *     pendingConsent?: IRecordingConsentDialogProps
 * }
 */
export const SET_PENDING_CONSENT = 'SET_PENDING_CONSENT';

/**
 * The type of Redux action which updates the current known state of a recording
 * session.
 *
 * {
 *     type: RECORDING_SESSION_UPDATED,
 *     sessionData: Object
 * }
 * @public
 */
export const RECORDING_SESSION_UPDATED = 'RECORDING_SESSION_UPDATED';

/**
 * The type of Redux action which sets the pending recording notification UID to
 * use it for when hiding the notification is necessary, or unsets it when
 * undefined (or no param) is passed.
 *
 * {
 *     type: SET_PENDING_RECORDING_NOTIFICATION_UID,
 *     streamType: string,
 *     uid: ?number
 * }
 * @public
 */
export const SET_PENDING_RECORDING_NOTIFICATION_UID
    = 'SET_PENDING_RECORDING_NOTIFICATION_UID';

/**
 * The type of Redux action which sets the selected recording service.
 *
 * {
 *     type: SET_SELECTED_RECORDING_SERVICE
 * }
 * @public
 */
export const SET_SELECTED_RECORDING_SERVICE = 'SET_SELECTED_RECORDING_SERVICE';

/**
 * Sets the stream key last used by the user for later reuse.
 *
 * {
 *     type: SET_STREAM_KEY,
 *     streamKey: string
 * }
 */
export const SET_STREAM_KEY = 'SET_STREAM_KEY';

/**
 * Sets the enable state of the meeting highlight button.
 *
 * {
 *     type: SET_MEETING_HIGHLIGHT_BUTTON_STATE,
 *     disabled: boolean
 * }
 */
export const SET_MEETING_HIGHLIGHT_BUTTON_STATE = 'SET_MEETING_HIGHLIGHT_BUTTON_STATE';

/**
 * Attempts to start the local recording.
 *
 * {
 *     type: START_LOCAL_RECORDING,
 *     onlySelf: boolean
 * }
 */
export const START_LOCAL_RECORDING = 'START_LOCAL_RECORDING';

/**
 * Stops local recording.
 *
 * {
 *     type: STOP_LOCAL_RECORDING
 * }
 */
export const STOP_LOCAL_RECORDING = 'STOP_LOCAL_RECORDING';

/**
 * Indicates that the start recording notification has been shown.
 *
 * {
 *    type: SET_START_RECORDING_NOTIFICATION_SHOWN
 * }
 */
export const SET_START_RECORDING_NOTIFICATION_SHOWN = 'SET_START_RECORDING_NOTIFICATION_SHOWN';

/**
 * Stores the user's intent when starting recording (with or without transcription).
 * Set synchronously before any async operations begin.
 *
 * {
 *     type: SET_START_RECORDING_INTENT,
 *     intent: Object | null
 * }
 */
export const SET_START_RECORDING_INTENT = 'SET_START_RECORDING_INTENT';

/**
 * Stores what the user is stopping (recording and/or transcription). Mirrors
 * SET_START_RECORDING_INTENT. Seeded from the stop dialog on the local side and
 * from metadata true→false transitions on remote observers.
 *
 * {
 *     type: SET_STOP_RECORDING_INTENT,
 *     intent: Object | null
 * }
 */
export const SET_STOP_RECORDING_INTENT = 'SET_STOP_RECORDING_INTENT';

/**
 * Tracks whether a local recording is currently active in Redux state so that
 * selectors (isRecordingRunning, getSessionStatusToShow) can react to it
 * without polling the LocalRecordingManager singleton directly.
 *
 * {
 *     type: SET_LOCAL_RECORDING_RUNNING,
 *     running: boolean
 * }
 */
export const SET_LOCAL_RECORDING_RUNNING = 'SET_LOCAL_RECORDING_RUNNING';
