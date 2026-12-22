import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_GOOGLE_API_PROFILE,
    SET_GOOGLE_API_STATE
} from './actionTypes';
import { GOOGLE_API_STATES } from './constants';
import './reducer';

type IGoogleApiState = IReduxState['features/google-api'];

describe('Google API Reducer Unit Tests', () => {
    const reducer: Reducer<IGoogleApiState> = ReducerRegistry._elements['features/google-api'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            googleAPIState: GOOGLE_API_STATES.NEEDS_LOADING,
            profileEmail: ''
        });
    });

    it('ignores unknown actions', () => {
        const initial: IGoogleApiState = Object.freeze({
            googleAPIState: GOOGLE_API_STATES.LOADED,
            profileEmail: 'user@example.com'
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates googleAPIState and googleResponse on SET_GOOGLE_API_STATE while preserving profileEmail', () => {
        const response = { status: 'ok' };
        const initial: IGoogleApiState = Object.freeze({
            googleAPIState: GOOGLE_API_STATES.NEEDS_LOADING,
            profileEmail: 'user@example.com'
        });

        expect(reducer(initial, {
            type: SET_GOOGLE_API_STATE,
            googleAPIState: GOOGLE_API_STATES.LOADED,
            googleResponse: response
        })).toStrictEqual({
            googleAPIState: GOOGLE_API_STATES.LOADED,
            googleResponse: response,
            profileEmail: 'user@example.com'
        });
    });

    it('clears googleResponse on SET_GOOGLE_API_STATE without a response', () => {
        const initial: IGoogleApiState = Object.freeze({
            googleAPIState: GOOGLE_API_STATES.SIGNED_IN,
            googleResponse: { user: { email: 'user@example.com' } },
            profileEmail: 'user@example.com'
        });

        expect(reducer(initial, {
            type: SET_GOOGLE_API_STATE,
            googleAPIState: GOOGLE_API_STATES.LOADED
        })).toStrictEqual({
            googleAPIState: GOOGLE_API_STATES.LOADED,
            googleResponse: undefined,
            profileEmail: 'user@example.com'
        });
    });

    it('updates profileEmail on SET_GOOGLE_API_PROFILE while preserving googleAPIState and googleResponse', () => {
        const response = { status: 'ok' };
        const initial: IGoogleApiState = Object.freeze({
            googleAPIState: GOOGLE_API_STATES.LOADED,
            googleResponse: response,
            profileEmail: 'old@example.com'
        });

        expect(reducer(initial, {
            type: SET_GOOGLE_API_PROFILE,
            profileEmail: 'new@example.com'
        })).toStrictEqual({
            googleAPIState: GOOGLE_API_STATES.LOADED,
            googleResponse: response,
            profileEmail: 'new@example.com'
        });
    });
});
