import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CLEAR_NOTIFICATIONS,
    HIDE_NOTIFICATION,
    SET_NOTIFICATIONS_ENABLED,
    SHOW_NOTIFICATION
} from './actionTypes';
import { NOTIFICATION_TYPE } from './constants';
/* eslint-disable import/no-duplicates, no-duplicate-imports */
import { INotificationsState } from './reducer';
import './reducer';
/* eslint-enable import/no-duplicates, no-duplicate-imports */

/**
 * Helper to build a notification payload.
 *
 * @param {string} uid - Notification uid.
 * @param {string} appearance - Notification appearance type.
 * @param {string} titleKey - Title translation key.
 * @returns {Object}
 */
function makeNotification(uid: string, appearance?: string, titleKey = 'title') {
    return {
        component: {},
        props: {
            appearance,
            titleKey
        },
        timeout: 3000,
        uid
    };
}

describe('Notifications Reducer Unit Tests', () => {
    const reducer: Reducer<INotificationsState> = ReducerRegistry._elements['features/notifications'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            enabled: true,
            notifications: []
        });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles SET_NOTIFICATIONS_ENABLED', () => {
        const queued = [ makeNotification('n1', NOTIFICATION_TYPE.NORMAL) ];
        const initial: INotificationsState = Object.freeze({
            enabled: true,
            notifications: queued
        });
        const disabled = reducer(initial, {
            type: SET_NOTIFICATIONS_ENABLED,
            enabled: false
        });

        expect(disabled.enabled).toBe(false);
        expect(disabled.notifications).toEqual(queued);
    });

    it('handles SHOW_NOTIFICATION by priority without displacing the front notification', () => {
        let state: INotificationsState = Object.freeze({
            enabled: true,
            notifications: []
        });

        state = reducer(Object.freeze(state), {
            type: SHOW_NOTIFICATION,
            ...makeNotification('n1', NOTIFICATION_TYPE.NORMAL)
        });
        state = reducer(Object.freeze(state), {
            type: SHOW_NOTIFICATION,
            ...makeNotification('n2', NOTIFICATION_TYPE.NORMAL)
        });
        state = reducer(Object.freeze(state), {
            type: SHOW_NOTIFICATION,
            ...makeNotification('n3', NOTIFICATION_TYPE.ERROR)
        });

        // Front item (n1) stays first; higher-priority n3 is inserted ahead of n2.
        expect(state.notifications.map(n => n.uid)).toEqual([ 'n1', 'n3', 'n2' ]);
    });

    it('keeps front notification first when adding a single same-priority notification', () => {
        const initial: INotificationsState = Object.freeze({
            enabled: true,
            notifications: [ makeNotification('n1', NOTIFICATION_TYPE.NORMAL) ]
        });
        const updated = reducer(initial, {
            type: SHOW_NOTIFICATION,
            ...makeNotification('n2', NOTIFICATION_TYPE.NORMAL)
        });

        expect(updated.notifications.map(n => n.uid)).toEqual([ 'n1', 'n2' ]);
    });

    it('appends a lower-priority notification at the end of the queue', () => {
        const initial: INotificationsState = Object.freeze({
            enabled: true,
            notifications: [
                makeNotification('n1', NOTIFICATION_TYPE.ERROR),
                makeNotification('n2', NOTIFICATION_TYPE.WARNING)
            ]
        });
        const updated = reducer(initial, {
            type: SHOW_NOTIFICATION,
            ...makeNotification('n3', NOTIFICATION_TYPE.NORMAL)
        });

        expect(updated.notifications.map(n => n.uid)).toEqual([ 'n1', 'n2', 'n3' ]);
    });

    it('replaces an existing notification in-place when SHOW_NOTIFICATION has the same uid', () => {
        const initial: INotificationsState = Object.freeze({
            enabled: true,
            notifications: [
                makeNotification('n1', NOTIFICATION_TYPE.NORMAL, 'old.title'),
                makeNotification('n2', NOTIFICATION_TYPE.NORMAL, 'second.title')
            ]
        });

        const updated = reducer(initial, {
            type: SHOW_NOTIFICATION,
            ...makeNotification('n1', NOTIFICATION_TYPE.WARNING, 'new.title')
        });

        expect(updated.notifications.map(n => n.uid)).toEqual([ 'n1', 'n2' ]);
        expect(updated.notifications[0].props.titleKey).toBe('new.title');
    });

    it('handles HIDE_NOTIFICATION and CLEAR_NOTIFICATIONS', () => {
        const initial: INotificationsState = Object.freeze({
            enabled: true,
            notifications: [
                makeNotification('n1', NOTIFICATION_TYPE.NORMAL),
                makeNotification('n2', NOTIFICATION_TYPE.NORMAL)
            ]
        });

        const afterHide = reducer(initial, {
            type: HIDE_NOTIFICATION,
            uid: 'n1'
        });

        expect(afterHide.notifications.map(n => n.uid)).toEqual([ 'n2' ]);

        const afterClear = reducer(Object.freeze(afterHide), {
            type: CLEAR_NOTIFICATIONS
        });

        expect(afterClear.notifications).toEqual([]);
    });
});
