import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_MAX_MODE, TOGGLE_E2EE } from './actionTypes';
import { MAX_MODE } from './constants';
import './reducer';

type IE2EEState = IReduxState['features/e2ee'];

describe('E2EE Reducer Unit Tests', () => {
    const reducer: Reducer<IE2EEState> = ReducerRegistry._elements['features/e2ee'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            enabled: false,
            maxMode: MAX_MODE.DISABLED
        });
        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates enabled on TOGGLE_E2EE', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
        const enabledState = reducer(initial, {
            type: TOGGLE_E2EE,
            enabled: true
        });

        expect(enabledState).toEqual({
            enabled: true,
            maxMode: MAX_MODE.DISABLED
        });

        const disabledState = reducer(enabledState, {
            type: TOGGLE_E2EE,
            enabled: false
        });

        expect(disabledState).toEqual({
            enabled: false,
            maxMode: MAX_MODE.DISABLED
        });
    });

    it.each([
        MAX_MODE.ENABLED,
        MAX_MODE.THRESHOLD_EXCEEDED,
        MAX_MODE.DISABLED
    ])('updates maxMode to %s on SET_MAX_MODE', maxMode => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
        const nextState = reducer(initial, {
            type: SET_MAX_MODE,
            maxMode
        });

        expect(nextState).toEqual({
            enabled: false,
            maxMode
        });
    });
});
