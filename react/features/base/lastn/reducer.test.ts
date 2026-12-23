import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import { SET_LAST_N } from './actionTypes';
import './reducer';

type ILastNState = IReduxState['features/base/lastn'];

describe('LastN Reducer Unit Tests', () => {
    const reducer: Reducer<ILastNState> = ReducerRegistry._elements['features/base/lastn'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({});
    });

    it('ignores unknown actions', () => {
        const initial: ILastNState = Object.freeze({
            lastN: 4
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it.each([
        -1,
        0,
        5,
        undefined
    ])('updates lastN to %s on SET_LAST_N', lastN => {
        const initial: ILastNState = Object.freeze({
            lastN: 2
        });

        expect(reducer(initial, {
            lastN,
            type: SET_LAST_N
        })).toStrictEqual({
            lastN
        });
    });
});
