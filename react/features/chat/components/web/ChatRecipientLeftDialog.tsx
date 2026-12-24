import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';

import Dialog from '../../../base/ui/components/web/Dialog';
import { sendMessage } from '../../actions.web';

interface IProps {

    /**
     * The message that is about to be sent.
     */
    message: string;
}

/**
 * Implements the dialog displayed before a message goes to the group, because the recipient it may have been written for
 * has left.
 *
 * @returns {ReactElement}
 */
export default function ChatRecipientLeftDialog({ message }: IProps) {
    const dispatch = useDispatch();
    const { t } = useTranslation();
    const onSubmit = useCallback(() => {
        dispatch(sendMessage(message, true));

        return true;
    }, [ dispatch, message ]);

    return (
        <Dialog
            ok = {{ translationKey: 'dialog.sendPrivateMessageCancel' }}
            onSubmit = { onSubmit }
            titleKey = 'dialog.sendGroupMessageTitle'>
            <div>
                { t('dialog.sendGroupMessage') }
            </div>
        </Dialog>
    );
}
