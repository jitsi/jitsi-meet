import { v4 as uuidv4 } from 'uuid';

import { IReduxState, IStore } from '../app/types';
import { getCurrentConference } from '../base/conference/functions';
import { updateConfig } from '../base/config/actions';
import { getDialOutStatusUrl, getDialOutUrl } from '../base/config/functions';
import { connect } from '../base/connection/actions';
import { isAudioMuted, isVideoMuted } from '../base/media/functions';
import { updateSettings } from '../base/settings/actions';
import { replaceLocalPreviewTrack, replaceLocalTrack, trackRemoved } from '../base/tracks/actions';
import {
    createLocalTracksF,
    getLocalAudioTrack,
    getLocalVideoTrack
} from '../base/tracks/functions';
import { ITrack } from '../base/tracks/types';
import { openURLInBrowser } from '../base/util/openURLInBrowser';
import { stopLocalCameraOnMobile } from '../device-permissions/actions.web';
import { executeDialOutRequest, executeDialOutStatusRequest, getDialInfoPageURL } from '../invite/functions';
import { getIsLobbyVisible } from '../lobby/functions';
import { showErrorNotification, showWarningNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';
import { INotificationProps } from '../notifications/types';
import { iAmVisitor } from '../visitors/functions';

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
    SET_SKIP_PREJOIN_RELOAD,
    SWITCH_TO_PHONE_AUDIO
} from './actionTypes';
import { PhoneAudio, PhoneAudioOffer, PrejoinAudio } from './constants';
import {
    getDialOutConferenceUrl,
    getDialOutCountry,
    getDialOutNumber,
    getFullDialOutNumber,
    isJoinByPhoneButtonVisible,
    isJoinByPhoneDialogVisible,
    isPrejoinPageVisible
} from './functions.any';
import logger from './logger';

const dialOutStatusToKeyMap = {
    INITIATED: 'presenceStatus.calling',
    RINGING: 'presenceStatus.ringing'
};

const DIAL_OUT_STATUS = {
    INITIATED: 'INITIATED',
    RINGING: 'RINGING',
    CONNECTED: 'CONNECTED',
    DISCONNECTED: 'DISCONNECTED',
    FAILED: 'FAILED'
};

/**
 * The time interval used between requests while polling for dial out status.
 */
const STATUS_REQ_FREQUENCY = 2000;

/**
 * The maximum number of retries while polling for dial out status.
 */
const STATUS_REQ_CAP = 45;

interface IInputTrackSwitchQueue {
    cancelled?: boolean;
    completion: Promise<void>;
    replacing?: Promise<unknown>;
    request: symbol;
    stoppedCamera?: ITrack;
}

// Serialize switches for each input and skip queued selections superseded before capture starts.
const inputTrackSwitches: Partial<Record<'audio' | 'video', IInputTrackSwitchQueue>> = {};

/**
 * Polls for status change after dial out.
 * Changes dialog message based on response, closes the dialog if there is an error,
 * joins the meeting when CONNECTED.
 *
 * @param {string} reqId - The request id used to correlate the dial out request with this one.
 * @param {Function} onSuccess - Success handler.
 * @param {Function} onFail - Fail handler.
 * @param {number} count - The number of retried calls. When it hits STATUS_REQ_CAP it should no longer make requests.
 * @returns {Function}
 */
