import { IStore } from '../app/types';
import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import { getCurrentConference } from '../base/conference/functions';
import { MEDIA_TYPE } from '../base/media/constants';
import { isScreenshareMuted } from '../base/media/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';

import { SET_SCREENSHARE_CAPTURE_FRAME_RATE, SET_SCREEN_AUDIO_SHARE_STATE } from './actionTypes';
import { setScreenAudioShareState, setScreenshareAudioTrack } from './actions';
import { isScreenVideoShared } from './functions';
import logger from './logger';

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
    case CONFERENCE_JOINED: {
        _setScreenshareCaptureFps(store);
        break;
    }
    case SET_SCREENSHARE_CAPTURE_FRAME_RATE: {
        const { captureFrameRate } = action;

        _setScreenshareCaptureFps(store, captureFrameRate);
        break;
    }

    case SET_SCREEN_AUDIO_SHARE_STATE: {
        const { isSharingAudio } = action;
        const { participantId } = state['features/large-video'];

        // Leaving the conference can end the share while its explicit stop is still running: report it only once.
        if (Boolean(isSharingAudio) === wasSharingAudio) {
            break;
        }

        if (isSharingAudio) {
            logger.debug(`User with id: ${participantId} playing audio sharing.`);
            APP.API.notifyAudioOrVideoSharingToggled(MEDIA_TYPE.AUDIO, 'playing', participantId);
        } else {
            logger.debug(`User with id: ${participantId} stop audio sharing.`);
            APP.API.notifyAudioOrVideoSharingToggled(MEDIA_TYPE.AUDIO, 'stop', participantId);
        }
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

        const { desktopAudioTrack, isSharingAudio } = state['features/screen-share'];

        // base/tracks disposes the local tracks asynchronously, so the shared video is still in the state here. An
        // explicit stop that already began mutes the screenshare in base/media at once and reports the stop itself.
        if (isScreenVideoShared(state) && !isScreenshareMuted(state)) {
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
    });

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
