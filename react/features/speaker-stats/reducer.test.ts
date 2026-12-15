import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    ADD_TO_OFFSET,
    ADD_TO_OFFSET_LEFT,
    ADD_TO_OFFSET_RIGHT,
    INIT_REORDER_STATS,
    INIT_SEARCH,
    RESET_SEARCH_CRITERIA,
    SET_PANNING,
    SET_TIMELINE_BOUNDARY,
    TOGGLE_FACE_EXPRESSIONS,
    UPDATE_SORTED_SPEAKER_STATS_IDS,
    UPDATE_STATS
} from './actionTypes';
import './reducer';

type ISpeakerStatsState = IReduxState['features/speaker-stats'];

describe('Speaker Stats Reducer Unit Tests', () => {
    const reducer: Reducer<ISpeakerStatsState> = ReducerRegistry._elements['features/speaker-stats'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns initial state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            criteria: null,
            isOpen: false,
            offsetLeft: 0,
            offsetRight: 0,
            pendingReorder: true,
            showFaceExpressions: false,
            sortedSpeakerStatsIds: [],
            stats: {},
            timelineBoundary: null,
            timelinePanning: {
                active: false,
                x: 0
            }
        });
        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates and resets search criteria on INIT_SEARCH and RESET_SEARCH_CRITERIA', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
        const searched = reducer(initial, {
            type: INIT_SEARCH,
            criteria: 'alice'
        });

        expect(searched.criteria).toBe('alice');

        const reset = reducer(searched, { type: RESET_SEARCH_CRITERIA });

        expect(reset.criteria).toBeNull();
    });

    it('updates stats, sorted ids, and pendingReorder flags', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
        const stats = { p1: { displayName: 'Alice' } };

        const withStats = reducer(initial, {
            type: UPDATE_STATS,
            stats
        });

        expect(withStats.stats).toBe(stats);

        const sorted = reducer(withStats, {
            type: UPDATE_SORTED_SPEAKER_STATS_IDS,
            participantIds: [ 'p1', 'p2' ]
        });

        expect(sorted.sortedSpeakerStatsIds).toEqual([ 'p1', 'p2' ]);
        expect(sorted.pendingReorder).toBe(false);

        const reordered = reducer(sorted, { type: INIT_REORDER_STATS });

        expect(reordered.pendingReorder).toBe(true);
    });

    it('toggles showFaceExpressions on TOGGLE_FACE_EXPRESSIONS', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
        const enabled = reducer(initial, { type: TOGGLE_FACE_EXPRESSIONS });

        expect(enabled.showFaceExpressions).toBe(true);
        expect(reducer(enabled, { type: TOGGLE_FACE_EXPRESSIONS }).showFaceExpressions).toBe(false);
    });

    it('updates timeline offsets, boundary, and panning state', () => {
        let state = reducer(undefined, { type: ADD_TO_OFFSET, value: 100 });

        expect(state.offsetLeft).toBe(100);
        expect(state.offsetRight).toBe(100);

        state = reducer(state, { type: ADD_TO_OFFSET_LEFT, value: 50 });
        expect(state.offsetLeft).toBe(150);
        expect(state.offsetRight).toBe(100);

        state = reducer(state, { type: ADD_TO_OFFSET_RIGHT, value: -25 });
        expect(state.offsetLeft).toBe(150);
        expect(state.offsetRight).toBe(75);

        state = reducer(state, { type: SET_TIMELINE_BOUNDARY, boundary: 12_000 });
        expect(state.timelineBoundary).toBe(12_000);

        const panning = { active: true, x: 240 };

        state = reducer(state, { type: SET_PANNING, panning });
        expect(state.timelinePanning).toEqual(panning);
    });
});
