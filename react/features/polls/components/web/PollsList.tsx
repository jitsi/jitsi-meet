import React, { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { IReduxState } from '../../../app/types';
import Icon from '../../../base/icons/components/Icon';
import { IconMessage } from '../../../base/icons/svg';
import { browser } from '../../../base/lib-jitsi-meet';

import PollItem from './PollItem';

const useStyles = makeStyles()(theme => {
    return {
        container: {
            height: '100%',
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'column'
        },
        emptyIcon: {
            width: '100px',
            padding: '16px',

            '& svg': {
                width: '100%',
                height: 'auto'
            }
        },
        emptyMessage: {
            ...theme.typography.bodyLongBold,
            color: theme.palette.pollsSubtitle,
            padding: '0 24px',
            textAlign: 'center'
        }
    };
});

interface IPollListProps {
    setCreateMode: (mode: boolean) => void;
}

const PollsList = ({ setCreateMode }: IPollListProps) => {
    const { t } = useTranslation();
    const { classes, theme } = useStyles();
    const { polls } = useSelector((state: IReduxState) => state['features/polls']);

    const pollListEndRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = useCallback(() => {
        if (pollListEndRef.current) {
            // Safari does not support options
            const param = browser.isSafari()
                ? false : {
                    behavior: 'smooth' as const,
                    block: 'end' as const,
                    inline: 'nearest' as const
                };

            pollListEndRef.current.scrollIntoView(param);
        }
    }, [ pollListEndRef.current ]);

    const listPolls = Object.keys(polls);
    const pollIdsKey = listPolls.join(',');

    const previousPollIdsKeyRef = useRef('');

    useEffect(() => {
        const previousIds = previousPollIdsKeyRef.current
            ? previousPollIdsKeyRef.current.split(',')
            : [];
        const nextIds = pollIdsKey ? pollIdsKey.split(',') : [];

        previousPollIdsKeyRef.current = pollIdsKey;

        if (nextIds.some(id => !previousIds.includes(id))) {
            scrollToBottom();
        }
    }, [ pollIdsKey, scrollToBottom ]);

    return (
        <>
            {listPolls.length === 0
                ? <div className = { classes.container }>
                    <Icon
                        className = { classes.emptyIcon }
                        color = { theme.palette.icon03 }
                        src = { IconMessage } />
                    <span className = { classes.emptyMessage }>{t('polls.results.empty')}</span>
                </div>
                : listPolls.map((id, index) => (
                    <PollItem
                        key = { id }
                        pollId = { id }
                        ref = { listPolls.length - 1 === index ? pollListEndRef : null }
                        setCreateMode = { setCreateMode } />
                ))}
        </>
    );
};

export default PollsList;
