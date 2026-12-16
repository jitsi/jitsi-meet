import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CLEAR_NOTIFICATIONS,
    HIDE_NOTIFICATION,
    SET_NOTIFICATIONS_ENABLED,
    SHOW_NOTIFICATION
} from './actionTypes';
import { NOTIFICATION_TYPE } from './constants';
import './reducer';

const reducer = ReducerRegistry.combineReducers({});

interface INotificationItem {
    component: Record<string, unknown>;
    props: {
        appearance?: string;
        titleKey: string;
    };
    timeout: number;
    uid: string;
}

interface INotificationsSlice {
    enabled: boolean;
    notifications: INotificationItem[];
}

function reduce(state: INotificationsSlice | undefined, action: Record<string, unknown>): INotificationsSlice {
    return reducer(
        state ? { 'features/notifications': state } : undefined,
        action as never
    )['features/notifications'] as INotificationsSlice;
}

describe('notifications reducer', () => {
    it('returns the default state', () => {
        expect(reduce(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({
            enabled: true,
            notifications: []
        });
    });

    it('handles SET_NOTIFICATIONS_ENABLED', () => {
        const state = reduce(undefined, {
            type: SET_NOTIFICATIONS_ENABLED,
            enabled: false
        });

        expect(state.enabled).toBe(false);
    });

    it('handles SHOW_NOTIFICATION and orders queued items by priority', () => {
        let state = reduce(undefined, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: {
                appearance: NOTIFICATION_TYPE.NORMAL,
                titleKey: 'first'
            },
            timeout: 3000,
            uid: '1'
        });

        state = reduce(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: {
                appearance: NOTIFICATION_TYPE.NORMAL,
                titleKey: 'second'
            },
            timeout: 3000,
            uid: '2'
        });

        state = reduce(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: {
                appearance: NOTIFICATION_TYPE.ERROR,
                titleKey: 'error'
            },
            timeout: 3000,
            uid: '3'
        });

        expect(state.notifications.map(n => n.uid)).toEqual([ '2', '3', '1' ]);
    });

    it('replaces an existing notification with the same uid in place', () => {
        let state = reduce(undefined, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'initial' },
            timeout: 3000,
            uid: '1'
        });

        state = reduce(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'updated' },
            timeout: 5000,
            uid: '1'
        });

        expect(state.notifications).toHaveLength(1);
        expect(state.notifications[0].props.titleKey).toBe('updated');
        expect(state.notifications[0].timeout).toBe(5000);
    });

    it('handles HIDE_NOTIFICATION', () => {
        let state = reduce(undefined, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'first' },
            timeout: 3000,
            uid: '1'
        });

        state = reduce(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'second' },
            timeout: 3000,
            uid: '2'
        });

        state = reduce(state, {
            type: HIDE_NOTIFICATION,
            uid: '1'
        });

        expect(state.notifications.map(n => n.uid)).toEqual([ '2' ]);
    });

    it('handles CLEAR_NOTIFICATIONS', () => {
        let state = reduce(undefined, {
            type: SET_NOTIFICATIONS_ENABLED,
            enabled: false
        });

        state = reduce(state, {
            type: SHOW_NOTIFICATION,
            component: {},
            props: { titleKey: 'first' },
            timeout: 3000,
            uid: '1'
        });

        state = reduce(state, { type: CLEAR_NOTIFICATIONS });

        expect(state).toEqual({
            enabled: false,
            notifications: []
        });
    });
});
