import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { IReduxState } from '../../../app/types';
import Avatar from '../../../base/avatar/components/Avatar';
import { MEDIA_TYPE } from '../../../base/media/constants';
import { VOICE_AGENT_PARTICIPANT_ICON } from '../../../base/participants/constants';
import { getTrackByMediaTypeAndParticipant } from '../../../base/tracks/functions.web';
import { useIsSpeaking } from '../../../base/tracks/hooks.web';
import ListItem from '../../../base/ui/components/web/ListItem';
import { hasVoiceAgentMenuItems } from '../../../video-menu/functions.web';
import VoiceAgentStatus from '../../../voice-agents/components/web/VoiceAgentStatus';
import { VOICE_AGENT_SPEAKING_HOLD_MS } from '../../../voice-agents/constants';
import { getVoiceAgentStatus } from '../../../voice-agents/functions';
import { ACTION_TRIGGER } from '../../constants';

import ParticipantActionEllipsis from './ParticipantActionEllipsis';

interface IProps {

    /**
     * The agent id.
     */
    agentId: string;

    /**
     * Whether the agent's context menu is open.
     */
    isHighlighted: boolean;

    /**
     * The agent's name.
     */
    name: string;

    /**
     * Opens or closes the agent's context menu.
     */
    onContextMenu: () => void;

    /**
     * Callback for the mouse leaving this item.
     */
    onLeave: () => void;

    /**
     * Opens the drawer with the agent's menu.
     */
    openDrawerForParticipant: (agent: { displayName: string; participantID: string; }) => void;

    /**
     * Whether the menu opens in a drawer.
     */
    overflowDrawer: boolean;
}

const useStyles = makeStyles()(theme => {
    return {
        avatar: {
            marginRight: theme.spacing(3)
        },

        name: {
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
        }
    };
});

/**
 * A voice agent in the participants pane. It has none of a participant's controls: an agent has no microphone or
 * camera to moderate, no role and no hand to raise.
 *
 * @param {IProps} props - The props of the component.
 * @returns {ReactElement}
 */
const VoiceAgentItem = ({
    agentId,
    isHighlighted,
    name,
    onContextMenu,
    onLeave,
    openDrawerForParticipant,
    overflowDrawer
}: IProps) => {
    const { classes } = useStyles();
    const { t } = useTranslation();
    const audioTrack = useSelector((state: IReduxState) =>
        getTrackByMediaTypeAndParticipant(state['features/base/tracks'], MEDIA_TYPE.AUDIO, agentId));
    const isSpeaking = useIsSpeaking(audioTrack, VOICE_AGENT_SPEAKING_HOLD_MS);
    const status = useSelector((state: IReduxState) => getVoiceAgentStatus(state, agentId, isSpeaking));
    const hasMenu = useSelector((state: IReduxState) => hasVoiceAgentMenuItems(state, agentId));

    const openDrawer = useCallback(() => openDrawerForParticipant({
        displayName: name,
        participantID: agentId
    }), [ agentId, name, openDrawerForParticipant ]);

    return (
        <ListItem
            actions = { hasMenu && !overflowDrawer && (
                <ParticipantActionEllipsis
                    accessibilityLabel = { t('participantsPane.actions.moreParticipantOptions') }
                    onClick = { onContextMenu }
                    participantID = { agentId } />
            ) }
            icon = {
                <Avatar
                    className = { classes.avatar }
                    displayName = { name }
                    size = { 32 }
                    url = { VOICE_AGENT_PARTICIPANT_ICON } />
            }
            id = { `participant-item-${agentId}` }
            isHighlighted = { isHighlighted }
            onClick = { hasMenu && overflowDrawer ? openDrawer : undefined }
            onMouseLeave = { onLeave }
            textChildren = {
                <>
                    <div className = { classes.name }>{ name }</div>
                    <VoiceAgentStatus status = { status } />
                </>
            }
            trigger = { ACTION_TRIGGER.HOVER } />
    );
};

export default VoiceAgentItem;
