import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import {
    LIB_DID_DISPOSE,
    LIB_DID_INIT,
    LIB_INIT_ERROR
} from './actionTypes';
import './reducer';

type ILibJitsiMeetState = IReduxState['features/base/lib-jitsi-meet'];

describe('LibJitsiMeet Reducer Unit Tests', () => {
    const reducer: Reducer<ILibJitsiMeetState> = ReducerRegistry._elements['features/base/lib-jitsi-meet'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({});
    });

    it('ignores unknown actions', () => {
        const initial: ILibJitsiMeetState = Object.freeze({
            initialized: true
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('sets initialized to true and clears initError on LIB_DID_INIT', () => {
        const initial: ILibJitsiMeetState = Object.freeze({
            initError: new Error('previous'),
            initialized: false
        });

        expect(reducer(initial, { type: LIB_DID_INIT })).toStrictEqual({
            initError: undefined,
            initialized: true
        });
    });

    it('sets initError and sets initialized to false on LIB_INIT_ERROR', () => {
        const error = new Error('init failed');
        const initial: ILibJitsiMeetState = Object.freeze({
            initialized: true
        });

        const state = reducer(initial, {
            error,
            type: LIB_INIT_ERROR
        });

        expect(state).toStrictEqual({
            initError: error,
            initialized: false
        });
        expect(state.initError).toBe(error);
    });

    it('resets state to default on LIB_DID_DISPOSE', () => {
        const initial: ILibJitsiMeetState = Object.freeze({
            initError: new Error('previous'),
            initialized: true
        });

        expect(reducer(initial, { type: LIB_DID_DISPOSE })).toStrictEqual({});
    });
});
