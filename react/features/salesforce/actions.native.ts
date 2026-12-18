import { IStore } from '../app/types';
import { BUTTON_TYPES } from '../base/ui/constants.any';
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

        // The native notification renders its action buttons only when they have a type.
        dispatch(showSalesforceNotificationWithCallback(openDialogCallback, [ BUTTON_TYPES.PRIMARY ]));
    };
}
