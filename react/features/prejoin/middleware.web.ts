import { AnyAction } from 'redux';

import { IStore } from '../app/types';
import { CONFERENCE_FAILED, CONFERENCE_JOINED, CONFERENCE_WILL_LEAVE } from '../base/conference/actionTypes';
import { SET_CONFIG } from '../base/config/actionTypes';
import { CONNECTION_FAILED } from '../base/connection/actionTypes';
import { openDialog } from '../base/dialog/actions';
import { JitsiMediaConnectivityStatus, JitsiMediaRecovery } from '../base/lib-jitsi-meet';
import { SET_AUDIO_MUTED, SET_VIDEO_MUTED } from '../base/media/actionTypes';
import { PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import { isLocalParticipantModerator } from '../base/participants/functions';
import { SET_PRECALL_TEST_RESULTS } from '../base/premeeting/actionTypes';
import { PRE_CALL_TEST_PROBLEM } from '../base/premeeting/constants';
import { getPreCallTestProblem } from '../base/premeeting/functions';
import { PreCallTestStatus } from '../base/premeeting/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { updateSettings } from '../base/settings/actions';
import {
    TRACK_ADDED,
    TRACK_NO_DATA_FROM_SOURCE
} from '../base/tracks/actionTypes';
import { preloadZxcvbn } from '../base/util/isInsecureRoomName';
import { UPDATE_DIAL_IN_NUMBERS_SUCCESS } from '../invite/actionTypes';
import { isDialOutEnabled } from '../invite/functions';
import { hideNotification, showErrorNotification, showNotification } from '../notifications/actions';
import {
    MEDIA_CONNECTIVITY_NOTIFICATION_ID,
    NOTIFICATION_ICON,
    NOTIFICATION_TIMEOUT_TYPE
} from '../notifications/constants';
import { iAmVisitor } from '../visitors/functions';

import { SET_DIALOUT_NUMBER, SWITCH_TO_PHONE_AUDIO } from './actionTypes';
import {
    setDeviceStatusOk,
    setDeviceStatusWarning,
    setJoiningInProgress,
    setPhoneAudioActive,
    setPhoneAudioOffer,
    setPhoneAudioPending,
    setPrejoinAudioChoice,
    switchToPhoneAudio
} from './actions';
import PhoneAudioDialog from './components/web/dialogs/PhoneAudioDialog';
import PhoneDialInDialog from './components/web/dialogs/PhoneDialInDialog';
import { PrejoinAudio } from './constants';
import { isPrejoinPageVisible, isUnsafeRoomWarningEnabled } from './functions.any';
import {
    getFullDialOutNumber,
    getPrejoinAudioChoice,
    isJoinByPhoneButtonVisible,
    isPhoneAudioActive,
    isPrejoinAudioChoiceEnabled,
    isPrejoinCallMeAvailable,
    isPrejoinDialInAvailable
} from './functions.web';
import logger from './logger';

/**
 * How long to wait after joining for moderator rights, which only moderators have to call out and which usually
 * arrive just after joining, before offering dial-in instead of calling the user's phone.
 */
const MODERATOR_WAIT_MS = 5000;

/**
 * The id of the notification that offers phone audio in the meeting.
 */
const PHONE_AUDIO_OFFER_ID = 'PHONE_AUDIO_OFFER_ID';

let moderatorWait: ReturnType<typeof setTimeout> | undefined;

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
    case SET_DIALOUT_NUMBER: {
        const result = next(action);
        const state = store.getState();
        const { audioChoice, audioChosenByUser } = state['features/prejoin'];

        // Typing a number to be called confirms phone audio, even if the app preselected it.
        if (isPrejoinPageVisible(state) && audioChoice === PrejoinAudio.CALL_ME && !audioChosenByUser) {
            store.dispatch(setPrejoinAudioChoice(PrejoinAudio.CALL_ME, true));
        }

        return result;
    }
    case SET_PRECALL_TEST_RESULTS:
    case UPDATE_DIAL_IN_NUMBERS_SUCCESS: {
        const result = next(action);
        const state = store.getState();

        _followPreCallTest(store);

        if (action.type === SET_PRECALL_TEST_RESULTS && !isPrejoinPageVisible(state)
                && state['features/base/premeeting'].preCallTestState.status === PreCallTestStatus.FINISHED
                && getPreCallTestProblem(state) === PRE_CALL_TEST_PROBLEM.BLOCKED
                && !state['features/prejoin'].phoneAudioOffer) {
            store.dispatch(setPhoneAudioOffer('due'));
            _offerPhoneAudio(store);
        }

        return result;
    }
    case SWITCH_TO_PHONE_AUDIO:
        _switchToPhoneAudio(store, action.value);
        break;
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
    case CONFERENCE_WILL_LEAVE:
        clearTimeout(moderatorWait);
        moderatorWait = undefined;
        break;
    case PARTICIPANT_UPDATED: {
        const result = next(action);

        if (moderatorWait && isLocalParticipantModerator(store.getState())) {
            clearTimeout(moderatorWait);
            moderatorWait = undefined;
            _callPhone(store);
        }

        return result;
    }
    }

    return next(action);
});

