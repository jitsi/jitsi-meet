import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_CURRENT_NOTIFICATION_UID } from './actionTypes';
import './reducer';

type ITalkWhileMutedState = IReduxState['features/talk-while-muted'];

describe('Talk While Muted Reducer Unit Tests', () => {
    const reducer: Reducer<ITalkWhileMutedState> = ReducerRegistry._elements['features/talk-while-muted'];

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toStrictEqual({});
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SET_CURRENT_NOTIFICATION_UID for setting and clearing uid', () => {
        const setState = reducer(Object.freeze({}), {
            type: SET_CURRENT_NOTIFICATION_UID,
            uid: 'talk-while-muted-1'
        });

        expect(setState).toStrictEqual({ currentNotificationUid: 'talk-while-muted-1' });

        const clearedState = reducer(Object.freeze(setState), {
            type: SET_CURRENT_NOTIFICATION_UID,
            uid: undefined
        });

        expect(clearedState).toStrictEqual({});
    });
});
