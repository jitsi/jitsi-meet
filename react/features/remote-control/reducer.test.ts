import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CAPTURE_EVENTS,
    REMOTE_CONTROL_ACTIVE,
    SET_CONTROLLED_PARTICIPANT,
    SET_CONTROLLER,
    SET_RECEIVER_ENABLED,
    SET_RECEIVER_TRANSPORT,
    SET_REQUESTED_PARTICIPANT
} from './actionTypes';
import './reducer';

type IRemoteControlState = IReduxState['features/remote-control'];

describe('Remote Control Reducer Unit Tests', () => {
    const reducer: Reducer<IRemoteControlState> = ReducerRegistry._elements['features/remote-control'];

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toStrictEqual({
            active: false,
            controller: {
                isCapturingEvents: false
            },
            receiver: {
                enabled: false
            }
        });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles REMOTE_CONTROL_ACTIVE while preserving controller and receiver', () => {
        const initial: IRemoteControlState = Object.freeze({
            active: false,
            controller: { isCapturingEvents: true },
            receiver: { enabled: true }
        });
        const updated = reducer(initial, {
            type: REMOTE_CONTROL_ACTIVE,
            active: true
        });

        expect(updated).toStrictEqual({
            active: true,
            controller: { isCapturingEvents: true },
            receiver: { enabled: true }
        });
    });

    it('handles controller actions with deep-frozen state', () => {
        const initialState: IRemoteControlState = Object.freeze({
            active: false,
            controller: Object.freeze({ isCapturingEvents: false }),
            receiver: Object.freeze({ enabled: true })
        });

        const capturing = reducer(initialState, {
            type: CAPTURE_EVENTS,
            isCapturingEvents: true
        });

        expect(capturing).toStrictEqual({
            active: false,
            controller: { isCapturingEvents: true },
            receiver: { enabled: true }
        });

        const requested = reducer(Object.freeze({
            ...capturing,
            controller: Object.freeze(capturing.controller),
            receiver: Object.freeze(capturing.receiver)
        }), {
            type: SET_REQUESTED_PARTICIPANT,
            requestedParticipant: 'p2'
        });

        expect(requested).toStrictEqual({
            active: false,
            controller: {
                isCapturingEvents: true,
                requestedParticipant: 'p2'
            },
            receiver: { enabled: true }
        });

        const controlled = reducer(Object.freeze({
            ...requested,
            controller: Object.freeze(requested.controller),
            receiver: Object.freeze(requested.receiver)
        }), {
            type: SET_CONTROLLED_PARTICIPANT,
            controlled: 'p2'
        });

        expect(controlled).toStrictEqual({
            active: false,
            controller: {
                controlled: 'p2',
                isCapturingEvents: true,
                requestedParticipant: 'p2'
            },
            receiver: { enabled: true }
        });
    });

    it('handles receiver actions (SET_RECEIVER_ENABLED, SET_CONTROLLER, SET_RECEIVER_TRANSPORT)', () => {
        const fakeTransport = {
            dispose: () => undefined,
            on: () => undefined,
            sendEvent: () => undefined,
            sendRequest: () => undefined
        };
        const initial: IRemoteControlState = Object.freeze({
            active: false,
            controller: Object.freeze({ isCapturingEvents: true }),
            receiver: Object.freeze({ enabled: false })
        });

        const enabled = reducer(initial, {
            type: SET_RECEIVER_ENABLED,
            enabled: true
        });

        expect(enabled).toStrictEqual({
            active: false,
            controller: { isCapturingEvents: true },
            receiver: { enabled: true }
        });

        const withController = reducer(Object.freeze({
            ...enabled,
            controller: Object.freeze(enabled.controller),
            receiver: Object.freeze(enabled.receiver)
        }), {
            type: SET_CONTROLLER,
            controller: 'mod-1'
        });

        expect(withController).toStrictEqual({
            active: false,
            controller: { isCapturingEvents: true },
            receiver: {
                controller: 'mod-1',
                enabled: true
            }
        });

        const withTransport = reducer(Object.freeze({
            ...withController,
            controller: Object.freeze(withController.controller),
            receiver: Object.freeze(withController.receiver)
        }), {
            type: SET_RECEIVER_TRANSPORT,
            transport: fakeTransport
        });

        expect(withTransport).toStrictEqual({
            active: false,
            controller: { isCapturingEvents: true },
            receiver: {
                controller: 'mod-1',
                enabled: true,
                transport: fakeTransport
            }
        });
        expect(withTransport.receiver.transport).toBe(fakeTransport);

        const clearedTransport = reducer(Object.freeze({
            ...withTransport,
            controller: Object.freeze(withTransport.controller),
            receiver: Object.freeze(withTransport.receiver)
        }), {
            type: SET_RECEIVER_TRANSPORT,
            transport: undefined
        });

        expect(clearedTransport).toStrictEqual({
            active: false,
            controller: { isCapturingEvents: true },
            receiver: {
                controller: 'mod-1',
                enabled: true
            }
        });
    });
});
