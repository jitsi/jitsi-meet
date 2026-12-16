import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BUTTON_TYPES } from '../base/ui/constants.any';
import { screen } from '../mobile/navigation/routes';
import { SALESFORCE_LINK_NOTIFICATION_ID } from '../notifications/constants';

import { showSalesforceNotification } from './actions.native';

const { hideNotification, navigate, showNotification } = vi.hoisted(() => {
    return {
        hideNotification: vi.fn((uid: string) => {
            return { type: 'HIDE_NOTIFICATION',
                uid };
        }),
        navigate: vi.fn(),
        showNotification: vi.fn((props: any) => {
            return { type: 'SHOW_NOTIFICATION',
                props };
        })
    };
});

vi.mock('../mobile/navigation/components/conference/ConferenceNavigationContainerRef', () => {
    return { navigate };
});
vi.mock('../notifications/actions', () => {
    return {
        hideNotification,
        showNotification
    };
});
vi.mock('../breakout-rooms/functions', () => {
    return { isInBreakoutRoom: () => false };
});

/**
 * Dispatches {@code showSalesforceNotification} and returns the plain actions which reached the store.
 *
 * @param {string} salesforceUrl - The configured Salesforce URL.
 * @returns {Array<Object>}
 */
function dispatchNotification(salesforceUrl?: string) {
    const actions: any[] = [];
    const getState: any = () => {
        return { 'features/base/config': { salesforceUrl } };
    };
    const dispatch: any = (action: any) =>
        typeof action === 'function' ? action(dispatch, getState) : actions.push(action);

    dispatch(showSalesforceNotification());

    return actions;
}

describe('showSalesforceNotification', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('does nothing when Salesforce is not configured', () => {
        expect(dispatchNotification()).toEqual([]);
    });

    it('sets a button type, without which the native notification does not render the action', () => {
        const [ { props } ] = dispatchNotification('https://example.com');

        expect(props.customActionType).toEqual([ BUTTON_TYPES.PRIMARY ]);
        expect(props.customActionNameKey).toHaveLength(1);
    });

    it('navigates to the Salesforce screen instead of opening a dialog', () => {
        const actions = dispatchNotification('https://example.com');

        expect(actions).toHaveLength(1);
        expect(navigate).not.toHaveBeenCalled();

        actions[0].props.customActionHandler[0]();

        expect(navigate).toHaveBeenCalledTimes(1);
        expect(navigate).toHaveBeenCalledWith(screen.conference.salesforce);

        // Only the notification is hidden, no dialog is opened.
        expect(actions.slice(1)).toEqual([ {
            type: 'HIDE_NOTIFICATION',
            uid: SALESFORCE_LINK_NOTIFICATION_ID
        } ]);
    });
});
