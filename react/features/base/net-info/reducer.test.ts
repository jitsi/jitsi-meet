import type { NetInfoCellularGeneration, NetInfoStateType } from '@react-native-community/netinfo';
import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import { SET_NETWORK_INFO, _STORE_NETWORK_INFO_CLEANUP } from './actionTypes';
import { STORE_NAME } from './constants';
import './reducer';

type INetInfoState = IReduxState['features/base/net-info'];

describe('Net info Reducer Unit Tests', () => {
    const reducer: Reducer<INetInfoState> = ReducerRegistry._elements[STORE_NAME];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            isOnline: true
        });
    });

    it('ignores unknown actions', () => {
        const initial: INetInfoState = Object.freeze({
            isOnline: false,
            networkType: 'none' as NetInfoStateType
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates network info on SET_NETWORK_INFO while preserving _cleanup', () => {
        const cleanup = () => undefined;
        const details = { isConnectionExpensive: false };
        const initial: INetInfoState = Object.freeze({
            _cleanup: cleanup,
            isOnline: true
        });

        const state = reducer(initial, {
            cellularGeneration: '4g',
            details,
            isOnline: false,
            networkType: 'cellular',
            type: SET_NETWORK_INFO
        });

        expect(state).toStrictEqual({
            _cleanup: cleanup,
            cellularGeneration: '4g',
            details,
            isOnline: false,
            networkType: 'cellular'
        });
        expect(state._cleanup).toBe(cleanup);
        expect(state.details).toBe(details);
    });

    it('stores cleanup on _STORE_NETWORK_INFO_CLEANUP while preserving network info', () => {
        const cleanup = () => undefined;
        const details = { isConnectionExpensive: true };
        const initial: INetInfoState = Object.freeze({
            cellularGeneration: '5g' as NetInfoCellularGeneration,
            details,
            isOnline: true,
            networkType: 'cellular' as NetInfoStateType
        });

        const state = reducer(initial, {
            cleanup,
            type: _STORE_NETWORK_INFO_CLEANUP
        });

        expect(state).toStrictEqual({
            _cleanup: cleanup,
            cellularGeneration: '5g' as NetInfoCellularGeneration,
            details,
            isOnline: true,
            networkType: 'cellular' as NetInfoStateType
        });
        expect(state._cleanup).toBe(cleanup);
    });

    it('removes _cleanup when _STORE_NETWORK_INFO_CLEANUP receives undefined', () => {
        const initial: INetInfoState = Object.freeze({
            _cleanup: () => undefined,
            isOnline: true
        });

        expect(reducer(initial, {
            cleanup: undefined,
            type: _STORE_NETWORK_INFO_CLEANUP
        })).toStrictEqual({ isOnline: true });
    });

    it('replaces the details of the previous network with null on SET_NETWORK_INFO', () => {
        const initial: INetInfoState = Object.freeze({
            details: {
                ipAddress: '192.168.1.10',
                isConnectionExpensive: false
            },
            isOnline: true,
            networkType: 'wifi' as NetInfoStateType
        });

        expect(reducer(initial, {
            details: null,
            isOnline: false,
            networkType: 'none',
            type: SET_NETWORK_INFO
        })).toStrictEqual({
            details: null,
            isOnline: false,
            networkType: 'none'
        });
    });
});
