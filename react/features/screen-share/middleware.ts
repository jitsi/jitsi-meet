import { IStore } from '../app/types';
import { APP_WILL_MOUNT } from '../base/app/actionTypes';
import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import { CONNECTION_DISCONNECTED } from '../base/connection/actionTypes';
import { MEDIA_TYPE } from '../base/media/constants';
import { getLocalParticipant } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { setNoiseSuppressionEnabledState } from '../noise-suppression/actions';

import {
    SET_NS_ENABLED_BEFORE_SHARE,
    SET_SCREENSHARE_CAPTURE_FRAME_RATE,
    SET_SCREEN_AUDIO_SHARE_STATE
} from './actionTypes';
import {
    setNsEnabledBeforeShare,
    setScreenAudioShareState,
    setScreenshareAudioTrack
} from './actions.web';
import logger from './logger';

let pageHideHandler: (() => void) | undefined;

/**
 * Implements the middleware of the feature screen-share.
 *
 * @param {Store} store - The redux store.
 * @returns {Function}
 */
MiddlewareRegistry.register(store => next => action => {
    const result = next(action);
    const { getState } = store;
    const state = getState();

    switch (action.type) {
    case APP_WILL_MOUNT: {
        const { nsEnabledBeforeShare } = state['features/screen-share'];

        if (nsEnabledBeforeShare) {
            store.dispatch(setNoiseSuppressionEnabledState(true));
            store.dispatch(setNsEnabledBeforeShare(false));
        }
        break;
    }

    case CONFERENCE_JOINED: {
        _setScreenshareCaptureFps(store);
        break;
    }

    case CONNECTION_DISCONNECTED: {
        _cleanupScreenAudioOnLeave(store);
        break;
    }

    case SET_NS_ENABLED_BEFORE_SHARE: {
        if (action.nsEnabledBeforeShare && !pageHideHandler) {
            pageHideHandler = () => _restoreNoiseSuppressionOnPageHide(store);
            window.addEventListener('pagehide', pageHideHandler);
        } else if (!action.nsEnabledBeforeShare && pageHideHandler) {
            window.removeEventListener('pagehide', pageHideHandler);
            pageHideHandler = undefined;
        }
        break;
    }

    case SET_SCREENSHARE_CAPTURE_FRAME_RATE: {
        const { captureFrameRate } = action;

        _setScreenshareCaptureFps(store, captureFrameRate);
        break;
    }

    case SET_SCREEN_AUDIO_SHARE_STATE: {
        const { isSharingAudio } = action;
        const localParticipantId = getLocalParticipant(state)?.id;

        if (isSharingAudio) {
            logger.debug(`User with id: ${localParticipantId} playing audio sharing.`);
            APP.API.notifyAudioOrVideoSharingToggled(MEDIA_TYPE.AUDIO, 'playing', localParticipantId);
        } else {
            logger.debug(`User with id: ${localParticipantId} stop audio sharing.`);
            APP.API.notifyAudioOrVideoSharingToggled(MEDIA_TYPE.AUDIO, 'stop', localParticipantId);
        }
        break;
    }
    }

    return result;
});

/**
 * Cleans up desktop audio sharing state and restores persisted noise suppression preference
 * when the connection is disconnected mid-share.
 *
 * @param {Store} store - The redux store.
 * @private
 * @returns {void}
 */
function _cleanupScreenAudioOnLeave({ dispatch, getState }: IStore) {
    const { desktopAudioTrack, isSharingAudio, nsEnabledBeforeShare } = getState()['features/screen-share'];

    if (desktopAudioTrack) {
        dispatch(setScreenshareAudioTrack(null));
    }

    if (isSharingAudio) {
        dispatch(setScreenAudioShareState(false));
    }

    if (nsEnabledBeforeShare) {
        dispatch(setNoiseSuppressionEnabledState(true));
        dispatch(setNsEnabledBeforeShare(false));
    }

    if (desktopAudioTrack) {
        desktopAudioTrack.dispose?.().catch(() => { /* may already be disposed */ });
    }
}

/**
 * Restores persisted noise suppression preference synchronously before page unload flushes storage.
 *
 * @param {Store} store - The redux store.
 * @private
 * @returns {void}
 */
function _restoreNoiseSuppressionOnPageHide({ dispatch, getState }: IStore) {
    const { nsEnabledBeforeShare } = getState()['features/screen-share'];

    if (nsEnabledBeforeShare) {
        dispatch(setNoiseSuppressionEnabledState(true));
        dispatch(setNsEnabledBeforeShare(false));
    }
}

/**
 * Sets the capture frame rate for screenshare.
 *
 * @param {Store} store - The redux store.
 * @param {number} frameRate - Frame rate to be configured.
 * @private
 * @returns {void}
 */
function _setScreenshareCaptureFps(store: IStore, frameRate?: number) {
    const state = store.getState();
    const { conference } = state['features/base/conference'];
    const { captureFrameRate } = state['features/screen-share'];
    const screenShareFps = frameRate ?? captureFrameRate;

    if (!conference) {
        return;
    }

    if (screenShareFps) {
        logger.debug(`Setting screenshare capture frame rate as ${screenShareFps}`);
        conference.setDesktopSharingFrameRate(screenShareFps);
    }

}
