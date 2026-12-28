import React from 'react';
import { makeStyles } from 'tss-react/mui';

import Icon from '../../../base/icons/components/Icon';
import { IconArrowDown, IconArrowUp } from '../../../base/icons/svg';
import AbstractPollResults, { AbstractProps } from '../AbstractPollResults';

const useStyles = makeStyles()(theme => {
    return {
        container: {
            margin: '24px',
            padding: '16px',
            backgroundColor: theme.palette.pollsBackground,
            borderRadius: '8px',
            wordBreak: 'break-word'
        },
        header: {
            marginBottom: '16px'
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
        resultList: {
            listStyleType: 'none',
            margin: 0,
            padding: 0,

            '& li': {
                marginBottom: '16px'
            }
        },
        answerName: {
            display: 'flex',
            flexShrink: 1,
            overflowWrap: 'anywhere',
            ...theme.typography.bodyShortRegular,
            color: theme.palette.pollsAnswer,
            marginBottom: '4px'
        },
        answerResultContainer: {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            minWidth: '10em'
        },
        barContainer: {
            backgroundColor: theme.palette.pollsBarBackground,
            borderRadius: '4px',
            height: '6px',
            maxWidth: '160px',
            width: '158px',
            flexGrow: 1,
            marginTop: '2px'
        },
        bar: {
            height: '6px',
            borderRadius: '4px',
            backgroundColor: theme.palette.action01
        },
        voteCount: {
            flex: 1,
            textAlign: 'right',
            ...theme.typography.bodyShortBold,
            color: theme.palette.pollsBarPercentage
        },
        voters: {
            margin: 0,
            marginTop: '4px',
            listStyleType: 'none',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: theme.palette.pollsVotersBackground,
            borderRadius: theme.shape.borderRadius,
            padding: '8px 16px',

            '& li': {
                ...theme.typography.bodyShortRegular,
                color: theme.palette.pollsVotersText,
                margin: 0,
                marginBottom: '2px',

                '&:last-of-type': {
                    marginBottom: 0
                }
            }
        },
        buttonsContainer: {
            display: 'flex',
            justifyContent: 'space-between',

            '& button': {
                border: 0,
                backgroundColor: 'transparent',
                ...theme.typography.bodyShortRegular,
                color: theme.palette.link01
            }
        },
        detailsButton: {
            alignItems: 'center',
            display: 'flex',
            gap: '4px'
        }
    };
});

/**
 * Component that renders the poll results.
 *
 * @param {Props} props - The passed props.
 * @returns {React.Node}
 */
const PollResults = ({
    answers,
    canClose,
    changeVote,
    closePoll,
    closed,
    creatorName,
    haveVoted,
    pollId,
    question,
    showDetails,
    t,
    toggleIsDetailed
}: AbstractProps) => {
    const { classes, theme } = useStyles();

    return (
        <div
            className = { classes.container }
            id = { `poll-${pollId}` }>
            <div className = { classes.header }>
                <h2 className = { classes.question }>
                    {question}
                </h2>
                <p className = { classes.creator }>
                    {t('polls.by', { name: creatorName })}
                </p>
                {
                    closed && <p className = { classes.creator }>
                        {t('polls.results.closed')}
                    </p>
                }
            </div>
            <ul className = { classes.resultList }>
                {answers.map(({ name, percentage, voters, voterCount }, index) =>
                    (<li key = { index }>
                        <p
                            className = { classes.answerName }
                            id = { `poll-result-name-${pollId}-${index}` }>
                            {name}
                        </p>
                        <div
                            className = { classes.answerResultContainer }
                            id = { `poll-result-${pollId}-${index}` }>
                            <div
                                aria-labelledby = { `poll-result-name-${pollId}-${index}` }
                                aria-valuemax = { 100 }
                                aria-valuemin = { 0 }
                                aria-valuenow = { percentage }
                                aria-valuetext = { t('polls.results.value', {
                                    percent: percentage,
                                    votes: voterCount
                                }) }
                                className = { classes.barContainer }
                                role = 'progressbar'>
                                <div
                                    className = { classes.bar }
                                    style = {{ width: `${percentage}%` }} />
                            </div>
                            <p
                                aria-hidden = 'true'
                                className = { classes.voteCount }>
                                {voterCount} ({percentage}%)
                            </p>
                        </div>
                        {showDetails && voters && voterCount > 0 && (
                            <ul
                                aria-label = { t('polls.results.voters', { answer: name }) }
                                className = { classes.voters }>
                                { voters.map(voter =>
                                    <li key = { voter.id }>{ voter.name }</li>
                                )}
                            </ul>
                        )}
                    </li>)
                )}
            </ul>
            <div className = { classes.buttonsContainer }>
                <button
                    aria-expanded = { showDetails }
                    className = { classes.detailsButton }
                    onClick = { toggleIsDetailed }>
                    {t('polls.results.details')}
                    <Icon
                        color = { theme.palette.link01 }
                        size = { 16 }
                        src = { showDetails ? IconArrowUp : IconArrowDown } />
                </button>
                {
                    !closed && <button
                        onClick = { changeVote }>
                        {haveVoted ? t('polls.results.changeVote') : t('polls.results.vote')}
                    </button>
                }
                {
                    canClose && <button
                        onClick = { closePoll }>
                        {t('polls.results.endPoll')}
                    </button>
                }
            </div>
        </div>
    );
};

/*
 * We apply AbstractPollResults to fill in the AbstractProps common
 * to both the web and native implementations.
 */
// eslint-disable-next-line new-cap
export default AbstractPollResults(PollResults);
