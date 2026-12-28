import React, { ReactNode, useCallback, useState } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';

import { openChatTab } from '../../../chat/actions.web';
import { ChatTabs } from '../../../chat/constants';
import { isFileDrag, isFileUploadingEnabled, processFiles } from '../../../file-sharing/functions.any';
import { refuseLinkDrop } from '../../../file-sharing/functions.web';
import { isPrejoinPageVisible } from '../../../prejoin/functions.web';

/**
 * The area of the meeting where files can be dropped to upload them.
 *
 * @param {Object} props - The props of the component.
 * @param {ReactNode} props.children - The meeting.
 * @returns {JSX.Element}
 */
export default function ConferenceDragZone({ children }: { children: ReactNode; }) {
    const dispatch = useDispatch();
    const store = useStore();

    const [ isDragging, setIsDragging ] = useState(false);

    const isFileUploadEnabled = useSelector(isFileUploadingEnabled);
    const isOnPrejoin = useSelector(isPrejoinPageVisible);

    // Text or a link dragged over the meeting is not an upload, so it does not open the Files tab. It can still be
    // dropped into the chat input, but dropped elsewhere it is refused.
    const handleDragEnter = useCallback((e: React.DragEvent) => {
        if (!isFileDrag(e.dataTransfer)) {
            return;
        }

        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent) => {
        if (!isFileDrag(e.dataTransfer)) {
            return;
        }

        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        if (!isFileDrag(e.dataTransfer)) {
            refuseLinkDrop(e);

            return;
        }

        e.preventDefault();
        e.stopPropagation();

        if (!isFileUploadEnabled || isOnPrejoin) {
            return;
        }

        // Open Files directly. Focusing Chat first would mark every unread chat message as read.
        if (isDragging) {
            dispatch(openChatTab(ChatTabs.FILE_SHARING));
        }
    }, [ dispatch, isDragging, isFileUploadEnabled, isOnPrejoin ]);

    const handleDrop = useCallback((e: React.DragEvent) => {
        if (!isFileDrag(e.dataTransfer)) {
            return;
        }

        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);

        if (!isFileUploadEnabled) {
            return;
        }

        if (e.dataTransfer.files?.length > 0) {
            processFiles(e.dataTransfer.files, store);
        }
    }, [ isFileUploadEnabled, processFiles ]);

    return (
        <div
            data-testid = 'conference-drag-zone'
            onDragEnter = { handleDragEnter }
            onDragLeave = { handleDragLeave }
            onDragOver = { handleDragOver }
            onDrop = { handleDrop }>
            { children }
        </div>
    );
}
