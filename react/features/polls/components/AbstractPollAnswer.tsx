import React, { ComponentType, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import { createPollEvent } from '../../analytics/AnalyticsEvents';
import { sendAnalytics } from '../../analytics/functions';
import { IReduxState } from '../../app/types';
import { getParticipantDisplayName } from '../../base/participants/functions';
import { useBoundSelector } from '../../base/util/hooks';
import { showErrorNotification, showNotification } from '../../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE, NOTIFICATION_TYPE } from '../../notifications/constants';
import { registerVote, removePoll, setVoteChanging } from '../actions';
import { getPoll, isPollPayloadTooLarge } from '../functions';
import { useClosePoll } from '../hooks.any';
import { IPollData } from '../types';

/**
 * The type of the React {@code Component} props of inheriting component.
 */
type InputProps = {
    pollId: string;
    setCreateMode: (mode: boolean) => void;
};

/*
 * Props that will be passed by the AbstractPollAnswer to its
 * concrete implementations (web/native).
 **/
export type AbstractProps = {
    canClose: boolean;
    checkBoxStates: boolean[];
    closePoll: () => void;
    creatorName: string;
    isSendDisabled: boolean;
    poll: IPollData;
    sendPoll: () => void;
    setCheckbox: Function;
    setCreateMode: (mode: boolean) => void;
    skipAnswer: () => void;
    skipChangeVote: () => void;
    submitAnswer: () => void;
    t: Function;
};

/**
 * Higher Order Component taking in a concrete PollAnswer component and
 * augmenting it with state/behavior common to both web and native implementations.
 *
 * @param {React.AbstractComponent} Component - The concrete component.
 * @returns {React.AbstractComponent}
 */
const AbstractPollAnswer = (Component: ComponentType<AbstractProps>) => (props: InputProps) => {

    const { pollId, setCreateMode } = props;

    const { conference } = useSelector((state: IReduxState) => state['features/base/conference']);

    const poll: IPollData = useSelector(getPoll(pollId));

    const { answers, lastVote, question, senderId, singleAnswer } = poll;

    const [ checkBoxStates, setCheckBoxState ] = useState(() => {
        if (lastVote !== null) {
            return [ ...lastVote ];
        }

        return new Array(answers.length).fill(false);
    });

    const participantName = useBoundSelector(getParticipantDisplayName, senderId);

    const setCheckbox = useCallback((index, state) => {
        // Choosing an answer of a single answer poll clears the other answers.
        const newCheckBoxStates = singleAnswer && state
            ? new Array(checkBoxStates.length).fill(false)
            : [ ...checkBoxStates ];

        newCheckBoxStates[index] = state;
        setCheckBoxState(newCheckBoxStates);
        sendAnalytics(createPollEvent('vote.checked'));
    }, [ checkBoxStates, singleAnswer ]);

    const dispatch = useDispatch();

    const isSendDisabled = isPollPayloadTooLarge(pollId, question, answers, singleAnswer);

    const submitAnswer = useCallback(() => {
        // Rejected with not-allowed when the poll was closed meanwhile. A lib-jitsi-meet without that error returns
        // nothing.
        conference?.getPolls()?.answerPoll(pollId, checkBoxStates)
            ?.catch((error: Error) => dispatch(showErrorNotification({
                titleKey: error.message === 'not-allowed' ? 'polls.errors.voteNotCounted' : 'polls.errors.voteFailed'
            }, NOTIFICATION_TIMEOUT_TYPE.LONG)));

        sendAnalytics(createPollEvent('vote.sent'));
        dispatch(registerVote(pollId, checkBoxStates));

        return false;
    }, [ conference, dispatch, pollId, checkBoxStates ]);

    useEffect(() => {
        if (poll.saved && isSendDisabled) {
            dispatch(showNotification({
                appearance: NOTIFICATION_TYPE.NORMAL,
                descriptionKey: 'polls.notification.tooLongDescription',
                titleKey: 'polls.notification.tooLongTitle',
                uid: `poll-too-long-${pollId}`
            }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM));
        }
    }, [ dispatch, isSendDisabled, poll.saved, pollId ]);

    const sendPoll = useCallback(() => {
        if (isSendDisabled) {
            return;
        }

        conference?.getPolls().createPoll(pollId, question, answers, { singleAnswer });

        dispatch(removePoll(poll));
    }, [ answers, conference, dispatch, isSendDisabled, poll, pollId, question, singleAnswer ]);

    const skipAnswer = useCallback(() => {
        dispatch(registerVote(pollId, null));
        sendAnalytics(createPollEvent('vote.skipped'));
    }, [ dispatch, pollId ]);

    const skipChangeVote = useCallback(() => {
        dispatch(setVoteChanging(pollId, false));
    }, [ dispatch, pollId ]);

    const { canClose, closePoll } = useClosePoll(pollId);

    const { t } = useTranslation();

    return (<Component
        canClose = { canClose }
        checkBoxStates = { checkBoxStates }
        closePoll = { closePoll }
        creatorName = { participantName }
        isSendDisabled = { isSendDisabled }
        poll = { poll }
        sendPoll = { sendPoll }
        setCheckbox = { setCheckbox }
        setCreateMode = { setCreateMode }
        skipAnswer = { skipAnswer }
        skipChangeVote = { skipChangeVote }
        submitAnswer = { submitAnswer }
        t = { t } />);

};

export default AbstractPollAnswer;
