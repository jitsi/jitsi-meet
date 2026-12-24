import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { MEDIA_TYPE, MODERATION_NOTIFICATIONS } from '../av-moderation/constants';

import {
    areThereNotifications,
    getVisibleNotifications,
    isModerationNotificationDisplayed,
    joinLeaveNotificationsDisabled
} from './functions';

/**
 * Builds a minimal Redux state for testing notifications functions.
 *
 * @param {boolean} enabled - Whether notifications are enabled.
 * @param {Array<{ uid: string }>} notifications - Active notifications list.
 * @returns {IReduxState}
 */
function makeState(enabled: boolean, notifications: Array<{ uid: string; }> = []): IReduxState {
    return {
        'features/notifications': {
            enabled,
            notifications
        }
    } as unknown as IReduxState;
}

describe('Notifications Functions Unit Tests', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('areThereNotifications', () => {
        it('returns false when disabled even if notifications exist', () => {
            expect(areThereNotifications(makeState(false, [ { uid: 'n1' } ]))).toBe(false);
        });

        it('returns false when enabled but notifications array is empty', () => {
            expect(areThereNotifications(makeState(true, []))).toBe(false);
        });

        it('returns true when enabled and at least one notification is queued', () => {
            expect(areThereNotifications(makeState(true, [ { uid: 'n1' } ]))).toBe(true);
        });
    });

    it('shares an empty list while notifications are empty or disabled and preserves the visible queue', () => {
        const empty = getVisibleNotifications(makeState(true));
        const queue = [ { uid: 'n1' } ];

        expect(empty).toEqual([]);
        expect(getVisibleNotifications(makeState(false, queue))).toBe(empty);
        expect(getVisibleNotifications(makeState(true, queue))).toBe(queue);
    });

    describe('joinLeaveNotificationsDisabled', () => {
        it('returns false when interfaceConfig is undefined or flag is false', () => {
            vi.stubGlobal('interfaceConfig', undefined);
            expect(joinLeaveNotificationsDisabled()).toBe(false);

            vi.stubGlobal('interfaceConfig', { DISABLE_JOIN_LEAVE_NOTIFICATIONS: false });
            expect(joinLeaveNotificationsDisabled()).toBe(false);
        });

        it('returns true when DISABLE_JOIN_LEAVE_NOTIFICATIONS is true', () => {
            vi.stubGlobal('interfaceConfig', { DISABLE_JOIN_LEAVE_NOTIFICATIONS: true });
            expect(joinLeaveNotificationsDisabled()).toBe(true);
        });
    });

    describe('isModerationNotificationDisplayed', () => {
        it('returns false when notifications queue is empty', () => {
            expect(isModerationNotificationDisplayed(MEDIA_TYPE.AUDIO, makeState(true, []))).toBe(false);
        });

        it('returns true when matching moderation notification uid is present', () => {
            const state = makeState(true, [
                { uid: MODERATION_NOTIFICATIONS[MEDIA_TYPE.AUDIO] }
            ]);

            expect(isModerationNotificationDisplayed(MEDIA_TYPE.AUDIO, state)).toBe(true);
            expect(isModerationNotificationDisplayed(MEDIA_TYPE.VIDEO, state)).toBe(false);
        });
    });
});
