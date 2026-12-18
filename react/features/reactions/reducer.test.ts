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

describe('Reactions Reducer Unit Tests', () => {
    const reducer: Reducer<IReduxState['features/reactions']> = ReducerRegistry._elements['features/reactions'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns initial state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            buffer: [],
            notificationDisplayed: false,
            queue: [],
            timeoutID: null,
            visible: false
        });
        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('toggles visible on TOGGLE_REACTIONS_VISIBLE', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
        const opened = reducer(initial, { type: TOGGLE_REACTIONS_VISIBLE });

        expect(opened.visible).toBe(true);
        expect(reducer(opened, { type: TOGGLE_REACTIONS_VISIBLE }).visible).toBe(false);
    });

    it('updates and flushes reaction buffer and timeoutID', () => {
        const buffered = reducer(undefined, {
            type: ADD_REACTION_BUFFER,
            buffer: [ 'like', 'clap' ],
            timeoutID: 42
        });

        expect(buffered.buffer).toEqual([ 'like', 'clap' ]);
        expect(buffered.timeoutID).toBe(42);

        const defaulted = reducer(buffered, { type: ADD_REACTION_BUFFER });

        expect(defaulted.buffer).toEqual([]);
        expect(defaulted.timeoutID).toBeNull();

        const flushed = reducer(buffered, { type: FLUSH_REACTION_BUFFER });

        expect(flushed.buffer).toEqual([]);
        expect(flushed.timeoutID).toBeNull();
    });

    it('updates reaction queue on SET_REACTION_QUEUE and marks notificationDisplayed on SHOW_SOUNDS_NOTIFICATION', () => {
        const queue = [ { reaction: 'love', uid: 'u1' } ];
        const withQueue = reducer(undefined, { type: SET_REACTION_QUEUE, queue });

        expect(withQueue.queue).toBe(queue);

        const clearedQueue = reducer(withQueue, { type: SET_REACTION_QUEUE });

        expect(clearedQueue.queue).toEqual([]);

        const notified = reducer(clearedQueue, { type: SHOW_SOUNDS_NOTIFICATION });

        expect(notified.notificationDisplayed).toBe(true);
    });
});
