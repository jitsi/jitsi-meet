import { IStore } from '../app/types';
import { openDialog } from '../base/dialog/actions';

import { showSalesforceNotificationWithCallback } from './actions.any';
import SalesforceLinkDialog from './components/web/SalesforceLinkDialog';

export * from './actions.any';

/**
 * Displays the notification for linking the meeting to Salesforce.
 *
 * @returns {Function}
 */
export function showSalesforceNotification() {
    return (dispatch: IStore['dispatch']) => {
        const openDialogCallback = () => dispatch(openDialog('SalesforceLinkDialog', SalesforceLinkDialog));

        dispatch(showSalesforceNotificationWithCallback(openDialogCallback));
    };
}
