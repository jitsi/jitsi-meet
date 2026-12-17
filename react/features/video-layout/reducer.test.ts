import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_CAR_MODE,
    SET_TILE_VIEW,
    VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED
} from './actionTypes';
import './reducer';

describe('features/video-layout reducer', () => {
    const reducer = ReducerRegistry._elements['features/video-layout'] as (state: any, action: any) => any;

    it('returns the default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({
            carMode: false,
            remoteScreenShares: [],
            tileViewEnabled: undefined
        });
    });

    it('returns the current state for an unknown action', () => {
        const state = {
            carMode: true,
            remoteScreenShares: [ 'p1' ],
            tileViewEnabled: true
        };

        expect(reducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    it('handles SET_CAR_MODE', () => {
        const state = reducer(undefined, {
            type: SET_CAR_MODE,
            enabled: true
        });

        expect(state.carMode).toBe(true);

        const nextState = reducer(state, {
            type: SET_CAR_MODE,
            enabled: false
        });

        expect(nextState.carMode).toBe(false);
    });

    it('handles SET_TILE_VIEW', () => {
        const enabledState = reducer(undefined, {
            type: SET_TILE_VIEW,
            enabled: true
        });

        expect(enabledState.tileViewEnabled).toBe(true);

        const disabledState = reducer(enabledState, {
            type: SET_TILE_VIEW,
            enabled: false
        });

        expect(disabledState.tileViewEnabled).toBe(false);

        const resetState = reducer(disabledState, {
            type: SET_TILE_VIEW,
            enabled: undefined
        });

        expect(resetState.tileViewEnabled).toBeUndefined();
    });

    it('handles VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED', () => {
        const state = reducer(undefined, {
            type: VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED,
            participantIds: [ 'p1-screenshare', 'p2-screenshare' ]
        });

        expect(state.remoteScreenShares).toEqual([ 'p1-screenshare', 'p2-screenshare' ]);

        const clearedState = reducer(state, {
            type: VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED,
            participantIds: []
        });

        expect(clearedState.remoteScreenShares).toEqual([]);
    });
});
