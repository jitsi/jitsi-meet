import { IStore } from '../../app/types';
import { setAudioMuted, setVideoMuted } from '../media/actions';
import { MEDIA_TYPE, MediaType, VIDEO_MUTISM_AUTHORITY } from '../media/constants';
import { createDesiredLocalTracks } from '../tracks/actions.native';

export * from './actions.any';

/**
 * Starts audio and/or video for the visitor.
 *
 * @param {Array<MediaType>} mediaTypes - The media types that need to be started.
 * @returns {Function}
 */
export function setupVisitorStartupMedia(mediaTypes: Array<MediaType>) {
    return (dispatch: IStore['dispatch']) => {
        if (!mediaTypes || !Array.isArray(mediaTypes)) {
            return;
        }

        mediaTypes.forEach(mediaType => {
            switch (mediaType) {
            case MEDIA_TYPE.AUDIO:
                dispatch(setAudioMuted(false, true));
                break;
            case MEDIA_TYPE.VIDEO:
                dispatch(setVideoMuted(false, VIDEO_MUTISM_AUTHORITY.USER, true));
            }
        });
    };
}

/**
 * Creates the local tracks again for a silent reconnect to the same room. The local tracks are destroyed when the
 * conference is cleared, so create them again from the mute state in base/media, like a move to a breakout room does.
 * The mute state is not set here: base/media already has it, and setting it would turn a camera muted by the
 * BACKGROUND authority into a USER mute that stays on when the app comes back to the foreground.
 *
 * @param {boolean} _audioMuted - Unused on native, base/media has the mute state.
 * @param {boolean} _videoMuted - Unused on native, base/media has the mute state.
 * @returns {Function}
 */
export function createLocalTracksForReconnect(_audioMuted?: boolean, _videoMuted?: boolean) {
    return (dispatch: IStore['dispatch']) => {
        dispatch(createDesiredLocalTracks());
    };
}
