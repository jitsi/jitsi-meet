import PersistenceRegistry from '../base/redux/PersistenceRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_NS_ENABLED_BEFORE_SHARE,
    SET_SCREENSHARE_CAPTURE_FRAME_RATE,
    SET_SCREENSHARE_TRACKS,
    SET_SCREEN_AUDIO_SHARE_STATE
} from './actionTypes';

const STORE_NAME = 'features/screen-share';

export interface IScreenShareState {
    captureFrameRate?: number;
    desktopAudioTrack?: any;
    isSharingAudio?: boolean;
    nsEnabledBeforeShare?: boolean;
}

PersistenceRegistry.register(STORE_NAME, {
    nsEnabledBeforeShare: true
});

/**
 * Reduces the Redux actions of the feature features/screen-share.
 */
ReducerRegistry.register<IScreenShareState>(STORE_NAME, (state = {}, action): IScreenShareState => {
    const { captureFrameRate, desktopAudioTrack, isSharingAudio, nsEnabledBeforeShare } = action;

    switch (action.type) {
    case SET_NS_ENABLED_BEFORE_SHARE:
        return {
            ...state,
            nsEnabledBeforeShare
        };

    case SET_SCREEN_AUDIO_SHARE_STATE:
        return {
            ...state,
            isSharingAudio
        };

    case SET_SCREENSHARE_CAPTURE_FRAME_RATE:
        return {
            ...state,
            captureFrameRate
        };

    case SET_SCREENSHARE_TRACKS:
        return {
            ...state,
            desktopAudioTrack
        };

    default:
        return state;
    }
});
