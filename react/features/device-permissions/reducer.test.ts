import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_VIDEO_PERMISSION_PROMPT } from './actionTypes';
import './reducer';

type IDevicePermissionsState = IReduxState['features/device-permissions'];

describe('Device Permissions Reducer Unit Tests', () => {
    const reducer: Reducer<IDevicePermissionsState> = ReducerRegistry._elements['features/device-permissions'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({});
    });

    it('ignores unknown actions', () => {
        const prompt: NonNullable<IDevicePermissionsState['videoPrompt']> = {
            id: 1,
            kinds: [ 'video' ],
            onDone: () => undefined
        };
        const initial: IDevicePermissionsState = Object.freeze({ videoPrompt: prompt });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('sets videoPrompt on SET_VIDEO_PERMISSION_PROMPT', () => {
        const prompt: NonNullable<IDevicePermissionsState['videoPrompt']> = {
            id: 1,
            kinds: [ 'audio', 'video' ],
            onDone: () => undefined
        };
        const state = reducer(Object.freeze({}), {
            type: SET_VIDEO_PERMISSION_PROMPT,
            prompt
        });

        expect(state).toStrictEqual({ videoPrompt: prompt });
    });

    it('keeps videoPrompt when setting the same videoPrompt', () => {
        const prompt: NonNullable<IDevicePermissionsState['videoPrompt']> = {
            id: 1,
            kinds: [ 'video' ],
            onDone: () => undefined
        };
        const initial: IDevicePermissionsState = Object.freeze({ videoPrompt: prompt });

        expect(reducer(initial, {
            type: SET_VIDEO_PERMISSION_PROMPT,
            prompt
        })).toStrictEqual(initial);
    });

    it('clears videoPrompt when prompt is undefined', () => {
        const prompt: NonNullable<IDevicePermissionsState['videoPrompt']> = {
            id: 1,
            kinds: [ 'video' ],
            onDone: () => undefined
        };
        const initial: IDevicePermissionsState = Object.freeze({ videoPrompt: prompt });

        expect(reducer(initial, {
            type: SET_VIDEO_PERMISSION_PROMPT,
            prompt: undefined
        })).toStrictEqual({ videoPrompt: undefined });
    });
});
