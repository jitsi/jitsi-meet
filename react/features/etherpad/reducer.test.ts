import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_DOCUMENT_EDITING_STATUS, SET_DOCUMENT_URL } from './actionTypes';
import './reducer';

type IEtherpadState = IReduxState['features/etherpad'];

describe('Etherpad Reducer Unit Tests', () => {
    const reducer: Reducer<IEtherpadState> = ReducerRegistry._elements['features/etherpad'];

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toStrictEqual({
            documentUrl: undefined,
            editing: false
        });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SET_DOCUMENT_EDITING_STATUS while preserving documentUrl', () => {
        const initial: IEtherpadState = Object.freeze({
            documentUrl: 'https://pad.example.com/p/room1',
            editing: false
        });
        const started = reducer(initial, {
            type: SET_DOCUMENT_EDITING_STATUS,
            editing: true
        });

        expect(started).toStrictEqual({
            documentUrl: 'https://pad.example.com/p/room1',
            editing: true
        });
    });

    it('handles SET_DOCUMENT_URL while preserving editing status', () => {
        const initial: IEtherpadState = Object.freeze({
            documentUrl: undefined,
            editing: true
        });
        const updated = reducer(initial, {
            type: SET_DOCUMENT_URL,
            documentUrl: 'https://pad.example.com/p/room1'
        });

        expect(updated).toStrictEqual({
            documentUrl: 'https://pad.example.com/p/room1',
            editing: true
        });
    });
});
