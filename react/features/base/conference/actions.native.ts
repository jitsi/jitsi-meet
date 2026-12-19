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
 * conference is cleared, so create the ones for the media that was on before, like a move to a breakout room does.
 *
 * @param {boolean} audioMuted - Whether the local audio was muted (or missing) before the reconnect.
 * @param {boolean} videoMuted - Whether the local video was muted (or missing) before the reconnect.
 * @returns {Function}
 */
export function createLocalTracksForReconnect(audioMuted: boolean, videoMuted: boolean) {
    return (dispatch: IStore['dispatch']) => {
        dispatch(setAudioMuted(audioMuted));
        dispatch(setVideoMuted(videoMuted));
        dispatch(createDesiredLocalTracks());
    };
}
