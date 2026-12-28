/* eslint-disable react/jsx-no-bind */

import React, { useCallback } from 'react';
import { useDispatch } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import Icon from '../../../base/icons/components/Icon';
import { IconCloseLarge } from '../../../base/icons/svg';
import Button from '../../../base/ui/components/web/Button';
import Checkbox from '../../../base/ui/components/web/Checkbox';
import { BUTTON_TYPES } from '../../../base/ui/constants.web';
import { onActivationKey } from '../../../base/ui/functions.web';
import { editPoll, removePoll } from '../../actions';
import { isSubmitAnswerDisabled } from '../../functions';
import AbstractPollAnswer, { AbstractProps } from '../AbstractPollAnswer';

const useStyles = makeStyles()(theme => {
    return {
        container: {
            margin: '24px',
            padding: '16px',
            backgroundColor: theme.palette.pollsBackground,
            borderRadius: '8px',
            wordBreak: 'break-word'
        },
        closeBtn: {
            cursor: 'pointer',
            float: 'right'
        },
        header: {
            marginBottom: '24px'
        },
        question: {
            ...theme.typography.heading6,
            color: theme.palette.pollsQuestion,
            marginBottom: '8px'
        },
        creator: {
            ...theme.typography.bodyShortRegular,
            color: theme.palette.pollsSubtitle
        },
        answerList: {
            listStyleType: 'none',
            margin: 0,
            padding: 0,
            marginBottom: '24px'
        },
        answer: {
            display: 'flex',
            marginBottom: '16px'
        },
        footer: {
            display: 'flex',
            justifyContent: 'flex-end'
        },
        buttonMargin: {
            marginRight: theme.spacing(3)
        },
        endPollContainer: {
            display: 'flex',
            marginTop: theme.spacing(3),

            '& button': {
                border: 0,
                backgroundColor: 'transparent',
                ...theme.typography.bodyShortRegular,
                color: theme.palette.link01
            }
        }
    };
});

const PollAnswer = ({
    canClose,
    creatorName,
    checkBoxStates,
    closePoll,
    poll,
    setCheckbox,
    setCreateMode,
    skipAnswer,
    skipChangeVote,
    sendPoll,
    submitAnswer,
    t
}: AbstractProps) => {
    const { changingVote, saved: pollSaved } = poll;
    const dispatch = useDispatch();

    const { classes } = useStyles();
    const onRemovePoll = useCallback(() => {
        dispatch(removePoll(poll));
    }, [ dispatch, poll ]);

    return (
        <div
            className = { classes.container }
            id = { `poll-${poll.pollId}` }>
            {
                pollSaved && <Icon
                    ariaLabel = { t('polls.closeButton') }
                    className = { classes.closeBtn }
                    onClick = { onRemovePoll }
                    onKeyDown = { onActivationKey(onRemovePoll) }
                    role = 'button'
                    src = { IconCloseLarge }
                    tabIndex = { 0 } />
            }
            <div className = { classes.header }>
                <div className = { classes.question }>
                    { poll.question }
                </div>
                <div className = { classes.creator }>
                    { t('polls.by', { name: creatorName }) }
                </div>
                {
                    poll.singleAnswer && <div className = { classes.creator }>
                        { t('polls.answer.singleAnswerHint') }
                    </div>
                }
            </div>
            <ul className = { classes.answerList }>
                {
                    poll.answers.map((answer, index: number) => (
                        <li
                            className = { classes.answer }
                            key = { index }>
                            <Checkbox
                                checked = { checkBoxStates[index] }
                                disabled = { poll.saved }
                                id = { `poll-answer-checkbox-${poll.pollId}-${index}` }
                                key = { index }
                                label = { answer.name }
                                name = { `poll-answer-${poll.pollId}` }
                                onChange = { ev => setCheckbox(index, ev.target.checked) }
                                type = { poll.singleAnswer ? 'radio' : 'checkbox' } />
                        </li>
                    ))
                }
            </ul>
            <div className = { classes.footer } >
                {
                    pollSaved ? <>
                        <Button
                            accessibilityLabel = { t('polls.answer.edit') }
                            className = { classes.buttonMargin }
                            labelKey = { 'polls.answer.edit' }
                            onClick = { () => {
                                setCreateMode(true);
                                dispatch(editPoll(poll.pollId, true));
                            } }
                            type = { BUTTON_TYPES.SECONDARY } />
                        <Button
                            accessibilityLabel = { t('polls.create.accessibilityLabel.send') }
                            labelKey = { 'polls.answer.send' }
                            onClick = { sendPoll } />
                    </> : <>
                        <Button
                            accessibilityLabel = { t('polls.answer.skip') }
                            className = { classes.buttonMargin }
                            labelKey = { 'polls.answer.skip' }
                            onClick = { changingVote ? skipChangeVote : skipAnswer }
                            type = { BUTTON_TYPES.SECONDARY } />
                        <Button
                            accessibilityLabel = { t('polls.answer.submit') }
                            disabled = { isSubmitAnswerDisabled(checkBoxStates) }
                            labelKey = { 'polls.answer.submit' }
                            onClick = { submitAnswer } />
                    </>
                }
            </div>
            {
                !pollSaved && canClose && <div className = { classes.endPollContainer }>
                    <button
                        onClick = { closePoll }
                        type = 'button'>
                        {t('polls.results.endPoll')}
                    </button>
                </div>
            }
        </div>
    );
};

/*
 * We apply AbstractPollAnswer to fill in the AbstractProps common
 * to both the web and native implementations.
 */
// eslint-disable-next-line new-cap
export default AbstractPollAnswer(PollAnswer);
