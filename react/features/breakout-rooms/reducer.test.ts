import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    UPDATE_BREAKOUT_ROOMS,
    _RESET_BREAKOUT_ROOMS,
    _UPDATE_ROOM_COUNTER
} from './actionTypes';
import { FEATURE_KEY } from './constants';
import './reducer';

type IBreakoutRoomsState = IReduxState['features/breakout-rooms'];

describe('Breakout Rooms Reducer Unit Tests', () => {
    const reducer: Reducer<IBreakoutRoomsState> = ReducerRegistry._elements[FEATURE_KEY];
    const baseState = reducer(undefined, { type: 'UNKNOWN_ACTION' });

    const createState = (changes: Partial<IBreakoutRoomsState> = {}): IBreakoutRoomsState => Object.freeze({
        ...baseState,
        ...changes,
        rooms: Object.freeze({ ...(changes.rooms ?? baseState.rooms) }),
        userContextCache: Object.freeze({ ...(changes.userContextCache ?? baseState.userContextCache) })
    });

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state for unknown action', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state).toEqual({
            rooms: {},
            roomCounter: 0,
            userContextCache: {}
        });
    });

    describe('_UPDATE_ROOM_COUNTER', () => {
        it('updates roomCounter', () => {
            const state = reducer(createState(), { roomCounter: 3, type: _UPDATE_ROOM_COUNTER });

            expect(state.roomCounter).toBe(3);
        });
    });

    describe('UPDATE_BREAKOUT_ROOMS', () => {
        it('updates rooms, roomCounter, joinRestricted, and userContextCache when updatedNames is falsy', () => {
            const rooms = {
                r1: { id: 'r1', isMainRoom: false, jid: 'r1@muc', name: 'Room 1', participants: {} }
            };
            const userContextCache = { p1: { id: 'p1', name: 'Alice' } };

            const state = reducer(createState({ joinRestricted: false }), {
                joinRestricted: true,
                roomCounter: 1,
                rooms,
                type: UPDATE_BREAKOUT_ROOMS,
                userContextCache
            });

            expect(state.rooms).toBe(rooms);
            expect(state.roomCounter).toBe(1);
            expect(state.joinRestricted).toBe(true);
            expect(state.userContextCache).toBe(userContextCache);
        });

        it('sets joinRestricted to false when omitted and updatedNames is falsy', () => {
            const state = createState({ joinRestricted: true });

            const nextState = reducer(state, {
                roomCounter: 1,
                rooms: {},
                type: UPDATE_BREAKOUT_ROOMS
            });

            expect(nextState.joinRestricted).toBe(false);
        });

        it('preserves joinRestricted when updatedNames is true', () => {
            const newRooms = {
                r2: { id: 'r2', isMainRoom: false, jid: 'r2@muc', name: 'Room 2', participants: {} }
            };
            const state = createState({ joinRestricted: true });

            const nextState = reducer(state, {
                joinRestricted: false,
                roomCounter: 2,
                rooms: newRooms,
                type: UPDATE_BREAKOUT_ROOMS,
                updatedNames: true
            });

            expect(nextState.joinRestricted).toBe(true);
            expect(nextState.rooms).toBe(newRooms);
            expect(nextState.roomCounter).toBe(2);
        });

        it('preserves existing userContextCache when userContextCache is omitted', () => {
            const existingCache = { p1: { id: 'p1', name: 'Alice' } };
            const state = createState({ userContextCache: existingCache });

            const nextState = reducer(state, {
                roomCounter: 2,
                rooms: {},
                type: UPDATE_BREAKOUT_ROOMS
            });

            expect(nextState.userContextCache).toBe(state.userContextCache);
        });
    });

    describe('_RESET_BREAKOUT_ROOMS', () => {
        it('resets state to DEFAULT_STATE', () => {
            const state = createState({
                joinRestricted: true,
                roomCounter: 5,
                rooms: {
                    r1: { id: 'r1', isMainRoom: false, jid: 'r1@muc', name: 'Room 1', participants: {} }
                },
                userContextCache: { p1: { name: 'Alice' } }
            });

            const resetState = reducer(state, { type: _RESET_BREAKOUT_ROOMS });

            expect(resetState).toEqual({
                rooms: {},
                roomCounter: 0,
                userContextCache: {}
            });
        });
    });
});
