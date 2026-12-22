import { CONFERENCE_LEFT, UPDATE_CONFERENCE_METADATA } from '../base/conference/actionTypes';
import { IJitsiConference } from '../base/conference/reducer';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    RESET_SHARED_VIDEO_STATUS,
    SET_ALLOWED_URL_DOMAINS,
    SET_CONFIRM_SHOW_VIDEO,
    SET_SHARED_VIDEO_STATUS
} from './actionTypes';
import { DEFAULT_ALLOWED_URL_DOMAINS } from './constants';

const initialState = {
    allowedUrlDomains: DEFAULT_ALLOWED_URL_DOMAINS
};

/**
 * A video a remote participant shares, which the local participant is asked to play.
 */
export interface IPendingSharedVideo {
    attributes: { muted: string; state: string; time: string; };
    conference: IJitsiConference;
    from: string;
    id: string;
    videoUrl: string;
}

export interface ISharedVideoState {
    allowedUrlDomains: Array<string>;
    confirmShowVideo?: boolean;
    muted?: boolean;
    ownerId?: string;
    pendingConfirm?: IPendingSharedVideo;
    sharedVideoRestricted?: boolean;
    status?: string;
    time?: number;
    videoUrl?: string;
    volume?: number;
}

/**
 * Reduces the Redux actions of the feature features/shared-video.
 */
ReducerRegistry.register<ISharedVideoState>('features/shared-video',
(state = initialState, action): ISharedVideoState => {
    const { videoUrl, status, time, ownerId, muted, volume } = action;

    switch (action.type) {
    case RESET_SHARED_VIDEO_STATUS:
        // A video stopping does not change the restriction of the room.
        return {
            ...initialState,
            allowedUrlDomains: state.allowedUrlDomains,
            sharedVideoRestricted: state.sharedVideoRestricted
        };

    case CONFERENCE_LEFT:
        // The restriction belongs to the room, the next one (e.g. a breakout room) sends its own.
        return {
            ...state,
            sharedVideoRestricted: false
        };
    case SET_CONFIRM_SHOW_VIDEO: {
        return {
            ...state,
            confirmShowVideo: action.value,
            pendingConfirm: action.pendingConfirm
        };
    }
    case SET_SHARED_VIDEO_STATUS:
        return {
            ...state,
            muted,
            ownerId,
            status,
            time,
            videoUrl,
            volume
        };

    case SET_ALLOWED_URL_DOMAINS: {
        return {
            ...state,
            allowedUrlDomains: action.allowedUrlDomains
        };
    }

    case UPDATE_CONFERENCE_METADATA: {
        const { metadata } = action;

        // Metadata without permissions means that the room does not restrict anything.
        return {
            ...state,
            sharedVideoRestricted: Boolean(metadata?.permissions?.sharedVideoRestricted)
        };
    }

    default:
        return state;
    }
});
