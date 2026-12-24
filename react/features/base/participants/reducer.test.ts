import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import './testMocks';
import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import {
    DOMINANT_SPEAKER_CHANGED,
    OVERWRITE_PARTICIPANT_NAME,
    PARTICIPANT_ID_CHANGED,
    PARTICIPANT_JOINED,
    PARTICIPANT_LEFT,
    PARTICIPANT_UPDATED,
    PIN_PARTICIPANT,
    RAISE_HAND_CLEAR,
    RAISE_HAND_UPDATED,
    SCREENSHARE_PARTICIPANT_NAME_CHANGED
} from './actionTypes';
import { LOCAL_PARTICIPANT_DEFAULT_ID, PARTICIPANT_ROLE } from './constants';
import './reducer';
import { FakeParticipant, IParticipant } from './types';

type IParticipantsState = IReduxState['features/base/participants'];
type IJitsiConference = NonNullable<IParticipant['conference']>;

/**
 * Returns a clean initial state object to prevent test state pollution.
 *
 * @returns {IParticipantsState} Fresh initial participants state.
 */
function getInitialState(): IParticipantsState {
    return {
        activeSpeakers: new Set<string>(),
        dominantSpeaker: undefined,
        fakeParticipants: new Map(),
        local: undefined,
        localScreenShare: undefined,
        numberOfNonModeratorParticipants: 0,
        numberOfParticipantsDisabledE2EE: 0,
        numberOfParticipantsNotSupportingE2EE: 0,
        overwrittenNameList: {},
        pinnedParticipant: undefined,
        raisedHandsQueue: [],
        remote: new Map(),
        remoteVideoSources: new Set<string>(),
        sortedRemoteParticipants: new Map(),
        sortedRemoteVirtualScreenshareParticipants: new Map()
    };
}

