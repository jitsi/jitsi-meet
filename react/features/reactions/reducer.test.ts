import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    ADD_REACTION_BUFFER,
    FLUSH_REACTION_BUFFER,
    SET_REACTION_QUEUE,
    SHOW_SOUNDS_NOTIFICATION,
    TOGGLE_REACTIONS_VISIBLE
} from './actionTypes';
import './reducer';

type IReactionsState = IReduxState['features/reactions'];

describe('Reactions Reducer Unit Tests', () => {
    const reducer: Reducer<IReactionsState> = ReducerRegistry._elements['features/reactions'];
    const baseState = reducer(undefined, { type: 'UNKNOWN_ACTION' });

    const createState = (changes: Partial<IReactionsState> = {}): IReactionsState => Object.freeze({
        ...baseState,
        ...changes,
        buffer: Object.freeze([ ...(changes.buffer ?? baseState.buffer) ]) as string[],
        queue: Object.freeze(
            (changes.queue ?? baseState.queue).map(item => Object.isFrozen(item) ? item : Object.freeze({ ...item }))
        ) as IReactionsState['queue']
    });

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state for unknown action', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state).toEqual({
            buffer: [],
            notificationDisplayed: false,
            queue: [],
            timeoutID: null,
            visible: false
        });
    });

    describe('TOGGLE_REACTIONS_VISIBLE', () => {
        it('toggles visible state', () => {
            const opened = reducer(createState({ visible: false }), { type: TOGGLE_REACTIONS_VISIBLE });

            expect(opened.visible).toBe(true);

            const closed = reducer(createState(opened), { type: TOGGLE_REACTIONS_VISIBLE });

            expect(closed.visible).toBe(false);
        });
    });

    describe('ADD_REACTION_BUFFER & FLUSH_REACTION_BUFFER', () => {
        it('updates buffer and timeoutID on ADD_REACTION_BUFFER and clears them on FLUSH_REACTION_BUFFER', () => {
            const buffered = reducer(createState(), {
                buffer: [ 'thumbsUp', 'fire' ],
                timeoutID: 123,
                type: ADD_REACTION_BUFFER
            });

            expect(buffered.buffer).toEqual([ 'thumbsUp', 'fire' ]);
            expect(buffered.timeoutID).toBe(123);

            const flushed = reducer(createState(buffered), { type: FLUSH_REACTION_BUFFER });

            expect(flushed.buffer).toEqual([]);
            expect(flushed.timeoutID).toBeNull();
        });

        it('defaults buffer to empty array and timeoutID to null when omitted in ADD_REACTION_BUFFER', () => {
            const state = reducer(createState({ buffer: [ 'fire' ], timeoutID: 99 }), { type: ADD_REACTION_BUFFER });

            expect(state.buffer).toEqual([]);
            expect(state.timeoutID).toBeNull();
        });
    });

    describe('SET_REACTION_QUEUE', () => {
        it('sets queue or defaults to empty array', () => {
            const queue = [ { reaction: 'fire', uid: 'u1' } ];
            const withQueue = reducer(createState(), { queue, type: SET_REACTION_QUEUE });

            expect(withQueue.queue).toEqual(queue);

            const cleared = reducer(createState(withQueue), { type: SET_REACTION_QUEUE });

            expect(cleared.queue).toEqual([]);
        });
    });

    describe('SHOW_SOUNDS_NOTIFICATION', () => {
        it('sets notificationDisplayed to true', () => {
            const state = reducer(createState({ notificationDisplayed: false }), { type: SHOW_SOUNDS_NOTIFICATION });

            expect(state.notificationDisplayed).toBe(true);
        });
    });
});
