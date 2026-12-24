import { AnyAction, Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib-jitsi-meet', () => ({
    JitsiConnectionErrors: {
        NOT_LIVE_ERROR: 'connection.notLive',
        PASSWORD_REQUIRED: 'connection.passwordRequired'
    }
}));

import { SET_ROOM } from '../conference/actionTypes';
import { SET_JWT } from '../jwt/actionTypes';
import { JitsiConnectionErrors } from '../lib-jitsi-meet';
import ReducerRegistry from '../redux/ReducerRegistry';

import {
    CONNECTION_DISCONNECTED,
    CONNECTION_ESTABLISHED,
    CONNECTION_FAILED,
    CONNECTION_SERVER_FEATURES_UPDATED,
    CONNECTION_WILL_CONNECT,
    SET_LOCATION_URL,
    SET_PREFER_VISITOR,
    SHOW_CONNECTION_INFO
} from './actionTypes';
import './reducer';
// eslint-disable-next-line no-duplicate-imports
import type { IConnectionState } from './reducer';

/**
 * Recursively freezes an object to ensure reducer tests catch in-place mutations.
 *
 * @param {T} obj - Object to freeze.
 * @returns {T}
 */
function deepFreeze<T>(obj: T): T {
    if (obj && typeof obj === 'object') {
        Object.freeze(obj);
        Object.values(obj).forEach(value => {
            deepFreeze(value);
        });
    }

    return obj;
}

