import React from 'react';
import { useTranslation } from 'react-i18next';
import { keyframes } from 'tss-react';
import { makeStyles } from 'tss-react/mui';

import { VOICE_AGENT_STATUS_LABELS } from '../../constants';
import { VoiceAgentStatus as Status } from '../../types';

interface IProps {

    /**
     * The status to show.
     */
    status: Status;
}

/**
 * How far into the animation each bar of the speaking mark starts, so that they move out of step.
 */
const BAR_DELAYS = [ '-0.9s', '-0.3s', '-0.6s', '0s' ];

const useStyles = makeStyles()(theme => {
    return {
        container: {
            ...theme.typography.labelRegular,
            alignItems: 'center',
            color: theme.palette.participantSectionText,
            display: 'flex'
        },

        text: {
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
        },

        bars: {
            alignItems: 'center',
            display: 'flex',
            flexShrink: 0,
            gap: '2px',
            height: '12px',
            marginLeft: theme.spacing(2)
        },

        bar: {
            animation: `${keyframes`
                0%, 100% {
                    transform: scaleY(0.35);
                }
                50% {
                    transform: scaleY(1);
                }
            `} 0.9s ease-in-out infinite`,
            backgroundColor: theme.palette.action01,
            borderRadius: '1px',
            height: '100%',
            width: '2px',

            '@media (prefers-reduced-motion: reduce)': {
                animation: 'none'
            }
        }
    };
});

/**
 * What a voice agent is doing, as a line of text with a mark while it speaks.
 *
 * @param {IProps} props - The props of the component.
 * @returns {ReactElement}
 */
const VoiceAgentStatus = ({ status }: IProps) => {
    const { classes } = useStyles();
    const { t } = useTranslation();

    return (
        <div className = { classes.container }>
            <span className = { classes.text }>{ t(VOICE_AGENT_STATUS_LABELS[status]) }</span>
            {status === 'speaking' && (
                <span
                    aria-hidden = { true }
                    className = { classes.bars }>
                    {BAR_DELAYS.map(animationDelay => (
                        <span
                            className = { classes.bar }
                            key = { animationDelay }
                            style = {{ animationDelay }} />
                    ))}
                </span>
            )}
        </div>
    );
};

export default VoiceAgentStatus;
