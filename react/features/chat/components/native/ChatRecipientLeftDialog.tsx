import React, { useCallback } from 'react';
import { useDispatch } from 'react-redux';

import ConfirmDialog from '../../../base/dialog/components/native/ConfirmDialog';
import { sendMessage } from '../../actions.native';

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
    const onSubmit = useCallback(() => {
        dispatch(sendMessage(message, true));

        return true;
    }, [ dispatch, message ]);

    return (
        <ConfirmDialog
            confirmLabel = 'dialog.sendPrivateMessageCancel'
            descriptionKey = 'dialog.sendGroupMessage'
            onSubmit = { onSubmit }
            title = 'dialog.sendGroupMessageTitle' />
    );
}
