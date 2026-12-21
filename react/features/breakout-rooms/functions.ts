import { find } from 'lodash-es';

import { IStateful } from '../base/app/types';
import { getCurrentConference } from '../base/conference/functions';
import { IConfig } from '../base/config/configType';
import {
    getLocalParticipant,
    getParticipantById,
    getParticipantCount,
    isLocalParticipantModerator
} from '../base/participants/functions';
import { IJitsiParticipant } from '../base/participants/types';
import { toState } from '../base/redux/functions';

import { FEATURE_KEY } from './constants';
import { IRoom, IRoomInfo, IRoomInfoParticipant, IRooms, IRoomsInfo } from './types';

/**
 * Returns the rooms object for breakout rooms.
 *
 * @param {IStateful} stateful - The redux store, the redux
 * {@code getState} function, or the redux state itself.
 * @returns {Object} Object of rooms.
 */
export const getBreakoutRooms = (stateful: IStateful): IRooms => toState(stateful)[FEATURE_KEY].rooms;

/**
 * Returns the main room.
 *
 * @param {IStateful} stateful - The redux store, the redux
 * {@code getState} function, or the redux state itself.
 * @returns {IRoom|undefined} The main room object, or undefined.
 */
export const getMainRoom = (stateful: IStateful) => {
    const rooms = getBreakoutRooms(stateful);

    return find(rooms, room => Boolean(room.isMainRoom));
};

/**
 * Returns the part of the room info of a participant that only the conference knows.
 *
 * @param {IJitsiParticipant} participant - The participant.
 * @param {boolean} iAmRecorder - Whether the local participant is a recorder.
 * @returns {Object}
 */
const getConferenceParticipantInfo = (participant: IJitsiParticipant, iAmRecorder?: boolean) => {
    return {
        isJigasi: participant.getProperty('features_jigasi') === true,

        // A participant can be hidden because it's a transcriber or Jibri using
        // the hidden domain, or it can be a user hidden from the recorder.
        isHidden: participant.isHidden() || (iAmRecorder && participant.isHiddenFromRecorder()),
        audioMuted: participant.isAudioMuted(),
        videoMuted: participant.isVideoMuted()
    };
};

/**
 * Returns the rooms info. The mute state and the isHidden and isJigasi flags are known only for the remote participants
 * in the same room as the local participant.
 *
 * @param {IStateful} stateful - The redux store, the redux.
 * @param {boolean} includeHidden - Whether to include hidden participants
 * (e.g. Jibri, transcriber) in the result. Defaults to false.
 * @returns {IRoomsInfo} The rooms info.
 */
export const getRoomsInfo = (stateful: IStateful, includeHidden = false) => {
    const state = toState(stateful);
    const localParticipant = getLocalParticipant(stateful);
    const jwtUser = state['features/base/jwt']?.user;
    const localUserContext = jwtUser ? {
        id: jwtUser.id,
        name: jwtUser.name
    } : {
        id: localParticipant?.jwtId,
        name: localParticipant?.name
    };
    const breakoutRooms = getBreakoutRooms(stateful);
    const conference = getCurrentConference(stateful);
    const { iAmRecorder } = state['features/base/config'];

    const initialRoomsInfo = {
        rooms: []
    };

    // only main roomn
    if (!breakoutRooms || Object.keys(breakoutRooms).length === 0) {
        // filter out hidden participants
        const conferenceParticipants = conference?.getParticipants()
            .filter((participant: IJitsiParticipant) => includeHidden || !participant.isHidden());

        let localParticipantInfo;

        if (localParticipant) {
            localParticipantInfo = {
                role: localParticipant.role,
                displayName: localParticipant.name,
                avatarUrl: localParticipant.loadableAvatarUrl,
                id: localParticipant.id,
                userContext: localUserContext
            };
        }

        return {
            ...initialRoomsInfo,
            rooms: [ {
                isMainRoom: true,
                id: conference?.room?.roomjid,
                jid: conference?.room?.myroomjid,
                participants: conferenceParticipants?.length > 0
                    ? [
                        localParticipantInfo,
                        ...conferenceParticipants.map((participantItem: IJitsiParticipant) => {
                            const storeParticipant = getParticipantById(stateful, participantItem.getId());

                            return {
                                jid: participantItem.getJid(),
                                role: participantItem.getRole(),
                                displayName: participantItem.getDisplayName(),
                                avatarUrl: storeParticipant?.loadableAvatarUrl,
                                id: participantItem.getId(),
                                userContext: storeParticipant?.userContext,
                                ...getConferenceParticipantInfo(participantItem, iAmRecorder)
                            } as IRoomInfoParticipant;
                        }) ]
                    : [ localParticipantInfo ]
            } as IRoomInfo ]
        } as IRoomsInfo;
    }

    return {
        ...initialRoomsInfo,
        rooms: Object.keys(breakoutRooms).map(breakoutRoomKey => {
            const breakoutRoomItem = breakoutRooms[breakoutRoomKey];

            return {
                isMainRoom: Boolean(breakoutRoomItem.isMainRoom),
                id: breakoutRoomItem.id,
                jid: breakoutRoomItem.jid,
                participants: Object.keys(breakoutRoomItem.participants ?? {}).flatMap(participantLongId => {
                    const participantItem = breakoutRoomItem.participants[participantLongId];
                    const ids = participantLongId.split('/');
                    const participantId = ids.length > 1 ? ids[1] : participantItem.jid;
                    const storeParticipant = getParticipantById(stateful, participantId);

                    // The list of the rooms comes from the server and has every participant. The conference has only the
                    // remote ones in the current room.
                    const conferenceParticipant: IJitsiParticipant | undefined
                        = conference?.getParticipantById(participantId);

                    if (!includeHidden && conferenceParticipant?.isHidden()) {
                        return [];
                    }

                    // Check if this is the local participant
                    const isLocal = storeParticipant?.id === localParticipant?.id;
                    const userContext = isLocal ? localUserContext : (storeParticipant?.userContext || participantItem.userContext);

                    return [ {
                        jid: participantItem?.jid,
                        role: participantItem?.role,
                        displayName: participantItem?.displayName,
                        avatarUrl: storeParticipant?.loadableAvatarUrl,
                        id: storeParticipant ? storeParticipant.id
                            : participantLongId,
                        userContext,
                        ...conferenceParticipant && getConferenceParticipantInfo(conferenceParticipant, iAmRecorder)
                    } as IRoomInfoParticipant ];
                })
            } as IRoomInfo;
        })
    } as IRoomsInfo;
};

