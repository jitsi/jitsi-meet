import { IReduxState } from '../app/types';
import { isServerFeatureSupported } from '../base/connection/functions';
import { MEET_FEATURES } from '../base/jwt/constants';
import { isJwtFeatureEnabled } from '../base/jwt/functions';
import {
    getLocalParticipant,
    getParticipantById,
    getParticipantDisplayName,
    isLocalParticipantModerator
} from '../base/participants/functions';
import { iAmVisitor } from '../visitors/functions';

import { POLLS_CLOSE_FEATURE } from './constants';
import { IAnswerData, IPollData } from './types';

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
 * Check if the input array has identical answers.
 *
 * @param {Array<IAnswerData>} currentAnswers - The array of current answers to compare.
 * @returns {boolean} - Returns true if the answers are identical.
 */
export function hasIdenticalAnswers(currentAnswers: Array<IAnswerData>): boolean {
    const names = currentAnswers.map(answer => answer.name.trim()).filter(Boolean);

    return new Set(names).size !== names.length;
}

/**
 * Returns the answers to send when the poll is created: each name without its surrounding whitespace, and the blank
 * answers dropped.
 *
 * @param {Array<IAnswerData>} answers - The answers as typed in the poll creation form.
 * @returns {Array<IAnswerData>} - The answers to send.
 */
export function getPollAnswersToSend(answers: Array<IAnswerData>): Array<IAnswerData> {
    return answers
        .map(answer => ({ ...answer, name: answer.name.trim() }))
        .filter(answer => answer.name.length > 0);
}

/**
 * Check if the answer at the given index repeats one of the answers before it. Answers are compared without their
 * surrounding whitespace, which does not tell two options apart, so "Yes" and "Yes " are the same option. A blank
 * or whitespace-only answer is dropped when the poll is created, so it repeats nothing.
 *
 * @param {Array<IAnswerData>} answers - The answers.
 * @param {number} index - The index of the answer to check.
 * @returns {boolean} - Returns true if the answer repeats an earlier one.
 */
export function isIdenticalToPreviousAnswer(answers: Array<IAnswerData>, index: number): boolean {
    const name = answers[index]?.name.trim();

    return Boolean(name) && answers.slice(0, index).some(prevAnswer => prevAnswer.name.trim() === name);
}

/**
 * Returns the poll that is being edited, with its id, if there is one.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {[string, IPollData] | undefined}
 */
export function getEditingPoll(state: IReduxState): [ string, IPollData ] | undefined {
    return Object.entries(state['features/polls'].polls ?? {}).find(([ , poll ]) => poll.editing);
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

/**
 * Returns a map of voter IDs to their current display names for a poll.
 *
 * @param {IReduxState} state - The redux state.
 * @param {string} pollId - The id of the poll.
 * @returns {Record<string, string>}
 */
export function getPollVoterNames(state: IReduxState, pollId: string): Record<string, string> {
    const poll = state['features/polls']?.polls[pollId];
    const voterNames: Record<string, string> = {};

    if (!poll?.answers) {
        return voterNames;
    }

    for (const answer of poll.answers) {
        if (!Array.isArray(answer.voters)) {
            continue;
        }

        for (const voter of answer.voters) {
            if (!Object.prototype.hasOwnProperty.call(voterNames, voter.id)) {
                voterNames[voter.id] = getParticipantById(state, voter.id)
                    ? getParticipantDisplayName(state, voter.id)
                    : voter.name;
            }
        }
    }

    return voterNames;
}
