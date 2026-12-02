import PersistenceRegistry from '../base/redux/PersistenceRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { isPermissionDenied } from '../device-permissions/functions';

import {
    PREJOIN_JOINING_IN_PROGRESS,
    SET_DEVICE_STATUS,
    SET_DIALOUT_COUNTRY,
    SET_DIALOUT_NUMBER,
    SET_DIALOUT_STATUS,
    SET_JOIN_BY_PHONE_DIALOG_VISIBLITY,
    SET_PHONE_AUDIO_ACTIVE,
    SET_PHONE_AUDIO_OFFER,
    SET_PHONE_AUDIO_PENDING,
    SET_PREJOIN_AUDIO_CHOICE,
    SET_PREJOIN_DEVICE_ERRORS,
    SET_PREJOIN_PAGE_VISIBILITY,
    SET_SKIP_PREJOIN_RELOAD
} from './actionTypes';
import { PhoneAudio, PhoneAudioOffer, PrejoinAudio } from './constants';

const DEFAULT_STATE = {
    audioChoice: PrejoinAudio.COMPUTER,
    country: '',
    deviceStatusText: 'prejoin.configuringDevices',
    deviceStatusType: 'pending',
    dialOutCountry: {
        name: 'United States',
        dialCode: '1',
        code: 'us'
    },
    dialOutNumber: '',
    dialOutStatus: 'prejoin.dialing',
    name: '',
    rawError: '',
    showPrejoin: true,
    skipPrejoinOnReload: false,
    showJoinByPhoneDialog: false
};

export interface IPrejoinState {
    audioChoice: PrejoinAudio;
    audioChosenByUser?: boolean;
    country: string;
    deviceStatusText: string;
    deviceStatusType: string;
    dialOutCountry: {
        code: string;
        dialCode: string;
        name: string;
    };
    dialOutNumber: string;
    dialOutStatus: string;
    joiningInProgress?: boolean;
    name: string;
    phoneAudioActive?: boolean;
    phoneAudioOffer?: PhoneAudioOffer;
    phoneAudioPending?: PhoneAudio;
    rawError: string;
    showJoinByPhoneDialog: boolean;
    showPrejoin: boolean;
    skipPrejoinOnReload: boolean;
}

/**
 * Sets up the persistence of the feature {@code prejoin}.
 */
PersistenceRegistry.register('features/prejoin', {
    skipPrejoinOnReload: true
}, DEFAULT_STATE);

/**
 * Listen for actions that mutate the prejoin state.
 */
ReducerRegistry.register<IPrejoinState>(
    'features/prejoin', (state = DEFAULT_STATE, action): IPrejoinState => {
        switch (action.type) {
        case PREJOIN_JOINING_IN_PROGRESS:
            return {
                ...state,
                joiningInProgress: action.value
            };
        case SET_SKIP_PREJOIN_RELOAD: {
            return {
                ...state,
                skipPrejoinOnReload: action.value
            };
        }

        case SET_PREJOIN_PAGE_VISIBILITY:
            return {
                ...state,
                showPrejoin: action.value
            };

        case SET_PREJOIN_DEVICE_ERRORS: {
            const status = getStatusFromErrors(action.value);

            return {
                ...state,
                ...status
            };
        }

        case SET_DEVICE_STATUS: {
            const { deviceStatusType, deviceStatusText } = action.value;

            return {
                ...state,
                deviceStatusText,
                deviceStatusType
            };
        }

        case SET_DIALOUT_NUMBER: {
            return {
                ...state,
                dialOutNumber: action.value
            };
        }

        case SET_DIALOUT_COUNTRY: {
            return {
                ...state,
                dialOutCountry: action.value
            };
        }

        case SET_DIALOUT_STATUS: {
            return {
                ...state,
                dialOutStatus: action.value
            };
        }

        case SET_JOIN_BY_PHONE_DIALOG_VISIBLITY: {
            return {
                ...state,
                showJoinByPhoneDialog: action.value
            };
        }

        case SET_PHONE_AUDIO_ACTIVE: {
            return {
                ...state,
                phoneAudioActive: action.value
            };
        }

        case SET_PHONE_AUDIO_OFFER: {
            return {
                ...state,
                phoneAudioOffer: action.value
            };
        }

        case SET_PHONE_AUDIO_PENDING: {
            return {
                ...state,
                phoneAudioPending: action.value
            };
        }

        case SET_PREJOIN_AUDIO_CHOICE: {
            return {
                ...state,
                audioChoice: action.value,
                audioChosenByUser: state.audioChosenByUser || action.byUser
            };
        }

        default:
            return state;
        }
    }
);

/**
 * Returns a suitable error object based on the track errors.
 *
 * @param {Object} errors - The errors got while creating local tracks.
 * @returns {Object}
 */
function getStatusFromErrors(errors: {
    audioAndVideoError?: { message: string; name?: string; };
    audioOnlyError?: { message: string; name?: string; };
    videoOnlyError?: { message: string; name?: string; }; }
) {
    const { audioOnlyError, videoOnlyError, audioAndVideoError } = errors;

    if (audioAndVideoError) {
        return {
            deviceStatusType: 'warning',
            deviceStatusText: isPermissionDenied(audioOnlyError) && isPermissionDenied(videoOnlyError)
                ? 'prejoin.errorNoPermissions' : 'prejoin.devicesError',
            rawError: audioAndVideoError.message
        };
    }

    if (audioOnlyError) {
        return {
            deviceStatusType: 'warning',
            deviceStatusText: isPermissionDenied(audioOnlyError)
                ? 'prejoin.errorNoMicPermission' : 'deviceError.microphoneError',
            rawError: audioOnlyError.message
        };
    }

    if (videoOnlyError) {
        return {
            deviceStatusType: 'warning',
            deviceStatusText: isPermissionDenied(videoOnlyError)
                ? 'prejoin.errorNoCameraPermission' : 'deviceError.cameraError',
            rawError: videoOnlyError.message
        };
    }

    return {
        deviceStatusType: 'ok',
        deviceStatusText: 'prejoin.lookGood',
        rawError: ''
    };
}
