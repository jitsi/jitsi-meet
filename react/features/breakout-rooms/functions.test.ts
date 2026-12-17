import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { IConfig } from '../base/config/configType';

import { getBreakoutRoomsConfig, getRoomsInfo } from './functions';

// The real modules pull in lib-jitsi-meet, i18n and the legacy UI. The mocks have only the functions that the tests
// need, and one fails only when another name of it is read, not when ./functions imports it.
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: any) => state['features/base/conference'].conference
}));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: (state: any) => state['features/base/participants'].local,
    getParticipantById: (state: any, id: string) => {
        const { local, remote } = state['features/base/participants'];

        return local.id === id ? local : remote.get(id);
    }
}));

/**
 * Creates a redux state with the given config.
 *
 * @param {IConfig} config - The config.
 * @returns {IReduxState}
 */
function createState(config: IConfig): IReduxState {
    return { 'features/base/config': config } as unknown as IReduxState;
}

describe('getBreakoutRoomsConfig', () => {
    it('returns the same empty config on every call when breakoutRooms is not configured', () => {
        const first = getBreakoutRoomsConfig(createState({}));
        const second = getBreakoutRoomsConfig(createState({}));

        expect(first).toEqual({});
        expect(second).toBe(first);
        expect(Object.isFrozen(first)).toBe(true);
    });

    it('returns the configured breakoutRooms unchanged', () => {
        const breakoutRooms = {
            hideAddRoomButton: true,
            hideAutoAssignButton: false,
            hideJoinRoomButton: true
        };

        const config = getBreakoutRoomsConfig(createState({ breakoutRooms }));

        expect(config).toBe(breakoutRooms);
        expect(config).toEqual({
            hideAddRoomButton: true,
            hideAutoAssignButton: false,
            hideJoinRoomButton: true
        });
    });
});

