import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import PersistenceRegistry from '../base/redux/PersistenceRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { BACKGROUND_ENABLED, SET_VIRTUAL_BACKGROUND } from './actionTypes';

vi.mock('../base/redux/PersistenceRegistry', () => ({
    default: {
        register: vi.fn()
    }
}));

import './reducer';

type IVirtualBackgroundState = IReduxState['features/virtual-background'];

describe('Virtual Background Reducer Unit Tests', () => {
    const reducer: Reducer<IVirtualBackgroundState> = ReducerRegistry._elements['features/virtual-background'];

    it('returns default state, registers persistence, and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({});
        expect(PersistenceRegistry.register).toHaveBeenCalledWith('features/virtual-background');
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SET_VIRTUAL_BACKGROUND while preserving existing state', () => {
        const initial: IVirtualBackgroundState = Object.freeze({
            backgroundEffectEnabled: true
        });
        const state = reducer(initial, {
            type: SET_VIRTUAL_BACKGROUND,
            backgroundType: 'blur',
            blurValue: 8,
            selectedThumbnail: 'blur',
            virtualSource: 'https://example.com/bg.png'
        });

        expect(state).toEqual({
            backgroundEffectEnabled: true,
            backgroundType: 'blur',
            blurValue: 8,
            selectedThumbnail: 'blur',
            virtualSource: 'https://example.com/bg.png'
        });
    });

    it('handles BACKGROUND_ENABLED while preserving existing state', () => {
        const initial: IVirtualBackgroundState = Object.freeze({
            virtualSource: 'https://example.com/bg.png'
        });
        const enabled = reducer(initial, {
            type: BACKGROUND_ENABLED,
            backgroundEffectEnabled: true
        });

        expect(enabled).toEqual({
            backgroundEffectEnabled: true,
            virtualSource: 'https://example.com/bg.png'
        });

        const disabled = reducer(Object.freeze(enabled), {
            type: BACKGROUND_ENABLED,
            backgroundEffectEnabled: false
        });

        expect(disabled).toEqual({
            backgroundEffectEnabled: false,
            virtualSource: 'https://example.com/bg.png'
        });
    });
});