/**
 * Returns the room by Jid.
 *
 * @param {IStateful} stateful - The redux store, the redux
 * {@code getState} function, or the redux state itself.
 * @param {string} roomJid - The jid of the room.
 * @returns {IRoom|undefined} The main room object, or undefined.
 */
export const getRoomByJid = (stateful: IStateful, roomJid: string) => {
    const rooms = getBreakoutRooms(stateful);

    return find(rooms, (room: IRoom) => room.jid === roomJid);
};

/**
 * Returns the id of the current room.
 *
 * @param {IStateful} stateful - The redux store, the redux
 * {@code getState} function, or the redux state itself.
 * @returns {string} Room id or undefined.
 */
export const getCurrentRoomId = (stateful: IStateful) => {
    const conference = getCurrentConference(stateful);

    return conference?.getName();
};

/**
 * Determines whether the local participant is in a breakout room.
 *
 * @param {IStateful} stateful - The redux store, the redux
 * {@code getState} function, or the redux state itself.
 * @returns {boolean}
 */
export const isInBreakoutRoom = (stateful: IStateful) => {
    const conference = getCurrentConference(stateful);

    return conference?.getBreakoutRooms()?.isBreakoutRoom();
};

/**
 * The breakout rooms config when the config has none. It is one shared object, so that selectors which return the
 * config keep returning the same reference and do not re-render their components on every redux action.
 */
const EMPTY_BREAKOUT_ROOMS_CONFIG: Readonly<NonNullable<IConfig['breakoutRooms']>> = Object.freeze({});

/**
 * Returns the breakout rooms config.
 *
 * @param {IStateful} stateful - The redux store, the redux
 * {@code getState} function, or the redux state itself.
 * @returns {Object}
 */
export const getBreakoutRoomsConfig = (stateful: IStateful) => {
    const state = toState(stateful);
    const { breakoutRooms = EMPTY_BREAKOUT_ROOMS_CONFIG } = state['features/base/config'];

    return breakoutRooms;
};

/**
 * Returns whether the add breakout room button is visible.
 *
 * @param {IStateful} stateful - Global state.
 * @returns {boolean}
 */
export const isAddBreakoutRoomButtonVisible = (stateful: IStateful) => {
    const state = toState(stateful);
    const isLocalModerator = isLocalParticipantModerator(state);
    const { conference } = state['features/base/conference'];
    const isBreakoutRoomsSupported = conference?.getBreakoutRooms()?.isSupported();
    const { hideAddRoomButton } = getBreakoutRoomsConfig(state);

    return isLocalModerator && isBreakoutRoomsSupported && !hideAddRoomButton;
};

/**
 * Returns whether the auto assign participants to breakout rooms button is visible.
 *
 * @param {IStateful} stateful - Global state.
 * @returns {boolean}
 */
export const isAutoAssignParticipantsVisible = (stateful: IStateful) => {
    const state = toState(stateful);
    const rooms = getBreakoutRooms(state);
    const inBreakoutRoom = isInBreakoutRoom(state);
    const isLocalModerator = isLocalParticipantModerator(state);
    const participantsCount = getParticipantCount(state);
    const { hideAutoAssignButton } = getBreakoutRoomsConfig(state);

    return !inBreakoutRoom
        && isLocalModerator
        && participantsCount > 2
        && Object.keys(rooms).length > 1
        && !hideAutoAssignButton;
};

/**
 * Returns whether the local participant may join the given room by themselves. Returning to the main room is always
 * allowed. When the main room restricts joining breakout rooms, only a moderator can join one, and another participant
 * joins the room that a moderator moves them to.
 *
 * @param {IStateful} stateful - Global state.
 * @param {IRoom} room - The room to join.
 * @returns {boolean}
 */
export const isBreakoutRoomJoinAllowed = (stateful: IStateful, room?: IRoom) => {
    const state = toState(stateful);

    return Boolean(room?.isMainRoom) || !state[FEATURE_KEY].joinRestricted || isLocalParticipantModerator(state);
};
