import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_TRANSPORT, SUSPEND_DETECTED } from './actionTypes';
import './reducer';

type IPowerMonitorState = IReduxState['features/power-monitor'];

describe('Power Monitor Reducer Unit Tests', () => {
    const reducer: Reducer<IPowerMonitorState> = ReducerRegistry._elements['features/power-monitor'];

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toStrictEqual({});
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SET_TRANSPORT for setting and clearing transport', () => {
        const fakeTransport = { sendEvent: () => undefined };
        const setState = reducer(Object.freeze({ suspendDetected: true }), {
            type: SET_TRANSPORT,
            transport: fakeTransport
        });

        const expectedSetState = {
            suspendDetected: true,
            transport: fakeTransport
        };

        expect(setState).toStrictEqual(expectedSetState);
        expect(setState.transport).toBe(fakeTransport);

        const otherTransport = { sendEvent: () => undefined };
        const replacedState = reducer(Object.freeze(setState), {
            type: SET_TRANSPORT,
            transport: otherTransport
        });

        expect(replacedState.transport).toBe(otherTransport);

        const clearedState = reducer(Object.freeze(replacedState), {
            type: SET_TRANSPORT,
            transport: undefined
        });

        expect(clearedState).toStrictEqual({
            suspendDetected: true
        });
    });

    it('handles SUSPEND_DETECTED while preserving transport', () => {
        const fakeTransport = { sendEvent: () => undefined };
        const state = reducer(Object.freeze({ transport: fakeTransport }), {
            type: SUSPEND_DETECTED
        });

        expect(state).toStrictEqual({
            suspendDetected: true,
            transport: fakeTransport
        });
    });
});
