import { createStore } from 'redux';
import thunk from 'redux-thunk';
import { describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';
import { CONFERENCE_JOINED, ENDPOINT_MESSAGE_RECEIVED } from '../base/conference/actionTypes';
import { JitsiConferenceEvents } from '../base/lib-jitsi-meet';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { hideNotification } from '../notifications/actions';
import { VISITORS_PROMOTION_NOTIFICATION_ID } from '../notifications/constants';
import '../notifications/reducer';
import { INotificationProps } from '../notifications/types';

import { approveRequest, denyRequest } from './actions';
import './middleware';
import './reducer';
import { IPromotionRequest } from './types';

vi.mock('i18next', () => ({ default: { t: () => 'Waiting visitors' } }));
vi.mock('react-redux', () => ({ batch: (fn: Function) => fn() }));
vi.mock('../analytics/AnalyticsEvents', () => ({}));
vi.mock('../analytics/functions', () => ({}));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (getState: IStore['getState']) => getState()['features/base/conference'].conference
}));
vi.mock('../base/config/functions.any', () => ({}));
vi.mock('../base/connection/actions', () => ({}));
vi.mock('../base/connection/actions.any', () => ({}));
vi.mock('../base/dialog/actions', () => ({}));
vi.mock('../base/flags/functions', () => ({ getFeatureFlag: () => true }));
vi.mock('../base/jwt/functions', () => ({}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceEvents: {
        VISITORS_MESSAGE: 'visitors.message',
        VISITORS_REJECTION: 'visitors.rejection',
        VISITORS_SUPPORTED_CHANGED: 'visitors.supported'
    }
}));
vi.mock('../base/participants/actions', () => ({}));
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../participants-pane/actions', () => ({}));
vi.mock('../prejoin/actions', () => ({}));
vi.mock('./components', () => ({}));
vi.mock('./logger', () => ({ default: {} }));

const bob = { from: 'bob', nick: 'Bob' };
const charlie = { from: 'charlie', nick: 'Charlie' };

/**
 * Connects the visitor message listener to the visitors and notifications reducers.
 *
 * @returns {Object} Store and conference helpers.
 */
function setUp() {
    const listeners = new Map<string, Function>();
    const conference = {
        isVisitorsSupported: () => true,
        on: (event: string, listener: Function) => listeners.set(event, listener),
        sendMessage: vi.fn()
    };
    const reducer = ReducerRegistry.combineReducers({
        'features/base/conference': () => ({ conference }),
        'features/base/config': () => ({})
    });
    const store = createStore(reducer, MiddlewareRegistry.applyMiddleware(thunk)) as unknown as IStore;
    const request = (visitor: IPromotionRequest, on = true) =>
        listeners.get(JitsiConferenceEvents.VISITORS_MESSAGE)?.({ ...visitor, action: 'promotion-request', on });
    const notification = () => store.getState()['features/notifications'].notifications
        .find(n => n.uid === VISITORS_PROMOTION_NOTIFICATION_ID)?.props as INotificationProps | undefined;

    store.dispatch({ type: CONFERENCE_JOINED, conference });

    return { conference, notification, request, store };
}

describe('visitor promotion notifications', () => {
    it.each([
        [ 'approval', approveRequest ],
        [ 'rejection', denyRequest ]
    ] as const)('removes the last prompt after %s outside the notification', (_, answer) => {
        const { notification, request, store } = setUp();

        request(bob);
        expect(notification()?.title).toBe('Bob');
        store.dispatch(answer(bob));

        expect(store.getState()['features/visitors'].promotionRequests).toEqual([]);
        expect(notification()).toBeUndefined();
    });

    it('targets the remaining visitor after an approval and ignores a repeated withdrawal', () => {
        const { conference, notification, request, store } = setUp();

        request(bob);
        request(charlie);
        expect(notification()?.descriptionKey).toBe('notify.participantsWantToJoin');
        store.dispatch({
            type: ENDPOINT_MESSAGE_RECEIVED,
            data: { action: 'promotion-response', approved: true, id: bob.from }
        });

        const remaining = notification();

        expect(remaining?.title).toBe('Charlie');
        request(bob, false);
        expect(notification()).toBe(remaining);
        remaining?.customActionHandler?.[0]();
        expect(conference.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
            approved: true,
            id: charlie.from
        }));
        expect(notification()).toBeUndefined();
    });

    it('does not reopen a dismissed prompt when a visitor withdraws', () => {
        const { notification, request, store } = setUp();

        request(bob);
        request(charlie);
        store.dispatch(hideNotification(VISITORS_PROMOTION_NOTIFICATION_ID));
        request(bob, false);

        expect(notification()).toBeUndefined();
        expect(store.getState()['features/visitors'].promotionRequests).toEqual([ charlie ]);
    });
});
