import { describe, expect, it } from 'vitest';

import { IReduxState, IStore } from '../../app/types';

import { assign, equals, set, toState } from './functions';

describe('redux functions', () => {
    describe('equals', () => {
        it('compares values deeply', () => {
            expect(equals({ a: 1, b: [ 2, { c: 3 } ] }, { a: 1, b: [ 2, { c: 3 } ] })).toBe(true);
            expect(equals({ a: 1, b: [ 2, { c: 3 } ] }, { a: 1, b: [ 2, { c: 4 } ] })).toBe(false);
        });
    });

    describe('set', () => {
        it('returns the exact same reference when the property already equals value', () => {
            const state = Object.freeze({ count: 2, name: 'room' });

            expect(set(state, 'count', 2)).toBe(state);
        });

        it('returns a shallow copy with the updated property without mutating frozen input', () => {
            const state = Object.freeze({ count: 2, name: 'room' });
            const next = set(state, 'count', 5);

            expect(next).not.toBe(state);
            expect(next).toStrictEqual({ count: 5, name: 'room' });
            expect(state.count).toBe(2);
        });

        it('deletes the property when set to undefined if present', () => {
            const state: { optional?: string; required: number; } = Object.freeze({
                optional: 'value',
                required: 1
            });
            const next = set(state, 'optional', undefined);

            expect(next).not.toBe(state);
            expect(Object.prototype.hasOwnProperty.call(next, 'optional')).toBe(false);
            expect(next).toStrictEqual({ required: 1 });
        });

        it('returns the exact same reference when setting a missing property to undefined', () => {
            const state: { optional?: string; required: number; } = Object.freeze({
                required: 1
            });

            expect(set(state, 'optional', undefined)).toBe(state);
        });
    });

    describe('assign', () => {
        it('returns the exact same reference when all assigned values already match', () => {
            const state = Object.freeze({ a: 1, b: 'x', c: true });

            expect(assign(state, { a: 1, b: 'x' })).toBe(state);
        });

        it('updates multiple properties and deletes undefined ones without mutating frozen target', () => {
            const state: { a: number; b?: string; c: boolean; } = Object.freeze({
                a: 1,
                b: 'keep',
                c: false
            });
            const next = assign(state, { a: 10, b: undefined, c: true });

            expect(next).not.toBe(state);
            expect(next).toStrictEqual({ a: 10, c: true });
            expect(Object.prototype.hasOwnProperty.call(next, 'b')).toBe(false);
        });
    });

    describe('toState', () => {
        it('resolves state from a store, a getState function, or a state object', () => {
            const mockState = { 'features/base/config': {} } as unknown as IReduxState;
            const store = {
                dispatch: () => undefined,
                getState: () => mockState
            } as unknown as IStore;

            expect(toState(store)).toBe(mockState);
            expect(toState(() => mockState)).toBe(mockState);
            expect(toState(mockState)).toBe(mockState);
            expect(toState(undefined as unknown as IReduxState)).toBeUndefined();
        });
    });
});
