import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import { SET_PRECALL_TEST_RESULTS, SET_UNSAFE_ROOM_CONSENT } from './actionTypes';
import './reducer.web';
import { IPreCallTestState, PreCallTestStatus } from './types';

type IPreMeetingState = IReduxState['features/base/premeeting'];

describe('Premeeting Reducer Unit Tests', () => {
    const reducer: Reducer<IPreMeetingState> = ReducerRegistry._elements['features/base/premeeting'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            preCallTestState: {
                status: PreCallTestStatus.INITIAL
            },
            unsafeRoomConsent: false
        });
    });

    it('ignores unknown actions', () => {
        const initial: IPreMeetingState = Object.freeze({
            preCallTestState: Object.freeze({
                status: PreCallTestStatus.RUNNING
            }),
            unsafeRoomConsent: true
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates preCallTestState on SET_PRECALL_TEST_RESULTS while preserving unsafeRoomConsent', () => {
        const initial: IPreMeetingState = Object.freeze({
            preCallTestState: Object.freeze({
                status: PreCallTestStatus.INITIAL
            }),
            unsafeRoomConsent: true
        });
        const nextValue: IPreCallTestState = {
            result: {
                connected: true,
                durationMs: 120,
                relayProtocol: 'udp'
            },
            status: PreCallTestStatus.FINISHED
        };

        const state = reducer(initial, {
            type: SET_PRECALL_TEST_RESULTS,
            value: nextValue
        });

        expect(state).not.toBe(initial);
        expect(state).toStrictEqual({
            preCallTestState: nextValue,
            unsafeRoomConsent: true
        });
        expect(state.preCallTestState).toBe(nextValue);
    });

    it('preserves previous result while RUNNING a re-check and clears it on FAILED', () => {
        const lastResult = Object.freeze({
            connected: true,
            durationMs: 95,
            relayProtocol: 'tcp' as const
        });
        const initial: IPreMeetingState = Object.freeze({
            preCallTestState: Object.freeze({
                result: lastResult,
                status: PreCallTestStatus.FINISHED
            }),
            unsafeRoomConsent: false
        });
        const runningValue: IPreCallTestState = {
            result: lastResult,
            status: PreCallTestStatus.RUNNING
        };

        const runningState = reducer(initial, {
            type: SET_PRECALL_TEST_RESULTS,
            value: runningValue
        });

        expect(runningState).toStrictEqual({
            preCallTestState: runningValue,
            unsafeRoomConsent: false
        });
        expect(runningState.preCallTestState.result).toBe(lastResult);

        const failedValue: IPreCallTestState = {
            status: PreCallTestStatus.FAILED
        };

        expect(reducer(runningState, {
            type: SET_PRECALL_TEST_RESULTS,
            value: failedValue
        })).toStrictEqual({
            preCallTestState: failedValue,
            unsafeRoomConsent: false
        });
    });

    it('updates unsafeRoomConsent on SET_UNSAFE_ROOM_CONSENT while preserving preCallTestState', () => {
        const preCallTestState: IPreCallTestState = Object.freeze({
            result: Object.freeze({
                connected: true,
                durationMs: 80,
                relayProtocol: 'udp'
            }),
            status: PreCallTestStatus.FINISHED
        });
        const initial: IPreMeetingState = Object.freeze({
            preCallTestState,
            unsafeRoomConsent: false
        });

        const consented = reducer(initial, {
            consent: true,
            type: SET_UNSAFE_ROOM_CONSENT
        });

        expect(consented).not.toBe(initial);
        expect(consented).toStrictEqual({
            preCallTestState,
            unsafeRoomConsent: true
        });
        expect(consented.preCallTestState).toBe(preCallTestState);

        expect(reducer(consented, {
            consent: false,
            type: SET_UNSAFE_ROOM_CONSENT
        })).toStrictEqual({
            preCallTestState,
            unsafeRoomConsent: false
        });
    });
});
