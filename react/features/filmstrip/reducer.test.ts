import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_REMOTE_PARTICIPANTS, SET_VOLUME, SET_VOLUME_MUTED } from './actionTypes';
import './reducer';

type Action = { [key: string]: unknown; type: string; };
type IFilmstripState = IReduxState['features/filmstrip'];

describe('Filmstrip Reducer Unit Tests', () => {
    const reducer: Reducer<IFilmstripState> = ReducerRegistry._elements['features/filmstrip'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    describe('SET_REMOTE_PARTICIPANTS', () => {
        const createState = (): IFilmstripState => Object.freeze({
            ...reducer(undefined, { type: 'UNKNOWN_ACTION' }),
            visibleParticipantsEndIndex: 2,
            visibleParticipantsStartIndex: 1
        });
        const action = {
            participants: [ 'a', 'b', 'c', 'd' ],
            type: SET_REMOTE_PARTICIPANTS
        };

        it('stores the remote participants and the visible ones', () => {
            const nextState = reducer(createState(), action);

            expect(nextState.remoteParticipants).toEqual([ 'a', 'b', 'c', 'd' ]);
            expect([ ...nextState.visibleRemoteParticipants ]).toEqual([ 'b', 'c' ]);
        });

        it('leaves the previous state untouched', () => {
            const state = createState();
            const nextState = reducer(state, action);

            expect(nextState).not.toBe(state);
            expect(state.remoteParticipants).toEqual([]);
            expect(state.visibleRemoteParticipants.size).toBe(0);
        });
    });

    const setVolume = (participantId: string, volume: number) => {
        return {
            participantId,
            type: SET_VOLUME,
            volume
        };
    };

    const setVolumeMuted = (participantId: string, muted: boolean) => {
        return {
            muted,
            participantId,
            type: SET_VOLUME_MUTED
        };
    };

    const participantLeft = (id: string) => {
        return {
            participant: { id },
            type: PARTICIPANT_LEFT
        };
    };

    /**
     * Runs the actions through the filmstrip reducer, starting from its default state.
     *
     * @param {...Action} actions - The actions to run.
     * @returns {Object} The volumes of the participants and the volumes unmuting would restore.
     */
    function volumesAfter(...actions: Action[]) {
        const state = actions.reduce<IFilmstripState | undefined>(reducer, undefined);

        return {
            participantsVolume: state?.participantsVolume,
            participantsVolumeBeforeMute: state?.participantsVolumeBeforeMute
        };
    }

    describe('muting a participant\'s volume', () => {
        it('sets the volume to 0 and remembers the volume it had', () => {
            expect(volumesAfter(setVolume('p1', 0.4), setVolumeMuted('p1', true))).toStrictEqual({
                participantsVolume: { p1: 0 },
                participantsVolumeBeforeMute: { p1: 0.4 }
            });
        });

        it('remembers full volume for a participant without a custom volume', () => {
            expect(volumesAfter(setVolumeMuted('p1', true))).toStrictEqual({
                participantsVolume: { p1: 0 },
                participantsVolumeBeforeMute: { p1: 1 }
            });
        });

        it('keeps the remembered volume when muting again', () => {
            expect(volumesAfter(setVolume('p1', 0.4), setVolumeMuted('p1', true), setVolumeMuted('p1', true)))
                .toStrictEqual({
                    participantsVolume: { p1: 0 },
                    participantsVolumeBeforeMute: { p1: 0.4 }
                });
        });

        it('leaves the other participants alone', () => {
            expect(volumesAfter(setVolume('p2', 0.7), setVolumeMuted('p1', true))).toStrictEqual({
                participantsVolume: {
                    p1: 0,
                    p2: 0.7
                },
                participantsVolumeBeforeMute: { p1: 1 }
            });
        });
    });

    describe('unmuting a participant\'s volume', () => {
        it('restores the volume from before the mute', () => {
            expect(volumesAfter(setVolume('p1', 0.4), setVolumeMuted('p1', true), setVolumeMuted('p1', false)))
                .toStrictEqual({
                    participantsVolume: { p1: 0.4 },
                    participantsVolumeBeforeMute: {}
                });
        });

        it('restores full volume after the slider was moved to 0', () => {
            expect(volumesAfter(setVolume('p1', 0), setVolumeMuted('p1', false))).toStrictEqual({
                participantsVolume: { p1: 1 },
                participantsVolumeBeforeMute: {}
            });
        });

        it('does nothing to a participant who is not muted', () => {
            const state = reducer(undefined, setVolume('p1', 0.4));

            expect(reducer(state, setVolumeMuted('p1', false))).toBe(state);
        });
    });

    describe('forgetting the volume to restore', () => {
        it('forgets it when the volume is set directly', () => {
            expect(volumesAfter(setVolume('p1', 0.4), setVolumeMuted('p1', true), setVolume('p1', 0.7))).toStrictEqual({
                participantsVolume: { p1: 0.7 },
                participantsVolumeBeforeMute: {}
            });
        });

        it('forgets it when the participant leaves', () => {
            expect(volumesAfter(setVolume('p1', 0.4), setVolumeMuted('p1', true), participantLeft('p1')))
                .toStrictEqual({
                    participantsVolume: {},
                    participantsVolumeBeforeMute: {}
                });
        });
    });

    describe('other participants keep their volume to restore', () => {
        const p1Muted = [ setVolume('p1', 0.4), setVolumeMuted('p1', true) ];

        it('when another participant is muted', () => {
            expect(volumesAfter(...p1Muted, setVolumeMuted('p2', true))).toStrictEqual({
                participantsVolume: {
                    p1: 0,
                    p2: 0
                },
                participantsVolumeBeforeMute: {
                    p1: 0.4,
                    p2: 1
                }
            });
        });

        it('when another participant is unmuted', () => {
            expect(volumesAfter(...p1Muted, setVolumeMuted('p2', true), setVolumeMuted('p2', false))).toStrictEqual({
                participantsVolume: {
                    p1: 0,
                    p2: 1
                },
                participantsVolumeBeforeMute: { p1: 0.4 }
            });
        });

        it('when another participant\'s volume is set', () => {
            expect(volumesAfter(...p1Muted, setVolume('p2', 0.7))).toStrictEqual({
                participantsVolume: {
                    p1: 0,
                    p2: 0.7
                },
                participantsVolumeBeforeMute: { p1: 0.4 }
            });
        });

        it('when another participant leaves', () => {
            expect(volumesAfter(...p1Muted, setVolumeMuted('p2', true), participantLeft('p2'))).toStrictEqual({
                participantsVolume: { p1: 0 },
                participantsVolumeBeforeMute: { p1: 0.4 }
            });
        });
    });
});
