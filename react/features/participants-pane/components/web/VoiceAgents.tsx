import React, { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { IReduxState } from '../../../app/types';
import participantsPaneTheme from '../../../base/components/themes/participantsPaneTheme.json';
import useContextMenu from '../../../base/ui/hooks/useContextMenu.web';
import { showOverflowDrawer } from '../../../toolbox/functions.web';
import VoiceAgentContextMenu from '../../../video-menu/components/web/VoiceAgentContextMenu';
import { hasVoiceAgentMenuItems } from '../../../video-menu/functions.web';
import { getVoiceAgentList } from '../../../voice-agents/functions';
import { useParticipantDrawer } from '../../hooks.web';

import VoiceAgentItem from './VoiceAgentItem';

const useStyles = makeStyles()(theme => {
    return {
        heading: {
            ...theme.typography.bodyShortBold,
            color: theme.palette.participantSectionText,

            [`@media(max-width: ${participantsPaneTheme.MD_BREAKPOINT})`]: {
                ...theme.typography.bodyShortBoldLarge
            }
        },

        list: {
            flexShrink: 0,
            margin: `${theme.spacing(3)} 0`
        }
    };
});

/**
 * The voice agents in the meeting. They come from the agents' own state and not from the participants, so an agent
 * is listed whether or not it has a tile, for example while the local participant has not allowed it.
 *
 * @returns {ReactElement|null}
 */
const VoiceAgents = () => {
    const { classes } = useStyles();
    const { t } = useTranslation();
    const agents = useSelector((state: IReduxState) => state['features/voice-agents'].agents);
    const agentList = useMemo(() => getVoiceAgentList(agents), [ agents ]);
    const overflowDrawer = useSelector(showOverflowDrawer);
    const [ lowerMenu, , toggleMenu, menuEnter, menuLeave, raiseContext ] = useContextMenu<string>();
    const [ drawerParticipant, closeDrawer, openDrawerForParticipant ] = useParticipantDrawer();
    const menuAgentId = overflowDrawer ? drawerParticipant?.participantID : raiseContext.entity;
    const showMenu = useSelector((state: IReduxState) => hasVoiceAgentMenuItems(state, menuAgentId));

    // A menu left open while it cannot be shown would come back by itself once it can, e.g. when E2EE is turned off.
    useEffect(() => {
        if (menuAgentId && !showMenu) {
            closeDrawer();
            menuLeave();
            lowerMenu(true);
        }
    }, [ closeDrawer, lowerMenu, menuAgentId, menuLeave, showMenu ]);

    if (agentList.length === 0) {
        return null;
    }

    const heading = t('participantsPane.headings.voiceAgents', { count: agentList.length });

    return (
        <>
            <div
                aria-level = { 2 }
                className = { classes.heading }
                role = 'heading'>
                { heading }
            </div>
            <div
                aria-label = { heading }
                className = { classes.list }
                role = 'list'>
                {agentList.map(({ id, name }) => (
                    <VoiceAgentItem
                        agentId = { id }
                        isHighlighted = { raiseContext.entity === id }
                        key = { id }
                        name = { name }
                        onContextMenu = { toggleMenu(id) }
                        onLeave = { lowerMenu }
                        openDrawerForParticipant = { openDrawerForParticipant }
                        overflowDrawer = { overflowDrawer } />
                ))}
            </div>
            {showMenu && menuAgentId && (
                <VoiceAgentContextMenu
                    agentId = { menuAgentId }
                    closeDrawer = { closeDrawer }
                    drawerParticipant = { drawerParticipant }
                    offsetTarget = { raiseContext.offsetTarget }
                    onEnter = { menuEnter }
                    onLeave = { menuLeave }
                    onSelect = { lowerMenu } />
            )}
        </>
    );
};

export default VoiceAgents;
