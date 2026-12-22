import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { OPEN_WEB_APP } from './actionTypes';
import './reducer';

type IDeepLinkingState = IReduxState['features/deep-linking'];

describe('Deep Linking Reducer Unit Tests', () => {
    const reducer: Reducer<IDeepLinkingState> = ReducerRegistry._elements['features/deep-linking'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state (empty object) and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({});
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles OPEN_WEB_APP by setting launchInWeb to true', () => {
        const initial: IDeepLinkingState = Object.freeze({});
        const state = reducer(initial, { type: OPEN_WEB_APP });

        expect(state.launchInWeb).toBe(true);
    });

    it('idempotent: OPEN_WEB_APP on already true state preserves value', () => {
        const initial: IDeepLinkingState = Object.freeze({ launchInWeb: true });
        const state = reducer(initial, { type: OPEN_WEB_APP });

        expect(state.launchInWeb).toBe(true);
    });
});
