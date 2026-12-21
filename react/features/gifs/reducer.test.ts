import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    ADD_GIF_FOR_PARTICIPANT,
    HIDE_GIF_FOR_PARTICIPANT,
    REMOVE_GIF_FOR_PARTICIPANT,
    SET_GIF_MENU_VISIBILITY
} from './actionTypes';
import './reducer';

type IGifsState = IReduxState['features/gifs'];

describe('Gifs Reducer Unit Tests', () => {
    const reducer: Reducer<IGifsState> = ReducerRegistry._elements['features/gifs'];

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial.menuOpen).toBe(false);
        expect(initial.gifList.size).toBe(0);
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles ADD_GIF_FOR_PARTICIPANT and REMOVE_GIF_FOR_PARTICIPANT', () => {
        const initial: IGifsState = Object.freeze({
            gifList: new Map([ [ 'p0', { gifUrl: 'https://giphy.com/0.gif', timeoutID: 100 } ] ]),
            menuOpen: true
        });

        const added = reducer(initial, {
            type: ADD_GIF_FOR_PARTICIPANT,
            gifUrl: 'https://giphy.com/1.gif',
            participantId: 'p1',
            timeoutID: 101
        });

        expect(added.menuOpen).toBe(true);
        expect([ ...added.gifList.keys() ]).toEqual([ 'p0', 'p1' ]);
        expect([ ...initial.gifList.keys() ]).toEqual([ 'p0' ]);
        expect(added.gifList.get('p1')).toStrictEqual({
            gifUrl: 'https://giphy.com/1.gif',
            timeoutID: 101
        });

        const removed = reducer(Object.freeze(added), {
            type: REMOVE_GIF_FOR_PARTICIPANT,
            participantId: 'p1'
        });

        expect([ ...removed.gifList.keys() ]).toEqual([ 'p0' ]);
        expect(added.gifList.has('p1')).toBe(true);
        expect(removed.menuOpen).toBe(true);
    });

    it('handles HIDE_GIF_FOR_PARTICIPANT for existing and missing entries', () => {
        const initial: IGifsState = Object.freeze({
            gifList: new Map([ [ 'p1', { gifUrl: 'https://giphy.com/1.gif', timeoutID: 101 } ] ]),
            menuOpen: false
        });

        const hiddenExisting = reducer(initial, {
            type: HIDE_GIF_FOR_PARTICIPANT,
            participantId: 'p1',
            timeoutID: 202
        });

        expect(hiddenExisting.gifList.get('p1')).toStrictEqual({
            gifUrl: 'https://giphy.com/1.gif',
            timeoutID: 202
        });
        expect(initial.gifList.get('p1')?.timeoutID).toBe(101);

        const hiddenMissing = reducer(Object.freeze(hiddenExisting), {
            type: HIDE_GIF_FOR_PARTICIPANT,
            participantId: 'p2',
            timeoutID: 303
        });

        expect(hiddenMissing.gifList.get('p2')).toStrictEqual({
            gifUrl: '',
            timeoutID: 303
        });
        expect(hiddenMissing.gifList.has('p1')).toBe(true);
        expect(hiddenExisting.gifList.has('p2')).toBe(false);
    });

    it('handles SET_GIF_MENU_VISIBILITY while preserving gifList', () => {
        const gifList = new Map([ [ 'p1', { gifUrl: 'https://giphy.com/1.gif', timeoutID: 101 } ] ]);
        const opened = reducer(Object.freeze({ gifList, menuOpen: false }), {
            type: SET_GIF_MENU_VISIBILITY,
            visible: true
        });

        expect(opened.menuOpen).toBe(true);
        expect(opened.gifList).toBe(gifList);
    });
});
