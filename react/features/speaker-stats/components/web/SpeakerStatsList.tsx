import React from 'react';
import { useTranslation } from 'react-i18next';
import { makeStyles } from 'tss-react/mui';

import { MOBILE_BREAKPOINT } from '../../constants';
import abstractSpeakerStatsList from '../AbstractSpeakerStatsList';

import SpeakerStatsItem from './SpeakerStatsItem';

const useStyles = makeStyles()(theme => {
    return {
        list: {
            paddingTop: 90,
            '& .item': {
                height: theme.spacing(7),
                [theme.breakpoints.down(MOBILE_BREAKPOINT)]: {
                    height: theme.spacing(8)
                },
                '& .has-left': {
                    color: theme.palette.speakerStatsLabelText
                },
                '& .avatar': {
                    marginRight: theme.spacing(3)
                },
                '& .time': {
                    padding: '2px 4px',
                    borderRadius: '4px',
                    ...theme.typography.labelBold,
                    [theme.breakpoints.down(MOBILE_BREAKPOINT)]: {
                        ...theme.typography.bodyShortRegularLarge
                    },
                    backgroundColor: theme.palette.speakerStatsRowBackground
                },
                '& .display-name': {
                    userSelect: 'text',
                    ...theme.typography.bodyShortRegular,
                    [theme.breakpoints.down(MOBILE_BREAKPOINT)]: {
                        ...theme.typography.bodyShortRegularLarge
                    }
                },
                '& .dominant': {
                    backgroundColor: theme.palette.speakerStatsSuccessBar
                }
            }

        }
    };
});

/**
 * Component that renders the list of speaker stats.
 *
 * @returns {React$Element<any>}
 */
const SpeakerStatsList = () => {
    const { classes } = useStyles();
    const { t } = useTranslation();
    const items = abstractSpeakerStatsList(SpeakerStatsItem);

    return (
        <div className = { classes.list }>
            <div className = 'separator' />
            <div
                aria-label = { t('speakerStats.participantsList') }
                role = 'list'>
                {items}
            </div>
        </div>
    );
};

export default SpeakerStatsList;
