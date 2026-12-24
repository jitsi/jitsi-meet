import { describe, expect, it } from 'vitest';

import './testMocks';
import { IReduxState, IStore } from '../../app/types';
import { MEDIA_TYPE, VIDEO_TYPE } from '../media/constants';
import { ITrack } from '../tracks/types';

import { LOCAL_PARTICIPANT_DEFAULT_ID, PARTICIPANT_ROLE } from './constants';
import {
    getLocalParticipant,
    getLocalScreenShareParticipant,
    getNormalizedDisplayName,
    getParticipantById,
    getParticipantByIdOrUndefined,
    getParticipantCount,
    getParticipantDisplayName,
    getRemoteParticipants,
    getScreenshareParticipantIds,
    getVirtualScreenshareParticipantOwnerId,
    isLocalScreenshareParticipant,
    isParticipantModerator,
    isRemoteScreenshareParticipant,
    isScreenShareParticipant,
    isScreenShareParticipantById,
    isSharedVideoParticipant,
    isVoiceAgentParticipant,
    isWhiteboardParticipant
} from './functions';
import { FakeParticipant, IParticipant } from './types';

type IParticipantsState = IReduxState['features/base/participants'];

const createMockState = (partial: {
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/base/participants'?: Partial<IParticipantsState>;
}): IReduxState => partial as unknown as IReduxState;