describe('base/connection reducer', () => {
    const reducer = ReducerRegistry._elements['features/base/connection'] as Reducer<IConnectionState, AnyAction>;
    const mockConnection = { id: 'conn-1' } as unknown as IConnectionState['connection'];
    const otherConnection = { id: 'conn-2' } as unknown as IConnectionState['connection'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default empty state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({});
    });

    it('returns the same state reference for an unknown action', () => {
        const state = deepFreeze<IConnectionState>({ preferVisitor: true });

        expect(reducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    describe('CONNECTION_WILL_CONNECT', () => {
        it('sets connecting and clears previous connection fields while keeping locationURL and preferVisitor', () => {
            const locationURL = new URL('https://meet.jit.si/room');
            const state = deepFreeze<IConnectionState>({
                connection: mockConnection,
                error: { name: 'err' },
                locationURL,
                passwordRequired: mockConnection,
                preferVisitor: true,
                serverFeatures: [ 'feat-1' ],
                timeEstablished: 1234
            });

            const nextState = reducer(state, {
                type: CONNECTION_WILL_CONNECT,
                connection: otherConnection
            });

            expect(nextState).toEqual({
                connecting: otherConnection,
                connection: undefined,
                error: undefined,
                locationURL,
                passwordRequired: undefined,
                preferVisitor: true,
                serverFeatures: undefined,
                timeEstablished: undefined
            });
        });
    });

    describe('CONNECTION_ESTABLISHED', () => {
        it('sets connection and timeEstablished and clears connecting, error, and passwordRequired', () => {
            const state = deepFreeze<IConnectionState>({
                connecting: mockConnection,
                error: { name: 'err' },
                passwordRequired: mockConnection,
                serverFeatures: [ 'feat-1' ]
            });

            const nextState = reducer(state, {
                type: CONNECTION_ESTABLISHED,
                connection: mockConnection,
                timeEstablished: 5678
            });

            expect(nextState).toEqual({
                connecting: undefined,
                connection: mockConnection,
                error: undefined,
                passwordRequired: undefined,
                serverFeatures: [ 'feat-1' ],
                timeEstablished: 5678
            });
        });
    });

    describe('CONNECTION_DISCONNECTED', () => {
        it('ignores when connection does not match current connection or connecting', () => {
            const state = deepFreeze<IConnectionState>({
                connection: mockConnection,
                timeEstablished: 1000
            });

            expect(reducer(state, {
                type: CONNECTION_DISCONNECTED,
                connection: otherConnection
            })).toBe(state);
        });

        it('clears connection fields when matching current connection and keeps unrelated fields', () => {
            const locationURL = new URL('https://meet.jit.si/room');
            const error = { name: 'err' };
            const state = deepFreeze<IConnectionState>({
                connecting: undefined,
                connection: mockConnection,
                error,
                locationURL,
                preferVisitor: true,
                serverFeatures: [ 'feat-1' ],
                timeEstablished: 1000
            });

            expect(reducer(state, {
                type: CONNECTION_DISCONNECTED,
                connection: mockConnection
            })).toEqual({
                connecting: undefined,
                connection: undefined,
                error,
                locationURL,
                preferVisitor: undefined,
                serverFeatures: undefined,
                timeEstablished: undefined
            });
        });

        it('clears connection fields when matching connecting', () => {
            const state = deepFreeze<IConnectionState>({
                connecting: mockConnection,
                preferVisitor: true
            });

            expect(reducer(state, {
                type: CONNECTION_DISCONNECTED,
                connection: mockConnection
            })).toEqual({
                connecting: undefined,
                connection: undefined,
                preferVisitor: undefined,
                serverFeatures: undefined,
                timeEstablished: undefined
            });
        });
    });

    describe('CONNECTION_FAILED', () => {
        it('ignores when current connection exists and does not match action.connection', () => {
            const state = deepFreeze<IConnectionState>({
                connection: mockConnection
            });

            expect(reducer(state, {
                type: CONNECTION_FAILED,
                connection: otherConnection,
                error: { name: 'connection.otherError' }
            })).toBe(state);
        });

        it('clears connection fields and sets error for generic failure', () => {
            const error = { name: 'connection.otherError' };
            const state = deepFreeze<IConnectionState>({
                connecting: mockConnection,
                preferVisitor: true,
                serverFeatures: [ 'feat-1' ]
            });

            expect(reducer(state, {
                type: CONNECTION_FAILED,
                connection: mockConnection,
                error
            })).toEqual({
                connecting: undefined,
                connection: undefined,
                error,
                passwordRequired: undefined,
                preferVisitor: undefined,
                serverFeatures: undefined
            });
        });

        it('sets passwordRequired when error is PASSWORD_REQUIRED', () => {
            const error = { name: JitsiConnectionErrors.PASSWORD_REQUIRED };
            const state = deepFreeze<IConnectionState>({
                connecting: mockConnection
            });

            expect(reducer(state, {
                type: CONNECTION_FAILED,
                connection: mockConnection,
                error
            })).toEqual({
                connecting: undefined,
                connection: undefined,
                error,
                passwordRequired: mockConnection,
                preferVisitor: undefined,
                serverFeatures: undefined
            });
        });

        it('preserves preferVisitor when error is NOT_LIVE_ERROR', () => {
            const error = { name: JitsiConnectionErrors.NOT_LIVE_ERROR };
            const state = deepFreeze<IConnectionState>({
                connecting: mockConnection,
                preferVisitor: true
            });

            expect(reducer(state, {
                type: CONNECTION_FAILED,
                connection: mockConnection,
                error
            })).toEqual({
                connecting: undefined,
                connection: undefined,
                error,
                passwordRequired: undefined,
                preferVisitor: true,
                serverFeatures: undefined
            });
        });

        it('clears connection fields when matching established state.connection', () => {
            const error = { name: 'connection.dropped' };
            const state = deepFreeze<IConnectionState>({
                connection: mockConnection,
                serverFeatures: [ 'feat-1' ]
            });

            expect(reducer(state, {
                type: CONNECTION_FAILED,
                connection: mockConnection,
                error
            })).toEqual({
                connecting: undefined,
                connection: undefined,
                error,
                passwordRequired: undefined,
                preferVisitor: undefined,
                serverFeatures: undefined
            });
        });

        it('handles failure when there is no current connection in state', () => {
            const error = { name: 'connection.otherError' };
            const state = deepFreeze<IConnectionState>({});

            expect(reducer(state, {
                type: CONNECTION_FAILED,
                connection: mockConnection,
                error
            })).toEqual({
                connecting: undefined,
                connection: undefined,
                error,
                passwordRequired: undefined,
                preferVisitor: undefined,
                serverFeatures: undefined
            });
        });
    });

    describe('CONNECTION_SERVER_FEATURES_UPDATED', () => {
        it('updates serverFeatures when connection matches current connection or connecting', () => {
            const state = deepFreeze<IConnectionState>({
                connection: mockConnection
            });

            expect(reducer(state, {
                type: CONNECTION_SERVER_FEATURES_UPDATED,
                connection: mockConnection,
                features: [ 'feat-1', 'feat-2' ]
            })).toEqual({
                connection: mockConnection,
                serverFeatures: [ 'feat-1', 'feat-2' ]
            });
        });

        it('ignores when connection does not match current connection', () => {
            const state = deepFreeze<IConnectionState>({
                connection: mockConnection,
                serverFeatures: [ 'feat-1' ]
            });

            expect(reducer(state, {
                type: CONNECTION_SERVER_FEATURES_UPDATED,
                connection: otherConnection,
                features: [ 'feat-2' ]
            })).toBe(state);
        });
    });

    it('sets preferVisitor on SET_JWT', () => {
        const state = deepFreeze<IConnectionState>({});

        expect(reducer(state, {
            type: SET_JWT,
            preferVisitor: true
        })).toEqual({
            preferVisitor: true
        });
    });

    it('sets locationURL on SET_LOCATION_URL', () => {
        const locationURL = new URL('https://meet.jit.si/room');
        const state = deepFreeze<IConnectionState>({});

        expect(reducer(state, {
            type: SET_LOCATION_URL,
            locationURL
        })).toEqual({
            locationURL
        });
    });

    it('sets preferVisitor on SET_PREFER_VISITOR', () => {
        const state = deepFreeze<IConnectionState>({});

        expect(reducer(state, {
            type: SET_PREFER_VISITOR,
            preferVisitor: false
        })).toEqual({
            preferVisitor: false
        });
    });

    it('clears error and passwordRequired on SET_ROOM', () => {
        const state = deepFreeze<IConnectionState>({
            connection: mockConnection,
            error: { name: 'err' },
            passwordRequired: mockConnection
        });

        expect(reducer(state, { type: SET_ROOM })).toEqual({
            connection: mockConnection,
            error: undefined,
            passwordRequired: undefined
        });
    });

    it('sets showConnectionInfo on SHOW_CONNECTION_INFO', () => {
        const state = deepFreeze<IConnectionState>({});

        expect(reducer(state, {
            type: SHOW_CONNECTION_INFO,
            showConnectionInfo: true
        })).toEqual({
            showConnectionInfo: true
        });
    });
});
