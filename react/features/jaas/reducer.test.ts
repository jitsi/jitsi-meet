import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_DETAILS } from './actionTypes';
import { STATUSES } from './constants';
import { DEFAULT_STATE, IJaaSState } from './reducer';

describe('JaaS Reducer Unit Tests', () => {
    const reducer: Reducer<IJaaSState> = ReducerRegistry._elements['features/jaas'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state for unknown action', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state).toEqual(DEFAULT_STATE);
    });

    it('defaults disabledFeatures when SET_DETAILS payload omits it', () => {
        const state = reducer(undefined, {
            payload: { status: STATUSES.ACTIVE },
            type: SET_DETAILS
        });

        expect(state.disabledFeatures).toEqual([]);
    });

    it('keeps the values from the SET_DETAILS payload', () => {
        const state = reducer(undefined, {
            payload: {
                disabledFeatures: [ 'recording' ],
                status: STATUSES.BLOCKED
            },
            type: SET_DETAILS
        });

        expect(state).toEqual({
            disabledFeatures: [ 'recording' ],
            status: STATUSES.BLOCKED
        });
    });

    it('replaces the previous details on SET_DETAILS', () => {
        const initialState: IJaaSState = {
            disabledFeatures: [ 'recording' ],
            outdated: true,
            status: STATUSES.BLOCKED
        };
        const state = reducer(initialState, {
            payload: { status: STATUSES.ACTIVE },
            type: SET_DETAILS
        });

        expect(state).toEqual({
            disabledFeatures: [],
            status: STATUSES.ACTIVE
        });
    });
});
