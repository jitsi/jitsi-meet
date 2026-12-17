import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CLEAR_NOTIFICATIONS,
    HIDE_NOTIFICATION,
    SET_NOTIFICATIONS_ENABLED,
    SHOW_NOTIFICATION
} from './actionTypes';
import { NOTIFICATION_TYPE } from './constants';
import './reducer';

type INotificationsState = IReduxState['features/notifications'];

const reducer: Reducer<INotificationsState> = ReducerRegistry._elements['features/notifications'];

describe('notifications reducer', () => {
    it('returns the default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({
            enabled: true,
            notifications: []
        });
    });

    it('handles SET_NOTIFICATIONS_ENABLED', () => {
        const state = reducer(undefined, {
            type: SET_NOTIFICATIONS_ENABLED,
            enabled: false
        });

        expect(state.enabled).toBe(false);
    });

    it('handles SHOW_NOTIFICATION and orders queued items by priority', () => {
        let state = reducer(undefined, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: {
                appearance: NOTIFICATION_TYPE.NORMAL,
                titleKey: 'first'
            },
            timeout: 3000,
            uid: '1'
        });

        state = reducer(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: {
                appearance: NOTIFICATION_TYPE.NORMAL,
                titleKey: 'second'
            },
            timeout: 3000,
            uid: '2'
        });

        state = reducer(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: {
                appearance: NOTIFICATION_TYPE.ERROR,
                titleKey: 'error'
            },
            timeout: 3000,
            uid: '3'
        });

        expect(state.notifications.map(n => n.uid)).toEqual([ '1', '3', '2' ]);
    });

    it('appends normal notifications in FIFO order', () => {
        let state = reducer(undefined, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: {
                appearance: NOTIFICATION_TYPE.NORMAL,
                titleKey: 'first'
            },
            timeout: 3000,
            uid: '1'
        });

        state = reducer(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: {
                appearance: NOTIFICATION_TYPE.NORMAL,
                titleKey: 'second'
            },
            timeout: 3000,
            uid: '2'
        });

        state = reducer(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: {
                appearance: NOTIFICATION_TYPE.NORMAL,
                titleKey: 'third'
            },
            timeout: 3000,
            uid: '3'
        });

        expect(state.notifications.map(n => n.uid)).toEqual([ '1', '2', '3' ]);
    });

    it('replaces an existing notification with the same uid in place', () => {
        let state = reducer(undefined, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'initial' },
            timeout: 3000,
            uid: '1'
        });

        state = reducer(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'second' },
            timeout: 3000,
            uid: '2'
        });

        state = reducer(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'third' },
            timeout: 3000,
            uid: '3'
        });

        state = reducer(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'updated' },
            timeout: 5000,
            uid: '1'
        });

        expect(state.notifications.map(n => n.uid)).toEqual([ '1', '2', '3' ]);
        expect(state.notifications[0].props.titleKey).toBe('updated');
        expect(state.notifications[0].timeout).toBe(5000);
    });

    it('handles HIDE_NOTIFICATION', () => {
        let state = reducer(undefined, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'first' },
            timeout: 3000,
            uid: '1'
        });

        state = reducer(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'second' },
            timeout: 3000,
            uid: '2'
        });

        state = reducer(state, {
            type: HIDE_NOTIFICATION,
            uid: '1'
        });

        expect(state.notifications.map(n => n.uid)).toEqual([ '2' ]);
    });

    it('handles CLEAR_NOTIFICATIONS', () => {
        let state = reducer(undefined, {
            type: SET_NOTIFICATIONS_ENABLED,
            enabled: false
        });

        state = reducer(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'first' },
            timeout: 3000,
            uid: '1'
        });

        state = reducer(state, { type: CLEAR_NOTIFICATIONS });

        expect(state).toEqual({
            enabled: false,
            notifications: []
        });
    });
});
