import { IStore } from '../../app/types';
import { browser } from '../lib-jitsi-meet';
import { gumPending, setInitialGUMPromise } from '../media/actions';
import { MEDIA_TYPE, MediaType } from '../media/constants';
import { IGUMPendingState } from '../media/types';
import {
    createAndAddInitialAVTracks,
    createInitialAVTracks,
    displayErrorsForCreateInitialLocalTracks,
    setGUMPendingStateOnFailedTracks
} from '../tracks/actions.web';

export * from './actions.any';

/**
 * Starts audio and/or video for the visitor.
 *
 * @param {Array<MediaType>} media - The media types that need to be started.
 * @returns {Function}
 */
export function setupVisitorStartupMedia(media: Array<MediaType>) {
    return (dispatch: IStore['dispatch']) => {
        // Clear the gum pending state in case we have set it to pending since we are starting the
        // conference without tracks.
        dispatch(gumPending([ MEDIA_TYPE.AUDIO, MEDIA_TYPE.VIDEO ], IGUMPendingState.NONE));

        if (media && Array.isArray(media) && media.length > 0) {
            dispatch(createAndAddInitialAVTracks(media));
        }
    };
}

/**
 * Creates the local tracks again for a silent reconnect to the same room. The local tracks are destroyed when the
 * conference is cleared, and the reconnect joins with the tracks of the initial GUM promise, so give it new tracks for
 * the media that was on before.
 *
 * @param {boolean} audioMuted - Whether the local audio was muted (or missing) before the reconnect.
 * @param {boolean} videoMuted - Whether the local video was muted (or missing) before the reconnect.
 * @returns {Function}
 */
export function createLocalTracksForReconnect(audioMuted: boolean, videoMuted: boolean) {
    return (dispatch: IStore['dispatch']) => {
        const devices: Array<MediaType> = [];

        // The old local tracks are gone, so the mute state has to come from base/media until the new tracks are added
        // (like APP.conference.joinRoom does for a move to a breakout room).
        APP.conference._localTracksInitialized = false;

        // Always request audio on WebKit, like the initial join and a move to a breakout room do: Safari does not play
        // the remote audio when there is no local capture at all. startConference mutes it, because the mute state
        // comes from base/media at that point.
        (!audioMuted || browser.isWebKitBased()) && devices.push(MEDIA_TYPE.AUDIO);
        !videoMuted && devices.push(MEDIA_TYPE.VIDEO);

        const initialGUMPromise = Promise.withResolvers<{ errors?: any; tracks: Array<any>; }>();

        dispatch(setInitialGUMPromise(initialGUMPromise));

        if (!devices.length) {
            initialGUMPromise.resolve({ tracks: [] });

            return;
        }

        dispatch(createInitialAVTracks({ devices }))
            .then(({ tracks, errors }: { errors: any; tracks: Array<any>; }) => {
                setGUMPendingStateOnFailedTracks(tracks, dispatch);
                dispatch(displayErrorsForCreateInitialLocalTracks(errors));
                dispatch(gumPending(devices, IGUMPendingState.NONE));
                initialGUMPromise.resolve({
                    errors,
                    tracks
                });
            })
            .catch(() => {
                dispatch(gumPending(devices, IGUMPendingState.NONE));
                initialGUMPromise.resolve({ tracks: [] });
            });
    };
}
