import { isEqual } from 'lodash-es';

import { createDeviceChangedEvent } from '../analytics/AnalyticsEvents';
import { sendAnalytics } from '../analytics/functions';
import { IStore } from '../app/types';
import {
    setAudioInputDevice,
    setAudioOutputDevice,
    setVideoInputDevice
} from '../base/devices/actions';
import { getDeviceLabelById } from '../base/devices/functions';
import { updateSettings } from '../base/settings/actions';
import { toggleUpdateAudioSettings } from '../base/tracks/actions.web';
import { getAudioSettingsOverrides, getLocalJitsiAudioTrack } from '../base/tracks/functions.any';
import { toggleNoiseSuppression } from '../noise-suppression/actions';
import { setScreenshareFramerate } from '../screen-share/actions.web';
import { setAudioSettings } from '../settings/actions.web';
import { disposePreviewAudioTrack } from '../settings/functions.web';

import { getAudioDeviceSelectionDialogProps, getVideoDeviceSelectionDialogProps } from './functions';
import logger from './logger';

/**
 * Submits the settings related to audio device selection.
 *
 * @param {Object} newState - The new settings.
 * @param {boolean} isDisplayedOnWelcomePage - Indicates whether the device selection dialog is displayed on the
 * welcome page or not.
 * @returns {Function}
 */
export function submitAudioDeviceSelectionTab(newState: any, isDisplayedOnWelcomePage: boolean) {
    return async (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        const currentState = getAudioDeviceSelectionDialogProps(getState(), isDisplayedOnWelcomePage);
        const isSelectedAudioInputIdChanged = newState.selectedAudioInputId
            && newState.selectedAudioInputId !== currentState.selectedAudioInputId;
        const isAudioSettingsChanged = !isEqual(newState.audioSettings, currentState.audioSettings);
        const isNoiseSuppressionChanged = newState.noiseSuppressionEnabled !== currentState.noiseSuppressionEnabled;

        // What the user changed is kept for the next meetings, unless it's what the config asks for, so that the config
        // still applies otherwise.
        if (isAudioSettingsChanged) {
            dispatch(updateSettings({
                userSelectedAudioSettings:
                    getAudioSettingsOverrides(getState(), currentState.audioSettings, newState.audioSettings)
            }));
        }

        if (isSelectedAudioInputIdChanged) {
            dispatch(updateSettings({
                userSelectedMicDeviceId: newState.selectedAudioInputId,
                userSelectedMicDeviceLabel:
                    getDeviceLabelById(getState(), newState.selectedAudioInputId, 'audioInput')
            }));

            await disposePreviewAudioTrack(getState());

            dispatch(setAudioSettings(newState.audioSettings));
            dispatch(setAudioInputDevice(newState.selectedAudioInputId));
        }

        if (newState.selectedAudioOutputId
            && newState.selectedAudioOutputId
            !== currentState.selectedAudioOutputId) {
            sendAnalytics(createDeviceChangedEvent('audio', 'output'));

            dispatch(setAudioOutputDevice(newState.selectedAudioOutputId));
        }

        // The browser's audio processing can't change while the extra noise suppression is on, and that can be turned
        // on only once the processing is off.
        if (isNoiseSuppressionChanged && !newState.noiseSuppressionEnabled) {
            await dispatch(toggleNoiseSuppression());
        }

        if (isAudioSettingsChanged && !isSelectedAudioInputIdChanged) {
            if (getLocalJitsiAudioTrack(getState())) {
                await disposePreviewAudioTrack(getState());
                await dispatch(toggleUpdateAudioSettings(newState.audioSettings));
            } else {
                logger.debug('No local audio track found');
                dispatch(setAudioSettings(newState.audioSettings));
            }
        }

        if (isNoiseSuppressionChanged && newState.noiseSuppressionEnabled) {
            dispatch(toggleNoiseSuppression());
        }
    };
}

/**
 * Saves the devices chosen in the audio test, the same way as the audio settings.
 *
 * @param {string} [micId] - The microphone.
 * @param {string} [speakerId] - The speakers.
 * @param {boolean} isDisplayedOnWelcomePage - Whether the test was opened on the welcome page.
 * @returns {Function}
 */
export function submitAudioTestDevices(micId: string | undefined, speakerId: string | undefined,
        isDisplayedOnWelcomePage: boolean) {
    return (dispatch: IStore['dispatch'], getState: IStore['getState']) => dispatch(submitAudioDeviceSelectionTab({
        ...getAudioDeviceSelectionDialogProps(getState(), isDisplayedOnWelcomePage),
        selectedAudioInputId: micId,
        selectedAudioOutputId: speakerId
    }, isDisplayedOnWelcomePage));
}

/**
 * Submits the settings related to device selection.
 *
 * @param {Object} newState - The new settings.
 * @param {boolean} isDisplayedOnWelcomePage - Indicates whether the device selection dialog is displayed on the
 * welcome page or not.
 * @returns {Function}
 */
export function submitVideoDeviceSelectionTab(newState: any, isDisplayedOnWelcomePage: boolean) {
    return (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        const currentState = getVideoDeviceSelectionDialogProps(getState(), isDisplayedOnWelcomePage);

        if (newState.selectedVideoInputId && (newState.selectedVideoInputId !== currentState.selectedVideoInputId)) {
            dispatch(updateSettings({
                userSelectedCameraDeviceId: newState.selectedVideoInputId,
                userSelectedCameraDeviceLabel:
                    getDeviceLabelById(getState(), newState.selectedVideoInputId, 'videoInput')
            }));
            dispatch(setVideoInputDevice(newState.selectedVideoInputId));
        }
        if (newState.localFlipX !== currentState.localFlipX) {
            dispatch(updateSettings({
                localFlipX: newState.localFlipX
            }));
        }

        if (newState.currentFramerate !== currentState.currentFramerate) {
            const frameRate = parseInt(newState.currentFramerate, 10);

            dispatch(setScreenshareFramerate(frameRate));
        }
    };
}