function pollForStatus(
        reqId: string,
        onSuccess: Function,
        onFail: Function,
        count = 0) {
    return async function(dispatch: IStore['dispatch'], getState: IStore['getState']) {
        const state = getState();

        try {
            if (!isJoinByPhoneDialogVisible(state)) {
                return;
            }

            const res = await executeDialOutStatusRequest(getDialOutStatusUrl(state) ?? '', reqId);

            // Closed while the request was under way: the call is no longer wanted, and mustn't join the meeting.
            if (!isJoinByPhoneDialogVisible(getState())) {
                return;
            }

            switch (res) {
            case DIAL_OUT_STATUS.INITIATED:
            case DIAL_OUT_STATUS.RINGING: {
                dispatch(setDialOutStatus(dialOutStatusToKeyMap[res as keyof typeof dialOutStatusToKeyMap]));

                if (count < STATUS_REQ_CAP) {
                    return setTimeout(() => {
                        dispatch(pollForStatus(reqId, onSuccess, onFail, count + 1));
                    }, STATUS_REQ_FREQUENCY);
                }

                return onFail();
            }

            case DIAL_OUT_STATUS.CONNECTED: {
                return onSuccess();
            }

            case DIAL_OUT_STATUS.DISCONNECTED: {
                dispatch(showErrorNotification({
                    titleKey: 'prejoin.errorDialOutDisconnected'
                }));

                return onFail();
            }

            case DIAL_OUT_STATUS.FAILED: {
                dispatch(showErrorNotification({
                    titleKey: 'prejoin.errorDialOutFailed'
                }));

                return onFail();
            }
            }
        } catch (err) {
            dispatch(showErrorNotification({
                titleKey: 'prejoin.errorDialOutStatus'
            }));
            logger.error('Error getting dial out status', err);
            onFail();
        }
    };
}


/**
 * Action used for joining the meeting with phone audio.
 * A dial out connection is tried and a polling mechanism is used for getting the status.
 * If the connection succeeds the `onSuccess` callback is executed.
 * If the phone connection fails or the number is invalid the `onFail` callback is executed.
 *
 * @param {Function} onSuccess - Success handler.
 * @param {Function} onFail - Fail handler.
 * @returns {Function}
 */
export function dialOut(onSuccess: Function, onFail: Function) {
    return async function(dispatch: IStore['dispatch'], getState: IStore['getState']) {
        const state = getState();
        const reqId = uuidv4();
        const url = getDialOutUrl(state) ?? '';
        const conferenceUrl = getDialOutConferenceUrl(state);
        const phoneNumber = getFullDialOutNumber(state);
        const countryCode = getDialOutCountry(state).code.toUpperCase();

        const body = {
            conferenceUrl,
            countryCode,
            name: phoneNumber,
            phoneNumber
        };

        try {
            await executeDialOutRequest(url, body, reqId);

            dispatch(pollForStatus(reqId, onSuccess, onFail));
        } catch (err: any) {
            const notification: INotificationProps = {
                titleKey: 'prejoin.errorDialOut',
                titleArguments: undefined
            };

            if (err.status) {
                if (err.messageKey === 'validation.failed') {
                    notification.titleKey = 'prejoin.errorValidation';
                } else {
                    notification.titleKey = 'prejoin.errorStatusCode';
                    notification.titleArguments = { status: err.status };
                }
            }

            dispatch(showErrorNotification(notification));
            logger.error('Error dialing out', err);
            onFail();
        }
    };
}

/**
 * Joins the meeting from the dial-in step of the join by phone dialog. When the user got there because the call
 * chosen in the join options didn't go through, the meeting shows the dial-in details, as for "I'll dial in".
 *
 * @returns {Function}
 */
export function joinByDialingIn() {
    return function(dispatch: IStore['dispatch'], getState: IStore['getState']) {
        const { joiningInProgress, phoneAudioPending } = getState()['features/prejoin'];

        if (phoneAudioPending && !joiningInProgress) {
            dispatch(setPrejoinAudioChoice(PrejoinAudio.DIAL_IN));
            dispatch(setPhoneAudioPending(PrejoinAudio.DIAL_IN));
        }

        dispatch(joinConferenceWithoutAudio());
    };
}

/**
 * Action used to start the conference.
 *
 * @param {Object} options - The config options that override the default ones (if any).
 * @param {boolean} ignoreJoiningInProgress - If true we won't check the joiningInProgress flag.
 * @param {string?} jid - The XMPP user's ID (e.g. {@code user@server.com}).
 * @param {string?} password - The XMPP user's password.
 * @returns {Function}
 */
