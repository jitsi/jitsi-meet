import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    ADD_PENDING_INVITE_REQUEST,
    REMOVE_PENDING_INVITE_REQUESTS,
    SET_CALLEE_INFO_VISIBLE,
    UPDATE_DIAL_IN_NUMBERS_FAILED,
    UPDATE_DIAL_IN_NUMBERS_SUCCESS
} from './actionTypes';
import './reducer';

type IInviteState = IReduxState['features/invite'];

describe('Invite Reducer Unit Tests', () => {
    const reducer: Reducer<IInviteState> = ReducerRegistry._elements['features/invite'];

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            calleeInfoVisible: false,
            numbersEnabled: true,
            numbersFetched: false,
            pendingInviteRequests: []
        });
        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles ADD_PENDING_INVITE_REQUEST and REMOVE_PENDING_INVITE_REQUESTS', () => {
        const req1 = {
            callback: () => undefined,
            invitees: [ { id: 'u1', type: 'user' } ]
        };
        const req2 = {
            callback: () => undefined,
            invitees: [ { id: 'u2', type: 'phone' } ]
        };

        const state1 = reducer(undefined, {
            type: ADD_PENDING_INVITE_REQUEST,
            request: req1
        });

        expect(state1.pendingInviteRequests).toEqual([ req1 ]);

        const state2 = reducer(Object.freeze(state1) as IInviteState, {
            type: ADD_PENDING_INVITE_REQUEST,
            request: req2
        });

        expect(state2.pendingInviteRequests).toEqual([ req1, req2 ]);

        const cleared = reducer(Object.freeze(state2) as IInviteState, {
            type: REMOVE_PENDING_INVITE_REQUESTS
        });

        expect(cleared.pendingInviteRequests).toEqual([]);
    });

    it('handles SET_CALLEE_INFO_VISIBLE', () => {
        const initialCalleeInfo = {
            id: 'callee-1',
            name: 'Alice',
            status: 'ringing'
        };
        const state = reducer(undefined, {
            type: SET_CALLEE_INFO_VISIBLE,
            calleeInfoVisible: true,
            initialCalleeInfo
        });

        expect(state.calleeInfoVisible).toBe(true);
        expect(state.initialCalleeInfo).toEqual(initialCalleeInfo);

        const hidden = reducer(Object.freeze(state) as IInviteState, {
            type: SET_CALLEE_INFO_VISIBLE,
            calleeInfoVisible: false,
            initialCalleeInfo: undefined
        });

        expect(hidden.calleeInfoVisible).toBe(false);
        expect(hidden.initialCalleeInfo).toBeUndefined();
    });

    it('handles UPDATE_DIAL_IN_NUMBERS_FAILED', () => {
        const error = { status: 500 };
        const state = reducer(undefined, {
            type: UPDATE_DIAL_IN_NUMBERS_FAILED,
            error
        });

        expect(state.error).toEqual(error);
    });

    it('handles UPDATE_DIAL_IN_NUMBERS_SUCCESS with array format and clears prior error', () => {
        const disabledState = reducer(undefined, {
            type: UPDATE_DIAL_IN_NUMBERS_SUCCESS,
            conferenceID: '987654',
            dialInNumbers: {
                numbers: { US: [ '+1-555-0100' ] },
                numbersEnabled: false
            }
        });
        const errorState = reducer(Object.freeze(disabledState) as IInviteState, {
            type: UPDATE_DIAL_IN_NUMBERS_FAILED,
            error: { status: 402 }
        });

        expect(errorState.numbersEnabled).toBe(false);

        const dialInNumbers = [ '+1-555-0100', '+44-20-7946-0958' ];
        const state = reducer(Object.freeze(errorState) as IInviteState, {
            type: UPDATE_DIAL_IN_NUMBERS_SUCCESS,
            conferenceID: '123456',
            dialInNumbers,
            sipUri: 'sip:room@example.com'
        });

        expect(state).toMatchObject({
            conferenceID: '123456',
            error: undefined,
            numbers: dialInNumbers,
            numbersEnabled: true,
            numbersFetched: true,
            sipUri: 'sip:room@example.com'
        });
    });

    it('handles UPDATE_DIAL_IN_NUMBERS_SUCCESS with deprecated object format', () => {
        const dialInNumbers = {
            numbers: { US: [ '+1-555-0100' ] },
            numbersEnabled: false
        };
        const state = reducer(undefined, {
            type: UPDATE_DIAL_IN_NUMBERS_SUCCESS,
            conferenceID: 987654,
            dialInNumbers
        });

        expect(state).toMatchObject({
            conferenceID: 987654,
            error: undefined,
            numbers: dialInNumbers,
            numbersEnabled: false,
            numbersFetched: true
        });
    });
});

