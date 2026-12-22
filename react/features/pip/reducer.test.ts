import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_PIP_ACTIVE, SET_PIP_WINDOW } from './actionTypes';
import './reducer';
// eslint-disable-next-line no-duplicate-imports
import type { IPipState } from './reducer';

describe('features/pip reducer', () => {
    const reducer: Reducer<IPipState> = ReducerRegistry._elements['features/pip'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns the default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({
            isPiPActive: false,
            pipWindow: null
        });
    });

    it('returns the current state for an unknown action', () => {
        const state: IPipState = Object.freeze({
            isPiPActive: true,
            pipWindow: null
        });

        expect(reducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    it('handles SET_PIP_ACTIVE when enabling PiP', () => {
        const fakeWindow = {} as Window;
        const state: IPipState = Object.freeze({
            isPiPActive: false,
            pipWindow: fakeWindow
        });
        const nextState = reducer(state, {
            type: SET_PIP_ACTIVE,
            isPiPActive: true
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            ...state,
            isPiPActive: true
        });
    });

    it('handles SET_PIP_ACTIVE when disabling PiP', () => {
        const fakeWindow = {} as Window;
        const state: IPipState = Object.freeze({
            isPiPActive: true,
            pipWindow: fakeWindow
        });
        const nextState = reducer(state, {
            type: SET_PIP_ACTIVE,
            isPiPActive: false
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            ...state,
            isPiPActive: false
        });
    });

    it('handles SET_PIP_WINDOW when setting a window', () => {
        const fakeWindow = {} as Window;
        const state: IPipState = Object.freeze({
            isPiPActive: true,
            pipWindow: null
        });
        const nextState = reducer(state, {
            type: SET_PIP_WINDOW,
            pipWindow: fakeWindow
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            ...state,
            pipWindow: fakeWindow
        });
    });

    it('handles SET_PIP_WINDOW when clearing the window', () => {
        const fakeWindow = {} as Window;
        const state: IPipState = Object.freeze({
            isPiPActive: false,
            pipWindow: fakeWindow
        });
        const nextState = reducer(state, {
            type: SET_PIP_WINDOW,
            pipWindow: null
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            ...state,
            pipWindow: null
        });
    });
});

