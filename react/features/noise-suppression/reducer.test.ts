import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_NOISE_SUPPRESSION_ENABLED } from './actionTypes';

const mocks = vi.hoisted(() => ({
    persistenceRegisterCalls: [] as string[]
}));

vi.mock('../base/redux/PersistenceRegistry', () => ({
    default: {
        register: (name: string) => {
            mocks.persistenceRegisterCalls.push(name);
        }
    }
}));

import './reducer';

type INoiseSuppressionState = IReduxState['features/noise-suppression'];

describe('Noise Suppression Reducer Unit Tests', () => {
    const reducer: Reducer<INoiseSuppressionState> = ReducerRegistry._elements['features/noise-suppression'];

    it('is registered in ReducerRegistry and PersistenceRegistry', () => {
        expect(reducer).toBeDefined();
        expect(mocks.persistenceRegisterCalls).toContain('features/noise-suppression');
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({ enabled: false });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SET_NOISE_SUPPRESSION_ENABLED for true and false', () => {
        const enabled = reducer(Object.freeze({ enabled: false }), {
            type: SET_NOISE_SUPPRESSION_ENABLED,
            enabled: true
        });

        expect(enabled).toEqual({ enabled: true });

        const disabled = reducer(Object.freeze(enabled), {
            type: SET_NOISE_SUPPRESSION_ENABLED,
            enabled: false
        });

        expect(disabled).toEqual({ enabled: false });
    });
});
