import { describe, expect, it } from 'vitest';

import './testMocks';
import { IReduxState } from '../../app/types';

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
    getVirtualScreenshareParticipantOwnerId,
    isLocalScreenshareParticipant,
    isParticipantModerator,
    isPrivateChatEnabled,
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

    describe('isPrivateChatEnabled', () => {
        it('allows private messages to a participant, but not to a voice agent', () => {
            const state = {
                'features/base/config': {},
                'features/chat': {}
            } as unknown as IReduxState;

            expect(isPrivateChatEnabled({ id: 'remote-1' }, state)).toBe(true);
            expect(isPrivateChatEnabled({ fakeParticipant: FakeParticipant.Agent, id: 'agent-1' }, state)).toBe(false);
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
});
