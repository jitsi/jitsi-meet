import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { PARTICIPANT_ID_CHANGED } from '../base/participants/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SELECT_LARGE_VIDEO_PARTICIPANT,
    SET_LARGE_VIDEO_DIMENSIONS,
    SET_SEE_WHAT_IS_BEING_SHARED,
    UPDATE_KNOWN_LARGE_VIDEO_RESOLUTION
} from './actionTypes';
import './reducer';

describe('features/large-video reducer', () => {
    const reducer: Reducer<IReduxState['features/large-video']>
        = ReducerRegistry._elements['features/large-video'];

    it('returns the default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({});
    });

    it('returns the current state for an unknown action', () => {
        const state = {
            height: 720,
            participantId: 'p1',
            resolution: 720,
            seeWhatIsBeingShared: true,
            width: 1280
        };

        expect(reducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    it('handles PARTICIPANT_ID_CHANGED when participantId matches oldValue', () => {
        const state = {
            height: 720,
            participantId: 'local',
            resolution: 720,
            seeWhatIsBeingShared: false,
            width: 1280
        };
        const nextState = reducer(state, {
            type: PARTICIPANT_ID_CHANGED,
            oldValue: 'local',
            newValue: 'remote-123'
        });

        expect(nextState).not.toBe(state);
        expect(state.participantId).toBe('local');
        expect(nextState).toEqual({
            ...state,
            participantId: 'remote-123'
        });
    });

    it('ignores PARTICIPANT_ID_CHANGED when participantId does not match oldValue', () => {
        const state = {
            height: 720,
            participantId: 'p1',
            width: 1280
        };
        const nextState = reducer(state, {
            type: PARTICIPANT_ID_CHANGED,
            oldValue: 'local',
            newValue: 'remote-123'
        });

        expect(nextState).toBe(state);
    });

    it('handles SELECT_LARGE_VIDEO_PARTICIPANT', () => {
        const state = {
            height: 720,
            participantId: 'p1',
            resolution: 720,
            width: 1280
        };
        const nextState = reducer(state, {
            type: SELECT_LARGE_VIDEO_PARTICIPANT,
            participantId: 'p2'
        });

        expect(nextState).not.toBe(state);
        expect(state.participantId).toBe('p1');
        expect(nextState).toEqual({
            ...state,
            participantId: 'p2'
        });

        const clearedState = reducer(nextState, {
            type: SELECT_LARGE_VIDEO_PARTICIPANT,
            participantId: undefined
        });

        expect(clearedState).toEqual({
            ...nextState,
            participantId: undefined
        });
    });

    it('handles SET_LARGE_VIDEO_DIMENSIONS', () => {
        const state = {
            height: 720,
            participantId: 'p1',
            resolution: 720,
            width: 1280
        };
        const nextState = reducer(state, {
            type: SET_LARGE_VIDEO_DIMENSIONS,
            height: 1080,
            width: 1920
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            ...state,
            height: 1080,
            width: 1920
        });
    });

    it('handles UPDATE_KNOWN_LARGE_VIDEO_RESOLUTION', () => {
        const state = {
            height: 720,
            participantId: 'p1',
            resolution: 360,
            width: 1280
        };
        const nextState = reducer(state, {
            type: UPDATE_KNOWN_LARGE_VIDEO_RESOLUTION,
            resolution: 1080
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            ...state,
            resolution: 1080
        });
    });

    it('handles SET_SEE_WHAT_IS_BEING_SHARED', () => {
        const state = {
            participantId: 'p1',
            seeWhatIsBeingShared: false
        };
        const nextState = reducer(state, {
            type: SET_SEE_WHAT_IS_BEING_SHARED,
            seeWhatIsBeingShared: true
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            ...state,
            seeWhatIsBeingShared: true
        });
    });
});