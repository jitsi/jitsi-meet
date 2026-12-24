import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../app/actionTypes';
import ReducerRegistry from '../redux/ReducerRegistry';

import { USER_INTERACTION_RECEIVED } from './actionTypes';
import './reducer';

type IUserInteractionState = IReduxState['features/base/user-interaction'];

describe('User interaction Reducer Unit Tests', () => {
    const reducer: Reducer<IUserInteractionState> = ReducerRegistry._elements['features/base/user-interaction'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({});
    });

    it('ignores unknown actions', () => {
        const initial: IUserInteractionState = Object.freeze({
            interacted: true
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it.each([
        APP_WILL_MOUNT,
        APP_WILL_UNMOUNT
    ])('resets interacted to false on %s', actionType => {
        const initial: IUserInteractionState = Object.freeze({
            interacted: true
        });

        expect(reducer(initial, { type: actionType })).toStrictEqual({
            interacted: false
        });
    });

    it('sets interacted to true on USER_INTERACTION_RECEIVED', () => {
        const initial: IUserInteractionState = Object.freeze({
            interacted: false
        });

        expect(reducer(initial, { type: USER_INTERACTION_RECEIVED })).toStrictEqual({
            interacted: true
        });
    });

    it('keeps interacted true when USER_INTERACTION_RECEIVED is dispatched again', () => {
        const initial: IUserInteractionState = Object.freeze({
            interacted: true
        });

        expect(reducer(initial, { type: USER_INTERACTION_RECEIVED })).toStrictEqual({
            interacted: true
        });
    });
});