export function joinConference(options?: Object, ignoreJoiningInProgress = false,
        jid?: string, password?: string) {
    return function(dispatch: IStore['dispatch'], getState: IStore['getState']) {
        if (!ignoreJoiningInProgress) {
            const state = getState();
            const { joiningInProgress } = state['features/prejoin'];

            if (joiningInProgress) {
                return;
            }

            dispatch(setJoiningInProgress(true));
        }

        options && dispatch(updateConfig(options));

        logger.info('Dispatching connect from joinConference.');
        dispatch(connect(jid, password))
        .catch(() => {
            // There is nothing to do here. This is handled and dispatched in base/connection/actions.
        });
    };
}


/**
 * Action used to set the flag for joining operation in progress.
 *
 * @param {boolean} value - The config options that override the default ones (if any).
 * @returns {Function}
 */
export function setJoiningInProgress(value: boolean) {
    return {
        type: PREJOIN_JOINING_IN_PROGRESS,
        value
    };
}


/**
 * Joins the conference without audio.
 *
 * @returns {Function}
 */
export function joinConferenceWithoutAudio() {
    return async function(dispatch: IStore['dispatch'], getState: IStore['getState']) {
        const state = getState();
        const { joiningInProgress } = state['features/prejoin'];

        if (joiningInProgress) {
            return;
        }

        dispatch(setJoiningInProgress(true));

        const replacing = cancelMicrophoneSwitch();

        if (replacing) {
            await replacing.catch(() => undefined);
        }

        const audioTrack = getLocalAudioTrack(getState()['features/base/tracks'])?.jitsiTrack;

        if (audioTrack) {
            try {
                await dispatch(replaceLocalTrack(audioTrack, null));
            } catch (error) {
                logger.error(`Failed to replace local audio with null: ${error}`);
            }
        }

        logger.info('Dispatching joinConference action with startSilent=true from joinConferenceWithoutAudio.');

        dispatch(joinConference({
            startSilent: true
        }, true));
    };
}

/**
 * Joins the meeting from the prejoin screen with the audio the user chose.
 *
 * @param {PrejoinAudio} audio - Where the meeting's audio comes from.
 * @returns {Function}
 */
export function joinWithAudioChoice(audio: PrejoinAudio) {
    return function(dispatch: IStore['dispatch'], getState: IStore['getState']) {
        const state = getState();
        const phone = audio === PrejoinAudio.CALL_ME || audio === PrejoinAudio.DIAL_IN;

        // E.g. Enter in the name while joining, which mustn't change the audio of that join.
        if (state['features/prejoin'].joiningInProgress) {
            logger.info(`Not joining with ${audio} audio: already joining.`);

            return;
        }

        if (audio === PrejoinAudio.CALL_ME && !getDialOutNumber(state)) {
            logger.warn('Not joining: there is no phone number to call.');

            return;
        }

        logger.info(`Joining with ${audio} audio from the prejoin screen.`);
        dispatch(setPrejoinAudioChoice(audio));
        dispatch(setPhoneAudioPending(phone ? audio : undefined));

        if (audio === PrejoinAudio.COMPUTER) {
            dispatch(joinConference());
        } else if (audio === PrejoinAudio.CALL_ME && isJoinByPhoneButtonVisible(state)) {
            // The guest dial-out service calls before joining, and the dialog joins once the call connects.
            dispatch(setJoinByPhoneDialogVisiblity(true));
        } else {
            dispatch(joinConferenceWithoutAudio());
        }
    };
}

/**
 * Opens an external page with all the dial in numbers.
 *
 * @returns {Function}
 */
export function openDialInPage() {
    return function(dispatch: IStore['dispatch'], getState: IStore['getState']) {
        const dialInPage = getDialInfoPageURL(getState());

        openURLInBrowser(dialInPage, true);
    };
}

/**
 * Creates a new audio track based on a device id and replaces the current one.
 *
 * @param {string} deviceId - The deviceId of the microphone.
 * @returns {Function}
 */
export function replaceAudioTrackById(deviceId: string) {
    return replaceInputTrackById(deviceId, 'audio');
}

/**
 * Creates a new video track based on a device id and replaces the current one.
 *
 * @param {string} deviceId - The deviceId of the camera.
 * @returns {Function}
 */
export function replaceVideoTrackById(deviceId: string) {
    return replaceInputTrackById(deviceId, 'video');
}

