import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CANCEL_LOGIN,
    DISABLE_MODERATOR_LOGIN,
    ENABLE_MODERATOR_LOGIN,
    SET_TOKEN_AUTH_PENDING,
    STOP_WAIT_FOR_OWNER,
    UPGRADE_ROLE_FINISHED,
    UPGRADE_ROLE_STARTED,
    WAIT_FOR_OWNER
} from './actionTypes';
import type { IAuthenticationState } from './reducer';
// eslint-disable-next-line no-duplicate-imports
import './reducer';

describe('Authentication Reducer Unit Tests', () => {
    const reducer: Reducer<IAuthenticationState> = ReducerRegistry._elements['features/authentication'];

    const createState = (changes: Partial<IAuthenticationState> = {}): IAuthenticationState => Object.freeze({
        ...changes
    });

    it('returns default empty state for unknown action', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({});
    });

    describe('CANCEL_LOGIN', () => {
        it('clears login progress, error, thenable, and tokenAuthPending while preserving other fields', () => {
            const state = createState({
                error: new Error('fail'),
                progress: 0.5,
                showModeratorLogin: true,
                thenableWithCancel: { cancel: vi.fn() },
                tokenAuthPending: true,
                waitForOwnerTimeoutID: 42
            });

            const nextState = reducer(state, { type: CANCEL_LOGIN });

            expect(nextState).toEqual({
                error: undefined,
                progress: undefined,
                showModeratorLogin: true,
                thenableWithCancel: undefined,
                tokenAuthPending: undefined,
                waitForOwnerTimeoutID: 42
            });
        });
    });

    describe('SET_TOKEN_AUTH_PENDING', () => {
        it('sets tokenAuthPending to true or undefined when falsy', () => {
            const pendingState = reducer(createState(), { pending: true, type: SET_TOKEN_AUTH_PENDING });

            expect(pendingState.tokenAuthPending).toBe(true);

            const clearedState = reducer(createState(pendingState), { pending: false, type: SET_TOKEN_AUTH_PENDING });

            expect(clearedState.tokenAuthPending).toBeUndefined();
        });
    });

    describe('ENABLE_MODERATOR_LOGIN & DISABLE_MODERATOR_LOGIN', () => {
        it('enables moderator login', () => {
            const state = reducer(createState({ showModeratorLogin: false }), { type: ENABLE_MODERATOR_LOGIN });

            expect(state.showModeratorLogin).toBe(true);
        });

        it('disables moderator login and clears error', () => {
            const state = reducer(createState({ error: { name: 'err' }, showModeratorLogin: true }), {
                type: DISABLE_MODERATOR_LOGIN
            });

            expect(state.showModeratorLogin).toBe(false);
            expect(state.error).toBeUndefined();
        });
    });

    describe('WAIT_FOR_OWNER & STOP_WAIT_FOR_OWNER', () => {
        it('sets waitForOwnerTimeoutID on WAIT_FOR_OWNER and clears error and timeout on STOP_WAIT_FOR_OWNER', () => {
            const waiting = reducer(createState(), { type: WAIT_FOR_OWNER, waitForOwnerTimeoutID: 99 });

            expect(waiting.waitForOwnerTimeoutID).toBe(99);

            const stopped = reducer(createState({ ...waiting, error: new Error('owner') }), {
                type: STOP_WAIT_FOR_OWNER
            });

            expect(stopped.waitForOwnerTimeoutID).toBeUndefined();
            expect(stopped.error).toBeUndefined();
        });
    });

    describe('UPGRADE_ROLE_STARTED & UPGRADE_ROLE_FINISHED', () => {
        it('stores thenableWithCancel and clears error and progress on UPGRADE_ROLE_STARTED', () => {
            const thenable = { cancel: vi.fn() };
            const state = reducer(createState({ error: new Error('old'), progress: 0.3 }), {
                thenableWithCancel: thenable,
                type: UPGRADE_ROLE_STARTED
            });

            expect(state.thenableWithCancel).toBe(thenable);
            expect(state.error).toBeUndefined();
            expect(state.progress).toBeUndefined();
        });

        it('ignores UPGRADE_ROLE_FINISHED when thenableWithCancel does not match', () => {
            const active = { cancel: vi.fn() };
            const other = { cancel: vi.fn() };
            const state = createState({ progress: 0.2, thenableWithCancel: active });

            const nextState = reducer(state, {
                progress: 1,
                thenableWithCancel: other,
                type: UPGRADE_ROLE_FINISHED
            });

            expect(nextState).toBe(state);
        });

        it('keeps thenableWithCancel for intermediate progress and maps 0 progress to undefined', () => {
            const active = { cancel: vi.fn() };
            const mid = reducer(createState({ thenableWithCancel: active }), {
                progress: 0.5,
                thenableWithCancel: active,
                type: UPGRADE_ROLE_FINISHED
            });

            expect(mid.progress).toBe(0.5);
            expect(mid.thenableWithCancel).toBe(active);

            const zero = reducer(createState(mid), {
                progress: 0,
                thenableWithCancel: active,
                type: UPGRADE_ROLE_FINISHED
            });

            expect(zero.progress).toBeUndefined();
            expect(zero.thenableWithCancel).toBe(active);
        });

        it('clears thenableWithCancel when progress is 1 or when error is present', () => {
            const active = { cancel: vi.fn() };
            const completed = reducer(createState({ thenableWithCancel: active }), {
                progress: 1,
                thenableWithCancel: active,
                type: UPGRADE_ROLE_FINISHED
            });

            expect(completed.progress).toBe(1);
            expect(completed.thenableWithCancel).toBeUndefined();

            const err = new Error('auth failed');
            const errored = reducer(createState({ thenableWithCancel: active }), {
                error: err,
                progress: 0.4,
                thenableWithCancel: active,
                type: UPGRADE_ROLE_FINISHED
            });

            expect(errored.error).toBe(err);
            expect(errored.thenableWithCancel).toBeUndefined();
        });
    });
});
