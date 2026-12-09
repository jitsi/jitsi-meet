import { batch } from 'react-redux';

import { IReduxState, IStore } from '../app/types';
import { isDialogOpen } from '../base/dialog/functions';
import { MEET_FEATURES } from '../base/jwt/constants';
import { isJwtFeatureEnabled } from '../base/jwt/functions';
import { isAudioMuted, isVideoMutedByUser } from '../base/media/functions';
import { PRE_CALL_TEST_PROBLEM } from '../base/premeeting/constants';
import { getPreCallTestProblem } from '../base/premeeting/functions';
import { trackAdded } from '../base/tracks/actions.any';
import PermissionBlockedDialog from '../device-permissions/components/web/PermissionBlockedDialog';
import { CaptureKind, PERMISSION_WARNINGS } from '../device-permissions/functions';
import { isDialInEnabled, shouldDisplayDialIn } from '../invite/functions';

import { PREJOIN_INITIALIZED } from './actionTypes';
import { setPrejoinDeviceErrors } from './actions.web';
import {
    getDeviceStatusText,
    getDeviceStatusType,
    isJoinByPhoneButtonVisible,
    isPrejoinAudioChoiceEnabled,
    isPrejoinPageVisible
} from './functions.any';

export * from './functions.any';

/**
 * Returns the description of the pre-call test warning, which points to phone audio when calls are blocked and the
 * prejoin screen offers it. With only TCP working, computer audio still connects, so it doesn't.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {string | undefined}
 */
export function getPreCallTestDescriptionKey(state: IReduxState): string | undefined {
    const problem = getPreCallTestProblem(state);

    if (!problem) {
        return undefined;
    }

    const key = `prejoin.connection.${problem}.description`;

    // Knocking in the lobby, the user has already joined with their audio.
    if (problem !== PRE_CALL_TEST_PROBLEM.BLOCKED || !isPrejoinPageVisible(state) || state['features/lobby'].knocking
            || !isPrejoinPhoneAudioAvailable(state)) {
        return key;
    }

    return `${key}Computer`;
}

/**
 * Adds all the newly created tracks to store on init.
 *
 * @param {Object[]} tracks - The newly created tracks.
 * @param {Object} errors - The errors from creating the tracks.
 * @param {Function} dispatch - The redux dispatch function.
 * @returns {void}
 */
export function initPrejoin(tracks: Object[], errors: Object, dispatch?: IStore['dispatch']) {
    if (!dispatch) {
        return;
    }

    batch(() => {
        dispatch(setPrejoinDeviceErrors(errors));
        dispatch({
            type: PREJOIN_INITIALIZED
        });

        tracks.forEach(track => dispatch(trackAdded(track)));
    });
}

/**
 * Selector for determining if the device status strip is visible or not.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean}
 */
export function isDeviceStatusVisible(state: IReduxState): boolean {
    const { componentProps } = state['features/base/dialog'];
    const explained = isDialogOpen(state, PermissionBlockedDialog)
        ? (componentProps as { kinds: CaptureKind[]; }).kinds : [];

    return !(isAudioMuted(state) && isVideoMutedByUser(state))
        && !state['features/base/config'].startSilent

        // This handles the case where disableInitialGUM=true and we haven't yet tried to create any tracks. In this
        // case we shouldn't display the the device status indicator. But once we create some tracks we can show it
        // because we would know if we created the tracks successfully or not.
        && (!state['features/base/config'].disableInitialGUM || state['features/base/tracks']?.length > 0)

        // Unless disablePermissionPromptDialog is set, only a warning shows, and not one about access while the
        // guidance dialog explains it: 'ok' means only that no request failed, e.g. also for a device the user went
        // without in the permission dialog or that the dialog is asking for.
        && (Boolean(state['features/base/config'].disablePermissionPromptDialog)
            || (getDeviceStatusType(state) === 'warning'
                && !PERMISSION_WARNINGS[getDeviceStatusText(state)]?.every(kind => explained.includes(kind))));
}

/**
 * Whether the prejoin config hides one of the extra join options.
 *
 * @param {IReduxState} state - The state of the app.
 * @param {string} key - The option: 'by-phone' or 'no-audio'.
 * @returns {boolean}
 */
function isExtraJoinButtonHidden(state: IReduxState, key: string): boolean {
    return Boolean(state['features/base/config'].prejoinConfig?.hideExtraJoinButtons?.includes(key));
}

/**
 * Whether phone audio from the prejoin screen offers "Call me": through the guest dial-out service before joining, or
 * by dialing out from the meeting once joined. The latter needs a token that allows it, and dial-in as the fallback,
 * because the meeting only lets moderators call out.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean}
 */
export function isPrejoinCallMeAvailable(state: IReduxState): boolean {
    return !isExtraJoinButtonHidden(state, 'by-phone')
        && (isJoinByPhoneButtonVisible(state)
            || (isJwtFeatureEnabled(state, MEET_FEATURES.OUTBOUND_CALL, false) && isPrejoinDialInAvailable(state)));
}

/**
 * Whether phone audio from the prejoin screen offers dialing in after joining: the deployment is set up for it, and
 * its numbers and the meeting's PIN were fetched.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean}
 */
export function isPrejoinDialInAvailable(state: IReduxState): boolean {
    return !isExtraJoinButtonHidden(state, 'by-phone')
        && isDialInEnabled(state)
        && shouldDisplayDialIn(state['features/invite']);
}

/**
 * Whether the prejoin screen offers phone audio: it's on, and Call me or dial-in is available.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean}
 */
export function isPrejoinPhoneAudioAvailable(state: IReduxState): boolean {
    return isPrejoinAudioChoiceEnabled(state) && (isPrejoinCallMeAvailable(state) || isPrejoinDialInAvailable(state));
}

/**
 * Whether the deployment is set up for the prejoin screen to offer phone audio, whether or not its dial-in numbers
 * turn out to be available. Unlike {@link isPrejoinPhoneAudioAvailable}, it doesn't change once the screen is shown:
 * the room's own dial-in setting only arrives after joining.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean}
 */
export function isPrejoinPhoneAudioConfigured(state: IReduxState): boolean {
    return isPrejoinAudioChoiceEnabled(state) && !isExtraJoinButtonHidden(state, 'by-phone')
        && (isJoinByPhoneButtonVisible(state) || isDialInEnabled(state));
}
