import { IStore } from '../app/types';
import { IStateful } from '../base/app/types';
import {
    addPendingDeviceRequest,
    getAvailableDevices,
    setAudioInputDeviceAndUpdateSettings,
    setAudioOutputDevice,
    setVideoInputDeviceAndUpdateSettings
} from '../base/devices/actions.web';
import {
    areDeviceLabelsInitialized,
    flattenAvailableDevices,
    getAudioOutputDeviceId,
    getDeviceIdByLabel,
    groupDevicesByKind,
    isAudioOutputManagerEnabled
} from '../base/devices/functions.web';
import { IDevicesState } from '../base/devices/types';
import { isIosMobileBrowser, isMobileBrowser } from '../base/environment/utils';
import JitsiMeetJS from '../base/lib-jitsi-meet';
import { toState } from '../base/redux/functions';
import {
    getUserSelectedCameraDeviceId,
    getUserSelectedMicDeviceId,
    getUserSelectedOutputDeviceId
} from '../base/settings/functions.web';
import { getLocalJitsiAudioTrackSettings } from '../base/tracks/functions.any';
import { isNoiseSuppressionEnabled } from '../noise-suppression/functions';
import { isPrejoinPageVisible } from '../prejoin/functions';
import { SS_DEFAULT_FRAME_RATE, SS_SUPPORTED_FRAMERATES } from '../settings/constants';
import { iAmVisitor } from '../visitors/functions';

/**
 * Returns the properties for the audio device selection dialog from Redux state.
 *
 * @param {IStateful} stateful -The (whole) redux state, or redux's
 * {@code getState} function to be used to retrieve the state.
 * @param {boolean} isDisplayedOnWelcomePage - Indicates whether the device selection dialog is displayed on the
 * welcome page or not.
 * @returns {Object} - The properties for the audio device selection dialog.
 */
export function getAudioDeviceSelectionDialogProps(stateful: IStateful, isDisplayedOnWelcomePage: boolean) {
    // On mobile Safari because of https://bugs.webkit.org/show_bug.cgi?id=179363#c30, the old track is stopped
    // by the browser when a new track is created for preview. That's why we are disabling all previews.
    const disablePreviews = isIosMobileBrowser();

    const state = toState(stateful);
    const settings = state['features/base/settings'];
    const { permissions } = state['features/base/devices'];
    const speakerChangeSupported = JitsiMeetJS.mediaDevices.isDeviceChangeAvailable('output');
    const userSelectedMic = getUserSelectedMicDeviceId(state);
    const noiseSuppressionEnabled = isNoiseSuppressionEnabled(state);
    const audioSettings = state['features/settings'].audioSettings ?? getLocalJitsiAudioTrackSettings(state);
    let selectedAudioInputId = settings.micDeviceId;
    let selectedAudioOutputId = getAudioOutputDeviceId();

    // on welcome page we also show only what we have saved as user selected devices
    if (isDisplayedOnWelcomePage) {
        selectedAudioInputId = userSelectedMic;
        selectedAudioOutputId = getUserSelectedOutputDeviceId(state);
    }

    // we fill the device selection dialog with the devices that are currently
    // used or if none are currently used with what we have in settings(user selected)
    return {
        audioSettings,
        disableAudioInputChange: isAudioInputChangeDisabled(isDisplayedOnWelcomePage),
        disableDeviceChange: !JitsiMeetJS.mediaDevices.isDeviceChangeAvailable(),
        hasAudioPermission: permissions.audio,
        hideAudioInputPreview: isAudioInputPreviewHidden(isDisplayedOnWelcomePage),
        hideAudioOutputPreview: !speakerChangeSupported || disablePreviews,
        hideAudioOutputSelect: !speakerChangeSupported,
        isDisplayedOnWelcomePage,
        noiseSuppressionEnabled,
        selectedAudioInputId,
        selectedAudioOutputId
    };
}

/**
 * Returns the devices that the audio test starts with: the preferred ones when they are listed, e.g. the ones the user
 * chose, or else the OS default microphone, and the speakers of the same device, e.g. of a headset, or else the OS
 * default speakers.
 *
 * @param {Object} availableDevices - The available devices, split by kind.
 * @param {Object} [preferred] - The preferred devices.
 * @param {string} [preferred.micId] - The preferred microphone.
 * @param {string} [preferred.speakerId] - The preferred speakers.
 * @returns {Object}
 */
export function getAudioTestDevices({ audioInput = [], audioOutput = [] }: IDevicesState['availableDevices'],
        preferred: { micId?: string; speakerId?: string; } = {}) {
    const find = (devices: MediaDeviceInfo[], id?: string) =>
        id ? devices.find(({ deviceId }) => deviceId === id) : undefined;

    // Chromium lists the OS default a second time with the 'default' id, the other browsers list it first.
    const getOsDefault = (devices: MediaDeviceInfo[]) => find(devices, 'default') ?? devices[0];
    const mic = find(audioInput, preferred.micId) ?? getOsDefault(audioInput);
    const sameDevice = audioOutput.filter(({ deviceId, groupId }) =>
        mic?.groupId && groupId === mic.groupId && deviceId !== 'communications');
    const speaker = find(audioOutput, preferred.speakerId) ?? getOsDefault(sameDevice) ?? getOsDefault(audioOutput);

    return {
        micId: mic?.deviceId,
        speakerId: speaker?.deviceId
    };
}

