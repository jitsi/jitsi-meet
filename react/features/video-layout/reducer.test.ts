import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_CAR_MODE,
    SET_TILE_VIEW,
    VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED
} from './actionTypes';
import './reducer';
// eslint-disable-next-line no-duplicate-imports
import type { IVideoLayoutState } from './reducer';

describe('features/video-layout reducer', () => {
    const reducer: Reducer<IVideoLayoutState> = ReducerRegistry._elements['features/video-layout'];

    it('returns the default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({
            carMode: false,
            remoteScreenShares: [],
            tileViewEnabled: undefined
        });
    });

    it('returns the current state for an unknown action', () => {
        const state: IVideoLayoutState = {
            carMode: true,
            remoteScreenShares: [ 'p1' ],
            tileViewEnabled: true
        };

        expect(reducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    it('handles SET_CAR_MODE', () => {
        const state: IVideoLayoutState = {
            carMode: false,
            remoteScreenShares: [ 'p1' ],
            tileViewEnabled: true
        };

        const enabledState = reducer(state, {
            type: SET_CAR_MODE,
            enabled: true
        });

        expect(enabledState).toEqual({
            ...state,
            carMode: true
        });

        const disabledState = reducer(enabledState, {
            type: SET_CAR_MODE,
            enabled: false
        });

        expect(disabledState).toEqual({
            ...state,
            carMode: false
        });
    });

    it('handles SET_TILE_VIEW', () => {
        const state: IVideoLayoutState = {
            carMode: true,
            remoteScreenShares: [ 'p1' ],
            tileViewEnabled: undefined
        };

        const enabledState = reducer(state, {
            type: SET_TILE_VIEW,
            enabled: true
        });

        expect(enabledState).toEqual({
            ...state,
            tileViewEnabled: true
        });

        const disabledState = reducer(enabledState, {
            type: SET_TILE_VIEW,
            enabled: false
        });

        expect(disabledState).toEqual({
            ...state,
            tileViewEnabled: false
        });

        const resetState = reducer(disabledState, {
            type: SET_TILE_VIEW,
            enabled: undefined
        });

        expect(resetState).toEqual({
            ...state,
            tileViewEnabled: undefined
        });
    });

    it('handles VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED', () => {
        const state: IVideoLayoutState = {
            carMode: true,
            remoteScreenShares: [],
            tileViewEnabled: true
        };

        const updatedState = reducer(state, {
            type: VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED,
            participantIds: [ 'p1-screenshare', 'p2-screenshare' ]
        });

        expect(updatedState).toEqual({
            ...state,
            remoteScreenShares: [ 'p1-screenshare', 'p2-screenshare' ]
        });

        const clearedState = reducer(updatedState, {
            type: VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED,
            participantIds: []
        });

        expect(clearedState).toEqual({
            ...state,
            remoteScreenShares: []
        });
    });
});
