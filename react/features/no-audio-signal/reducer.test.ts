import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { setNoAudioSignalNotificationUid } from './actions';
import './reducer';

type INoAudioSignalState = IReduxState['features/no-audio-signal'];

describe('No Audio Signal Reducer Unit Tests', () => {
    const reducer: Reducer<INoAudioSignalState> = ReducerRegistry._elements['features/no-audio-signal'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({});
    });

    it('ignores unknown actions', () => {
        const initial = Object.freeze({ noAudioSignalNotificationUid: 'uid-1' });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('sets noAudioSignalNotificationUid on SET_NO_AUDIO_SIGNAL_NOTIFICATION_UID', () => {
        const initial = Object.freeze({});
        const state = reducer(initial, setNoAudioSignalNotificationUid('uid-1'));

        expect(state).toStrictEqual({ noAudioSignalNotificationUid: 'uid-1' });
    });

    it('replaces existing noAudioSignalNotificationUid', () => {
        const initial = Object.freeze({ noAudioSignalNotificationUid: 'uid-1' });
        const state = reducer(initial, setNoAudioSignalNotificationUid('uid-2'));

        expect(state).toStrictEqual({ noAudioSignalNotificationUid: 'uid-2' });
    });

    it('returns same state reference when setting the same uid', () => {
        const initial = Object.freeze({ noAudioSignalNotificationUid: 'uid-1' });

        expect(reducer(initial, setNoAudioSignalNotificationUid('uid-1'))).toBe(initial);
    });

    it('clears noAudioSignalNotificationUid when uid is undefined', () => {
        const initial = Object.freeze({ noAudioSignalNotificationUid: 'uid-1' });
        const state = reducer(initial, setNoAudioSignalNotificationUid());

        expect(state).toStrictEqual({});
    });
});
