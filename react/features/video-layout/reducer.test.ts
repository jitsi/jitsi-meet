import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_CAR_MODE,
    SET_TILE_VIEW,
    VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED
} from './actionTypes';
/* eslint-disable import/no-duplicates, no-duplicate-imports */
import type { IVideoLayoutState } from './reducer';
import './reducer';
/* eslint-enable import/no-duplicates, no-duplicate-imports */

describe('Video Layout Reducer Unit Tests', () => {
    const reducer: Reducer<IVideoLayoutState> = ReducerRegistry._elements['features/video-layout'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            carMode: false,
            remoteScreenShares: [],
            tileViewEnabled: undefined
        });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('returns the current state for an unknown action', () => {
        const state: IVideoLayoutState = {
            carMode: true,
            remoteScreenShares: [ 'p1' ],
            tileViewEnabled: true
        };

        expect(reducer(Object.freeze(state), { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    it('handles VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED', () => {
        const initial: IVideoLayoutState = Object.freeze({
            carMode: false,
            remoteScreenShares: [],
            tileViewEnabled: undefined
        });
        const state = reducer(initial, {
            type: VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED,
            participantIds: [ 'ss-1', 'ss-2' ]
        });

        expect(state).toEqual({
            carMode: false,
            remoteScreenShares: [ 'ss-1', 'ss-2' ],
            tileViewEnabled: undefined
        });
    });

    it('handles SET_CAR_MODE', () => {
        const initial: IVideoLayoutState = Object.freeze({
            carMode: false,
            remoteScreenShares: [],
            tileViewEnabled: undefined
        });
        const state = reducer(initial, {
            type: SET_CAR_MODE,
            enabled: true
        });

        expect(state.carMode).toBe(true);
    });

    it('handles SET_TILE_VIEW', () => {
        const initial: IVideoLayoutState = Object.freeze({
            carMode: false,
            remoteScreenShares: [],
            tileViewEnabled: undefined
        });
        const enabled = reducer(initial, {
            type: SET_TILE_VIEW,
            enabled: true
        });

        expect(enabled.tileViewEnabled).toBe(true);

        const disabled = reducer(Object.freeze(enabled), {
            type: SET_TILE_VIEW,
            enabled: false
        });

        expect(disabled.tileViewEnabled).toBe(false);
    });
});
