import { IStateful } from '../base/app/types';
import { JitsiTrackErrors, browser } from '../base/lib-jitsi-meet';
import { createLocalTrack } from '../base/lib-jitsi-meet/functions';
import { MEDIA_TYPE } from '../base/media/constants';
import { isLocalParticipantModerator } from '../base/participants/functions';
import { toState } from '../base/redux/functions';
import { getUserSelectedCameraDeviceId } from '../base/settings/functions.web';
import {
    areCtrlAltReactionShortcutsEnabled,
    areKeyboardShortcutsEnabled,
    getKeyboardShortcutsHelpDescriptions
} from '../keyboard-shortcuts/functions';
import { getParticipantsPaneConfig } from '../participants-pane/functions';
import { isPrejoinPageVisible } from '../prejoin/functions';

import { CONFIG_OPTIONS } from './configOptions';
import { ConfigOption, IConfigOptionValues } from './types';

export * from './functions.any';

/**
 * Whether the microphone gets a level meter. Firefox grants access per device, a meter for every microphone would
 * prompt for each.
 *
 * @param {string} deviceId - The device id.
 * @param {string} selectedDeviceId - The id of the device in use.
 * @returns {boolean}
 */
function isPreviewed(deviceId: string, selectedDeviceId: string) {
    return !browser.isFirefox() || deviceId === selectedDeviceId;
}

/**
 * Creates the preview of a camera.
 *
 * @param {string} deviceId - The id of the camera.
 * @param {number} [timeout] - A timeout for the createLocalTrack function call.
 * @returns {Promise<Object>} - Resolves with the track, or with the error to show and whether access was denied.
 */
export function createLocalVideoTrack(deviceId: string, timeout?: number) {
    return createLocalTrack(MEDIA_TYPE.VIDEO, deviceId, timeout)
        .then((jitsiTrack: any) => {
            return {
                deviceId,
                jitsiTrack
            };
        })
        .catch((error: { name?: string; }) => {
            return {
                deviceId,
                error: 'deviceSelection.previewUnavailable',
                jitsiTrack: null,
                permissionDenied: error?.name === JitsiTrackErrors.PERMISSION_DENIED
            };
        });
}

/**
 * Returns a promise which resolves with a list of objects containing
 * all the video jitsiTracks and appropriate errors for the given device ids.
 *
 * @param {string[]} ids - The list of the camera ids for which to create tracks.
 * @param {number} [timeout] - A timeout for the createLocalTrack function call.
 *
 * @returns {Promise<Object[]>}
 */
export function createLocalVideoTracks(ids: string[], timeout?: number) {
    return Promise.all(ids.map(deviceId => createLocalVideoTrack(deviceId, timeout)));
}


/**
 * Returns a promise which resolves with a list of objects containing
 * the audio track and the corresponding audio device information.
 *
 * @param {Object[]} devices - A list of microphone devices.
 * @param {string} selectedDeviceId - The id of the microphone in use.
 * @param {number} [timeout] - A timeout for the createLocalTrack function call.
 * @returns {Promise<{
 *   deviceId: string,
 *   hasError: boolean,
 *   jitsiTrack: Object,
 *   label: string
 * }[]>}
 */
export function createLocalAudioTracks(
        devices: Array<{ deviceId: string; label: string; }>,
        selectedDeviceId: string,
        timeout?: number) {
    return Promise.all(
        devices.map(async ({ deviceId, label }) => {
            let jitsiTrack = null;
            let hasError = false;

            if (isPreviewed(deviceId, selectedDeviceId)) {
                try {
                    jitsiTrack = await createLocalTrack(MEDIA_TYPE.AUDIO, deviceId, timeout);
                } catch (err) {
                    hasError = true;
                }
            }

            return {
                deviceId,
                hasError,
                jitsiTrack,
                label
            };
        }));
}

/**
 * Returns the properties for the "Shortcuts" tab from settings dialog from Redux
 * state.
 *
 * @param {(Function|Object)} stateful -The (whole) redux state, or redux's
 * {@code getState} function to be used to retrieve the state.
 * @param {boolean} isDisplayedOnWelcomePage - Indicates whether the shortcuts dialog is displayed on the
 * welcome page or not.
 * @returns {Object} - The properties for the "Shortcuts" tab from settings
 * dialog.
 */
