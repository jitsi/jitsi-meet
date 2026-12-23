import React, { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector, useStore } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { IReduxState } from '../../../../../app/types';
import { isMobileBrowser } from '../../../../../base/environment/utils';
import { isLocalParticipantModerator } from '../../../../../base/participants/functions';
import { equals } from '../../../../../base/redux/functions';
import useContextMenu from '../../../../../base/ui/hooks/useContextMenu.web';
import {
    getBreakoutRooms,
    getBreakoutRoomsConfig,
    getCurrentRoomId,
    isAutoAssignParticipantsVisible,
    isBreakoutRoomJoinAllowed,
    isInBreakoutRoom
} from '../../../../../breakout-rooms/functions';
import { IRoom } from '../../../../../breakout-rooms/types';

import { AutoAssignButton } from './AutoAssignButton';
import { CollapsibleRoom } from './CollapsibleRoom';
import JoinActionButton from './JoinQuickActionButton';
import { LeaveButton } from './LeaveButton';
import RoomActionEllipsis from './RoomActionEllipsis';
import { RoomContextMenu } from './RoomContextMenu';
import { RoomParticipantContextMenu } from './RoomParticipantContextMenu';

interface IProps {

    /**
     * Participants search string.
     */
    searchString: string;
}

const useStyles = makeStyles()(theme => {
    return {
        topMargin: {
            marginTop: theme.spacing(3)
        }
    };
});

export const RoomList = ({ searchString }: IProps) => {
    const { classes } = useStyles();
    const { t } = useTranslation();
    const currentRoomId = useSelector(getCurrentRoomId);
    const breakoutRooms = useSelector(getBreakoutRooms, equals);
    const rooms = useMemo(() => Object.values(breakoutRooms)
        .filter((room: IRoom) => room.id !== currentRoomId)
        .sort((p1?: IRoom, p2?: IRoom) => (p1?.name || '').localeCompare(p2?.name || '')),
    [ breakoutRooms, currentRoomId ]);
    const inBreakoutRoom = useSelector(isInBreakoutRoom);
    const isLocalModerator = useSelector(isLocalParticipantModerator);
    const showAutoAssign = useSelector(isAutoAssignParticipantsVisible);

    // Select only the flag, so the list, with every room and its participants, re-renders only when the flag changes.
    const hideJoinRoomButton = useSelector((state: IReduxState) => getBreakoutRoomsConfig(state).hideJoinRoomButton);
    const store = useStore();
    const [ lowerMenu, raiseMenu, toggleMenu, menuEnter, menuLeave, raiseContext ] = useContextMenu<IRoom>();
    const [ lowerParticipantMenu, raiseParticipantMenu, toggleParticipantMenu,
        participantMenuEnter, participantMenuLeave, raiseParticipantContext ] = useContextMenu<{
        jid: string;
        participantName: string;
        room: IRoom;
    }>();
    const onRaiseMenu = useCallback(room => (target: HTMLElement) => {
        // Joining is the only action of a participant who is not a moderator, thus with the join restriction the menu
        // of a breakout room would be empty.
        if (isBreakoutRoomJoinAllowed(store.getState(), room)) {
            raiseMenu(room, target);
        }
    }, [ raiseMenu, store ]);

    // The menu keeps the room object it was opened with, while the store replaces that object whenever the room
    // changes, for example when someone joins it. So the menu shows the room as it is now, found by its id.
    const menuRoom = useMemo(() => raiseContext.entity && rooms.find(r => r.id === raiseContext.entity?.id),
        [ raiseContext, rooms ]);

    // toggleMenu closes the menu only for the object it was opened with, which may be an older copy of the room.
    const toggleRoomMenu = (room: IRoom) =>
        toggleMenu(raiseContext.entity?.id === room.id ? raiseContext.entity : room);

    // close the menu when the room vanishes
    useEffect(() => {
        if (raiseContext.entity && !rooms.some(r => r.id === raiseContext.entity?.id)) {
            lowerMenu();
        }
    }, [ raiseContext, rooms, lowerMenu ]);

    return (
        <>
            {inBreakoutRoom && <LeaveButton className = { classes.topMargin } />}
            {showAutoAssign && <AutoAssignButton className = { classes.topMargin } />}
            <div
                aria-label = { t('breakoutRooms.breakoutList', 'breakout list') }
                className = { classes.topMargin }
                id = 'breakout-rooms-list'
                role = 'list'>
                {rooms.map(room => (
                    <React.Fragment key = { room.id }>
                        <CollapsibleRoom
                            isHighlighted = { raiseContext.entity?.id === room.id }
                            lowerParticipantMenu = { lowerParticipantMenu }
                            onRaiseMenu = { onRaiseMenu(room) }
                            participantContextEntity = { raiseParticipantContext.entity }
                            raiseParticipantContextMenu = { raiseParticipantMenu }
                            room = { room }
                            searchString = { searchString }
                            toggleParticipantMenu = { toggleParticipantMenu }>
                            {!isMobileBrowser() && <>
                                {!hideJoinRoomButton && <JoinActionButton room = { room } />}
                                {isLocalModerator && !room.isMainRoom
                                    && <RoomActionEllipsis onClick = { toggleRoomMenu(room) } />}
                            </>}
                        </CollapsibleRoom>
                    </React.Fragment>
                ))}
            </div>
            <RoomContextMenu
                onEnter = { menuEnter }
                onLeave = { menuLeave }
                onSelect = { lowerMenu }
                { ...raiseContext }
                entity = { menuRoom } />
            <RoomParticipantContextMenu
                onEnter = { participantMenuEnter }
                onLeave = { participantMenuLeave }
                onSelect = { lowerParticipantMenu }
                { ...raiseParticipantContext } />
        </>
    );
};
