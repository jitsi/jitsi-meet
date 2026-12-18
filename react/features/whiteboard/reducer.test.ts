import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { RESET_WHITEBOARD, SETUP_WHITEBOARD, SET_WHITEBOARD_OPEN } from './actionTypes';
import './reducer';

type IWhiteboardState = IReduxState['features/whiteboard'];

describe('Whiteboard Reducer Unit Tests', () => {
    const reducer: Reducer<IWhiteboardState> = ReducerRegistry._elements['features/whiteboard'];
    const baseState = reducer(undefined, { type: 'UNKNOWN_ACTION' });

    const createState = (changes: Partial<IWhiteboardState> = {}): IWhiteboardState => Object.freeze({
        ...baseState,
        ...changes,
        ...(changes.collabDetails ? { collabDetails: Object.freeze({ ...changes.collabDetails }) } : {})
    });

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state for unknown action', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state).toEqual({
            collabDetails: undefined,
            collabServerUrl: undefined,
            isOpen: false
        });
    });

    describe('SETUP_WHITEBOARD', () => {
        it('stores collabDetails and collabServerUrl', () => {
            const collabDetails = { roomId: 'room-1', roomKey: 'key-1' };
            const state = reducer(createState(), {
                collabDetails,
                collabServerUrl: 'https://collab.example.com',
                type: SETUP_WHITEBOARD
            });

            expect(state.collabDetails).toBe(collabDetails);
            expect(state.collabServerUrl).toBe('https://collab.example.com');
        });
    });

    describe('SET_WHITEBOARD_OPEN', () => {
        it('updates isOpen as a boolean', () => {
            const opened = reducer(createState({ isOpen: false }), { isOpen: true, type: SET_WHITEBOARD_OPEN });

            expect(opened.isOpen).toBe(true);

            const closed = reducer(createState(opened), { isOpen: false, type: SET_WHITEBOARD_OPEN });

            expect(closed.isOpen).toBe(false);

            const coerced = reducer(createState({ isOpen: true }), {
                isOpen: undefined as unknown as boolean,
                type: SET_WHITEBOARD_OPEN
            });

            expect(coerced.isOpen).toBe(false);
        });
    });

    describe('RESET_WHITEBOARD', () => {
        it('resets state back to DEFAULT_STATE', () => {
            const state = createState({
                collabDetails: { roomId: 'room-1', roomKey: 'key-1' },
                collabServerUrl: 'https://collab.example.com',
                isOpen: true
            });

            const resetState = reducer(state, { type: RESET_WHITEBOARD });

            expect(resetState).toEqual({
                collabDetails: undefined,
                collabServerUrl: undefined,
                isOpen: false
            });
        });
    });
});
