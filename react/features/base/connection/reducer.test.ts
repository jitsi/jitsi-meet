import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib-jitsi-meet', () => ({
    JitsiConnectionErrors: {
        NOT_LIVE_ERROR: 'connection.notLiveError',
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

const reducer = ReducerRegistry._elements['features/base/connection'];

const mockConnection = (id = 'c1') => ({ id } as unknown as IConnectionState['connection']);

const deepFreeze = <T>(obj: T): T => {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
        Object.freeze(obj);
        Object.values(obj).forEach(val => deepFreeze(val));
    }

    return obj;
};

describe('base/connection reducer', () => {
    it('returns initial empty state for unknown actions', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({});
    });

    it('handles CONNECTION_WILL_CONNECT by setting connecting and clearing stale fields', () => {
        const nextConn = mockConnection('c2');
        const state = deepFreeze<IConnectionState>({
            connection: mockConnection('c1'),
            error: { name: 'err' } as any,
            passwordRequired: mockConnection('c1'),
            serverFeatures: [ 'feat-a' ],
            timeEstablished: 12345
        });

        const next = reducer(state, {
            type: CONNECTION_WILL_CONNECT,
            connection: nextConn
        });

        expect(next.connecting).toBe(nextConn);
        expect(next.connection).toBeUndefined();
        expect(next.error).toBeUndefined();
        expect(next.passwordRequired).toBeUndefined();
        expect(next.serverFeatures).toBeUndefined();
        expect(next.timeEstablished).toBeUndefined();
    });

    it('handles CONNECTION_ESTABLISHED by setting connection and timeEstablished', () => {
        const conn = mockConnection('c1');
        const state = deepFreeze<IConnectionState>({
            connecting: conn,
            error: { name: 'err' } as any,
            passwordRequired: conn
        });

        const next = reducer(state, {
            type: CONNECTION_ESTABLISHED,
            connection: conn,
            timeEstablished: 99999
        });

        expect(next.connecting).toBeUndefined();
        expect(next.connection).toBe(conn);
        expect(next.error).toBeUndefined();
        expect(next.passwordRequired).toBeUndefined();
        expect(next.timeEstablished).toBe(99999);
    });

    describe('CONNECTION_DISCONNECTED', () => {
        it('clears connection state when disconnecting the current connection', () => {
            const conn = mockConnection('c1');
            const state = deepFreeze<IConnectionState>({
                connection: conn,
                preferVisitor: true,
                serverFeatures: [ 'feat-a' ],
                timeEstablished: 500
            });

            const next = reducer(state, {
                type: CONNECTION_DISCONNECTED,
                connection: conn
            });

            expect(next.connecting).toBeUndefined();
            expect(next.connection).toBeUndefined();
            expect(next.preferVisitor).toBeUndefined();
            expect(next.serverFeatures).toBeUndefined();
            expect(next.timeEstablished).toBeUndefined();
        });

        it('ignores disconnect for a different connection instance', () => {
            const conn1 = mockConnection('c1');
            const conn2 = mockConnection('c2');
            const state = deepFreeze<IConnectionState>({
                connection: conn1,
                timeEstablished: 500
            });

            const next = reducer(state, {
                type: CONNECTION_DISCONNECTED,
                connection: conn2
            });

            expect(next).toBe(state);
        });
    });

    describe('CONNECTION_FAILED', () => {
        it('ignores failure from a stale connection when another connection is active', () => {
            const conn1 = mockConnection('c1');
            const conn2 = mockConnection('c2');
            const state = deepFreeze<IConnectionState>({
                connection: conn1
            });

            const next = reducer(state, {
                type: CONNECTION_FAILED,
                connection: conn2,
                error: { name: 'connection.otherError' }
            });

            expect(next).toBe(state);
        });

        it('sets passwordRequired on PASSWORD_REQUIRED error and clears preferVisitor', () => {
            const conn = mockConnection('c1');
            const error = { name: JitsiConnectionErrors.PASSWORD_REQUIRED };
            const state = deepFreeze<IConnectionState>({
                connecting: conn,
                preferVisitor: true,
                serverFeatures: [ 'feat-a' ]
            });

            const next = reducer(state, {
                type: CONNECTION_FAILED,
                connection: conn,
                error
            });

            expect(next.connecting).toBeUndefined();
            expect(next.connection).toBeUndefined();
            expect(next.error).toBe(error);
            expect(next.passwordRequired).toBe(conn);
            expect(next.preferVisitor).toBeUndefined();
            expect(next.serverFeatures).toBeUndefined();
        });

        it('preserves preferVisitor when error is NOT_LIVE_ERROR', () => {
            const conn = mockConnection('c1');
            const error = { name: JitsiConnectionErrors.NOT_LIVE_ERROR };
            const state = deepFreeze<IConnectionState>({
                connecting: conn,
                preferVisitor: true
            });

            const next = reducer(state, {
                type: CONNECTION_FAILED,
                connection: conn,
                error
            });

            expect(next.preferVisitor).toBe(true);
            expect(next.passwordRequired).toBeUndefined();
        });
    });

    describe('CONNECTION_SERVER_FEATURES_UPDATED', () => {
        it('updates serverFeatures when connection matches current or connecting', () => {
            const conn = mockConnection('c1');
            const state = deepFreeze<IConnectionState>({
                connecting: conn
            });

            const next = reducer(state, {
                type: CONNECTION_SERVER_FEATURES_UPDATED,
                connection: conn,
                features: [ 'f1', 'f2' ]
            });

            expect(next.serverFeatures).toEqual([ 'f1', 'f2' ]);
        });

        it('ignores serverFeatures update for non-matching connection', () => {
            const state = deepFreeze<IConnectionState>({
                connection: mockConnection('c1')
            });

            const next = reducer(state, {
                type: CONNECTION_SERVER_FEATURES_UPDATED,
                connection: mockConnection('c2'),
                features: [ 'f1' ]
            });

            expect(next).toBe(state);
        });
    });

    it('handles SET_JWT, SET_LOCATION_URL, SET_PREFER_VISITOR, SET_ROOM, and SHOW_CONNECTION_INFO', () => {
        const url = new URL('https://meet.example.com/room1');
        let state = deepFreeze<IConnectionState>({
            error: { name: 'err' } as any,
            passwordRequired: mockConnection('c1')
        });

        state = reducer(state, { type: SET_JWT, preferVisitor: true });
        expect(state.preferVisitor).toBe(true);

        state = reducer(state, { type: SET_PREFER_VISITOR, preferVisitor: false });
        expect(state.preferVisitor).toBe(false);

        state = reducer(state, { type: SET_LOCATION_URL, locationURL: url });
        expect(state.locationURL).toBe(url);

        state = reducer(state, { type: SHOW_CONNECTION_INFO, showConnectionInfo: true });
        expect(state.showConnectionInfo).toBe(true);

        state = reducer(state, { type: SET_ROOM });
        expect(state.error).toBeUndefined();
        expect(state.passwordRequired).toBeUndefined();
    });
});
