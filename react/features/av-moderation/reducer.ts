import { CONFERENCE_WILL_JOIN } from '../base/conference/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    DISABLE_MODERATION,
    ENABLE_MODERATION,
    LOCAL_PARTICIPANT_APPROVED,
    LOCAL_PARTICIPANT_REJECTED,
    PARTICIPANT_APPROVED,
    PARTICIPANT_REJECTED
} from './actionTypes';
import { MEDIA_TYPE } from './constants';

const initialState = {
    audioModerationEnabled: false,
    desktopModerationEnabled: false,
    videoModerationEnabled: false,
    audioWhitelist: {},
    desktopWhitelist: {},
    videoWhitelist: {}
};

export interface IAVModerationState {
    audioModerationEnabled: boolean;
    audioUnmuteApproved?: boolean | undefined;
    audioWhitelist: { [id: string]: boolean; };
    desktopModerationEnabled: boolean;
    desktopUnmuteApproved?: boolean | undefined;
    desktopWhitelist: { [id: string]: boolean; };
    videoModerationEnabled: boolean;
    videoUnmuteApproved?: boolean | undefined;
    videoWhitelist: { [id: string]: boolean; };
}

ReducerRegistry.register<IAVModerationState>('features/av-moderation',
(state = initialState, action): IAVModerationState => {
    switch (action.type) {
    // The moderation state belongs to the room, the next one (e.g. a breakout room) sends its own after the join.
    case CONFERENCE_WILL_JOIN:
        return initialState;

    case DISABLE_MODERATION: {
        switch (action.mediaType) {
        case MEDIA_TYPE.AUDIO:
            return {
                ...state,
                audioModerationEnabled: false,
                audioUnmuteApproved: undefined,
                audioWhitelist: {}
            };
        case MEDIA_TYPE.DESKTOP:
            return {
                ...state,
                desktopModerationEnabled: false,
                desktopUnmuteApproved: undefined,
                desktopWhitelist: {}
            };
        case MEDIA_TYPE.VIDEO:
            return {
                ...state,
                videoModerationEnabled: false,
                videoUnmuteApproved: undefined,
                videoWhitelist: {}
            };
        }

        return state;
    }

    case ENABLE_MODERATION: {
        let newState = {};

        switch (action.mediaType) {
        case MEDIA_TYPE.AUDIO:
            newState = {
                audioModerationEnabled: true,
            };
            break;
        case MEDIA_TYPE.DESKTOP:
            newState = {
                desktopModerationEnabled: true,
            };
            break;
        case MEDIA_TYPE.VIDEO:
            newState = {
                videoModerationEnabled: true,
            };
            break;
        }

        return {
            ...state,
            ...newState
        };
    }

    case LOCAL_PARTICIPANT_APPROVED: {
        let newState = {};

        switch (action.mediaType) {
        case MEDIA_TYPE.AUDIO:
            newState = {
                audioUnmuteApproved: true
            };
            break;
        case MEDIA_TYPE.DESKTOP:
            newState = {
                desktopUnmuteApproved: true
            };
            break;
        case MEDIA_TYPE.VIDEO:
            newState = {
                videoUnmuteApproved: true
            };
            break;
        }

        return {
            ...state,
            ...newState
        };
    }

    case LOCAL_PARTICIPANT_REJECTED: {
        let newState = {};

        switch (action.mediaType) {
        case MEDIA_TYPE.AUDIO:
            newState = {
                audioUnmuteApproved: false
            };
            break;
        case MEDIA_TYPE.DESKTOP:
            newState = {
                desktopUnmuteApproved: false
            };
            break;
        case MEDIA_TYPE.VIDEO:
            newState = {
                videoUnmuteApproved: false
            };
            break;
        }

        return {
            ...state,
            ...newState
        };
    }

    case PARTICIPANT_APPROVED: {
        const { mediaType, id } = action;

        if (mediaType === MEDIA_TYPE.AUDIO) {
            return {
                ...state,
                audioWhitelist: {
                    ...state.audioWhitelist,
                    [id]: true
                }
            };
        }

        if (mediaType === MEDIA_TYPE.DESKTOP) {
            return {
                ...state,
                desktopWhitelist: {
                    ...state.desktopWhitelist,
                    [id]: true
                }
            };
        }

        if (mediaType === MEDIA_TYPE.VIDEO) {
            return {
                ...state,
                videoWhitelist: {
                    ...state.videoWhitelist,
                    [id]: true
                }
            };
        }

        return state;
    }

    case PARTICIPANT_REJECTED: {
        const { mediaType, id } = action;

        if (mediaType === MEDIA_TYPE.AUDIO) {
            return {
                ...state,
                audioWhitelist: {
                    ...state.audioWhitelist,
                    [id]: false
                }
            };
        }

        if (mediaType === MEDIA_TYPE.DESKTOP) {
            return {
                ...state,
                desktopWhitelist: {
                    ...state.desktopWhitelist,
                    [id]: false
                }
            };
        }

        if (mediaType === MEDIA_TYPE.VIDEO) {
            return {
                ...state,
                videoWhitelist: {
                    ...state.videoWhitelist,
                    [id]: false
                }
            };
        }

        return state;
    }

    }

    return state;
});
