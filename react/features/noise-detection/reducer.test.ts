import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_NOISY_AUDIO_INPUT_NOTIFICATION_UID } from './actionTypes';
import './reducer';

type INoiseDetectionState = IReduxState['features/noise-detection'];

describe('Noise Detection Reducer Unit Tests', () => {
    const reducer: Reducer<INoiseDetectionState> = ReducerRegistry._elements['features/noise-detection'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({});
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SET_NOISY_AUDIO_INPUT_NOTIFICATION_UID for setting and clearing uid', () => {
        const setState = reducer(Object.freeze({}), {
            type: SET_NOISY_AUDIO_INPUT_NOTIFICATION_UID,
            uid: 'noisy-1'
        });

        expect(setState).toEqual({ noisyAudioInputNotificationUid: 'noisy-1' });

        const clearedState = reducer(Object.freeze(setState), {
            type: SET_NOISY_AUDIO_INPUT_NOTIFICATION_UID,
            uid: undefined
        });

        expect(clearedState).toStrictEqual({});
    });
});