/**
 * Calls the user's phone from the meeting, and offers dial-in instead if the call is refused.
 *
 * @param {Store} store - The redux store.
 * @returns {void}
 */
function _callPhone(store: IStore) {
    const state = store.getState();
    const { conference } = state['features/base/conference'];

    conference?.dial(getFullDialOutNumber(state))
        .then(() => _notify(store, 'prejoin.phoneAudio.calling', 'prejoin.phoneAudio.callingDescription'))
        .catch((error: Element | Error) => _dialInInstead(store, 'the call was refused',
            error instanceof Element ? error.outerHTML : error));
}

/**
 * Clears the joining flag and sets up the phone audio chosen on the prejoin screen, if any.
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
    const { phoneAudioPending } = getState()['features/prejoin'];

    if (phoneAudioPending) {
        dispatch(setPhoneAudioPending(undefined));
        dispatch(setPhoneAudioActive(true));

        // Video may still connect, so keep restarting, but don't reload the meeting when the restarts run out.
        _setMediaRecovery(store, JitsiMediaRecovery?.RESTART_ONLY);
        _connectPhoneAudio(store, phoneAudioPending, isJoinByPhoneButtonVisible(getState()));
    } else {
        _offerPhoneAudio(store);
    }

    return result;
}

/**
 * Sets up phone audio in the joined meeting. Dial-in shows the number and PIN. Call me dials the user's phone from the
 * meeting once they are a moderator, and falls back to dial-in when the meeting can't call out.
 *
 * @param {Store} store - The redux store.
 * @param {PrejoinAudio} audio - Call me or dial in.
 * @param {boolean} calledBeforeJoining - Whether the guest dial-out service already called before joining.
 * @returns {void}
 */
function _connectPhoneAudio(store: IStore, audio: PrejoinAudio, calledBeforeJoining: boolean) {
    const state = store.getState();

    if (audio === PrejoinAudio.DIAL_IN) {
        _openDialIn(store);

        return;
    }

    if (calledBeforeJoining) {
        _notify(store, 'prejoin.phoneAudio.title', 'prejoin.phoneAudio.description');

        return;
    }

    if (!state['features/base/conference'].conference?.isSIPCallingSupported()) {
        _dialInInstead(store, 'the meeting has no SIP gateway');

        return;
    }

    if (isLocalParticipantModerator(state)) {
        _callPhone(store);

        return;
    }

    moderatorWait = setTimeout(() => {
        moderatorWait = undefined;
        _dialInInstead(store, 'only moderators can call out');
    }, MODERATOR_WAIT_MS);
}

/**
 * Offers dial-in because the meeting can't call the user's phone.
 *
 * @param {Store} store - The redux store.
 * @param {string} reason - Why, for the logs.
 * @param {unknown} [error] - The error, if any.
 * @returns {void}
 */
function _dialInInstead(store: IStore, reason: string, error?: unknown) {
    logger.warn(`Cannot call the phone (${reason}), offering dial-in instead.`, error);
    _openDialIn(store) && _notify(store, 'prejoin.phoneAudio.callFailed', 'prejoin.phoneAudio.dialInInstead');
}

/**
 * Preselects phone audio while the pre-call test finds calls blocked, and computer audio otherwise, until the user
 * chooses the audio themselves. A check that fails to run says nothing about the network, so it changes nothing.
 *
 * @param {Store} store - The redux store.
 * @returns {void}
 */
