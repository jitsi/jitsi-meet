import { IStore } from '../app/types';
import { APP_WILL_MOUNT } from '../base/app/actionTypes';
import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import { getCurrentConference } from '../base/conference/functions';
import { CONNECTION_DISCONNECTED } from '../base/connection/actionTypes';
import { MEDIA_TYPE, SCREENSHARE_MUTISM_AUTHORITY } from '../base/media/constants';
import { getLocalParticipant } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { setNoiseSuppressionEnabledState } from '../noise-suppression/actions';

import {
    SET_NS_ENABLED_BEFORE_SHARE,
    SET_SCREENSHARE_CAPTURE_FRAME_RATE,
    SET_SCREEN_AUDIO_SHARE_STATE
} from './actionTypes';
import { setNsEnabledBeforeShare, setScreenAudioShareState, setScreenshareAudioTrack } from './actions';
import { isScreenVideoShared } from './functions';
import logger from './logger';

let pageHideHandler: (() => void) | undefined;

/**
 * Implements the middleware of the feature screen-share.
 *
 * @param {Store} store - The redux store.
 * @returns {Function}
 */
MiddlewareRegistry.register(store => next => action => {
    const wasSharingAudio = Boolean(store.getState()['features/screen-share'].isSharingAudio);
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
        if (typeof window !== 'undefined') {
            if (action.nsEnabledBeforeShare && !pageHideHandler) {
                pageHideHandler = () => _restoreNoiseSuppressionOnPageHide(store);
                window.addEventListener('pagehide', pageHideHandler);
            } else if (!action.nsEnabledBeforeShare && pageHideHandler) {
                window.removeEventListener('pagehide', pageHideHandler);
                pageHideHandler = undefined;
            }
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

        // Leaving the conference can end the share while its explicit stop is still running: report it only once.
        if (Boolean(isSharingAudio) === wasSharingAudio) {
            break;
        }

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
 * Ends the screen share when the conference is left, for example when moving to a breakout room. The local tracks are
 * disposed then (see base/tracks), which ends the shared video, but the desktop audio track is kept only here. Left
 * behind, it would be mixed into the next microphone track and sent to the next conference.
 */
StateListenerRegistry.register(
    state => getCurrentConference(state),
    (conference, { dispatch, getState }, prevConference) => {
        const state = getState();
        const { authRequired, error } = state['features/base/conference'];

        // The same condition as the local track cleanup in base/tracks.
        if (!prevConference || conference || authRequired || error) {
            return;
        }

        const { desktopAudioTrack, isSharingAudio, nsEnabledBeforeShare } = state['features/screen-share'];
        const { muted } = state['features/base/media'].screenshare;

        // base/tracks disposes the local tracks asynchronously, so the shared video is still in the state here. An
        // explicit stop that already began sets the USER authority in base/media at once and reports the stop itself.
        // Other authorities, such as low-bandwidth mode, can be set while the share runs.
        // eslint-disable-next-line no-bitwise
        if (isScreenVideoShared(state) && !(muted & SCREENSHARE_MUTISM_AUTHORITY.USER)) {
            APP.API.notifyScreenSharingStatusChanged(false, {});
        }

        if (desktopAudioTrack) {
            // Clear it before the next conference creates a microphone track that would mix it in.
            dispatch(setScreenshareAudioTrack(null));

            // Deferred, so a leave has detached the track and dispose() only stops it. A silent reconnect skips the
            // leave, and then dispose() removes the track from the old conference first.
            Promise.resolve()
                .then(() => desktopAudioTrack.dispose())
                .catch((err: Error) => logger.warn('Failed to dispose of the desktop audio track', err));
        }

        if (isSharingAudio) {
            dispatch(setScreenAudioShareState(false));
        }

        if (nsEnabledBeforeShare) {
            dispatch(setNoiseSuppressionEnabledState(true));
            dispatch(setNsEnabledBeforeShare(false));
        }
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
        desktopAudioTrack.dispose?.().catch((err: Error) => logger.warn('Failed to dispose of the desktop audio track', err));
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
