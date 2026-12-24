import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../../base/redux/ReducerRegistry';

import { APP_STATE_CHANGED, _SET_APP_STATE_SUBSCRIPTION } from './actionTypes';
import './reducer';

type IMobileBackgroundState = IReduxState['features/mobile/background'];

describe('Mobile background Reducer Unit Tests', () => {
    const reducer: Reducer<IMobileBackgroundState> = ReducerRegistry._elements['features/mobile/background'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            appState: ''
        });
    });

    it('ignores unknown actions', () => {
        const initial: IMobileBackgroundState = Object.freeze({
            appState: 'active'
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates appState on APP_STATE_CHANGED while preserving subscription', () => {
        const subscription = { remove: () => undefined };
        const initial: IMobileBackgroundState = Object.freeze({
            appState: 'active',
            subscription
        });

        const state = reducer(initial, {
            appState: 'background',
            type: APP_STATE_CHANGED
        });

        expect(state).toStrictEqual({
            appState: 'background',
            subscription
        });
        expect(state.subscription).toBe(subscription);
    });

    it('updates subscription on _SET_APP_STATE_SUBSCRIPTION while preserving appState', () => {
        const subscription = { remove: () => undefined };
        const initial: IMobileBackgroundState = Object.freeze({
            appState: 'active'
        });

        const state = reducer(initial, {
            subscription,
            type: _SET_APP_STATE_SUBSCRIPTION
        });

        expect(state).toStrictEqual({
            appState: 'active',
            subscription
        });
        expect(state.subscription).toBe(subscription);
    });

    it('clears subscription on _SET_APP_STATE_SUBSCRIPTION with undefined while preserving appState', () => {
        const initial: IMobileBackgroundState = Object.freeze({
            appState: 'background',
            subscription: { remove: () => undefined }
        });

        const state = reducer(initial, {
            subscription: undefined,
            type: _SET_APP_STATE_SUBSCRIPTION
        });

        expect(state).toStrictEqual({
            appState: 'background',
            subscription: undefined
        });
    });
});
