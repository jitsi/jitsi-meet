import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SIP_GW_AVAILABILITY_CHANGED } from './actionTypes';
import './reducer';

type IVideoSipGWState = IReduxState['features/videosipgw'];

describe('VideoSipGW Reducer Unit Tests', () => {
    const reducer: Reducer<IVideoSipGWState> = ReducerRegistry._elements['features/videosipgw'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({});
    });

    it('ignores unknown actions', () => {
        const initial = Object.freeze({ status: 'available' });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('sets status on SIP_GW_AVAILABILITY_CHANGED', () => {
        const initial = Object.freeze({});
        const state = reducer(initial, {
            type: SIP_GW_AVAILABILITY_CHANGED,
            status: 'available'
        });

        expect(state).toStrictEqual({ status: 'available' });
    });

    it('updates status when status changes', () => {
        const initial = Object.freeze({ status: 'available' });
        const state = reducer(initial, {
            type: SIP_GW_AVAILABILITY_CHANGED,
            status: 'busy'
        });

        expect(state).toStrictEqual({ status: 'busy' });
    });

    it('keeps status when set to the same value', () => {
        const initial = Object.freeze({ status: 'available' });
        const state = reducer(initial, {
            type: SIP_GW_AVAILABILITY_CHANGED,
            status: 'available'
        });

        expect(state).toStrictEqual(initial);
    });
});
