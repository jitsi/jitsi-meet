import { IReduxState } from '../app/types';
import { MODERATION_NOTIFICATIONS, MediaType } from '../av-moderation/constants';
import { IStateful } from '../base/app/types';
import { toState } from '../base/redux/functions';

const EMPTY_NOTIFICATIONS = Object.freeze([]);

/**
 * Returns the visible queue, keeping the same reference while there is nothing to display.
 *
 * @param {IReduxState} state - Redux state.
 * @returns {ReadonlyArray} The visible queue. Do not change it: the empty list is shared and frozen.
 */
export function getVisibleNotifications(state: IReduxState) {
    return areThereNotifications(state) ? state['features/notifications'].notifications : EMPTY_NOTIFICATIONS;
}

/**
 * Tells whether or not the notifications are enabled and if there are any
 * notifications to be displayed based on the current Redux state.
 *
 * @param {IStateful} stateful - The redux store state.
 * @returns {boolean}
 */
export function areThereNotifications(stateful: IStateful) {
    const state = toState(stateful);
    const { enabled, notifications } = state['features/notifications'];

    return enabled && notifications.length > 0;
}

/**
 * Tells whether join/leave notifications are enabled in interface_config.
 *
 * @returns {boolean}
 */
export function joinLeaveNotificationsDisabled() {
    return Boolean(typeof interfaceConfig !== 'undefined' && interfaceConfig?.DISABLE_JOIN_LEAVE_NOTIFICATIONS);
}

/**
 * Returns whether or not the moderation notification for the given type is displayed.
 *
 * @param {MEDIA_TYPE} mediaType - The media type to check.
 * @param {IStateful} stateful - The redux store state.
 * @returns {boolean}
 */
export function isModerationNotificationDisplayed(mediaType: MediaType, stateful: IStateful) {
    const state = toState(stateful);

    const { notifications } = state['features/notifications'];

    return Boolean(notifications.find(n => n.uid === MODERATION_NOTIFICATIONS[mediaType]));
}