/**
 * Returns the properties for the device selection dialog from Redux state.
 *
 * @param {IStateful} stateful -The (whole) redux state, or redux's
 * {@code getState} function to be used to retrieve the state.
 * @param {boolean} isDisplayedOnWelcomePage - Indicates whether the device selection dialog is displayed on the
 * welcome page or not.
 * @returns {Object} - The properties for the device selection dialog.
 */
export function getVideoDeviceSelectionDialogProps(stateful: IStateful, isDisplayedOnWelcomePage: boolean) {
    // On mobile Safari because of https://bugs.webkit.org/show_bug.cgi?id=179363#c30, the old track is stopped
    // by the browser when a new track is created for preview. That's why we are disabling all previews.
    const disablePreviews = isMobileBrowser();

    const state = toState(stateful);
    const settings = state['features/base/settings'];
    const { permissions } = state['features/base/devices'];
    const inputDeviceChangeSupported = JitsiMeetJS.mediaDevices.isDeviceChangeAvailable('input');
    const userSelectedCamera = getUserSelectedCameraDeviceId(state);
    const { localFlipX } = state['features/base/settings'];
    const { disableLocalVideoFlip } = state['features/base/config'];
    const hideAdditionalSettings = isPrejoinPageVisible(state) || isDisplayedOnWelcomePage;
    const framerate = state['features/screen-share'].captureFrameRate ?? SS_DEFAULT_FRAME_RATE;

    let disableVideoInputSelect = !inputDeviceChangeSupported;
    let selectedVideoInputId = settings.cameraDeviceId || userSelectedCamera;

    // audio input change will be a problem only when we are in a
    // conference and this is not supported, when we open device selection on
    // welcome page changing input devices will not be a problem
    // on welcome page we also show only what we have saved as user selected devices
    if (isDisplayedOnWelcomePage) {
        disableVideoInputSelect = false;
        selectedVideoInputId = userSelectedCamera;
    }

    // we fill the device selection dialog with the devices that are currently
    // used or if none are currently used with what we have in settings(user selected)
    return {
        currentFramerate: framerate,
        desktopShareFramerates: SS_SUPPORTED_FRAMERATES,
        disableDesktopShareSettings: isMobileBrowser(),
        disableDeviceChange: !JitsiMeetJS.mediaDevices.isDeviceChangeAvailable(),
        disableVideoInputSelect,
        disableLocalVideoFlip,
        hasVideoPermission: permissions.video,
        hideAdditionalSettings,
        hideVideoInputPreview: !inputDeviceChangeSupported || disablePreviews,
        localFlipX: Boolean(localFlipX),
        selectedVideoInputId
    };
}

/**
 * Whether the microphone can't be changed in the audio settings.
 *
 * @param {boolean} isDisplayedOnWelcomePage - Whether the settings are open on the welcome page.
 * @returns {boolean}
 */
function isAudioInputChangeDisabled(isDisplayedOnWelcomePage: boolean) {
    // On the welcome page no microphone is in use, so changing it is not a problem. When the previews are disabled,
    // which is the case for Safari on iOS, we don't need multiple audio input support in order to change the mic.
    return !isDisplayedOnWelcomePage && !JitsiMeetJS.mediaDevices.isMultipleAudioInputSupported()
        && !(isIosMobileBrowser() && JitsiMeetJS.mediaDevices.isDeviceChangeAvailable('input'));
}

/**
 * Whether the audio settings show no microphone level.
 *
 * @param {boolean} isDisplayedOnWelcomePage - Whether the settings are open on the welcome page.
 * @returns {boolean}
 */
function isAudioInputPreviewHidden(isDisplayedOnWelcomePage: boolean) {
    return isAudioInputChangeDisabled(isDisplayedOnWelcomePage) || !JitsiMeetJS.isCollectingLocalStats()
        || isIosMobileBrowser();
}

/**
 * Whether the audio test can run: it records from a microphone track of its own, with a level meter.
 *
 * @param {IStateful} stateful - The (whole) redux state, or redux's {@code getState} function.
 * @param {boolean} [isDisplayedOnWelcomePage] - Whether the settings are open on the welcome page.
 * @returns {boolean}
 */
export function isAudioTestSupported(stateful: IStateful, isDisplayedOnWelcomePage = false) {
    const state = toState(stateful);

    return Boolean(state['features/base/devices'].permissions.audio)
        && !isAudioInputPreviewHidden(isDisplayedOnWelcomePage) && !iAmVisitor(state)
        && typeof MediaRecorder !== 'undefined';
}

