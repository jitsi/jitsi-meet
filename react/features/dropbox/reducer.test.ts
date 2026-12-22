// @vitest-environment happy-dom
import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import PersistenceRegistry from '../base/redux/PersistenceRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { UPDATE_DROPBOX_TOKEN } from './actionTypes';
import './reducer';

type IDropboxState = IReduxState['features/dropbox'];

describe('Dropbox Reducer Unit Tests', () => {
    const reducer: Reducer<IDropboxState> = ReducerRegistry._elements['features/dropbox'];

    it('registers persistence for all token fields', () => {
        const state = {
            'features/dropbox': {
                expireDate: 1700000000000,
                rToken: 'refresh-1',
                token: 'access-1'
            }
        };

        expect(PersistenceRegistry._getFilteredState(state)).toStrictEqual(state);
    });

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({});
    });

    it('ignores unknown actions', () => {
        const initial = Object.freeze({
            expireDate: 1700000000000,
            rToken: 'refresh-1',
            token: 'access-1'
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('sets token fields on UPDATE_DROPBOX_TOKEN', () => {
        const setState = reducer(Object.freeze({}), {
            type: UPDATE_DROPBOX_TOKEN,
            expireDate: 1700000000000,
            rToken: 'refresh-1',
            token: 'access-1'
        });

        expect(setState).toStrictEqual({
            expireDate: 1700000000000,
            rToken: 'refresh-1',
            token: 'access-1'
        });
    });

    it('replaces existing token fields on UPDATE_DROPBOX_TOKEN', () => {
        const initial = Object.freeze({
            expireDate: 1700000000000,
            rToken: 'refresh-1',
            token: 'access-1'
        });

        const updatedState = reducer(initial, {
            type: UPDATE_DROPBOX_TOKEN,
            expireDate: 1700000005000,
            rToken: 'refresh-2',
            token: 'access-2'
        });

        expect(updatedState).toStrictEqual({
            expireDate: 1700000005000,
            rToken: 'refresh-2',
            token: 'access-2'
        });
    });

    it('clears token fields on UPDATE_DROPBOX_TOKEN with undefined values', () => {
        const initial = Object.freeze({
            expireDate: 1700000000000,
            rToken: 'refresh-1',
            token: 'access-1'
        });

        const clearedState = reducer(initial, {
            type: UPDATE_DROPBOX_TOKEN,
            expireDate: undefined,
            rToken: undefined,
            token: undefined
        });

        expect(clearedState).toStrictEqual({
            expireDate: undefined,
            rToken: undefined,
            token: undefined
        });
    });
});
