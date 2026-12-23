import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import { SET_CONNECTION_STATE } from './actionTypes';
import './reducer';

type ITestingState = IReduxState['features/testing'];

describe('Testing Reducer Unit Tests', () => {
    const reducer: Reducer<ITestingState> = ReducerRegistry._elements['features/testing'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            connectionState: ''
        });
    });

    it('ignores unknown actions', () => {
        const initial: ITestingState = Object.freeze({
            connectionState: 'connected'
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates connectionState on SET_CONNECTION_STATE', () => {
        const initial: ITestingState = Object.freeze({
            connectionState: 'connecting'
        });

        expect(reducer(initial, {
            connectionState: 'connected',
            type: SET_CONNECTION_STATE
        })).toStrictEqual({
            connectionState: 'connected'
        });
    });

    it('keeps the same state when SET_CONNECTION_STATE repeats the current value', () => {
        const initial: ITestingState = Object.freeze({
            connectionState: 'conference.connectionRestored'
        });

        expect(reducer(initial, {
            connectionState: 'conference.connectionRestored',
            type: SET_CONNECTION_STATE
        })).toBe(initial);
    });
});
