import { batch } from 'react-redux';

import { IReduxState, IStore } from '../app/types';
import { MEET_FEATURES } from '../base/jwt/constants';
import { isJwtFeatureEnabled } from '../base/jwt/functions';
import { PRE_CALL_TEST_PROBLEM } from '../base/premeeting/constants';
import { getPreCallTestProblem } from '../base/premeeting/functions';
import { trackAdded } from '../base/tracks/actions.any';
import { isDialInEnabled, shouldDisplayDialIn } from '../invite/functions';

import { PREJOIN_INITIALIZED } from './actionTypes';
import { setPrejoinDeviceErrors } from './actions.web';
import { PrejoinAudio } from './constants';
import {
    getPrejoinAudioChoice,
    isJoinByPhoneButtonVisible,
    isPrejoinAudioChoiceEnabled,
    isPrejoinPageVisible
} from './functions.any';

export * from './functions.any';

/**
 * Returns the description of the pre-call test warning, which points to phone audio while the prejoin screen offers it.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {string | undefined}
 */
export function getPreCallTestDescriptionKey(state: IReduxState): string | undefined {
    const problem = getPreCallTestProblem(state);

    if (!problem) {
        return undefined;
    }

    const key = `prejoin.connection.${problem}.description`;

    if (!isPrejoinPageVisible(state) || !isPrejoinAudioChoiceEnabled(state) || !isPrejoinPhoneAudioAvailable(state)) {
        return key;
    }

    if (problem === PRE_CALL_TEST_PROBLEM.UDP_BLOCKED) {
        return `${key}Phone`;
    }

    switch (getPrejoinAudioChoice(state)) {
    case PrejoinAudio.COMPUTER:
        return `${key}Computer`;
    case PrejoinAudio.NONE:
        return `${key}None`;
    default:
        return state['features/prejoin'].audioChosenByUser ? `${key}Phone` : `${key}PhonePicked`;
    }
}

/**
 * Adds all the newly created tracks to store on init.
 *
 * @param {Object[]} tracks - The newly created tracks.
 * @param {Object} errors - The errors from creating the tracks.
 * @param {Function} dispatch - The redux dispatch function.
 * @returns {void}
 */
export function initPrejoin(tracks: Object[], errors: Object, dispatch?: IStore['dispatch']) {
    if (!dispatch) {
        return;
    }

    batch(() => {
        dispatch(setPrejoinDeviceErrors(errors));
        dispatch({
            type: PREJOIN_INITIALIZED
        });

        tracks.forEach(track => dispatch(trackAdded(track)));
    });
}

/**
 * Whether the prejoin config hides one of the extra join options.
 *
 * @param {IReduxState} state - The state of the app.
 * @param {string} key - The option: 'by-phone' or 'no-audio'.
 * @returns {boolean}
 */
function isExtraJoinButtonHidden(state: IReduxState, key: string): boolean {
    return Boolean(state['features/base/config'].prejoinConfig?.hideExtraJoinButtons?.includes(key));
}

/**
 * Whether the prejoin audio choice offers "Call me": through the guest dial-out service before joining, or by dialing
 * out from the meeting once joined. The latter needs a token that allows it, and dial-in as the fallback, because the
 * meeting only lets moderators call out.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean}
 */
export function isPrejoinCallMeAvailable(state: IReduxState): boolean {
    return !isExtraJoinButtonHidden(state, 'by-phone')
        && (isJoinByPhoneButtonVisible(state)
            || (isJwtFeatureEnabled(state, MEET_FEATURES.OUTBOUND_CALL, false) && isPrejoinDialInAvailable(state)));
}

/**
 * Whether the prejoin audio choice offers dialing in after joining: the deployment is set up for it, and its numbers
 * and the meeting's PIN were fetched.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean}
 */
export function isPrejoinDialInAvailable(state: IReduxState): boolean {
    return !isExtraJoinButtonHidden(state, 'by-phone')
        && isDialInEnabled(state)
        && shouldDisplayDialIn(state['features/invite']);
}

/**
 * Whether the prejoin audio choice offers joining without audio.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean}
 */
export function isPrejoinNoAudioAvailable(state: IReduxState): boolean {
    return !isExtraJoinButtonHidden(state, 'no-audio');
}

/**
 * Whether the prejoin screen can offer phone audio. Without it, the prejoin screen stays as it was before the audio
 * choice.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean}
 */
export function isPrejoinPhoneAudioAvailable(state: IReduxState): boolean {
    return isPrejoinCallMeAvailable(state) || isPrejoinDialInAvailable(state);
}