/**
 * Checks whether an input selection should go through the prejoin device switch instead of the meeting.
 *
 * @param {IReduxState} state - The current app state.
 * @returns {boolean}
 */
export function shouldUsePreviewDeviceSwitch(state: IReduxState) {
    return !state['features/base/conference'].conference
        && Boolean(isPrejoinPageVisible(state) || getIsLobbyVisible(state));
}

/**
 * Checks whether a preview switch can safely replace the current input.
 *
 * @param {IReduxState} state - The current app state.
 * @param {string} mediaType - The type of input track to replace.
 * @returns {boolean}
 */
function canSwitchPrejoinDevice(state: IReduxState, mediaType: 'audio' | 'video') {
    const { joiningInProgress, showPrejoin } = state['features/prejoin'];

    if (!shouldUsePreviewDeviceSwitch(state)) {
        return false;
    }

    // Before the MUC join starts, the joining conference can replace its own track.
    return !joiningInProgress || Boolean(showPrejoin && state['features/base/conference'].joining
        && (mediaType === 'video' || !state['features/base/config'].startSilent));
}

/**
 * Drops any pending microphone switch, so it disposes its track instead of adding it.
 *
 * @returns {Promise|undefined} The replacement that had already started, if any.
 */
function cancelMicrophoneSwitch() {
    const queue = inputTrackSwitches.audio;

    if (queue) {
        queue.cancelled = true;
        delete inputTrackSwitches.audio;
    }

    return queue?.replacing;
}

/**
 * Changes a prejoin input device while preserving the current mute choice.
 *
 * @param {string} deviceId - The requested input device ID.
 * @param {string} mediaType - The type of input track to replace.
 * @returns {Function}
 */
