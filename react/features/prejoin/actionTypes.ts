
/**
 * Action type to signal that joining is in progress.
 */
export const PREJOIN_JOINING_IN_PROGRESS = 'PREJOIN_JOINING_IN_PROGRESS';

/**
 * Action type to signal that prejoin page was initialized.
 */
export const PREJOIN_INITIALIZED = 'PREJOIN_INITIALIZED';

/**
 * Action type to set the status of the device.
 */
export const SET_DEVICE_STATUS = 'SET_DEVICE_STATUS';

/**
 * Action type to set the visibility of the prejoin page when client is forcefully reloaded.
 */
export const SET_SKIP_PREJOIN_RELOAD = 'SET_SKIP_PREJOIN_RELOAD';

/**
 * Action type to set the country to dial out to.
 */
export const SET_DIALOUT_COUNTRY = 'SET_DIALOUT_COUNTRY';

/**
 * Action type to set the dial out number.
 */
export const SET_DIALOUT_NUMBER = 'SET_DIALOUT_NUMBER';

/**
 * Action type to set the dial out status while dialing.
 */
export const SET_DIALOUT_STATUS = 'SET_DIALOUT_STATUS';

/**
 * Action type to set the visibility of the 'JoinByPhone' dialog.
 */
export const SET_JOIN_BY_PHONE_DIALOG_VISIBLITY = 'SET_JOIN_BY_PHONE_DIALOG_VISIBLITY';

/**
 * Action type to mark that the meeting's audio is on the user's phone.
 */
export const SET_PHONE_AUDIO_ACTIVE = 'SET_PHONE_AUDIO_ACTIVE';

/**
 * Action type to set whether phone audio waits to be offered in the meeting, or is offered.
 */
export const SET_PHONE_AUDIO_OFFER = 'SET_PHONE_AUDIO_OFFER';

/**
 * Action type to set the phone audio chosen on the prejoin screen that still needs to be set up once the conference
 * is joined.
 */
export const SET_PHONE_AUDIO_PENDING = 'SET_PHONE_AUDIO_PENDING';

/**
 * Action type to set where the meeting's audio comes from.
 */
export const SET_PREJOIN_AUDIO_CHOICE = 'SET_PREJOIN_AUDIO_CHOICE';

/**
 * Action type to set the errors while creating the prejoin streams.
 */
export const SET_PREJOIN_DEVICE_ERRORS = 'SET_PREJOIN_DEVICE_ERRORS';

/**
 * Action type to set the visibility of the prejoin page.
 */
export const SET_PREJOIN_PAGE_VISIBILITY = 'SET_PREJOIN_PAGE_VISIBILITY';

/**
 * Action type to switch to phone audio in the meeting, after the pre-call test found calls blocked once joined.
 */
export const SWITCH_TO_PHONE_AUDIO = 'SWITCH_TO_PHONE_AUDIO';
