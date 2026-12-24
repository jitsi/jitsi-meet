import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../../base/redux/ReducerRegistry';

import { _SET_AUDIOMODE_DEVICES, _SET_AUDIOMODE_SUBSCRIPTIONS } from './actionTypes';
import './reducer';

type IMobileAudioModeState = IReduxState['features/mobile/audio-mode'];

describe('Mobile audio-mode Reducer Unit Tests', () => {
    const reducer: Reducer<IMobileAudioModeState> = ReducerRegistry._elements['features/mobile/audio-mode'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            devices: [],
            subscriptions: []
        });
    });

    it('ignores unknown actions', () => {
        const initial: IMobileAudioModeState = Object.freeze({
            devices: [],
            subscriptions: []
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates devices on _SET_AUDIOMODE_DEVICES while preserving subscriptions', () => {
        const subscriptions = [ { remove: () => undefined } ];
        const devices = [ {
            selected: true,
            type: 'SPEAKER'
        } ];
        const initial: IMobileAudioModeState = Object.freeze({
            devices: [],
            subscriptions
        });

        const state = reducer(initial, {
            devices,
            type: _SET_AUDIOMODE_DEVICES
        });

        expect(state).toStrictEqual({
            devices,
            subscriptions
        });
        expect(state.devices).toBe(devices);
        expect(state.subscriptions).toBe(subscriptions);
    });

    it('returns the same state when _SET_AUDIOMODE_DEVICES receives equal devices', () => {
        const initial: IMobileAudioModeState = Object.freeze({
            devices: [ {
                selected: true,
                type: 'SPEAKER'
            } ],
            subscriptions: []
        });

        expect(reducer(initial, {
            devices: [ {
                selected: true,
                type: 'SPEAKER'
            } ],
            type: _SET_AUDIOMODE_DEVICES
        })).toBe(initial);
    });

    it('updates subscriptions on _SET_AUDIOMODE_SUBSCRIPTIONS while preserving devices', () => {
        const devices = [ {
            selected: false,
            type: 'EARPIECE'
        } ];
        const subscriptions = [ { remove: () => undefined } ];
        const initial: IMobileAudioModeState = Object.freeze({
            devices,
            subscriptions: []
        });

        const state = reducer(initial, {
            subscriptions,
            type: _SET_AUDIOMODE_SUBSCRIPTIONS
        });

        expect(state).toStrictEqual({
            devices,
            subscriptions
        });
        expect(state.devices).toBe(devices);
        expect(state.subscriptions).toBe(subscriptions);
    });

    it('removes subscriptions when _SET_AUDIOMODE_SUBSCRIPTIONS receives undefined', () => {
        const devices = [ {
            selected: false,
            type: 'EARPIECE'
        } ];
        const initial: IMobileAudioModeState = Object.freeze({
            devices,
            subscriptions: [ { remove: () => undefined } ]
        });

        expect(reducer(initial, {
            subscriptions: undefined,
            type: _SET_AUDIOMODE_SUBSCRIPTIONS
        })).toStrictEqual({ devices });
    });
});