/**
 * Processes device requests from external applications.
 *
 * @param {Dispatch} dispatch - The redux {@code dispatch} function.
 * @param {Function} getState - The redux function that gets/retrieves the redux
 * state.
 * @param {Object} request - The request to be processed.
 * @param {Function} responseCallback - The callback that will send the
 * response.
 * @returns {boolean} - True if the request has been processed and false otherwise.
 */
export function processExternalDeviceRequest( // eslint-disable-line max-params
        dispatch: IStore['dispatch'],
        getState: IStore['getState'],
        request: any,
        responseCallback: Function) {
    if (request.type !== 'devices') {
        return false;
    }
    const state = getState();
    let result = true;

    switch (request.name) {
    case 'isDeviceListAvailable':
        // TODO(saghul): remove this, eventually.
        responseCallback(true);
        break;
    case 'isDeviceChangeAvailable':
        responseCallback(
            JitsiMeetJS.mediaDevices.isDeviceChangeAvailable(
                request.deviceType));
        break;
    case 'isMultipleAudioInputSupported':
        responseCallback(JitsiMeetJS.isMultipleAudioInputSupported());
        break;
    case 'getCurrentDevices': // @ts-ignore
        dispatch(getAvailableDevices()).then((devices: MediaDeviceInfo[]) => {
            const currentState = getState();

            if (areDeviceLabelsInitialized(currentState)) {
                const settings = currentState['features/base/settings'];
                const deviceDescriptions: any = {
                    audioInput: undefined,
                    audioOutput: undefined,
                    videoInput: undefined
                };

                const audioOutputDeviceId = getAudioOutputDeviceId();
                const audioInputDeviceId = settings.micDeviceId ?? getUserSelectedMicDeviceId(currentState);
                const videoInputDeviceId = settings.cameraDeviceId ?? getUserSelectedCameraDeviceId(currentState);

                devices.forEach(device => {
                    const { deviceId, kind } = device;

                    switch (kind) {
                    case 'audioinput':
                        if (deviceId === audioInputDeviceId) {
                            deviceDescriptions.audioInput = device;
                        }
                        break;
                    case 'audiooutput':
                        if (deviceId === audioOutputDeviceId) {
                            deviceDescriptions.audioOutput = device;
                        }
                        break;
                    case 'videoinput':
                        if (deviceId === videoInputDeviceId) {
                            deviceDescriptions.videoInput = device;
                        }
                        break;
                    }
                });

                responseCallback(deviceDescriptions);
            } else {
                // The labels are not available if the A/V permissions are
                // not yet granted.
                dispatch(addPendingDeviceRequest({
                    type: 'devices',
                    name: 'getCurrentDevices',
                    responseCallback
                }));
            }
        });

        break;
    case 'getAvailableDevices': // @ts-ignore
        dispatch(getAvailableDevices()).then((devices: MediaDeviceInfo[]) => {
            if (areDeviceLabelsInitialized(getState())) {
                responseCallback(groupDevicesByKind(devices));
            } else {
                // The labels are not available if the A/V permissions are
                // not yet granted.
                dispatch(addPendingDeviceRequest({
                    type: 'devices',
                    name: 'getAvailableDevices',
                    responseCallback
                }));
            }
        });

        break;
    case 'setDevice': {
        const { device } = request;
        const sameKind = flattenAvailableDevices(state['features/base/devices'].availableDevices)
            .filter(({ kind }) => kind === device.kind.toLowerCase());

        if (!areDeviceLabelsInitialized(state) || (sameKind.length > 0 && sameKind.every(({ label }) => !label))) {
            dispatch(addPendingDeviceRequest({
                type: 'devices',
                name: 'setDevice',
                device,
                responseCallback
            }));

            return true;
        }

        const { label, id } = device;
        const deviceId = label
            ? getDeviceIdByLabel(state, device.label, device.kind)
            : id;

        if (deviceId) {
            switch (device.kind) {
            case 'audioinput':
                dispatch(setAudioInputDeviceAndUpdateSettings(deviceId));
                break;
            case 'audiooutput':
                if (isAudioOutputManagerEnabled()) {
                    // Answer with whether the switch happened, not only that it was requested.
                    dispatch(setAudioOutputDevice(deviceId)).then((changed: boolean) => responseCallback(changed));

                    return true;
                }
                dispatch(setAudioOutputDevice(deviceId));
                break;
            case 'videoinput':
                dispatch(setVideoInputDeviceAndUpdateSettings(deviceId));
                break;
            default:
                result = false;
            }
        } else {
            result = false;
        }

        responseCallback(result);
        break;
    }
    default:
        return false;
    }

    return true;
}

/**
 * Whether to offer the audio test in the pre-join preview: unless it is turned off, when the user hasn't gone through
 * it, or skipped it, in this browser.
 *
 * @param {IStateful} stateful - The (whole) redux state, or redux's {@code getState} function.
 * @returns {boolean}
 */
export function shouldShowAudioTestOnPrejoin(stateful: IStateful) {
    const state = toState(stateful);

    return state['features/base/config'].prejoinConfig?.showAudioTest !== false
        && !state['features/base/settings'].audioTestDone
        && !isMobileBrowser()
        && isAudioTestSupported(state);
}
