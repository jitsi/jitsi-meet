import React from 'react';
import { ListChildComponentProps } from 'react-window';

import { IMessageGroup } from '../../../base/util/messageGrouping';
import { MESSAGE_TYPE_REMOTE } from '../../constants';
import { IMessage } from '../../types';

import ChatMessageGroup from './ChatMessageGroup';

export interface IRowData {
    editingMessage?: IMessage;
    groupedMessages: IMessageGroup<IMessage>[];
    onCancelEdit?: () => void;
    onEditMessage?: (message: IMessage) => void;
    onRowResize: (index: number, key: string, height: number) => void;
}

const ROW_PADDING_HORIZONTAL = '0 16px';

/**
 * Returns the key used to cache the measured height of a message group.
 *
 * @param {IMessageGroup<IMessage>} group - The message group.
 * @returns {string}
 */
export function getGroupCacheKey(group: IMessageGroup<IMessage>): string {
    return group.messages[0]?.messageId ?? '';
}

/**
 * Renders a single virtualized message group row and reports its measured height.
 *
 * @param {ListChildComponentProps<IRowData>} props - The row props provided by {@code react-window}.
 * @returns {React.ReactElement}
 */
const VirtualizedGroupRow = React.memo(({ index, style, data }: ListChildComponentProps<IRowData>) => {
    const {
        editingMessage,
        groupedMessages,
        onCancelEdit,
        onEditMessage,
        onRowResize
    } = data;
    const group = groupedMessages[index];
    const rowRef = React.useRef<HTMLDivElement>(null);
    const cacheKey = getGroupCacheKey(group);

    React.useLayoutEffect(() => {
        const el = rowRef.current;

        if (!el) {
            return;
        }

        const reportHeight = () => {
            const height = el.getBoundingClientRect().height;

            if (height > 0) {
                onRowResize(index, cacheKey, height);
            }
        };

        reportHeight();

        if (typeof ResizeObserver === 'undefined') {
            return;
        }

        const observer = new ResizeObserver(reportHeight);

        observer.observe(el);

        return () => observer.disconnect();
    }, [ index, cacheKey, onRowResize, group.messages, editingMessage ]);

    const messageType = group.messages[0]?.messageType;
    const rowStyle = {
        ...style,
        boxSizing: 'border-box' as const,
        padding: ROW_PADDING_HORIZONTAL
    };

    return (
        <div style = { rowStyle }>
            <div ref = { rowRef }>
                <ChatMessageGroup
                    className = { messageType || MESSAGE_TYPE_REMOTE }
                    editingMessage = { editingMessage }
                    messages = { group.messages }
                    onCancelEdit = { onCancelEdit }
                    onEditMessage = { onEditMessage } />
            </div>
        </div>
    );
});

VirtualizedGroupRow.displayName = 'VirtualizedGroupRow';

export default VirtualizedGroupRow;

