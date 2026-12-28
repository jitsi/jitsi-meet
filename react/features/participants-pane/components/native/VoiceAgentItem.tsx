import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleProp, TextStyle, View, ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { useSelector } from 'react-redux';

import { IReduxState } from '../../../app/types';
import Avatar from '../../../base/avatar/components/Avatar';
import { VOICE_AGENT_PARTICIPANT_ICON } from '../../../base/participants/constants';
import { getDominantSpeakerParticipant } from '../../../base/participants/functions';
import { VOICE_AGENT_STATUS_LABELS } from '../../../voice-agents/constants';
import { getVoiceAgentStatus } from '../../../voice-agents/functions';

import styles from './styles';

interface IProps {

    /**
     * The agent id.
     */
    agentId: string;

    /**
     * The agent's name.
     */
    name: string;
}

/**
 * A voice agent in the participants pane. It has none of a participant's controls: an agent has no microphone or
 * camera to moderate, no role and no hand to raise.
 *
 * @param {IProps} props - The props of the component.
 * @returns {ReactElement}
 */
const VoiceAgentItem = ({ agentId, name }: IProps) => {
    const { t } = useTranslation();
    const isDominantSpeaker = useSelector((state: IReduxState) => getDominantSpeakerParticipant(state)?.id === agentId);
    const status = useSelector((state: IReduxState) => getVoiceAgentStatus(state, agentId, isDominantSpeaker));

    // There are no audio levels on mobile, and the dominant speaker stays so in silence: do not claim it is speaking.
    const label = t(status === 'speaking'
        ? 'participantsPane.indicators.audioDominantSpeaker'
        : VOICE_AGENT_STATUS_LABELS[status]);

    return (
        <View
            accessibilityLabel = { `${name}, ${label}` }
            accessible = { true }
            style = { styles.participantContainer as StyleProp<ViewStyle> }>
            <View style = { styles.participantContent as StyleProp<ViewStyle> }>
                <Avatar
                    displayName = { name }
                    size = { 32 }
                    url = { VOICE_AGENT_PARTICIPANT_ICON } />
                <View>
                    <View style = { styles.participantNameContainer as StyleProp<ViewStyle> }>
                        <Text
                            numberOfLines = { 1 }
                            style = { styles.participantName as StyleProp<TextStyle> }>
                            { name }
                        </Text>
                    </View>
                    <Text style = { styles.voiceAgentStatus as StyleProp<TextStyle> }>
                        { label }
                    </Text>
                </View>
            </View>
        </View>
    );
};

export default VoiceAgentItem;