export function getShortcutsTabProps(stateful: IStateful, isDisplayedOnWelcomePage?: boolean) {
    const state = toState(stateful);

    return {
        ctrlAltReactionShortcutsEnabled: areCtrlAltReactionShortcutsEnabled(state),
        displayShortcuts: !isDisplayedOnWelcomePage && !isPrejoinPageVisible(state),
        keyboardShortcutsEnabled: areKeyboardShortcutsEnabled(state),
        keyboardShortcutsHelpDescriptions: getKeyboardShortcutsHelpDescriptions(state),
        showCtrlAltReactionShortcuts: browser.isFirefox()
    };
}

/**
 * Returns the properties for the "Virtual Background" tab from settings dialog from Redux
 * state.
 *
 * @param {(Function|Object)} stateful -The (whole) redux state, or redux's
 * {@code getState} function to be used to retrieve the state.
 * @param {boolean} isDisplayedOnWelcomePage - Indicates whether the device selection dialog is displayed on the
 * welcome page or not.
 * @returns {Object} - The properties for the "Shortcuts" tab from settings
 * dialog.
 */
export function getVirtualBackgroundTabProps(stateful: IStateful, isDisplayedOnWelcomePage?: boolean) {
    const state = toState(stateful);
    const settings = state['features/base/settings'];
    const userSelectedCamera = getUserSelectedCameraDeviceId(state);
    let selectedVideoInputId = settings.cameraDeviceId;

    if (isDisplayedOnWelcomePage) {
        selectedVideoInputId = userSelectedCamera;
    }

    return {
        localFlipX: Boolean(settings.localFlipX),
        options: state['features/virtual-background'],
        selectedVideoInputId
    };
}

/**
 * Returns the config options the user may decide here: those that apply to the current environment and whose value
 * no config source has set.
 *
 * @param {(Function|Object)} stateful - The (whole) redux state, or redux's
 * {@code getState} function to be used to retrieve the state.
 * @returns {ConfigOption[]} - The config options to display.
 */
export function getAvailableConfigOptions(stateful: IStateful): ConfigOption[] {
    const state = toState(stateful);

    return CONFIG_OPTIONS.filter(option => option.isAvailable(state));
}

/**
 * Returns the properties for the "Experimental" tab from settings dialog from Redux
 * state.
 *
 * @param {(Function|Object)} stateful - The (whole) redux state, or redux's
 * {@code getState} function to be used to retrieve the state.
 * @returns {Object} - The properties for the "Experimental" tab from settings dialog.
 */
export function getExperimentalTabProps(stateful: IStateful) {
    const state = toState(stateful);
    const options = getAvailableConfigOptions(state);
    const values: IConfigOptionValues = {};

    for (const option of options) {
        values[option.id] = option.getValue(state);
    }

    return {
        options,
        values
    };
}

/**
 * Used for web. Indicates if the setting section is enabled.
 *
 * @param {string} settingName - The name of the setting section as defined in
 * interface_config.js and SettingsMenu.js.
 * @returns {boolean} True to indicate that the given setting section
 * is enabled, false otherwise.
 */
export function isSettingEnabled(settingName: string) {
    return interfaceConfig.SETTINGS_SECTIONS.includes(settingName);
}


/**
 * Returns true if moderator tab in settings should be visible/accessible.
 *
 * @param {(Function|Object)} stateful - The (whole) redux state, or redux's
 * {@code getState} function to be used to retrieve the state.
 * @returns {boolean} True to indicate that moderator tab should be visible, false otherwise.
 */
export function shouldShowModeratorSettings(stateful: IStateful) {
    const state = toState(stateful);
    const { hideModeratorSettingsTab } = getParticipantsPaneConfig(state);
    const hasModeratorRights = Boolean(isSettingEnabled('moderator') && isLocalParticipantModerator(state));

    return hasModeratorRights && !hideModeratorSettingsTab;
}

/**
 * Disposes a track.
 *
 * @param {Object} track - The track to dispose.
 * @returns {Promise<void>}
 */
export async function disposeTrack(track: any) {
    if (!track) {
        return;
    }

    await track.dispose();
}

/**
 * Disposes the audio input preview track from Redux state.
 *
 * @param {(Function|Object)} stateful - The (whole) redux state, or redux's
 * {@code getState} function to be used to retrieve the state.
 * @returns {Promise<void>}
 */
export async function disposePreviewAudioTrack(stateful: IStateful) {
    const state = toState(stateful);
    const previewTrack = state['features/settings']?.previewAudioTrack;

    await disposeTrack(previewTrack);
}
