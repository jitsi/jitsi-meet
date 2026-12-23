import { IReduxState, IStore } from '../app/types';
import { getCurrentConference } from '../base/conference/functions';
import { JitsiConferenceEvents } from '../base/lib-jitsi-meet';
import { getParticipantById, getParticipantDisplayName } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { playSound } from '../base/sounds/actions';
import { ChatTabs, INCOMING_MSG_SOUND_ID } from '../chat/constants';
import { arePollsDisabled } from '../conference/functions.any';
import { showNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE, NOTIFICATION_TYPE } from '../notifications/constants';

import { RECEIVE_POLL } from './actionTypes';
import { clearPolls, receiveAnswer, receivePoll, receivePollClosed } from './actions';
import { IAnswerData, IIncomingAnswerData } from './types';

/**
 * The maximum number of answers a poll can have.
 */
const MAX_ANSWERS = 32;

/**
 * Normalizes the answers received for a poll, keeping only the expected fields
 * and shapes. Answers arrive from remote participants and cannot be trusted to
 * match the expected structure, so we coerce the name to a string and only keep
 * voters when it is an array.
 *
 * @param {any} answers - The raw answers array carried by the polls message.
 * @returns {Array<IAnswerData>}
 */
function _sanitizeAnswers(answers: any): Array<IAnswerData> {
    if (!Array.isArray(answers)) {
        return [];
    }

    return answers.slice(0, MAX_ANSWERS).map((answer: any) => ({
        name: String(answer?.name ?? ''),
        voters: Array.isArray(answer?.voters) ? answer.voters : undefined
    }));
}

/**
 * Whether the Polls pane is on screen, i.e. the chat panel is open on the Polls tab.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {boolean}
 */
function _isPollsPaneVisible(state: IReduxState): boolean {
    const { focusedTab, isOpen } = state['features/chat'];

    return isOpen && focusedTab === ChatTabs.POLLS;
}

const registeredConferences = new WeakSet<object>();

/**
 * Set up state change listener to perform maintenance tasks when the conference
 * is left or failed, e.g. Clear messages or close the chat modal if it's left
 * open.
 * When joining new conference set up the listeners for polls.
 */
StateListenerRegistry.register(
    state => getCurrentConference(state),
    (conference, { dispatch, getState }, previousConference): void => {
        if (conference !== previousConference) {
            dispatch(clearPolls());

            if (conference && !registeredConferences.has(conference)) {
                registeredConferences.add(conference);

                conference.on(JitsiConferenceEvents.POLL_RECEIVED, (data: any) => {
                    if (getCurrentConference(getState()) !== conference) {
                        return;
                    }
                    _handleReceivedPollsData(data, dispatch, getState);
                });
                conference.on(JitsiConferenceEvents.POLL_ANSWER_RECEIVED, (data: any) => {
                    if (getCurrentConference(getState()) !== conference) {
                        return;
                    }
                    _handleReceivedPollsAnswer(data, dispatch, getState);
                });

                // A lib-jitsi-meet without the event does not support closing polls.
                if (JitsiConferenceEvents.POLL_CLOSED) {
                    conference.on(JitsiConferenceEvents.POLL_CLOSED, ({ answers, pollId }: any) => {
                        if (getCurrentConference(getState()) !== conference) {
                            return;
                        }
                        typeof pollId === 'string' && dispatch(receivePollClosed(pollId,
                            Array.isArray(answers) ? _sanitizeAnswers(answers) : undefined));
                    });
                }
            }
        }
    });

MiddlewareRegistry.register(({ dispatch, getState }) => next => action => {
    const result = next(action);

    switch (action.type) {

    case RECEIVE_POLL: {
        const state = getState();

        if (arePollsDisabled(state)) {
            break;
        }

        // Finally, we notify user they received a new poll if their pane is not opened
        if (action.notify && !_isPollsPaneVisible(state)) {
            dispatch(playSound(INCOMING_MSG_SOUND_ID));
        }
        break;
    }
    }

    return result;
});

/**
 * Handles receiving of new or history polls to load.
 *
 * @param {Object} data - The json data carried by the polls message.
 * @param {Function} dispatch - The dispatch function.
 * @param {Function} getState - The getState function.
 *
 * @returns {void}
 */
function _handleReceivedPollsData(data: any, dispatch: IStore['dispatch'], getState: IStore['getState']) {
    if (arePollsDisabled(getState())) {
        return;
    }

    const { pollId, answers, senderId, question, history, closed, singleAnswer } = data;
    const poll = {
        changingVote: false,
        closed: closed === true,
        senderId,
        showResults: false,
        lastVote: null,
        question,
        answers: _sanitizeAnswers(answers),
        singleAnswer: singleAnswer === true,
        saved: false,
        editing: false,
        pollId
    };

    // A poll that arrives while the Polls pane is on screen has been seen, so it is not unread.
    dispatch(receivePoll(poll, !history, !_isPollsPaneVisible(getState())));

    if (!history) {
        dispatch(showNotification({
            appearance: NOTIFICATION_TYPE.NORMAL,
            titleKey: 'polls.notification.title',
            descriptionKey: 'polls.notification.description'
        }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM));
    }
}

/**
 * Handles receiving of pools answers.
 *
 * @param {Object} data - The json data carried by the polls message.
 * @param {Function} dispatch - The dispatch function.
 * @param {Function} getState - The getState function.
 *
 * @returns {void}
 */
function _handleReceivedPollsAnswer(data: any, dispatch: IStore['dispatch'], getState: IStore['getState']) {
    if (arePollsDisabled(getState())) {
        return;
    }

    const { pollId, answers, senderId, senderName } = data;

    const receivedAnswer: IIncomingAnswerData = {
        answers: Array.isArray(answers) ? answers.slice(0, MAX_ANSWERS).map(Boolean) : [],
        pollId,
        senderId,
        voterName: getParticipantById(getState(), senderId)
            ? getParticipantDisplayName(getState(), senderId) : senderName
    };

    dispatch(receiveAnswer(receivedAnswer));
}