describe('Participants Reducer Unit Tests', () => {
    const reducer: Reducer<IParticipantsState> = ReducerRegistry._elements['features/base/participants'];
    const mockConference = { id: 'conf-1' } as unknown as IJitsiConference;

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default initial state for unknown action', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state).toBeDefined();
        expect(state.local).toBeUndefined();
        expect(state.remote).toBeInstanceOf(Map);
        expect(state.dominantSpeaker).toBeUndefined();
        expect(state.pinnedParticipant).toBeUndefined();
        expect(state.raisedHandsQueue).toEqual([]);
        expect(state.numberOfNonModeratorParticipants).toBe(0);
    });

    describe('PARTICIPANT_JOINED', () => {
        it('handles local participant joined and assigns default id if missing', () => {
            const state = reducer(getInitialState(), {
                participant: {
                    local: true,
                    name: 'Local User'
                },
                type: PARTICIPANT_JOINED
            });

            expect(state.local).toBeDefined();
            expect(state.local?.name).toBe('Local User');
            expect(state.local?.id).toBe(LOCAL_PARTICIPANT_DEFAULT_ID);
            expect(state.local?.local).toBe(true);
        });

        it('handles remote participant joined and tracks non-moderator count', () => {
            const state = reducer(getInitialState(), {
                participant: {
                    conference: mockConference,
                    id: 'remote-1',
                    local: false,
                    name: 'Remote User 1',
                    role: PARTICIPANT_ROLE.PARTICIPANT
                },
                type: PARTICIPANT_JOINED
            });

            expect(state.remote.size).toBe(1);
            expect(state.remote.get('remote-1')).toBeDefined();
            expect(state.remote.get('remote-1')?.name).toBe('Remote User 1');
            expect(state.numberOfNonModeratorParticipants).toBe(1);
        });

        it('does not increment non-moderator count when remote moderator joins', () => {
            const state = reducer(getInitialState(), {
                participant: {
                    conference: mockConference,
                    id: 'mod-1',
                    local: false,
                    name: 'Moderator User',
                    role: PARTICIPANT_ROLE.MODERATOR
                },
                type: PARTICIPANT_JOINED
            });

            expect(state.remote.size).toBe(1);
            expect(state.numberOfNonModeratorParticipants).toBe(0);
        });

        it('tracks virtual screenshare participant in sortedRemoteVirtualScreenshareParticipants only', () => {
            const state = reducer(getInitialState(), {
                participant: {
                    conference: mockConference,
                    fakeParticipant: FakeParticipant.RemoteScreenShare,
                    id: 'user1-screenshare',
                    local: false,
                    name: 'User 1\'s Screenshare'
                },
                type: PARTICIPANT_JOINED
            });

            expect(state.remote.size).toBe(1);
            expect(state.sortedRemoteVirtualScreenshareParticipants.has('user1-screenshare')).toBe(true);
            expect(state.fakeParticipants.has('user1-screenshare')).toBe(false);
        });
    });

    describe('PARTICIPANT_LEFT', () => {
        it('removes remote participant when conference matches and decrements non-moderator count', () => {
            const joinedState = reducer(getInitialState(), {
                participant: {
                    conference: mockConference,
                    id: 'remote-1',
                    local: false,
                    name: 'Remote User 1',
                    role: PARTICIPANT_ROLE.PARTICIPANT
                },
                type: PARTICIPANT_JOINED
            });

            expect(joinedState.remote.size).toBe(1);
            expect(joinedState.numberOfNonModeratorParticipants).toBe(1);

            const leftState = reducer(joinedState, {
                participant: {
                    conference: mockConference,
                    id: 'remote-1'
                },
                type: PARTICIPANT_LEFT
            });

            expect(leftState.remote.size).toBe(0);
            expect(leftState.numberOfNonModeratorParticipants).toBe(0);
        });

        it('leaves participant in place when leave belongs to a different conference', () => {
            const otherConference = { id: 'conf-2' } as unknown as IJitsiConference;
            const joinedState = reducer(getInitialState(), {
                participant: {
                    conference: mockConference,
                    id: 'remote-1',
                    local: false,
                    name: 'Remote User 1',
                    role: PARTICIPANT_ROLE.PARTICIPANT
                },
                type: PARTICIPANT_JOINED
            });

            const stateAfterMismatch = reducer(joinedState, {
                participant: {
                    conference: otherConference,
                    id: 'remote-1'
                },
                type: PARTICIPANT_LEFT
            });

            expect(stateAfterMismatch).toBe(joinedState);
            expect(stateAfterMismatch.remote.has('remote-1')).toBe(true);
            expect(stateAfterMismatch.numberOfNonModeratorParticipants).toBe(1);
        });

        it('clears dominantSpeaker and pinnedParticipant when affected participant leaves', () => {
            let state = reducer(getInitialState(), {
                participant: {
                    conference: mockConference,
                    id: 'remote-1',
                    local: false,
                    name: 'Remote User 1'
                },
                type: PARTICIPANT_JOINED
            });

            state = reducer(state, {
                participant: { id: 'remote-1' },
                type: DOMINANT_SPEAKER_CHANGED
            });
            state = reducer(state, {
                participant: { id: 'remote-1' },
                type: PIN_PARTICIPANT
            });

            expect(state.dominantSpeaker).toBe('remote-1');
            expect(state.pinnedParticipant).toBe('remote-1');

            const stateAfterLeave = reducer(state, {
                participant: {
                    conference: mockConference,
                    id: 'remote-1'
                },
                type: PARTICIPANT_LEFT
            });

            expect(stateAfterLeave.dominantSpeaker).toBeUndefined();
            expect(stateAfterLeave.pinnedParticipant).toBeUndefined();
        });

        it('removes leaving participant from raisedHandsQueue', () => {
            let state = reducer(getInitialState(), {
                participant: {
                    conference: mockConference,
                    id: 'remote-1',
                    local: false
                },
                type: PARTICIPANT_JOINED
            });

            state = reducer(state, {
                queue: [ { id: 'remote-1', raisedHandTimestamp: 1000 } ],
                type: RAISE_HAND_UPDATED
            });

            expect(state.raisedHandsQueue).toHaveLength(1);

            const stateAfterLeave = reducer(state, {
                participant: {
                    conference: mockConference,
                    id: 'remote-1'
                },
                type: PARTICIPANT_LEFT
            });

            expect(stateAfterLeave.raisedHandsQueue).toHaveLength(0);
        });
    });

    describe('PARTICIPANT_UPDATED', () => {
        it('updates participant mutable properties for remote participant', () => {
            const joinedState = reducer(getInitialState(), {
                participant: {
                    conference: mockConference,
                    id: 'remote-1',
                    local: false,
                    name: 'Original Name'
                },
                type: PARTICIPANT_JOINED
            });

            const updatedState = reducer(joinedState, {
                participant: {
                    id: 'remote-1',
                    name: 'Updated Name',
                    role: PARTICIPANT_ROLE.MODERATOR
                },
                type: PARTICIPANT_UPDATED
            });

            const participant = updatedState.remote.get('remote-1');

            expect(participant?.name).toBe('Updated Name');
            expect(participant?.role).toBe(PARTICIPANT_ROLE.MODERATOR);
        });

        it('disregards immutable property changes during update', () => {
            const otherConference = { id: 'conf-2' } as unknown as IJitsiConference;
            let state = reducer(getInitialState(), {
                participant: {
                    local: true,
                    name: 'Local User'
                },
                type: PARTICIPANT_JOINED
            });

            state = reducer(state, {
                participant: {
                    conference: mockConference,
                    dominantSpeaker: false,
                    id: 'remote-1',
                    local: false,
                    name: 'Original Name',
                    pinned: false
                },
                type: PARTICIPANT_JOINED
            });

            const remoteUpdatedState = reducer(state, {
                participant: {
                    conference: otherConference,
                    dominantSpeaker: true,
                    id: 'remote-1',
                    pinned: true
                },
                type: PARTICIPANT_UPDATED
            });

            const remoteParticipant = remoteUpdatedState.remote.get('remote-1');

            expect(remoteParticipant?.conference).toBe(mockConference);
            expect(remoteParticipant?.dominantSpeaker).toBe(false);
            expect(remoteParticipant?.pinned).toBe(false);

            const localUpdatedState = reducer(remoteUpdatedState, {
                participant: {
                    dominantSpeaker: true,
                    id: LOCAL_PARTICIPANT_DEFAULT_ID,
                    local: false,
                    pinned: true
                },
                type: PARTICIPANT_UPDATED
            });

            expect(localUpdatedState.local?.local).toBe(true);
            expect(localUpdatedState.local?.dominantSpeaker).toBe(false);
            expect(localUpdatedState.local?.pinned).toBe(false);

            const localIdPreserveState = reducer(localUpdatedState, {
                participant: {
                    id: undefined,
                    local: true
                },
                type: PARTICIPANT_UPDATED
            });

            expect(localIdPreserveState.local?.id).toBe(LOCAL_PARTICIPANT_DEFAULT_ID);
        });
    });

    describe('PARTICIPANT_ID_CHANGED', () => {
        it('updates local participant id on connection establishment', () => {
            const joinedState = reducer(getInitialState(), {
                participant: {
                    id: LOCAL_PARTICIPANT_DEFAULT_ID,
                    local: true,
                    name: 'Local User'
                },
                type: PARTICIPANT_JOINED
            });

            const updatedState = reducer(joinedState, {
                newValue: 'new-authenticated-id',
                oldValue: LOCAL_PARTICIPANT_DEFAULT_ID,
                type: PARTICIPANT_ID_CHANGED
            });

            expect(updatedState.local?.id).toBe('new-authenticated-id');
        });
    });

    describe('DOMINANT_SPEAKER_CHANGED & PIN_PARTICIPANT', () => {
        it('updates dominant speaker flags and activeSpeakers history', () => {
            let state = reducer(getInitialState(), {
                participant: {
                    id: 'speaker-1',
                    local: false,
                    name: 'Speaker 1'
                },
                type: PARTICIPANT_JOINED
            });

            state = reducer(state, {
                participant: {
                    id: 'speaker-2',
                    local: false,
                    name: 'Speaker 2'
                },
                type: PARTICIPANT_JOINED
            });

            state = reducer(state, {
                participant: {
                    id: 'speaker-1',
                    previousSpeakers: [ 'speaker-2' ]
                },
                type: DOMINANT_SPEAKER_CHANGED
            });

            expect(state.dominantSpeaker).toBe('speaker-1');
            expect(state.activeSpeakers.has('speaker-2')).toBe(true);
            expect(state.remote.get('speaker-1')?.dominantSpeaker).toBe(true);
            expect(state.remote.get('speaker-2')?.dominantSpeaker).toBe(false);

            const nextState = reducer(state, {
                participant: {
                    id: 'speaker-2',
                    previousSpeakers: [ 'speaker-1' ]
                },
                type: DOMINANT_SPEAKER_CHANGED
            });

            expect(nextState.dominantSpeaker).toBe('speaker-2');
            expect(nextState.remote.get('speaker-2')?.dominantSpeaker).toBe(true);
            expect(nextState.remote.get('speaker-1')?.dominantSpeaker).toBe(false);
        });

        it('pins participant and unpins when called with no participant id', () => {
            let state = reducer(getInitialState(), {
                participant: {
                    id: 'part-1',
                    local: false,
                    name: 'Participant 1'
                },
                type: PARTICIPANT_JOINED
            });

            state = reducer(state, {
                participant: { id: 'part-1' },
                type: PIN_PARTICIPANT
            });

            expect(state.pinnedParticipant).toBe('part-1');

            const unpinnedState = reducer(state, {
                participant: {},
                type: PIN_PARTICIPANT
            });

            expect(unpinnedState.pinnedParticipant).toBeUndefined();
        });
    });

    describe('RAISE_HAND_UPDATED & RAISE_HAND_CLEAR', () => {
        it('sets raisedHandsQueue on RAISE_HAND_UPDATED', () => {
            const raisedState = reducer(getInitialState(), {
                queue: [ { id: 'user-1', raisedHandTimestamp: 12345 } ],
                type: RAISE_HAND_UPDATED
            });

            expect(raisedState.raisedHandsQueue).toEqual([
                { id: 'user-1', raisedHandTimestamp: 12345 }
            ]);
        });

        it('clears all entries on RAISE_HAND_CLEAR', () => {
            const raisedState = reducer(getInitialState(), {
                queue: [ { id: 'user-1', raisedHandTimestamp: 12345 } ],
                type: RAISE_HAND_UPDATED
            });

            const clearedState = reducer(raisedState, {
                type: RAISE_HAND_CLEAR
            });

            expect(clearedState.raisedHandsQueue).toEqual([]);
        });
    });

    describe('OVERWRITE_PARTICIPANT_NAME & SCREENSHARE_PARTICIPANT_NAME_CHANGED', () => {
        it('records custom name override in overwrittenNameList', () => {
            const state = reducer(getInitialState(), {
                id: 'part-1',
                name: 'Overridden Name',
                type: OVERWRITE_PARTICIPANT_NAME
            });

            expect(state.overwrittenNameList['part-1']).toBe('Overridden Name');
        });

        it('updates screenshare participant name in sortedRemoteVirtualScreenshareParticipants', () => {
            const joinedState = reducer(getInitialState(), {
                participant: {
                    fakeParticipant: FakeParticipant.RemoteScreenShare,
                    id: 'part1-screenshare',
                    local: false,
                    name: 'Old Screenshare Name'
                },
                type: PARTICIPANT_JOINED
            });

            const updatedState = reducer(joinedState, {
                id: 'part1-screenshare',
                name: 'New Screenshare Name',
                type: SCREENSHARE_PARTICIPANT_NAME_CHANGED
            });

            expect(updatedState.sortedRemoteVirtualScreenshareParticipants.get('part1-screenshare')).toBe('New Screenshare Name');
        });
    });

    describe('sortedRemoteParticipants', () => {
        /**
         * Reduces the joins of the passed remote participants.
         *
         * @param {Array} participants - The id and name of each participant, in the order they join.
         * @returns {IParticipantsState} The state after the joins.
         */
        function join(...participants: Array<[string, string | undefined]>) {
            return participants.reduce((state, [ id, name ]) => reducer(state, {
                participant: {
                    conference: mockConference,
                    id,
                    name
                },
                type: PARTICIPANT_JOINED
            }), getInitialState());
        }

        /**
         * Reduces an update of a participant.
         *
         * @param {IParticipantsState} state - The current state.
         * @param {Object} participant - The changed participant properties.
         * @returns {IParticipantsState} The state after the update.
         */
        function update(state: IParticipantsState, participant: Partial<IParticipant>) {
            return reducer(state, {
                participant,
                type: PARTICIPANT_UPDATED
            });
        }

        it('moves a renamed participant to its new alphabetical place', () => {
            const state = update(
                join([ 'a', 'Alice' ], [ 'b', 'Bob' ], [ 'c', 'Charlie' ]),
                { id: 'a', name: 'Zoe' });

            expect([ ...state.sortedRemoteParticipants ]).toEqual([
                [ 'b', 'Bob' ], [ 'c', 'Charlie' ], [ 'a', 'Zoe' ]
            ]);
        });

        it('sorts a participant that sets a name after joining without one', () => {
            const state = update(
                join([ 'guest', undefined ], [ 'b', 'Bob' ], [ 'c', 'Charlie' ]),
                { id: 'guest', name: 'Alice' });

            expect([ ...state.sortedRemoteParticipants.keys() ]).toEqual([ 'guest', 'b', 'c' ]);
        });

        it('sorts a participant that removes its name by the default name', () => {
            const state = update(
                join([ 'a', 'Alice' ], [ 'b', 'Bob' ], [ 'z', 'Zoe' ]),
                { id: 'a', name: undefined });

            expect([ ...state.sortedRemoteParticipants.keys() ]).toEqual([ 'b', 'a', 'z' ]);
        });

        it('keeps the same list when an update does not change the name', () => {
            const joined = join([ 'b', 'Bob' ], [ 'a', 'Alice' ]);
            const { sortedRemoteParticipants } = joined;
            const state = update(update(joined, { id: 'a', region: 'eu' }), { id: 'b', name: 'Bob' });

            expect(state.sortedRemoteParticipants).toBe(sortedRemoteParticipants);
        });

        it('does not add the local participant or one that already left', () => {
            let state = reducer(join([ 'a', 'Alice' ], [ 'b', 'Bob' ]), {
                participant: { id: 'me', local: true, name: 'Me' },
                type: PARTICIPANT_JOINED
            });

            state = reducer(state, {
                participant: { conference: mockConference, id: 'a' },
                type: PARTICIPANT_LEFT
            });
            state = update(state, { id: 'a', name: 'Late' });
            state = update(state, { id: 'me', local: true, name: 'Renamed' });

            expect([ ...state.sortedRemoteParticipants.keys() ]).toEqual([ 'b' ]);
        });
    });
});
