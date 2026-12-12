import { IReduxState } from '../app/types';
import { isServerFeatureSupported } from '../base/connection/functions';
import { MEET_FEATURES } from '../base/jwt/constants';
import { isJwtFeatureEnabled } from '../base/jwt/functions';
import { getLocalParticipant, isLocalParticipantModerator } from '../base/participants/functions';
import { iAmVisitor } from '../visitors/functions';

import { POLLS_CLOSE_FEATURE, POLL_PAYLOAD_LIMIT } from './constants';
import { IAnswerData } from './types';

/**
 * Selector creator for determining if poll results should be displayed or not.
 *
 * @param {string} id - Id of the poll.
 * @returns {Function}
 */
export function shouldShowResults(id: string) {
    return function(state: IReduxState) {
        const poll = state['features/polls']?.polls[id];

        // A closed poll does not take answers, thus everyone sees its results.
        return Boolean(poll?.showResults || poll?.closed);
    };
}

/**
 * Selector creator for polls.
 *
 * @param {string} pollId - Id of the poll to get.
 * @returns {Function}
 */
export function getPoll(pollId: string) {
    return function(state: IReduxState) {
        return state['features/polls'].polls[pollId];
    };
}

/**
 * Selector for calculating the number of unread poll messages.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {number} The number of unread messages.
 */
export function getUnreadPollCount(state: IReduxState) {
    const { unreadPollsCount } = state['features/polls'];

    return unreadPollsCount;
}

/**
 * Determines if the submit poll answer button should be disabled.
 *
 * @param {Array<boolean>} checkBoxStates - The states of the checkboxes.
 * @returns {boolean}
 */
export function isSubmitAnswerDisabled(checkBoxStates: Array<boolean>) {
    return !checkBoxStates.find(checked => checked);
}

/**
 * UTF-8 byte length of a JavaScript string. The polls component measures the
 * JSON text with Lua string.len, which counts those bytes.
 *
 * @param {string} value - The text to measure.
 * @returns {number}
 */
function _utf8ByteLength(value: string): number {
    let bytes = 0;

    for (const char of value) {
        const code = char.codePointAt(0) ?? 0;

        if (code <= 0x7f) {
            bytes += 1;
        } else if (code <= 0x7ff) {
            bytes += 2;
        } else if (code <= 0xffff) {
            bytes += 3;
        } else {
            bytes += 4;
        }
    }

    return bytes;
}

/**
 * Whether a new poll would be dropped by the server. The body is the object
 * lib-jitsi-meet createPoll sends. The singleAnswer field is included only when it is true.
 *
 * @param {string} pollId - The poll id.
 * @param {string} question - The poll question.
 * @param {Array<IAnswerData>} answers - The poll answers.
 * @param {boolean} [singleAnswer] - Whether the poll allows one answer.
 * @returns {boolean}
 */
export function isPollPayloadTooLarge(
        pollId: string,
        question: string,
        answers: Array<IAnswerData>,
        singleAnswer?: boolean): boolean {
    const body = JSON.stringify({
        answers,
        command: 'new-poll',
        pollId,
        question,
        ...singleAnswer === true ? { singleAnswer: true } : {},
        type: 'polls'
    });

    return _utf8ByteLength(body) >= POLL_PAYLOAD_LIMIT;
}

/**
 * Check if the input array has identical answers.
 *
 * @param {Array<IAnswerData>} currentAnswers - The array of current answers to compare.
 * @returns {boolean} - Returns true if the answers are identical.
 */
export function hasIdenticalAnswers(currentAnswers: Array<IAnswerData>): boolean {

    const nonEmptyCurrentAnswers = currentAnswers.filter((answer): boolean => answer.name !== '');

    const currentAnswersSet = new Set(nonEmptyCurrentAnswers.map(answer => answer.name));

    return currentAnswersSet.size !== nonEmptyCurrentAnswers.length;
}

/**
 * Check if participant is not allowed to create polls.
 *
 * Poll creation is restricted either by the dynamic branding or by the room metadata. The server
 * sets the restriction in the metadata from the settings of the meeting.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {boolean} - Returns true if the participant is not allowed to create polls.
 */
export function isCreatePollDisabled(state: IReduxState) {
    if (iAmVisitor(state)) {
        return true;
    }

    const { pollCreationRequiresPermission } = state['features/dynamic-branding'];
    const pollCreationRestricted = state['features/base/conference'].metadata?.permissions?.pollCreationRestricted;

    if (!pollCreationRequiresPermission && !pollCreationRestricted) {
        return false;
    }

    return !isJwtFeatureEnabled(state, MEET_FEATURES.CREATE_POLLS, false);
}

/**
 * Returns whether the local participant can close the poll: closing polls is enabled in the config, the poll is open
 * and the local participant created it or is a moderator.
 *
 * @param {IReduxState} state - The redux state.
 * @param {string} pollId - The id of the poll.
 * @returns {boolean}
 */
export function canClosePoll(state: IReduxState, pollId: string) {
    const poll = state['features/polls'].polls[pollId];
    const { conference } = state['features/base/conference'];

    if (!state['features/base/config'].showEndPollButton || !isServerFeatureSupported(state, POLLS_CLOSE_FEATURE)) {
        return false;
    }

    // A lib-jitsi-meet without closePoll does not support closing polls.
    if (!poll || poll.closed || typeof conference?.getPolls()?.closePoll !== 'function') {
        return false;
    }

    return poll.senderId === getLocalParticipant(state)?.id || isLocalParticipantModerator(state);
}
