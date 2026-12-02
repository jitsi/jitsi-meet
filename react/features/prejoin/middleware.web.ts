import { AnyAction } from 'redux';

import { IStore } from '../app/types';
import { CONFERENCE_FAILED, CONFERENCE_JOINED } from '../base/conference/actionTypes';
import { SET_CONFIG } from '../base/config/actionTypes';
import { CONNECTION_FAILED } from '../base/connection/actionTypes';
import { openDialog } from '../base/dialog/actions';
import { SET_AUDIO_MUTED, SET_VIDEO_MUTED } from '../base/media/actionTypes';
import { SET_PRECALL_TEST_RESULTS } from '../base/premeeting/actionTypes';
import { PRE_CALL_TEST_PROBLEM } from '../base/premeeting/constants';
import { getPreCallTestProblem } from '../base/premeeting/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { updateSettings } from '../base/settings/actions';
import {
    TRACK_ADDED,
    TRACK_NO_DATA_FROM_SOURCE
} from '../base/tracks/actionTypes';
import { preloadZxcvbn } from '../base/util/isInsecureRoomName';
import { showErrorNotification, showNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';

import {
    setDeviceStatusOk,
    setDeviceStatusWarning,
    setJoiningInProgress,
    setPhoneAudioPending,
    setPrejoinAudioChoice
} from './actions';
import PhoneDialInDialog from './components/web/dialogs/PhoneDialInDialog';
import { PrejoinAudio } from './constants';
import { isPrejoinPageVisible, isUnsafeRoomWarningEnabled } from './functions.any';
import {
    getFullDialOutNumber,
    getPrejoinAudioChoice,
    isJoinByPhoneButtonVisible,
    isPrejoinAudioChoiceEnabled,
    isPrejoinCallMeAvailable,
    isPrejoinDialInAvailable
} from './functions.web';
import logger from './logger';

/**
 * The redux middleware for {@link PrejoinPage}.
 *
 * @param {Store} store - The redux store.
 * @returns {Function}
 */
MiddlewareRegistry.register(store => next => action => {
    switch (action.type) {
    case SET_CONFIG: {
        const result = next(action);

        if (isUnsafeRoomWarningEnabled(store.getState())) {
            preloadZxcvbn();
        }

        return result;
    }
    case SET_PRECALL_TEST_RESULTS: {
        const result = next(action);

        _followPreCallTest(store);

        return result;
    }
    case SET_AUDIO_MUTED: {
        if (isPrejoinPageVisible(store.getState())) {
            store.dispatch(updateSettings({
                startWithAudioMuted: Boolean(action.muted)
            }));
        }
        break;
    }

    case SET_VIDEO_MUTED: {
        if (isPrejoinPageVisible(store.getState())) {
            store.dispatch(updateSettings({
                startWithVideoMuted: Boolean(action.muted)
            }));
        }
        break;
    }

    case TRACK_ADDED:
    case TRACK_NO_DATA_FROM_SOURCE: {
        const state = store.getState();

        if (isPrejoinPageVisible(state)) {
            const { track: { jitsiTrack: track } } = action;
            const { deviceStatusType, deviceStatusText } = state['features/prejoin'];

            if (!track.isAudioTrack()) {
                break;
            }

            if (track.isReceivingData()) {
                if (deviceStatusType === 'warning'
                    && deviceStatusText === 'prejoin.audioDeviceProblem') {
                    store.dispatch(setDeviceStatusOk('prejoin.lookGood'));
                }
            } else if (deviceStatusType === 'ok') {
                store.dispatch(setDeviceStatusWarning('prejoin.audioDeviceProblem'));
            }
        }
        break;
    }
    case CONFERENCE_FAILED:
    case CONNECTION_FAILED:
        store.dispatch(setJoiningInProgress(false));
        break;
    case CONFERENCE_JOINED:
        return _conferenceJoined(store, next, action);
    }

    return next(action);
});

/**
 * Handles cleanup of prejoin state when a conference is joined.
 *
 * @param {Object} store - The Redux store.
 * @param {Function} next - The Redux next function.
 * @param {Object} action - The Redux action.
 * @returns {Object}
 */
function _conferenceJoined(store: IStore, next: Function, action: AnyAction) {
    const { dispatch, getState } = store;

    dispatch(setJoiningInProgress(false));

    const result = next(action);

    if (getState()['features/prejoin'].phoneAudioPending) {
        dispatch(setPhoneAudioPending(false));
        _connectPhoneAudio(store);
    }

    return result;
}

/**
 * Sets up the phone audio chosen on the prejoin screen once the conference is joined: dials the user's phone, or shows
 * the number and PIN to dial in, which is also the fallback when the call can't be made.
 *
 * @param {Store} store - The redux store.
 * @returns {void}
 */
function _connectPhoneAudio({ dispatch, getState }: IStore) {
    const state = getState();
    const choice = getPrejoinAudioChoice(state);
    const showDialIn = () => isPrejoinDialInAvailable(state) && dispatch(openDialog('PhoneDialInDialog', PhoneDialInDialog));
    const notify = (titleKey: string) => dispatch(showNotification({
        descriptionKey: 'prejoin.phoneAudio.description',
        titleKey
    }, NOTIFICATION_TIMEOUT_TYPE.LONG));

    if (choice === PrejoinAudio.DIAL_IN) {
        showDialIn();

        return;
    }

    if (choice !== PrejoinAudio.CALL_ME) {
        return;
    }

    if (isJoinByPhoneButtonVisible(state)) {
        // The guest dial-out service connected the call before joining.
        notify('prejoin.phoneAudio.title');

        return;
    }

    const { conference } = state['features/base/conference'];

    if (!conference?.isSIPCallingSupported()) {
        logger.warn('Cannot call the phone: the meeting has no SIP gateway');
        dispatch(showErrorNotification({ titleKey: 'prejoin.errorDialOut' }));
        showDialIn();

        return;
    }

    conference.dial(getFullDialOutNumber(state))
        .then(() => notify('prejoin.phoneAudio.calling'))
        .catch((error: Error) => {
            logger.error('Failed to call the phone', error);
            dispatch(showErrorNotification({ titleKey: 'prejoin.errorDialOutFailed' }));
            showDialIn();
        });
}

/**
 * Preselects phone audio while the pre-call test finds calls blocked, and computer audio otherwise, until the user
 * chooses the audio themselves.
 *
 * @param {Store} store - The redux store.
 * @returns {void}
 */
function _followPreCallTest({ dispatch, getState }: IStore) {
    const state = getState();
    const { audioChoice, audioChosenByUser, joiningInProgress } = state['features/prejoin'];

    if (audioChosenByUser || joiningInProgress || !isPrejoinPageVisible(state) || !isPrejoinAudioChoiceEnabled(state)) {
        return;
    }

    let choice = PrejoinAudio.COMPUTER;

    if (getPreCallTestProblem(state) === PRE_CALL_TEST_PROBLEM.BLOCKED) {
        if (isPrejoinCallMeAvailable(state)) {
            choice = PrejoinAudio.CALL_ME;
        } else if (isPrejoinDialInAvailable(state)) {
            choice = PrejoinAudio.DIAL_IN;
        }
    }

    choice !== audioChoice && dispatch(setPrejoinAudioChoice(choice, false));
}
