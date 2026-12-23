import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../../base/redux/ReducerRegistry';

import { SCREEN_SHARE_PARTICIPANTS_UPDATED } from './actionTypes';
import './reducer';

type IMobileExternalApiState = IReduxState['features/mobile/external-api'];

describe('Mobile external-api Reducer Unit Tests', () => {
    const reducer: Reducer<IMobileExternalApiState> = ReducerRegistry._elements['features/mobile/external-api'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            screenShares: []
        });
    });

    it('ignores unknown actions', () => {
        const initial: IMobileExternalApiState = Object.freeze({
            screenShares: [ 'p1' ]
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates screenShares on SCREEN_SHARE_PARTICIPANTS_UPDATED', () => {
        const participantIds = [ 'p1', 'p2' ];
        const initial: IMobileExternalApiState = Object.freeze({
            screenShares: []
        });

        const state = reducer(initial, {
            participantIds,
            type: SCREEN_SHARE_PARTICIPANTS_UPDATED
        });

        expect(state).toStrictEqual({
            screenShares: participantIds
        });
        expect(state.screenShares).toBe(participantIds);
    });

    it('clears screenShares when the last screen share stops', () => {
        const initial: IMobileExternalApiState = Object.freeze({
            screenShares: [ 'p1' ]
        });

        expect(reducer(initial, {
            participantIds: [],
            type: SCREEN_SHARE_PARTICIPANTS_UPDATED
        })).toStrictEqual({
            screenShares: []
        });
    });
});
