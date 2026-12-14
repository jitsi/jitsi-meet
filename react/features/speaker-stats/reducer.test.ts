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
    const baseState = reducer(undefined, { type: 'UNKNOWN_ACTION' });

    const createState = (changes: Partial<ISpeakerStatsState> = {}): ISpeakerStatsState => Object.freeze({
        ...baseState,
        ...changes,
        sortedSpeakerStatsIds: Object.freeze([
            ...(changes.sortedSpeakerStatsIds ?? baseState.sortedSpeakerStatsIds)
        ]) as string[],
        stats: Object.freeze({ ...(changes.stats ?? baseState.stats) }),
        timelinePanning: Object.freeze({ ...(changes.timelinePanning ?? baseState.timelinePanning) })
    });

    it('returns default state for unknown action', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state).toEqual({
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
    });

    describe('INIT_SEARCH & RESET_SEARCH_CRITERIA', () => {
        it('updates criteria on INIT_SEARCH and clears it on RESET_SEARCH_CRITERIA', () => {
            const searched = reducer(createState(), { criteria: 'alice', type: INIT_SEARCH });

            expect(searched.criteria).toBe('alice');

            const reset = reducer(createState(searched), { type: RESET_SEARCH_CRITERIA });

            expect(reset.criteria).toBeNull();
        });
    });

    describe('UPDATE_STATS', () => {
        it('updates stats', () => {
            const stats = { p1: { displayName: 'Alice' } };
            const state = reducer(createState(), { stats, type: UPDATE_STATS });

            expect(state.stats).toBe(stats);
        });
    });

    describe('INIT_REORDER_STATS & UPDATE_SORTED_SPEAKER_STATS_IDS', () => {
        it('sets pendingReorder to true on INIT_REORDER_STATS and updates sorted ids on UPDATE_SORTED_SPEAKER_STATS_IDS', () => {
            const reordered = reducer(createState({ pendingReorder: false }), { type: INIT_REORDER_STATS });

            expect(reordered.pendingReorder).toBe(true);

            const sorted = reducer(createState(reordered), {
                participantIds: [ 'p2', 'p1' ],
                type: UPDATE_SORTED_SPEAKER_STATS_IDS
            });

            expect(sorted.sortedSpeakerStatsIds).toEqual([ 'p2', 'p1' ]);
            expect(sorted.pendingReorder).toBe(false);
        });
    });

    describe('TOGGLE_FACE_EXPRESSIONS', () => {
        it('toggles showFaceExpressions', () => {
            const enabled = reducer(createState({ showFaceExpressions: false }), { type: TOGGLE_FACE_EXPRESSIONS });

            expect(enabled.showFaceExpressions).toBe(true);

            const disabled = reducer(createState(enabled), { type: TOGGLE_FACE_EXPRESSIONS });

            expect(disabled.showFaceExpressions).toBe(false);
        });
    });

    describe('ADD_TO_OFFSET, ADD_TO_OFFSET_LEFT, ADD_TO_OFFSET_RIGHT', () => {
        it('adds delta to both offsets or individual offsets', () => {
            const both = reducer(createState({ offsetLeft: 10, offsetRight: 20 }), {
                type: ADD_TO_OFFSET,
                value: 5
            });

            expect(both.offsetLeft).toBe(15);
            expect(both.offsetRight).toBe(25);

            const left = reducer(createState(both), { type: ADD_TO_OFFSET_LEFT, value: -5 });

            expect(left.offsetLeft).toBe(10);
            expect(left.offsetRight).toBe(25);

            const right = reducer(createState(left), { type: ADD_TO_OFFSET_RIGHT, value: 10 });

            expect(right.offsetLeft).toBe(10);
            expect(right.offsetRight).toBe(35);
        });
    });

    describe('SET_TIMELINE_BOUNDARY & SET_PANNING', () => {
        it('updates timelineBoundary and timelinePanning', () => {
            const withBoundary = reducer(createState(), { boundary: 1200, type: SET_TIMELINE_BOUNDARY });

            expect(withBoundary.timelineBoundary).toBe(1200);

            const withPanning = reducer(createState(withBoundary), {
                panning: { active: true, x: 45 },
                type: SET_PANNING
            });

            expect(withPanning.timelinePanning).toEqual({ active: true, x: 45 });
        });
    });
});
