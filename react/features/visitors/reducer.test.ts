import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { CONFERENCE_PROPERTIES_CHANGED, CONFERENCE_WILL_LEAVE } from '../base/conference/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CLEAR_VISITOR_PROMOTION_REQUEST,
    I_AM_VISITOR_MODE,
    SET_IN_VISITORS_QUEUE,
    SET_VISITORS_SUPPORTED,
    SET_VISITOR_DEMOTE_ACTOR,
    SUBSCRIBE_VISITORS_LIST,
    UPDATE_VISITORS_IN_QUEUE_COUNT,
    UPDATE_VISITORS_LIST,
    VISITOR_PROMOTION_REQUEST
} from './actionTypes';
import './reducer';

type IVisitorsState = IReduxState['features/visitors'];

describe('Visitors Reducer Unit Tests', () => {
    const reducer: Reducer<IVisitorsState> = ReducerRegistry._elements['features/visitors'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toMatchObject({
            count: 0,
            demoteActorDisplayName: undefined,
            iAmVisitor: false,
            inQueue: false,
            inQueueCount: 0,
            promotionRequests: [],
            supported: false,
            visitors: [],
            visitorsListSubscribed: false
        });
        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    describe('CONFERENCE_PROPERTIES_CHANGED', () => {
        it('updates count when visitor-count is a valid number and differs from current count', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const nextState = reducer(initial, {
                type: CONFERENCE_PROPERTIES_CHANGED,
                properties: { 'visitor-count': '42' }
            });

            expect(nextState.count).toBe(42);
            expect(reducer(nextState, {
                type: CONFERENCE_PROPERTIES_CHANGED,
                properties: { 'visitor-count': '42' }
            })).toBe(nextState);
        });

        it('ignores missing or non-numeric visitor-count while keeping existing non-zero count', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const populated = reducer(initial, {
                type: CONFERENCE_PROPERTIES_CHANGED,
                properties: { 'visitor-count': '42' }
            });

            expect(reducer(populated, {
                type: CONFERENCE_PROPERTIES_CHANGED,
                properties: { 'visitor-count': 'invalid' }
            })).toBe(populated);

            expect(reducer(populated, {
                type: CONFERENCE_PROPERTIES_CHANGED,
                properties: {}
            })).toBe(populated);
        });
    });

    describe('CONFERENCE_WILL_LEAVE', () => {
        it('resets state including iAmVisitor on normal leave', () => {
            const state: IVisitorsState = {
                count: 15,
                demoteActorDisplayName: 'Mod',
                iAmVisitor: true,
                inQueue: true,
                inQueueCount: 3,
                promotionRequests: [ { from: 'v1', nick: 'Alice' } ],
                supported: true,
                visitors: [ { id: 'v1', name: 'Alice' } ],
                visitorsListSubscribed: true
            };

            const nextState = reducer(state, {
                type: CONFERENCE_WILL_LEAVE,
                isRedirect: false
            });

            expect(nextState).toMatchObject({
                count: 0,
                demoteActorDisplayName: undefined,
                iAmVisitor: false,
                inQueue: false,
                inQueueCount: 0,
                promotionRequests: [],
                supported: false,
                visitors: [],
                visitorsListSubscribed: false
            });
        });

        it('preserves iAmVisitor and resets remaining fields when leaving for a promotion redirect', () => {
            const state: IVisitorsState = {
                count: 10,
                demoteActorDisplayName: 'Mod',
                iAmVisitor: true,
                inQueue: true,
                inQueueCount: 3,
                promotionRequests: [ { from: 'v1', nick: 'Alice' } ],
                supported: true,
                visitors: [ { id: 'v1', name: 'Alice' } ],
                visitorsListSubscribed: true
            };
            const nextState = reducer(state, {
                type: CONFERENCE_WILL_LEAVE,
                isRedirect: true
            });

            expect(nextState).toMatchObject({
                count: 0,
                demoteActorDisplayName: undefined,
                iAmVisitor: true,
                inQueue: false,
                inQueueCount: 0,
                promotionRequests: [],
                supported: false,
                visitors: [],
                visitorsListSubscribed: false
            });
        });
    });

    describe('simple visitor state actions', () => {
        it('updates inQueueCount only when value changes on UPDATE_VISITORS_IN_QUEUE_COUNT', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const sameState = reducer(initial, {
                type: UPDATE_VISITORS_IN_QUEUE_COUNT,
                count: 0
            });

            expect(sameState).toBe(initial);

            const updated = reducer(initial, {
                type: UPDATE_VISITORS_IN_QUEUE_COUNT,
                count: 5
            });

            expect(updated.inQueueCount).toBe(5);
        });

        it('handles I_AM_VISITOR_MODE, SET_IN_VISITORS_QUEUE, SET_VISITOR_DEMOTE_ACTOR, and SET_VISITORS_SUPPORTED', () => {
            let state = reducer(undefined, { type: I_AM_VISITOR_MODE, enabled: true });

            expect(state.iAmVisitor).toBe(true);

            state = reducer(state, { type: SET_IN_VISITORS_QUEUE, value: true });
            expect(state.inQueue).toBe(true);

            state = reducer(state, { type: SET_VISITOR_DEMOTE_ACTOR, displayName: 'Moderator' });
            expect(state.demoteActorDisplayName).toBe('Moderator');

            state = reducer(state, { type: SET_VISITORS_SUPPORTED, value: true });
            expect(state.supported).toBe(true);
        });

        it('handles SUBSCRIBE_VISITORS_LIST and UPDATE_VISITORS_LIST', () => {
            const visitors = [ { id: 'v1', name: 'Alice' }, { id: 'v2', name: 'Bob' } ];
            let state = reducer(undefined, { type: SUBSCRIBE_VISITORS_LIST });

            expect(state.visitorsListSubscribed).toBe(true);

            state = reducer(state, { type: UPDATE_VISITORS_LIST, visitors });
            expect(state.visitors).toEqual(visitors);
        });
    });

    describe('promotion requests', () => {
        it('appends new promotion requests and updates existing ones in place', () => {
            const req1 = { from: 'v1', nick: 'Alice' };
            const req2 = { from: 'v2', nick: 'Bob' };
            const req1Updated = { from: 'v1', nick: 'Alice Updated' };

            let state = reducer(undefined, { type: VISITOR_PROMOTION_REQUEST, request: req1 });

            state = reducer(state, { type: VISITOR_PROMOTION_REQUEST, request: req2 });
            expect(state.promotionRequests).toEqual([ req1, req2 ]);

            state = reducer(state, { type: VISITOR_PROMOTION_REQUEST, request: req1Updated });
            expect(state.promotionRequests).toEqual([ req1Updated, req2 ]);
        });

        it('removes only the matching promotion request on CLEAR_VISITOR_PROMOTION_REQUEST', () => {
            const req1 = { from: 'v1', nick: 'Alice' };
            const req2 = { from: 'v2', nick: 'Bob' };
            let state = reducer(undefined, { type: VISITOR_PROMOTION_REQUEST, request: req1 });

            state = reducer(state, { type: VISITOR_PROMOTION_REQUEST, request: req2 });
            state = reducer(state, { type: CLEAR_VISITOR_PROMOTION_REQUEST, request: req1 });

            expect(state.promotionRequests).toEqual([ req2 ]);
        });
    });
});
