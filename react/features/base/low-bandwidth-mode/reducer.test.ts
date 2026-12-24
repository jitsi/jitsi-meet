import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import { SET_LOW_BANDWIDTH_MODE } from './actionTypes';
import './reducer';

type ILowBandwidthModeState = IReduxState['features/base/low-bandwidth-mode'];

describe('Low bandwidth mode Reducer Unit Tests', () => {
    const reducer: Reducer<ILowBandwidthModeState> = ReducerRegistry._elements['features/base/low-bandwidth-mode'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            enabled: false
        });
    });

    it('ignores unknown actions', () => {
        const initial: ILowBandwidthModeState = Object.freeze({
            enabled: true
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it.each([
        true,
        false
    ])('sets enabled to %s on SET_LOW_BANDWIDTH_MODE', value => {
        const initial: ILowBandwidthModeState = Object.freeze({
            enabled: !value
        });

        expect(reducer(initial, {
            lowBandwidthMode: value,
            type: SET_LOW_BANDWIDTH_MODE
        })).toStrictEqual({
            enabled: value
        });
    });

    it.each([
        true,
        false
    ])('keeps enabled unchanged when SET_LOW_BANDWIDTH_MODE sets %s again', value => {
        const initial: ILowBandwidthModeState = Object.freeze({
            enabled: value
        });

        expect(reducer(initial, {
            lowBandwidthMode: value,
            type: SET_LOW_BANDWIDTH_MODE
        })).toStrictEqual(initial);
    });
});
