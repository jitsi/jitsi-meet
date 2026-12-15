import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { RESET_WHITEBOARD, SETUP_WHITEBOARD, SET_WHITEBOARD_OPEN } from './actionTypes';
import './reducer';

type IWhiteboardState = IReduxState['features/whiteboard'];

describe('Whiteboard Reducer Unit Tests', () => {
    const reducer: Reducer<IWhiteboardState> = ReducerRegistry._elements['features/whiteboard'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            collabDetails: undefined,
            collabServerUrl: undefined,
            isOpen: false
        });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SETUP_WHITEBOARD', () => {
        const initial: IWhiteboardState = Object.freeze({
            collabDetails: undefined,
            collabServerUrl: undefined,
            isOpen: false
        });
        const collabDetails = { roomId: 'room-1', roomKey: 'key-1' };
        const state = reducer(initial, {
            type: SETUP_WHITEBOARD,
            collabDetails,
            collabServerUrl: 'https://wb.example.com?room=abc'
        });

        expect(state).toEqual({
            collabDetails,
            collabServerUrl: 'https://wb.example.com?room=abc',
            isOpen: false
        });
    });

    it('handles SET_WHITEBOARD_OPEN', () => {
        const initial: IWhiteboardState = Object.freeze({
            collabDetails: undefined,
            collabServerUrl: undefined,
            isOpen: false
        });
        const opened = reducer(initial, {
            type: SET_WHITEBOARD_OPEN,
            isOpen: true
        });

        expect(opened.isOpen).toBe(true);

        const closed = reducer(Object.freeze(opened), {
            type: SET_WHITEBOARD_OPEN,
            isOpen: false
        });

        expect(closed.isOpen).toBe(false);
    });

    it('handles RESET_WHITEBOARD', () => {
        const activeState: IWhiteboardState = Object.freeze({
            collabDetails: { roomId: 'room-1', roomKey: 'key-1' },
            collabServerUrl: 'https://wb.example.com?room=abc',
            isOpen: true
        });
        const reset = reducer(activeState, { type: RESET_WHITEBOARD });

        expect(reset).toEqual({
            collabDetails: undefined,
            collabServerUrl: undefined,
            isOpen: false
        });
    });
});
