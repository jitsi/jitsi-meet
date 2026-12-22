import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CANCEL_FEEDBACK,
    SUBMIT_FEEDBACK_ERROR,
    SUBMIT_FEEDBACK_SUCCESS
} from './actionTypes';
import './reducer';

type IFeedbackState = IReduxState['features/feedback'];

describe('Feedback Reducer Unit Tests', () => {
    const reducer: Reducer<IFeedbackState> = ReducerRegistry._elements['features/feedback'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            message: '',
            score: -1,
            submitted: false
        });
    });

    it('ignores unknown actions', () => {
        const initial: IFeedbackState = Object.freeze({
            message: 'Great call',
            score: 5,
            submitted: true
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('stores message and score on CANCEL_FEEDBACK while preserving submitted', () => {
        const initial: IFeedbackState = Object.freeze({
            message: 'Old note',
            score: 2,
            submitted: true
        });

        expect(reducer(initial, {
            type: CANCEL_FEEDBACK,
            message: 'Draft note',
            score: 4
        })).toStrictEqual({
            message: 'Draft note',
            score: 4,
            submitted: true
        });
    });

    it.each([
        SUBMIT_FEEDBACK_SUCCESS,
        SUBMIT_FEEDBACK_ERROR
    ])('resets message and score and marks submitted on %s', actionType => {
        const initial: IFeedbackState = Object.freeze({
            message: 'Draft note',
            score: 3,
            submitted: false
        });

        expect(reducer(initial, { type: actionType })).toStrictEqual({
            message: '',
            score: -1,
            submitted: true
        });
    });
});
