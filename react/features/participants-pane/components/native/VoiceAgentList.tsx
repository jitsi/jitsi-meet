import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextStyle, View } from 'react-native';
import { useSelector } from 'react-redux';

import { IReduxState } from '../../../app/types';
import { getVoiceAgentList } from '../../../voice-agents/functions';

import VoiceAgentItem from './VoiceAgentItem';
import styles from './styles';

/**
 * The voice agents in the meeting. They come from the agents' own state and not from the participants, so an agent
 * is listed whether or not it has a tile, for example while the local participant has not allowed it.
 *
 * @returns {ReactElement|null}
 */
const VoiceAgentList = () => {
    const { t } = useTranslation();
    const agents = useSelector((state: IReduxState) => state['features/voice-agents'].agents);
    const agentList = useMemo(() => getVoiceAgentList(agents), [ agents ]);

    if (agentList.length === 0) {
        return null;
    }

    return (
        <View style = { styles.meetingListContainer }>
            <Text
                accessibilityRole = 'header'
                style = { styles.meetingListDescription as TextStyle }>
                { t('participantsPane.headings.voiceAgents', { count: agentList.length }) }
            </Text>
            {agentList.map(({ id, name }) => (
                <VoiceAgentItem
                    agentId = { id }
                    key = { id }
                    name = { name } />
            ))}
        </View>
    );
};

export default VoiceAgentList;
