import React from 'react';

import { CHAT_HEADER_ID } from '../../constants';

/**
 * Outer scroll container for {@code VariableSizeList}, preserving {@code #chatconversation}
 * and {@code role="log"} semantics.
 */
const ChatConversationOuterList = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>((props, ref) => (
    <div
        { ...props }
        aria-labelledby = { CHAT_HEADER_ID }
        id = 'chatconversation'
        ref = { ref }
        role = 'log'
        tabIndex = { 0 } />
));

ChatConversationOuterList.displayName = 'ChatConversationOuterList';

export default ChatConversationOuterList;