describe('getRoomsInfo', () => {
    const MAIN_ROOM_JID = 'room@muc.example.com';
    const BREAKOUT_ROOM_JID = 'breakout-1@breakout.example.com';

    interface ITestParticipant {
        audioMuted?: boolean;
        hidden?: boolean;
        hiddenFromRecorder?: boolean;
        id: string;
        jigasi?: boolean;
        videoMuted?: boolean;
    }

    /**
     * Creates a redux state with a local participant and the given remote ones, all in the main room.
     *
     * @param {Object} options - What is in the state.
     * @param {boolean} options.iAmRecorder - Whether the local participant is a recorder.
     * @param {ITestParticipant[]} options.remote - The remote participants in the main room.
     * @param {string[]} options.inBreakoutRoom - The ids of participants in a breakout room. The state has breakout
     * rooms only when this is set.
     * @returns {IReduxState}
     */
    function createRoomsState({ iAmRecorder = false, inBreakoutRoom, remote }: {
        iAmRecorder?: boolean;
        inBreakoutRoom?: string[];
        remote: ITestParticipant[];
    }): IReduxState {
        const conferenceParticipants = remote.map(p => {
            return {
                getDisplayName: () => `name-${p.id}`,
                getId: () => p.id,
                getJid: () => `${MAIN_ROOM_JID}/${p.id}`,
                getProperty: (name: string) => name === 'features_jigasi' ? p.jigasi : undefined,
                getRole: () => 'participant',
                isAudioMuted: () => Boolean(p.audioMuted),
                isHidden: () => Boolean(p.hidden),
                isHiddenFromRecorder: () => Boolean(p.hiddenFromRecorder),
                isVideoMuted: () => Boolean(p.videoMuted)
            };
        });
        const toRoomParticipants = (roomJid: string, ids: string[]) => Object.fromEntries(ids.map(id => [
            `${roomJid}/${id}`,
            {
                displayName: `name-${id}`,
                jid: `${id}@example.com/resource`,
                role: 'participant'
            }
        ]));

        return {
            'features/base/conference': {
                conference: {
                    getParticipantById: (id: string) => conferenceParticipants.find(p => p.getId() === id),
                    getParticipants: () => conferenceParticipants,
                    room: {
                        myroomjid: `${MAIN_ROOM_JID}/local`,
                        roomjid: MAIN_ROOM_JID
                    }
                }
            },
            'features/base/config': { iAmRecorder },
            'features/base/jwt': {},
            'features/base/participants': {
                local: {
                    id: 'local',
                    name: 'name-local',
                    role: 'participant'
                },
                remote: new Map(remote.map(({ id }) => [ id, { id } ]))
            },
            'features/breakout-rooms': {
                rooms: inBreakoutRoom ? {
                    'breakout-1': {
                        id: 'breakout-1',
                        jid: BREAKOUT_ROOM_JID,
                        participants: toRoomParticipants(BREAKOUT_ROOM_JID, inBreakoutRoom)
                    },
                    room: {
                        id: 'room',
                        isMainRoom: true,
                        jid: MAIN_ROOM_JID,
                        participants: toRoomParticipants(MAIN_ROOM_JID, [ 'local', ...remote.map(p => p.id) ])
                    }
                } : {}
            }
        } as unknown as IReduxState;
    }

    const getMainRoomParticipants = (state: IReduxState, includeHidden?: boolean) =>
        getRoomsInfo(state, includeHidden).rooms.find(r => r.isMainRoom)?.participants ?? [];

    // The server sends the list of the rooms only when there are breakout rooms, so the info comes from another place
    // with them than without them.
    describe.each([
        [ 'without breakout rooms', undefined ],
        [ 'with breakout rooms', [ 'other' ] ]
    ])('%s', (_, inBreakoutRoom) => {
        it('has the mute state and the jigasi flag of the remote participants', () => {
            const participants = getMainRoomParticipants(createRoomsState({
                inBreakoutRoom,
                remote: [
                    { id: 'muted', audioMuted: true, videoMuted: true },
                    { id: 'audio-muted', audioMuted: true },
                    { id: 'jigasi', jigasi: true }
                ]
            }));

            expect(participants.map(p => p.id)).toEqual([ 'local', 'muted', 'audio-muted', 'jigasi' ]);
            expect(participants.slice(1)).toMatchObject([
                { audioMuted: true, isHidden: false, isJigasi: false, videoMuted: true },
                { audioMuted: true, isHidden: false, isJigasi: false, videoMuted: false },
                { audioMuted: false, isHidden: false, isJigasi: true, videoMuted: false }
            ]);
        });

        it('has the hidden participants only when asked for them', () => {
            const state = createRoomsState({
                inBreakoutRoom,
                remote: [ { id: 'visible' }, { id: 'transcriber', hidden: true } ]
            });

            expect(getMainRoomParticipants(state).map(p => p.id)).toEqual([ 'local', 'visible' ]);

            const all = getMainRoomParticipants(state, true);

            expect(all.map(p => p.id)).toEqual([ 'local', 'visible', 'transcriber' ]);
            expect(all.map(p => Boolean(p.isHidden))).toEqual([ false, false, true ]);
        });

        it('marks a participant hidden from the recorder as hidden only for a recorder', () => {
            const remote = [ { id: 'shy', hiddenFromRecorder: true } ];

            expect(getMainRoomParticipants(createRoomsState({ iAmRecorder: true, inBreakoutRoom, remote }))[1])
                .toMatchObject({ id: 'shy', isHidden: true });
            expect(getMainRoomParticipants(createRoomsState({ inBreakoutRoom, remote }))[1])
                .toMatchObject({ id: 'shy', isHidden: false });
        });
    });

    it('lists the participants in another room without what only their conference knows', () => {
        const { rooms } = getRoomsInfo(createRoomsState({
            inBreakoutRoom: [ 'other' ],
            remote: []
        }));
        const [ other ] = rooms.find(r => !r.isMainRoom)?.participants ?? [];

        expect(other).toMatchObject({ displayName: 'name-other', id: `${BREAKOUT_ROOM_JID}/other` });
        expect(other).not.toHaveProperty('audioMuted');
        expect(other).not.toHaveProperty('isHidden');
    });
});