function replaceInputTrackById(deviceId: string, mediaType: 'audio' | 'video') {
    return (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        const isAudio = mediaType === 'audio';
        const getLocalTrack = isAudio ? getLocalAudioTrack : getLocalVideoTrack;
        const getMuted = isAudio ? isAudioMuted : isVideoMuted;
        const deviceSetting = isAudio ? 'micDeviceId' : 'cameraDeviceId';
        const request = Symbol();
        const queue: IInputTrackSwitchQueue = inputTrackSwitches[mediaType]
            ?? { completion: Promise.resolve(), request };
        const isLatest = () => !queue.cancelled && queue.request === request;
        const canSwitch = (state: IReduxState) => canSwitchPrejoinDevice(state, mediaType);
        const isStoppedCameraCurrent = (state: IReduxState) => Boolean(queue.stoppedCamera
            && !state['features/base/conference'].leaving
            && getLocalVideoTrack(state['features/base/tracks'])?.jitsiTrack === queue.stoppedCamera.jitsiTrack);
        const useInputTrack = async (state: IReduxState, oldTrack: any, newTrack: any) => {
            if (state['features/base/conference'].conference) {
                return isAudio ? APP.conference.useAudioStream(newTrack) : APP.conference.useVideoStream(newTrack);
            }

            const conference = getCurrentConference(state);

            if (!newTrack) {
                return dispatch(replaceLocalTrack(oldTrack, null, conference));
            }

            if (conference && !iAmVisitor(state)) {
                await conference.replaceTrack(oldTrack, newTrack);
            }

            return dispatch(replaceLocalPreviewTrack(oldTrack, newTrack));
        };
        const captureAndReplace = async (requestedDeviceId: string, restoring = false) => {
            let newTrack;

            try {
                const beforeCapture = getState();

                if (!isAudio && !restoring && !isStoppedCameraCurrent(beforeCapture)) {
                    queue.stoppedCamera = stopLocalCameraOnMobile(beforeCapture);
                }

                // Finish replacing a camera we stopped even if joining starts during capture.
                const canReplace = restoring || isStoppedCameraCurrent(getState())
                    ? isStoppedCameraCurrent : canSwitch;

                [ newTrack ] = await createLocalTracksF({
                    [deviceSetting]: requestedDeviceId,
                    devices: [ mediaType ]
                }, { dispatch,
                    getState });

                let state = getState();

                while (!queue.cancelled && canReplace(state)) {
                    const muted = getMuted(state);

                    if (newTrack.isMuted() === muted) {
                        const oldTrack = getLocalTrack(state['features/base/tracks'])?.jitsiTrack ?? null;

                        logger.info(`Switching ${mediaType} input device to ${newTrack.getDeviceId()}`);
                        const replacing = useInputTrack(state, oldTrack, newTrack);

                        queue.replacing = replacing;
                        try {
                            await replacing;
                        } finally {
                            if (queue.replacing === replacing) {
                                queue.replacing = undefined;
                            }
                        }

                        if (!restoring && getLocalTrack(getState()['features/base/tracks'])?.jitsiTrack === newTrack) {
                            dispatch(updateSettings({ [deviceSetting]: newTrack.getDeviceId() }));
                        }

                        return true;
                    }

                    await (muted ? newTrack.mute() : newTrack.unmute());
                    if (newTrack.isMuted() !== muted) {
                        throw new Error('Replacement track did not reach the requested mute state');
                    }
                    state = getState();
                }
            } catch (err) {
                if (restoring) {
                    throw err;
                }

                const currentState = getState();

                if (isLatest() && canSwitch(currentState) && !isStoppedCameraCurrent(currentState)) {
                    dispatch(setDeviceStatusWarning(`prejoin.${mediaType}TrackError`));
                }
                logger.log(`Error replacing ${mediaType} track`, err);
            } finally {
                if (newTrack && getLocalTrack(getState()['features/base/tracks'])?.jitsiTrack !== newTrack) {
                    await newTrack.dispose().catch((error: Error) => logger.warn('Error disposing unused track', error));
                }
            }
        };
        const replace = async () => {
            const state = getState();

            if (!isLatest() || (!canSwitch(state) && !isStoppedCameraCurrent(state))) {
                return;
            }

            await captureAndReplace(deviceId);
        };

        const completion = queue.completion.then(replace, replace).finally(async () => {
            if (!isLatest()) {
                return;
            }

            try {
                const stoppedTrack = queue.stoppedCamera?.jitsiTrack;

                if (!stoppedTrack || !isStoppedCameraCurrent(getState())) {
                    return;
                }

                // Give queued selections a chance to succeed before reopening the previous camera.
                try {
                    const restored = await captureAndReplace(stoppedTrack.getDeviceId(), true);

                    if (!restored || !isLatest()) {
                        return;
                    }
                } catch (error) {
                    logger.warn('Unable to reopen the previous camera', error);

                    const state = getState();

                    if (!isLatest() || !isStoppedCameraCurrent(state)) {
                        return;
                    }

                    // A switch queued during removal may be dropped once the stopped camera is gone.
                    await useInputTrack(state, stoppedTrack, null)
                        .catch((err: Error) => {
                            logger.warn('Unable to remove the stopped camera track', err);
                            if (isStoppedCameraCurrent(getState())) {
                                dispatch(trackRemoved(stoppedTrack));
                            }
                        });
                }

                const state = getState();

                if (shouldUsePreviewDeviceSwitch(state)) {
                    dispatch(setDeviceStatusWarning('prejoin.videoTrackError'));
                } else {
                    dispatch(showWarningNotification({
                        descriptionKey: 'prejoin.videoTrackError',
                        titleKey: 'deviceError.cameraError'
                    }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM));
                }
            } finally {
                if (isLatest()) {
                    delete inputTrackSwitches[mediaType];
                }
            }
        });

        queue.completion = completion;
        queue.request = request;
        inputTrackSwitches[mediaType] = queue;

        return completion;
    };
}

/**
 * Sets the device status as OK with the corresponding text.
 *
 * @param {string} deviceStatusText - The text to be set.
 * @returns {Object}
 */
export function setDeviceStatusOk(deviceStatusText: string) {
    return {
        type: SET_DEVICE_STATUS,
        value: {
            deviceStatusText,
            deviceStatusType: 'ok'
        }
    };
}

/**
 * Sets the device status as 'warning' with the corresponding text.
 *
 * @param {string} deviceStatusText - The text to be set.
 * @returns {Object}
 */
