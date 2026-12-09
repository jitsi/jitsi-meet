import { batch } from 'react-redux';

import { IReduxState, IStore } from '../app/types';
import { isDialogOpen } from '../base/dialog/functions';
import { isAudioMuted, isVideoMutedByUser } from '../base/media/functions';
import { trackAdded } from '../base/tracks/actions.any';
import PermissionBlockedDialog from '../device-permissions/components/web/PermissionBlockedDialog';
import { CaptureKind, PERMISSION_WARNINGS } from '../device-permissions/functions';

import { PREJOIN_INITIALIZED } from './actionTypes';
import { setPrejoinDeviceErrors } from './actions.web';
import { getDeviceStatusText, getDeviceStatusType } from './functions.any';

export * from './functions.any';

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
