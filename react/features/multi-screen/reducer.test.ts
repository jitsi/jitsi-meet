import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    REMOVE_SECOND_SCREEN,
    RESET_SECOND_SCREENS,
    SET_SECOND_SCREEN,
    SET_SECOND_SCREEN_WINDOW
} from './actionTypes';
import './reducer';
// eslint-disable-next-line no-duplicate-imports
import type { IMultiScreenState } from './reducer';

/**
 * Recursively freezes an object and its nested properties so any in-place
 * mutation throws in strict mode.
 *
 * @param {T} obj - The object to freeze.
 * @returns {T} The frozen object.
 */
function deepFreeze<T>(obj: T): T {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
        Object.freeze(obj);
        Object.values(obj).forEach(deepFreeze);
    }

    return obj;
}

describe('features/multi-screen reducer', () => {
    const reducer: Reducer<IMultiScreenState>
        = ReducerRegistry._elements['features/multi-screen'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns the default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({
            screens: {}
        });
    });

    it('returns the current state for an unknown action', () => {
        const state = deepFreeze<IMultiScreenState>({
            screens: {
                'win-1': {
                    source: { role: 'stage' }
                }
            }
        });

        expect(reducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    it('handles SET_SECOND_SCREEN when adding a new screen', () => {
        const state = deepFreeze<IMultiScreenState>({
            screens: {}
        });
        const nextState = reducer(state, {
            type: SET_SECOND_SCREEN,
            id: 'win-1',
            source: { role: 'stage' },
            screenId: 2,
            setAt: 1000
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            screens: {
                'win-1': {
                    source: { role: 'stage' },
                    screenId: 2,
                    setAt: 1000
                }
            }
        });
    });

    it('handles SET_SECOND_SCREEN when adding a new screen without screenId', () => {
        const state = deepFreeze<IMultiScreenState>({
            screens: {}
        });
        const nextState = reducer(state, {
            type: SET_SECOND_SCREEN,
            id: 'win-1',
            source: { role: 'stage' },
            setAt: 1000
        });

        expect(nextState).not.toBe(state);
        expect(nextState.screens['win-1'].screenId).toBeUndefined();
        expect(nextState).toEqual({
            screens: {
                'win-1': {
                    source: { role: 'stage' },
                    screenId: undefined,
                    setAt: 1000
                }
            }
        });
    });

    it('handles SET_SECOND_SCREEN when updating an existing screen and preserves handle', () => {
        const fakeHandle = { close: () => undefined };
        const state = deepFreeze<IMultiScreenState>({
            screens: {
                'win-1': {
                    source: { role: 'stage' },
                    screenId: 2,
                    setAt: 1000,
                    handle: fakeHandle
                }
            }
        });
        const nextState = reducer(state, {
            type: SET_SECOND_SCREEN,
            id: 'win-1',
            source: { participant: 'p1' },
            setAt: 2000
        });

        expect(nextState).not.toBe(state);
        expect(state.screens['win-1']).toEqual({
            source: { role: 'stage' },
            screenId: 2,
            setAt: 1000,
            handle: fakeHandle
        });
        expect(nextState).toEqual({
            screens: {
                'win-1': {
                    source: { participant: 'p1' },
                    screenId: 2,
                    setAt: 2000,
                    handle: fakeHandle
                }
            }
        });
    });

    it('handles SET_SECOND_SCREEN when updating an existing screen with a new screenId', () => {
        const fakeHandle = { close: () => undefined };
        const state = deepFreeze<IMultiScreenState>({
            screens: {
                'win-1': {
                    source: { role: 'stage' },
                    screenId: 2,
                    setAt: 1000,
                    handle: fakeHandle
                }
            }
        });
        const nextState = reducer(state, {
            type: SET_SECOND_SCREEN,
            id: 'win-1',
            source: { role: 'tile' },
            screenId: 3,
            setAt: 2000
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            screens: {
                'win-1': {
                    source: { role: 'tile' },
                    screenId: 3,
                    setAt: 2000,
                    handle: fakeHandle
                }
            }
        });
    });

    it('handles SET_SECOND_SCREEN_WINDOW for an existing entry', () => {
        const fakeHandle = { close: () => undefined };
        const state = deepFreeze<IMultiScreenState>({
            screens: {
                'win-1': {
                    source: { role: 'stage' },
                    screenId: 1
                }
            }
        });
        const nextState = reducer(state, {
            type: SET_SECOND_SCREEN_WINDOW,
            id: 'win-1',
            handle: fakeHandle
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            screens: {
                'win-1': {
                    source: { role: 'stage' },
                    screenId: 1,
                    handle: fakeHandle
                }
            }
        });
    });

    it('ignores SET_SECOND_SCREEN_WINDOW when the entry does not exist', () => {
        const state = deepFreeze<IMultiScreenState>({
            screens: {
                'win-1': {
                    source: { role: 'stage' }
                }
            }
        });
        const nextState = reducer(state, {
            type: SET_SECOND_SCREEN_WINDOW,
            id: 'missing',
            handle: {}
        });

        expect(nextState).toBe(state);
    });

    it('handles REMOVE_SECOND_SCREEN without dropping other screens', () => {
        const state = deepFreeze<IMultiScreenState>({
            screens: {
                'win-1': { source: { role: 'stage' } },
                'win-2': { source: { participant: 'p1' } }
            }
        });
        const nextState = reducer(state, {
            type: REMOVE_SECOND_SCREEN,
            id: 'win-1'
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            screens: {
                'win-2': { source: { participant: 'p1' } }
            }
        });
    });

    it('handles REMOVE_SECOND_SCREEN when the id is not in state', () => {
        const state = deepFreeze<IMultiScreenState>({
            screens: {
                'win-1': { source: { role: 'stage' } }
            }
        });
        const nextState = reducer(state, {
            type: REMOVE_SECOND_SCREEN,
            id: 'missing'
        });

        expect(nextState).toEqual(state);
    });

    it('handles RESET_SECOND_SCREENS', () => {
        const state = deepFreeze<IMultiScreenState>({
            screens: {
                'win-1': { source: { role: 'stage' } },
                'win-2': { source: { participant: 'p1' } }
            }
        });
        const nextState = reducer(state, {
            type: RESET_SECOND_SCREENS
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            screens: {}
        });
    });
});