export function setDeviceStatusWarning(deviceStatusText: string) {
    return {
        type: SET_DEVICE_STATUS,
        value: {
            deviceStatusText,
            deviceStatusType: 'warning'
        }
    };
}

/**
 * Action used to set the dial out status.
 *
 * @param {string} value - The status.
 * @returns {Object}
 */
function setDialOutStatus(value: string) {
    return {
        type: SET_DIALOUT_STATUS,
        value
    };
}

/**
 * Action used to set the dial out country.
 *
 * @param {{ name: string, dialCode: string, code: string }} value - The country.
 * @returns {Object}
 */
export function setDialOutCountry(value: Object) {
    return {
        type: SET_DIALOUT_COUNTRY,
        value
    };
}

/**
 * Action used to set the dial out number.
 *
 * @param {string} value - The dial out number.
 * @returns {Object}
 */
export function setDialOutNumber(value: string) {
    return {
        type: SET_DIALOUT_NUMBER,
        value
    };
}

/**
 * Sets the visibility of the prejoin page when a client reload
 * is triggered as a result of call migration initiated by Jicofo.
 *
 * @param {boolean} value - The visibility value.
 * @returns {Object}
 */
export function setSkipPrejoinOnReload(value: boolean) {
    return {
        type: SET_SKIP_PREJOIN_RELOAD,
        value
    };
}

/**
 * Action used to set the visiblitiy of the 'JoinByPhoneDialog'.
 *
 * @param {boolean} value - The value.
 * @returns {Object}
 */
export function setJoinByPhoneDialogVisiblity(value: boolean) {
    return {
        type: SET_JOIN_BY_PHONE_DIALOG_VISIBLITY,
        value
    };
}

/**
 * Marks whether the meeting's audio is on the user's phone.
 *
 * @param {boolean} value - Whether it is.
 * @returns {Object}
 */
export function setPhoneAudioActive(value: boolean) {
    return {
        type: SET_PHONE_AUDIO_ACTIVE,
        value
    };
}

/**
 * Sets whether phone audio waits to be offered in the meeting, because the pre-call test found calls blocked after
 * the prejoin screen closed, or is offered.
 *
 * @param {PhoneAudioOffer} value - 'due' or 'shown'.
 * @returns {Object}
 */
export function setPhoneAudioOffer(value: PhoneAudioOffer) {
    return {
        type: SET_PHONE_AUDIO_OFFER,
        value
    };
}

/**
 * Sets the phone audio chosen on the prejoin screen that still needs to be set up once the conference is joined.
 *
 * @param {PhoneAudio} [value] - Call me or dial in, or nothing left to set up.
 * @returns {Object}
 */
export function setPhoneAudioPending(value?: PhoneAudio) {
    return {
        type: SET_PHONE_AUDIO_PENDING,
        value
    };
}

/**
 * Sets where the meeting's audio comes from, as chosen when joining from the prejoin screen.
 *
 * @param {PrejoinAudio} value - The audio.
 * @returns {Object}
 */
export function setPrejoinAudioChoice(value: PrejoinAudio) {
    return {
        type: SET_PREJOIN_AUDIO_CHOICE,
        value
    };
}

/**
 * Action used to set the initial errors after creating the tracks.
 *
 * @param {Object} value - The track errors.
 * @returns {Object}
 */
export function setPrejoinDeviceErrors(value: Object) {
    return {
        type: SET_PREJOIN_DEVICE_ERRORS,
        value
    };
}

/**
 * Action used to set the visibility of the prejoin page.
 *
 * @param {boolean} value - The value.
 * @returns {Object}
 */
export function setPrejoinPageVisibility(value: boolean) {
    return {
        type: SET_PREJOIN_PAGE_VISIBILITY,
        value
    };
}

/**
 * Switches the meeting's audio to the user's phone, after the pre-call test found calls blocked once joined.
 *
 * @param {PhoneAudio} value - Call me or dial in.
 * @returns {Object}
 */
export function switchToPhoneAudio(value: PhoneAudio) {
    return {
        type: SWITCH_TO_PHONE_AUDIO,
        value
    };
}
