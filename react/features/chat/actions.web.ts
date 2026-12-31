// @ts-expect-error
import VideoLayout from '../../../modules/UI/videolayout/VideoLayout';
import { IStore } from '../app/types';

import {
    OPEN_CHAT,
    SET_CHAT_IS_RESIZING,
    SET_CHAT_WIDTH,
    SET_USER_CHAT_WIDTH
} from './actionTypes';
import { closeChat, sendMessage, setFocusedTab, setPrivateMessageRecipient } from './actions.any';
import { ChatTabs } from './constants';
import { getDefaultFocusedTab, getFocusedTab, isChatTabEnabled } from './functions';
import logger from './logger';

export * from './actions.any';

/**
 * Displays the chat panel with the CHAT tab active.
 *
 * @param {Object} participant - The recipient for the private chat.
 * @param {Object} _disablePolls - Used on native.
 * @returns {{
 *     participant: Participant,
 *     type: OPEN_CHAT
 * }}
 */
export function openChat(participant?: Object, _disablePolls?: boolean) {
    return function(dispatch: IStore['dispatch']) {
        dispatch(setFocusedTab(ChatTabs.CHAT));
        dispatch({
            participant,
            type: OPEN_CHAT
        });
    };
}

/**
 * Sends a message for the external API, without changing the recipient that the user has chosen in the chat. Otherwise
 * what they are typing to one participant would go to someone else.
 *
 * @param {string} message - The chat message to send out.
 * @param {Object} participant - The recipient of a private message, or undefined to send the message to everyone.
 * @param {boolean} ignorePrivacy - True if the privacy notification should be ignored.
 * @returns {Function}
 */
export function sendMessageTo(message: string, participant?: Object, ignorePrivacy = false) {
    return (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        const { privateMessageRecipient } = getState()['features/chat'];

        dispatch(setPrivateMessageRecipient(participant));

        // The privacy notification is for users who forgot to choose a recipient. It sends the message to the current
        // recipient once it is answered, so it can't be used while the user has a private chat open.
        dispatch(sendMessage(message, ignorePrivacy || Boolean(privateMessageRecipient)));
        dispatch(setPrivateMessageRecipient(privateMessageRecipient));
    };
}

/**
 * Opens the side panel on an enabled tab or switches to that tab if it is already open.
 *
 * @param {ChatTabs} tab - The side-panel tab to open.
 * @returns {Function}
 */
export function openChatTab(tab: ChatTabs) {
    return (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        const state = getState();

        if (!isChatTabEnabled(state, tab)) {
            logger.warn('Ignoring request to open a disabled side-panel tab', tab);

            return;
        }

        const { isOpen } = state['features/chat'];

        if (!isOpen || getFocusedTab(state) !== tab) {
            dispatch(setFocusedTab(tab));
        }

        if (!isOpen) {
            dispatch({ type: OPEN_CHAT });
        }
    };
}

/**
 * Toggles display of the chat panel.
 *
 * @returns {Function}
 */
export function toggleChat() {
    return (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        const state = getState();

        if (state['features/chat'].isOpen) {
            dispatch(closeChat());
        } else {
            const tab = getDefaultFocusedTab(state);

            tab && dispatch(openChatTab(tab));
        }

        // Recompute the large video size whenever we toggle the chat, as it takes chat state into account.
        VideoLayout.onResize();
    };
}

/**
 * Sets the chat panel's width.
 *
 * @param {number} width - The new width of the chat panel.
 * @returns {{
 *     type: SET_CHAT_WIDTH,
 *     width: number
 * }}
 */
export function setChatWidth(width: number) {
    return {
        type: SET_CHAT_WIDTH,
        width
    };
}

/**
 * Sets the chat panel's width and the user preferred width.
 *
 * @param {number} width - The new width of the chat panel.
 * @returns {{
 *     type: SET_USER_CHAT_WIDTH,
 *     width: number
 * }}
 */
export function setUserChatWidth(width: number) {
    return {
        type: SET_USER_CHAT_WIDTH,
        width
    };
}

/**
 * Sets whether the user is resizing the chat panel or not.
 *
 * @param {boolean} resizing - Whether the user is resizing or not.
 * @returns {Object}
 */
export function setChatIsResizing(resizing: boolean) {
    return {
        type: SET_CHAT_IS_RESIZING,
        resizing
    };
}
