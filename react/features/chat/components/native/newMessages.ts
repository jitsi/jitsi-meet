import { MESSAGE_TYPE_REMOTE } from '../../constants';
import { IMessage } from '../../types';

type MessageIdAndType = Pick<IMessage, 'messageId' | 'messageType'>;

/**
 * Finds the oldest newly received remote message in the native, newest-first list.
 *
 * @param {MessageIdAndType[]} previous - The previous messages.
 * @param {MessageIdAndType[]} current - The current messages.
 * @returns {string | undefined}
 */
export function getFirstIncomingMessageId(previous: MessageIdAndType[], current: MessageIdAndType[]): string | undefined {
    const previousIds = new Set(previous.map(message => message.messageId));

    for (let index = current.length - 1; index >= 0; index--) {
        const message = current[index];

        if (message.messageType === MESSAGE_TYPE_REMOTE && !previousIds.has(message.messageId)) {
            return message.messageId;
        }
    }

    return undefined;
}