describe('Participants Functions Unit Tests', () => {
    describe('Participant identity and role checkers', () => {
        it('isLocalScreenshareParticipant identifies local screenshare fake participant', () => {
            const localScreenShare: IParticipant = {
                fakeParticipant: FakeParticipant.LocalScreenShare,
                id: 'local-screenshare',
                local: true
            };
            const regularLocal: IParticipant = {
                id: 'local-user',
                local: true
            };

            expect(isLocalScreenshareParticipant(localScreenShare)).toBe(true);
            expect(isLocalScreenshareParticipant(regularLocal)).toBe(false);
            expect(isLocalScreenshareParticipant(undefined)).toBe(false);
        });

        it('isRemoteScreenshareParticipant identifies remote screenshare fake participant', () => {
            const remoteScreenShare: IParticipant = {
                fakeParticipant: FakeParticipant.RemoteScreenShare,
                id: 'user1-v1',
                local: false
            };
            const regularRemote: IParticipant = {
                id: 'remote-user',
                local: false
            };

            expect(isRemoteScreenshareParticipant(remoteScreenShare)).toBe(true);
            expect(isRemoteScreenshareParticipant(regularRemote)).toBe(false);
            expect(isRemoteScreenshareParticipant(undefined)).toBe(false);
        });

        it('isScreenShareParticipant returns true for either local or remote screenshare', () => {
            const localScreen: IParticipant = {
                fakeParticipant: FakeParticipant.LocalScreenShare,
                id: 'local-screenshare',
                local: true
            };
            const remoteScreen: IParticipant = {
                fakeParticipant: FakeParticipant.RemoteScreenShare,
                id: 'remote-screenshare',
                local: false
            };
            const regularUser: IParticipant = {
                id: 'regular-user',
                local: false
            };

            expect(isScreenShareParticipant(localScreen)).toBe(true);
            expect(isScreenShareParticipant(remoteScreen)).toBe(true);
            expect(isScreenShareParticipant(regularUser)).toBe(false);
        });

        it('identifies shared video, whiteboard, and voice agent fake participants', () => {
            const sharedVideo: IParticipant = {
                fakeParticipant: FakeParticipant.SharedVideo,
                id: 'video-1'
            };
            const whiteboard: IParticipant = {
                fakeParticipant: FakeParticipant.Whiteboard,
                id: 'whiteboard-1'
            };
            const voiceAgent: IParticipant = {
                fakeParticipant: FakeParticipant.Agent,
                id: 'agent-1'
            };

            expect(isSharedVideoParticipant(sharedVideo)).toBe(true);
            expect(isSharedVideoParticipant(whiteboard)).toBe(false);

            expect(isWhiteboardParticipant(whiteboard)).toBe(true);
            expect(isWhiteboardParticipant(sharedVideo)).toBe(false);

            expect(isVoiceAgentParticipant(voiceAgent)).toBe(true);
            expect(isVoiceAgentParticipant(whiteboard)).toBe(false);
        });

        it('isParticipantModerator checks moderator role', () => {
            const moderator: IParticipant = {
                id: 'mod-1',
                role: PARTICIPANT_ROLE.MODERATOR
            };
            const regular: IParticipant = {
                id: 'user-1',
                role: PARTICIPANT_ROLE.PARTICIPANT
            };

            expect(isParticipantModerator(moderator)).toBe(true);
            expect(isParticipantModerator(regular)).toBe(false);
            expect(isParticipantModerator(undefined)).toBe(false);
        });

        it('getVirtualScreenshareParticipantOwnerId returns segment before the first hyphen', () => {
            expect(getVirtualScreenshareParticipantOwnerId('user123-screenshare')).toBe('user123');
            expect(getVirtualScreenshareParticipantOwnerId('abcd1234-v1')).toBe('abcd1234');
            expect(getVirtualScreenshareParticipantOwnerId('user123')).toBe('user123');
        });
    });

    describe('State-based participant lookups', () => {
        const localUser: IParticipant = {
            id: 'local-id',
            local: true,
            name: 'Local User'
        };
        const remoteUser1: IParticipant = {
            id: 'remote1',
            local: false,
            name: 'Alice'
        };
        const remoteUser2: IParticipant = {
            id: 'remote2',
            local: false,
            name: 'Bob'
        };
        const remoteScreenshare: IParticipant = {
            fakeParticipant: FakeParticipant.RemoteScreenShare,
            id: 'remote1-v1',
            local: false,
            name: 'Alice\'s Screen'
        };
        const whiteboardParticipant: IParticipant = {
            fakeParticipant: FakeParticipant.Whiteboard,
            id: 'whiteboard-1',
            local: false,
            name: 'Whiteboard'
        };

        const state = createMockState({
            'features/base/participants': {
                fakeParticipants: new Map([
                    [ 'whiteboard-1', whiteboardParticipant ]
                ]),
                local: localUser,
                localScreenShare: undefined,
                overwrittenNameList: {},
                remote: new Map([
                    [ 'remote1', remoteUser1 ],
                    [ 'remote2', remoteUser2 ],
                    [ 'remote1-v1', remoteScreenshare ],
                    [ 'whiteboard-1', whiteboardParticipant ]
                ]),
                sortedRemoteVirtualScreenshareParticipants: new Map([
                    [ 'remote1-v1', 'Alice\'s Screen' ]
                ])
            }
        });

        it('getLocalParticipant retrieves local participant from state', () => {
            expect(getLocalParticipant(state)).toBe(localUser);
        });

        it('getLocalScreenShareParticipant retrieves localScreenShare from state', () => {
            expect(getLocalScreenShareParticipant(state)).toBeUndefined();

            const stateWithLocalScreen = createMockState({
                'features/base/participants': {
                    localScreenShare: { id: 'local-screen-id' }
                }
            });

            expect(getLocalScreenShareParticipant(stateWithLocalScreen)).toEqual({ id: 'local-screen-id' });
        });

        it('getParticipantById resolves participant by id for local and remote', () => {
            expect(getParticipantById(state, 'local-id')).toBe(localUser);
            expect(getParticipantById(state, 'remote1')).toBe(remoteUser1);
            expect(getParticipantById(state, 'remote2')).toBe(remoteUser2);
            expect(getParticipantById(state, 'unknown-id')).toBeUndefined();
        });

        it('getParticipantByIdOrUndefined safely returns local participant for undefined participant id', () => {
            expect(getParticipantByIdOrUndefined(state, undefined)).toBe(localUser);
            expect(getParticipantByIdOrUndefined(state, 'remote1')).toBe(remoteUser1);
        });

        it('getParticipantCount counts real participants excluding fake participants and virtual screenshares', () => {
            // 4 remote entries - 1 fakeParticipant (whiteboard) - 1 virtual screenshare + 1 local = 3
            expect(getParticipantCount(state)).toBe(3);
        });

        it('getRemoteParticipants returns remote map', () => {
            const remotes = getRemoteParticipants(state);

            expect(remotes.size).toBe(4);
            expect(remotes.get('remote1')).toBe(remoteUser1);
        });

        it('isScreenShareParticipantById checks screenshare participant by ID in state', () => {
            expect(isScreenShareParticipantById(state, 'remote1-v1')).toBe(true);
            expect(isScreenShareParticipantById(state, 'remote1')).toBe(false);
            expect(isScreenShareParticipantById(state, undefined)).toBe(false);
        });
    });

    describe('Display name resolution', () => {
        it('getNormalizedDisplayName normalizes and trims names', () => {
            expect(getNormalizedDisplayName('  Alice Smith  ')).toBe('Alice Smith');
            expect(getNormalizedDisplayName('')).toBeUndefined();
        });

        it('getParticipantDisplayName retrieves user name or appropriate local/remote fallback string', () => {
            const namedLocalState = createMockState({
                'features/base/config': {
                    defaultLocalDisplayName: 'Local Guest',
                    defaultRemoteDisplayName: 'Remote Guest'
                },
                'features/base/participants': {
                    local: { id: LOCAL_PARTICIPANT_DEFAULT_ID, local: true, name: 'John Doe' },
                    remote: new Map([
                        [ 'remote-1', { id: 'remote-1', name: 'Alice' } ],
                        [ 'remote-no-name', { id: 'remote-no-name', name: '' } ]
                    ])
                }
            });

            expect(getParticipantDisplayName(namedLocalState, LOCAL_PARTICIPANT_DEFAULT_ID)).toBe('John Doe');
            expect(getParticipantDisplayName(namedLocalState, 'remote-1')).toBe('Alice');
            expect(getParticipantDisplayName(namedLocalState, 'remote-no-name')).toBe('Remote Guest');
            expect(getParticipantDisplayName(namedLocalState, 'unknown-id')).toBe('Remote Guest');

            const unnamedLocalState = createMockState({
                'features/base/config': {
                    defaultLocalDisplayName: 'Local Guest',
                    defaultRemoteDisplayName: 'Remote Guest'
                },
                'features/base/participants': {
                    local: { id: LOCAL_PARTICIPANT_DEFAULT_ID, local: true, name: '' },
                    remote: new Map()
                }
            });

            expect(getParticipantDisplayName(unnamedLocalState, LOCAL_PARTICIPANT_DEFAULT_ID)).toBe('Local Guest');
        });
    });

    describe('getScreenshareParticipantIds', () => {
        const createTrack = (partial: Partial<ITrack>): ITrack => partial as ITrack;
        const createTracksState = (
                tracks: ITrack[],
                otherValue = 0
        ) => ({
            'features/base/tracks': tracks,
            'features/other': { value: otherValue }
        }) as unknown as IReduxState;

        it('returns only participant IDs for unmuted desktop tracks', () => {
            const state = createTracksState([
                createTrack({
                    mediaType: MEDIA_TYPE.VIDEO,
                    muted: false,
                    participantId: 'desktop-active',
                    videoType: VIDEO_TYPE.DESKTOP
                }),
                createTrack({
                    mediaType: MEDIA_TYPE.VIDEO,
                    muted: true,
                    participantId: 'desktop-muted',
                    videoType: VIDEO_TYPE.DESKTOP
                }),
                createTrack({
                    mediaType: MEDIA_TYPE.VIDEO,
                    muted: false,
                    participantId: 'camera-user',
                    videoType: VIDEO_TYPE.CAMERA
                }),
                createTrack({
                    mediaType: MEDIA_TYPE.AUDIO,
                    muted: false,
                    participantId: 'audio-user'
                })
            ]);

            expect(getScreenshareParticipantIds(state)).toEqual([ 'desktop-active' ]);
        });

        it('preserves array reference across unrelated state updates', () => {
            const activeTracks = [
                createTrack({
                    mediaType: MEDIA_TYPE.VIDEO,
                    muted: false,
                    participantId: 'p1',
                    videoType: VIDEO_TYPE.DESKTOP
                })
            ];
            const state = createTracksState(activeTracks, 0);
            const unrelatedUpdate = createTracksState(activeTracks, 1);

            const initialResult = getScreenshareParticipantIds(state);

            expect(getScreenshareParticipantIds(state)).toBe(initialResult);
            expect(getScreenshareParticipantIds(unrelatedUpdate)).toBe(initialResult);
        });

        it('preserves empty array reference across non-desktop or muted-desktop track updates', () => {
            const stateWithCamera = createTracksState([
                createTrack({
                    mediaType: MEDIA_TYPE.VIDEO,
                    muted: false,
                    participantId: 'p1',
                    videoType: VIDEO_TYPE.CAMERA
                })
            ]);
            const stateWithMutedDesktop = createTracksState([
                createTrack({
                    mediaType: MEDIA_TYPE.VIDEO,
                    muted: true,
                    participantId: 'p1',
                    videoType: VIDEO_TYPE.DESKTOP
                })
            ]);

            const firstEmpty = getScreenshareParticipantIds(stateWithCamera);

            expect(firstEmpty).toEqual([]);
            expect(getScreenshareParticipantIds(stateWithMutedDesktop)).toBe(firstEmpty);
        });

        it('recomputes when desktop tracks are added, muted, unmuted, or removed', () => {
            const baseTrack = createTrack({
                mediaType: MEDIA_TYPE.VIDEO,
                muted: false,
                participantId: 'p1',
                videoType: VIDEO_TYPE.DESKTOP
            });

            const emptyState = createTracksState([]);
            const addedState = createTracksState([ baseTrack ]);
            const mutedState = createTracksState([ { ...baseTrack, muted: true } ]);
            const unmutedState = createTracksState([ { ...baseTrack, muted: false } ]);
            const removedState = createTracksState([]);

            expect(getScreenshareParticipantIds(emptyState)).toEqual([]);
            expect(getScreenshareParticipantIds(addedState)).toEqual([ 'p1' ]);
            expect(getScreenshareParticipantIds(mutedState)).toEqual([]);
            expect(getScreenshareParticipantIds(unmutedState)).toEqual([ 'p1' ]);
            expect(getScreenshareParticipantIds(removedState)).toEqual([]);
        });

        it('unwraps IReduxState, getState function, and IStore without going stale', () => {
            const desktopP1 = createTrack({
                mediaType: MEDIA_TYPE.VIDEO,
                muted: false,
                participantId: 'p1',
                videoType: VIDEO_TYPE.DESKTOP
            });
            const desktopP2 = createTrack({
                mediaType: MEDIA_TYPE.VIDEO,
                muted: false,
                participantId: 'p2',
                videoType: VIDEO_TYPE.DESKTOP
            });

            let currentState = createTracksState([ desktopP1 ]);
            const getState = () => currentState;
            const store = { getState } as unknown as IStore;

            const fromState = getScreenshareParticipantIds(currentState);
            const fromGetter = getScreenshareParticipantIds(getState);
            const fromStore = getScreenshareParticipantIds(store);

            expect(fromState).toEqual([ 'p1' ]);
            expect(fromGetter).toBe(fromState);
            expect(fromStore).toBe(fromState);

            // Mutate underlying state returned by the same getState/store reference.
            currentState = createTracksState([ desktopP1, desktopP2 ]);

            const updatedFromGetter = getScreenshareParticipantIds(getState);
            const updatedFromStore = getScreenshareParticipantIds(store);

            expect(updatedFromGetter).toEqual([ 'p1', 'p2' ]);
            expect(updatedFromStore).toBe(updatedFromGetter);
            expect(updatedFromStore).not.toBe(fromStore);
        });
    });
});