function _followPreCallTest({ dispatch, getState }: IStore) {
    const state = getState();
    const { audioChoice, audioChosenByUser, joiningInProgress } = state['features/prejoin'];

    if (audioChosenByUser || joiningInProgress || !isPrejoinPageVisible(state) || !isPrejoinAudioChoiceEnabled(state)
            || state['features/base/premeeting'].preCallTestState.status !== PreCallTestStatus.FINISHED) {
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

/**
 * Shows a phone audio notification.
 *
 * @param {Store} store - The redux store.
 * @param {string} titleKey - The title.
 * @param {string} descriptionKey - The description.
 * @returns {void}
 */
function _notify({ dispatch }: IStore, titleKey: string, descriptionKey: string) {
    dispatch(showNotification({
        descriptionKey,
        titleKey
    }, NOTIFICATION_TIMEOUT_TYPE.LONG));
}

/**
 * Offers phone audio once in the meeting, when the pre-call test finds calls blocked after the prejoin screen closed:
 * it reports that only after its timeout, so users who join quickly get the result in the meeting. Only for users who
 * joined with computer audio and whose audio and video haven't connected, as the test only checks the TURN servers.
 *
 * @param {Store} store - The redux store.
 * @returns {void}
 */
function _offerPhoneAudio({ dispatch, getState }: IStore) {
    const state = getState();
    const { conference } = state['features/base/conference'];
    const status = conference?.getMediaConnectivity?.()?.status;
    const connected = status === JitsiMediaConnectivityStatus.GOOD || status === JitsiMediaConnectivityStatus.DEGRADED;

    if (state['features/prejoin'].phoneAudioOffer !== 'due' || !conference || connected || isPhoneAudioActive(state)
            || !isPrejoinAudioChoiceEnabled(state) || getPrejoinAudioChoice(state) !== PrejoinAudio.COMPUTER
            || !isPrejoinDialInAvailable(state) || state['features/base/config'].iAmRecorder || iAmVisitor(state)) {
        return;
    }

    dispatch(setPhoneAudioOffer('shown'));
    // A warning appearance would replace the action with an OK button, so only the icon warns.
    dispatch(showNotification({
        customActionHandler: [ () => {
            dispatch(hideNotification(PHONE_AUDIO_OFFER_ID));

            // Call me from the meeting has dial-in to fall back to, so without it there is nothing to choose.
            isDialOutEnabled(getState())
                ? dispatch(openDialog('PhoneAudioDialog', PhoneAudioDialog))
                : dispatch(switchToPhoneAudio(PrejoinAudio.DIAL_IN));
        } ],
        customActionNameKey: [ 'prejoin.phoneAudio.use' ],
        descriptionKey: 'prejoin.phoneAudio.lateDescription',
        icon: NOTIFICATION_ICON.WARNING,
        titleKey: 'prejoin.connection.blocked.title',
        uid: PHONE_AUDIO_OFFER_ID
    }, NOTIFICATION_TIMEOUT_TYPE.STICKY));
}

/**
 * Shows the number and PIN to dial in, or, if the meeting offers no dial-in, tells the user that phone audio isn't
 * available.
 *
 * @param {Store} store - The redux store.
 * @returns {boolean} Whether dial-in is shown.
 */
function _openDialIn({ dispatch, getState }: IStore) {
    if (!isPrejoinDialInAvailable(getState())) {
        logger.warn('Phone audio was chosen, but the meeting offers no dial-in.');
        dispatch(showErrorNotification({
            descriptionKey: 'prejoin.phoneAudio.unavailableDescription',
            titleKey: 'prejoin.phoneAudio.unavailable'
        }));

        return false;
    }

    dispatch(openDialog('PhoneDialInDialog', PhoneDialInDialog));

    return true;
}

/**
 * Sets how the conference recovers its media session when ICE fails, with a lib-jitsi-meet that supports it.
 *
 * @param {Store} store - The redux store.
 * @param {string} [recovery] - One of {@code JitsiMediaRecovery}.
 * @returns {void}
 */
function _setMediaRecovery({ getState }: IStore, recovery?: string) {
    recovery && getState()['features/base/conference'].conference?.setMediaRecovery?.(recovery);
}

/**
 * Switches the meeting's audio to the user's phone. Audio and video haven't connected and won't, so the computer
 * stops trying instead of restarting and reloading the meeting. It stays in the meeting for chat and the participant
 * list.
 *
 * @param {Store} store - The redux store.
 * @param {PrejoinAudio} audio - Call me or dial in.
 * @returns {void}
 */
function _switchToPhoneAudio(store: IStore, audio: PrejoinAudio) {
    logger.info(`Switching to ${audio} phone audio in the meeting.`);
    store.dispatch(setPhoneAudioActive(true));
    store.dispatch(hideNotification(MEDIA_CONNECTIVITY_NOTIFICATION_ID));
    _setMediaRecovery(store, JitsiMediaRecovery?.NONE);
    _connectPhoneAudio(store, audio, false);
}
