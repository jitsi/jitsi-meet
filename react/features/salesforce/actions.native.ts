import { IStore } from '../app/types';
import { navigate } from '../mobile/navigation/components/conference/ConferenceNavigationContainerRef';
import { screen } from '../mobile/navigation/routes';

import { showSalesforceNotificationWithCallback } from './actions.any';

export * from './actions.any';

/**
 * Displays the notification for linking the meeting to Salesforce. On native the dialog is a screen of the conference
 * navigator, which provides its header and close button.
 *
 * @returns {Function}
 */
export function showSalesforceNotification() {
    return (dispatch: IStore['dispatch']) => {
        const openDialogCallback = () => navigate(screen.conference.salesforce);

        dispatch(showSalesforceNotificationWithCallback(openDialogCallback));
    };
}
