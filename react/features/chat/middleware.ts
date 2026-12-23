import { AnyAction } from 'redux';
import { v4 as uuidv4 } from 'uuid';

import { IReduxState, IStore } from '../app/types';
import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../base/app/actionTypes';
import {
    CONFERENCE_JOINED,
    ENDPOINT_MESSAGE_RECEIVED,
    NON_PARTICIPANT_MESSAGE_RECEIVED
} from '../base/conference/actionTypes';
import { getCurrentConference } from '../base/conference/functions';
import { IJitsiConference } from '../base/conference/reducer';
import { openDialog } from '../base/dialog/actions';
import i18next from '../base/i18n/i18next';
import {
    JitsiConferenceErrors,
    JitsiConferenceEvents
} from '../base/lib-jitsi-meet';
import { PARTICIPANT_JOINED, PARTICIPANT_LEFT, PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import {
    getLocalParticipant,
    getParticipantById,
    getParticipantDisplayName,
    isLocalParticipantModerator
} from '../base/participants/functions';
import { IParticipant } from '../base/participants/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { playSound, registerSound, unregisterSound } from '../base/sounds/actions';
import { addGif } from '../gifs/actions';
import { extractGifURL, getGifDisplayMode, isGifEnabled, isGifMessage } from '../gifs/function.any';
import { showMessageNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';
import { resetUnreadPollsCount } from '../polls/actions';
import { ADD_REACTION_MESSAGE } from '../reactions/actionTypes';
import { pushReactions } from '../reactions/actions.any';
import { ENDPOINT_REACTION_NAME, REACTIONS } from '../reactions/constants';
import { getReactionMessageFromBuffer, isReactionsEnabled } from '../reactions/functions.any';
import { showToolbox } from '../toolbox/actions';
import { getDisplayName } from '../visitors/functions';
import { getVoiceAgentDisplayName, isVoiceAgentMessage } from '../voice-agents/functions';

import {
    ADD_MESSAGE,
    CLEAR_CHAT_STATE,
    CLOSE_CHAT,
    OPEN_CHAT,
    SEND_MESSAGE,
    SEND_MESSAGE_EDIT,
    SEND_MESSAGE_MODERATION,
    SEND_MESSAGE_RETRACTION,
    SEND_REACTION,
    SET_FOCUSED_TAB
} from './actionTypes';
import {
    addMessage,
    addMessageReaction,
    clearChatState,
    closeChat,
    editMessage,
    moderateMessage,
    notifyPrivateRecipientsChanged,
    openChat,
    retractMessage,
    setMessageModerationSupported,
    setPrivateMessageRecipient
} from './actions';
import { ChatPrivacyDialog } from './components';
import {
    CHAR_LIMIT,
    ChatTabs,
    INCOMING_MSG_SOUND_ID,
    LOBBY_CHAT_MESSAGE,
    MESSAGE_TYPE_ERROR,
    MESSAGE_TYPE_LOCAL,
    MESSAGE_TYPE_REMOTE,
    MESSAGE_TYPE_SYSTEM,
    MODERATE_CHAT_MESSAGE,
    VISITOR_ID_PREFIX
} from './constants';
import {
    canModerateMessage,
    getDisplayNameSuffix,
    getFocusedTab,
    getUnreadCount,
    isChatDisabled,
    isChatTabEnabled,
    isChatTabVisible,
    isGroupChatRestricted,
    isSendGroupChatDisabled,
    isSendPrivateChatDisabled,
    isVisitorChatParticipant
} from './functions';
import logger from './logger';
import { INCOMING_MSG_SOUND_FILE } from './sounds';
import './subscriber';
import { IMessage } from './types';

/**
 * Timeout for when to show the privacy notice after a private message was received.
 *
 * E.g. If this value is 20 secs (20000ms), then we show the privacy notice when sending a non private
 * message after we have received a private message in the last 20 seconds.
 */
const PRIVACY_NOTICE_TIMEOUT = 20 * 1000;

/**
 * Implements the middleware of the chat feature.
 *
 * @param {Store} store - The redux store.
 * @returns {Function}
 */
MiddlewareRegistry.register(store => next => action => {
    const { dispatch, getState } = store;
    const localParticipant = getLocalParticipant(getState());
    let isOpen, unreadCount;

    switch (action.type) {
    case ADD_MESSAGE: {
        const state = getState();

        unreadCount = getUnreadCount(state);

        if (action.isReaction) {
            action.hasRead = false;
        } else if (action.messageType === MESSAGE_TYPE_LOCAL || action.messageType === MESSAGE_TYPE_ERROR) {
            // Local messages and chat errors are never unread. They clear the count only
            // when the Chat tab is visible, which is also when the reducer moves the read marker.
            if (action.hasRead && isChatTabVisible(state['features/chat'])) {
                unreadCount = 0;
            }
        } else {
            unreadCount = action.hasRead ? 0 : unreadCount + 1;
        }

        isOpen = state['features/chat'].isOpen;

        if (typeof APP !== 'undefined') {
            APP.API.notifyChatUpdated(unreadCount, isOpen);
        }
        break;
    }

    case APP_WILL_MOUNT:
        dispatch(
                registerSound(INCOMING_MSG_SOUND_ID, INCOMING_MSG_SOUND_FILE));
        break;

    case APP_WILL_UNMOUNT:
        dispatch(unregisterSound(INCOMING_MSG_SOUND_ID));
        break;

    case CONFERENCE_JOINED:
        _addChatMsgListener(action.conference, store);
        break;

    case CLOSE_CHAT: {
        const { focusedTab } = getState()['features/chat'];

        if (focusedTab === ChatTabs.POLLS) {
            dispatch(resetUnreadPollsCount());
        }

        // On web the reducer marks chat read on close only when the Chat tab is visible,
        // and always on mobile. Report the count after that update.
        const result = next(action);

        if (typeof APP !== 'undefined') {
            APP.API.notifyChatUpdated(getUnreadCount(getState()), false);
        }

        return result;
    }

    case CLEAR_CHAT_STATE: {
        // Reset to the closed default: no messages, unread count 0, isOpen false.
        // A conference change closes first, which can report a non-zero count, so
        // the clear has to send 0 or an embedder keeps the previous room's badge.
        const result = next(action);

        if (typeof APP !== 'undefined') {
            APP.API.notifyChatUpdated(0, false);
        }

        return result;
    }

    case ENDPOINT_MESSAGE_RECEIVED: {
        const state = store.getState();
        const { participant, data } = action;

        if (data?.type === MODERATE_CHAT_MESSAGE) {
            // Moderating a message is a moderator-only operation, and the authoritative
            // source for it is the MESSAGE_MODERATED event from the server (XEP-0425).
            // This endpoint message path only exists so participants can bring late joiners
            // up to date, so honour it just for senders that hold the moderator role, and
            // cap the reason.
            if (participant?.isModerator?.()) {
                _onMessageModerated(
                    store,
                    data.messageId,
                    typeof data.reason === 'string' ? data.reason.slice(0, CHAR_LIMIT) : undefined);
            }

            break;
        }

        if (!isReactionsEnabled(state)) {
            return next(action);
        }

        if (data?.name === ENDPOINT_REACTION_NAME) {
            // Only accept known reaction keys, skip duplicates and keep just 3.
            const reactions = Array.from(new Set(Array.isArray(data.reactions) ? data.reactions : []))
                .filter((reaction): reaction is string => typeof reaction === 'string' && reaction in REACTIONS)
                .slice(0, 3);

            if (!reactions.length) {
                break;
            }

            store.dispatch(pushReactions(reactions));

            // A bridge channel message does not go through the MUC, thus the
            // server does not apply the chat restrictions of the room to it.
            // Apply the group chat restriction here, otherwise a reaction shows
            // in the chat of every participant while chat is restricted. The
            // permissions of a remote participant are not known locally, thus
            // this uses the moderator role, which is what the server gives the
            // permissions to. The reaction itself still plays: on-screen
            // reactions have their own moderation.
            if (isGroupChatRestricted(state) && !participant?.isModerator?.()) {
                break;
            }

            _handleReceivedMessage(store, {
                participantId: participant.getId(),
                message: getReactionMessageFromBuffer(reactions),
                privateMessage: false,
                lobbyChat: false,
                timestamp: data.timestamp
            }, false, true);
        }

        break;
    }

    case NON_PARTICIPANT_MESSAGE_RECEIVED: {
        const { participantId, json: data } = action;

        // MODERATE_CHAT_MESSAGE is deliberately not handled here: a non participant sender
        // is only identified by a MUC resource, so there is no role to check it against.
        // Moderation arrives from the server (MESSAGE_MODERATED), or from a moderator
        // participant in ENDPOINT_MESSAGE_RECEIVED.
        if (data?.type === MESSAGE_TYPE_SYSTEM && data.message) {
            _handleReceivedMessage(store, {
                displayName: data.displayName ?? i18next.t('chat.systemDisplayName'),
                participantId,
                lobbyChat: false,
                message: data.message,
                privateMessage: true,
                timestamp: Date.now()
            });
        }

        break;
    }

    case SET_FOCUSED_TAB:
    case OPEN_CHAT: {
        const state = store.getState();
        const previousTab = getFocusedTab(state);
        const focusedTab = action.tabId || previousTab;

        if (focusedTab && !isChatTabEnabled(state, focusedTab)) {
            return next(action);
        }

        if (focusedTab === ChatTabs.CHAT) {
            const { privateMessageRecipient } = state['features/chat'];

            if (
                isSendGroupChatDisabled(state)
                && !isSendPrivateChatDisabled(state)
                && privateMessageRecipient
                && !action.participant
            ) {
                const participant = getParticipantById(state, privateMessageRecipient.id);

                if (participant) {
                    action.participant = participant;
                } else if (isVisitorChatParticipant(privateMessageRecipient)) {
                    // Handle visitor participants that don't exist in the main participant list
                    action.participant = privateMessageRecipient;
                }
            }
        } else if (focusedTab === ChatTabs.POLLS) {
            dispatch(resetUnreadPollsCount());
        }

        const result = next(action);
        const tabChanged = state['features/chat'].isOpen && focusedTab !== previousTab;

        if (typeof APP !== 'undefined' && (action.type === OPEN_CHAT || tabChanged)) {
            APP.API.notifyChatUpdated(focusedTab === ChatTabs.CHAT ? 0 : getUnreadCount(state), true);
        }

        return result;
    }

    case PARTICIPANT_JOINED: {
        const result = next(action);

        const state = store.getState();
        const conference = getCurrentConference(state);
        const local = getLocalParticipant(state);

        // A fake participant, a voice agent for example, is no occupant that a message could be sent to.
        if (conference && action.participant?.id && !action.participant.fakeParticipant && local?.id) {
            const moderatedMessages = state['features/chat'].messages.filter(
                (m: IMessage) =>
                    m.isModerated
            );

            // Only a moderator's replay is accepted by the receiving side, so don't have
            // every participant emit messages that will be dropped anyway.
            if (moderatedMessages.length > 0 && isLocalParticipantModerator(state)) {
                const sendWithRetry = (retries: number) => {
                    try {
                        moderatedMessages.forEach(message => {
                            conference.sendPrivateTextMessage(
                                action.participant.id,
                                JSON.stringify({
                                    type: MODERATE_CHAT_MESSAGE,
                                    messageId: message.messageId,
                                    reason: message.moderationReason
                                }),
                                'json-message'
                            );
                        });
                    } catch (e) {
                        if (retries > 0) {
                            setTimeout(() => sendWithRetry(retries - 1), 1000);
                        }
                    }
                };

                setTimeout(() => sendWithRetry(3), 3000);
            }

        }

        if (_shouldNotifyPrivateRecipientsChanged(store, action)) {
            dispatch(notifyPrivateRecipientsChanged());
        }

        return result;
    }

    case PARTICIPANT_LEFT:
    case PARTICIPANT_UPDATED: {
        if (action.type === PARTICIPANT_LEFT) {
            const { privateMessageRecipient } = store.getState()['features/chat'];

            if (action.participant?.id === privateMessageRecipient?.id) {
                store.dispatch(setPrivateMessageRecipient());
            }
        }
        if (_shouldNotifyPrivateRecipientsChanged(store, action)) {
            const result = next(action);

            dispatch(notifyPrivateRecipientsChanged());

            return result;
        }
        break;
    }

    case SEND_MESSAGE: {
        const state = store.getState();
        const conference = getCurrentConference(state);

        if (conference) {
            // There may be cases when we intend to send a private message, but we forgot to set the
            // recipient. This logic tries to mitigate this risk.
            const shouldSendPrivateMessageTo = _shouldSendPrivateMessageTo(state, action);

            if (shouldSendPrivateMessageTo) {
                const participantExists = getParticipantById(state, shouldSendPrivateMessageTo.id);

                if (participantExists || shouldSendPrivateMessageTo.isFromVisitor) {
                    dispatch(openDialog('ChatPrivacyDialog', ChatPrivacyDialog, {
                        message: action.message,
                        participantID: shouldSendPrivateMessageTo.id,
                        isFromVisitor: shouldSendPrivateMessageTo.isFromVisitor,
                        displayName: shouldSendPrivateMessageTo.name
                    }));

                    // the dialog will take care of sending the message after user confirmation
                    break;
                }
            }

            // Sending the message if privacy notice doesn't need to be shown.

            const { privateMessageRecipient, isLobbyChatActive, lobbyMessageRecipient }
                = state['features/chat'];

            if (typeof APP !== 'undefined') {
                APP.API.notifySendingChatMessage(action.message, Boolean(privateMessageRecipient));
            }

            if (isLobbyChatActive && lobbyMessageRecipient) {
                const messageId = uuidv4();

                conference.sendLobbyMessage({
                    type: LOBBY_CHAT_MESSAGE,
                    message: action.message,
                    messageId
                }, lobbyMessageRecipient.id);
                _persistSentPrivateMessage(store, lobbyMessageRecipient, action.message, true, messageId);
            } else if (privateMessageRecipient) {
                const messageId = uuidv4();

                conference.sendPrivateTextMessage(privateMessageRecipient.id, action.message, 'body', isVisitorChatParticipant(privateMessageRecipient), undefined, messageId);
                _persistSentPrivateMessage(store, privateMessageRecipient, action.message, false, messageId);
            } else {
                const messageId = uuidv4();

                conference.sendTextMessage(action.message, undefined, undefined, messageId);
            }
        }
        break;
    }

    case SEND_MESSAGE_RETRACTION: {
        const state = store.getState();
        const conference = getCurrentConference(state);

        if (!localParticipant || action.message.participantId !== localParticipant.id) {
            logger.warn('Ignoring retraction request for a message that does not belong to the local participant.');
            break;
        }
        if (conference) {
            logger.info(`Sending retraction for message ${action.message.messageId}`);
            if (action.message.lobbyChat) {
                conference.sendLobbyMessageRetraction(action.message.messageId, action.message.recipientId);
            } else {
                conference.sendMessageRetraction(
                    action.message.messageId,
                    action.message.privateMessage
                        ? action.message.recipientId
                        : undefined,
                    action.message.sentToVisitor
                );
            }

            // For group chat this comes back via the MUC echo, but private
            // messages don't echo back to the sender via the normal path.
            if ((action.message.privateMessage || action.message.lobbyChat)) {
                dispatch(retractMessage(action.message.messageId, localParticipant.id));
            }
        }
        break;
    }

    case SEND_MESSAGE_EDIT: {
        const state = store.getState();
        const conference = getCurrentConference(state);
        const editedAt = Date.now();
        const messageToEdit = state['features/chat'].messages.find(
            message => message.messageId === action.messageId
        );

        if (
            conference
            && localParticipant?.id
            && messageToEdit
            && messageToEdit.participantId === localParticipant.id
            && messageToEdit.messageType === MESSAGE_TYPE_LOCAL
            && !messageToEdit.isFromVisitor
        ) {
            const trimmedMessage = String(action.message).trim();

            // An unchanged text is not an edit: send nothing and do not mark the message as edited.
            if (trimmedMessage === messageToEdit.message) {
                logger.info(`Skipping edit for message ${action.messageId}: the text did not change`);
                break;
            }

            if (messageToEdit.privateMessage && messageToEdit.recipientId) {
                conference.sendMessageCorrection(
                    action.messageId,
                    trimmedMessage,
                    messageToEdit.recipientId,
                    messageToEdit.sentToVisitor
                );
            } else {
                conference.sendMessageCorrection(action.messageId, trimmedMessage);
            }

            store.dispatch(editMessage({
                messageId: action.messageId,
                message: trimmedMessage,
                editedAt,
                participantId: localParticipant.id
            }));
        } else {
            logger.warn(`Dropping edit for message ${action.messageId}: no conference, `
                + 'message not found, or not an own message.');
        }
        break;
    }

    case SEND_REACTION: {
        const state = store.getState();
        const conference = getCurrentConference(state);

        if (conference) {
            const { reaction, messageId, receiverId } = action;

            logger.info(`Sending reaction ${reaction} to message ${messageId}`);
            conference.sendReaction(reaction, messageId, receiverId);
        }
        break;
    }

    case SEND_MESSAGE_MODERATION: {
        const state = store.getState();
        const conference = getCurrentConference(state);

        // Same guard as the UI, re-checked because the role can change after the UI checked it.
        // action.message is the snapshot the UI passed.
        if (!canModerateMessage(state, action.message)) {
            logger.warn(`Ignoring moderation request for message ${action.message.messageId}: not allowed.`);
            break;
        }

        if (conference) {
            logger.info(`Sending moderation for message ${action.message.messageId}, reason: ${Boolean(action.reason)}`);
            conference.moderateMessage(
                action.message.messageId,
                action.reason
            );
        }

        break;
    }

    case ADD_REACTION_MESSAGE: {
        if (localParticipant?.id) {
            _handleReceivedMessage(store, {
                participantId: localParticipant.id,
                message: action.message,
                privateMessage: false,
                timestamp: Date.now(),
                lobbyChat: false
            }, false, true);
        }
    }
    }

    return next(action);
});

/**
 * Set up state change listener to perform maintenance tasks when the conference
 * is left or failed, e.g. Clear messages or close the chat modal if it's left
 * open.
 */
StateListenerRegistry.register(
    state => getCurrentConference(state),
    (conference, { dispatch, getState }, previousConference) => {
        if (conference !== previousConference) {
            // conference changed, left or failed...

            if (getState()['features/chat'].isOpen) {
                // Closes the chat if it's left open.
                dispatch(closeChat());
            }

            // Clear chat messages.
            dispatch(clearChatState());
        }
    });

StateListenerRegistry.register(
    state => state['features/chat'].isOpen,
    (isOpen, { dispatch }) => {
        if (typeof APP !== 'undefined' && isOpen) {
            dispatch(showToolbox());
        }
    }
);

/**
 * Checks whether a notification for private chat recipients is needed.
 *
 * @param {IStore} store - The redux store.
 * @param {{ participant: IParticipant, type: string }} action - The action.
 * @returns {boolean}
 */
function _shouldNotifyPrivateRecipientsChanged(
        store: IStore, action: { participant: IParticipant; type: string; }
) {
    const { type, participant } = action;

    if ([ PARTICIPANT_LEFT, PARTICIPANT_JOINED ].includes(type)) {
        return true;
    }

    const { id, name } = participant;

    return name !== getParticipantDisplayName(store, id);
}

/**
 * Registers listener for {@link JitsiConferenceEvents.MESSAGE_RECEIVED} that
 * will perform various chat related activities.
 *
 * @param {JitsiConference} conference - The conference instance on which the
 * new event listener will be registered.
 * @param {Object} store - The redux store object.
 * @private
 * @returns {void}
 */
function _addChatMsgListener(conference: IJitsiConference, store: IStore) {
    if (store.getState()['features/base/config'].iAmRecorder) {
        // We don't register anything on web if we are in iAmRecorder mode
        return;
    }

    conference.on(
        JitsiConferenceEvents.MESSAGE_RECEIVED,
        /* eslint-disable max-params */
        (participantId: string, message: string, timestamp: number,
                displayName: string, isFromVisitor: boolean, messageId: string, source: string, replyToId?: string) => {
        /* eslint-enable max-params */
            _onConferenceMessageReceived(store, {
                // A message from a visitor comes from the room and has no participant id. The id is built from
                // the visitor's display name, which must not match the id of a participant, so it has a prefix.
                participantId: participantId || (isFromVisitor ? `${VISITOR_ID_PREFIX}${displayName}` : displayName),
                message,
                timestamp,
                displayName,
                isFromVisitor,
                messageId,
                replyToMessageId: replyToId,
                source,
                privateMessage: false
            });

            // Group chat is restricted for this participant, so steer the reply
            // into a private message. Not when private messages are restricted
            // too: that would move them into a chat they cannot send in either.
            // And not for a voice agent, which gets no private messages.
            if (isSendGroupChatDisabled(store.getState())
                && !isSendPrivateChatDisabled(store.getState())
                && participantId
                && !isVoiceAgentMessage(store.getState(), participantId, source)) {
                const participant = getParticipantById(store, participantId);

                store.dispatch(setPrivateMessageRecipient(participant));
            }
        }
    );

    conference.on(
        JitsiConferenceEvents.REACTION_RECEIVED,
        (participantId: string, reactionList: string[], messageId: string) => {
            _onReactionReceived(store, {
                participantId,
                reactionList,
                messageId
            });
        }
    );

    conference.on(
        JitsiConferenceEvents.PRIVATE_MESSAGE_RECEIVED,
        (participantId: string, message: string, timestamp: number, messageId: string, displayName?: string,
                isFromVisitor?: boolean, replyToId?: string) => {
            _onConferenceMessageReceived(store, {
                participantId,
                message,
                timestamp,
                displayName,
                messageId,
                privateMessage: true,
                isFromVisitor,
                replyToMessageId: replyToId
            });
        }
    );

    conference.on(
        JitsiConferenceEvents.MESSAGE_CORRECTED,
        (participantId: string, messageId: string, message: string, timestamp?: string) => {
            store.dispatch(editMessage({
                messageId,
                message: String(message),
                editedAt: timestamp ? new Date(timestamp).getTime() : Date.now(),
                participantId
            }));
        });

    conference.on(
        JitsiConferenceEvents.MESSAGE_MODERATED,
        (messageId: string, reason?: string) => {
            _onMessageModerated(store, messageId, reason);
        });

    conference.on(
        JitsiConferenceEvents.MESSAGE_MODERATION_SUPPORTED_CHANGED,
        (supported: boolean) => {
            store.dispatch(setMessageModerationSupported(supported));
        });

    conference.on(
        JitsiConferenceEvents.MESSAGE_RETRACTED,
        (participantId: string, messageId: string) => {
            _onMessageRetracted(store, participantId, messageId);
        });

    conference.on(
        JitsiConferenceEvents.CONFERENCE_ERROR, (errorType: string, error: Error) => {
            errorType === JitsiConferenceErrors.CHAT_ERROR && _handleChatError(store, error);
        });
}

/**
 * Handles a received message.
 *
 * @param {Object} store - Redux store.
 * @param {Object} message - The message object.
 * @returns {void}
 */
function _onConferenceMessageReceived(store: IStore,
        { displayName, isFromVisitor, message, messageId, participantId, privateMessage, replyToMessageId, timestamp, source }: {
            displayName?: string; isFromVisitor?: boolean; message: string; messageId?: string;
            participantId: string; privateMessage: boolean; replyToMessageId?: string; source?: string; timestamp: number; }
) {

    const isGif = isGifEnabled(store.getState()) && isGifMessage(message);

    if (isGif) {
        _handleGifMessageReceived(store, participantId, message);
        if (getGifDisplayMode(store.getState()) === 'tile') {
            return;
        }
    }
    _handleReceivedMessage(store, {
        displayName,
        isFromVisitor,
        participantId,
        message,
        privateMessage,
        lobbyChat: false,
        timestamp,
        messageId,
        replyToMessageId,
        source
    }, true, isGif);
}

/**
 * Handles a received reaction.
 *
 * @param {Object} store - Redux store.
 * @param {string} participantId - Id of the participant that sent the message.
 * @param {string} reactionList - The list of received reactions.
 * @param {string} messageId - The id of the message that the reaction is for.
 * @returns {void}
 */
function _onReactionReceived(store: IStore, { participantId, reactionList, messageId }: {
    messageId: string; participantId: string; reactionList: string[]; }) {

    const reactionPayload = {
        participantId,
        reactionList,
        messageId
    };

    store.dispatch(addMessageReaction(reactionPayload));
}

/**
 * Handles a moderated message.
 *
 * @param {Object} store - Redux store.
 * @param {string} messageId - The id of the message which is being deleted.
 * @param {string} reason - The reason for which message is deleted.
 * @returns {void}
 */
function _onMessageModerated(store: IStore, messageId: string, reason?: string) {
    if (typeof messageId !== 'string' || !messageId) {
        return;
    }

    // The message may not have arrived yet, in which case the reducer keeps the moderation
    // and applies it once the message arrives.
    store.dispatch(moderateMessage(messageId, reason));
}

/*
 * Handles a retracted message.
 *
 * @param {Object} store - Redux store.
 * @param {string} participantId - Id of the participant that sent the message.
 * @param {string} messageId - The id of the message that is retracted.
 * @returns {void}
 */
function _onMessageRetracted(store: IStore, participantId: string, messageId: string) {
    const { messages } = store.getState()['features/chat'];

    const originalMessage = messages.find(message => message.messageId === messageId);

    if (!originalMessage) {
        return;
    }

    if (originalMessage.participantId !== participantId) {
        return;
    }

    store.dispatch(retractMessage(messageId, participantId));
}

/**
 * Handles a received gif message.
 *
 * @param {Object} store - Redux store.
 * @param {string} participantId - Id of the participant that sent the message.
 * @param {string} message - The message sent.
 * @returns {void}
 */
function _handleGifMessageReceived(store: IStore, participantId: string, message: string) {
    const url = extractGifURL(message);

    store.dispatch(addGif(participantId, url));
}

/**
 * Handles a chat error received from the xmpp server.
 *
 * @param {Store} store - The Redux store.
 * @param  {string} error - The error message.
 * @returns {void}
 */
function _handleChatError({ dispatch }: IStore, error: Error) {
    dispatch(addMessage({
        hasRead: true,
        messageType: MESSAGE_TYPE_ERROR,
        message: error,
        privateMessage: false,
        timestamp: Date.now()
    }));
}

/**
 * Function to handle an incoming chat message from lobby room.
 *
 * @param {string} message - The message received.
 * @param {string} participantId - The participant id.
 * @param {string} messageId - The optional message id.
 * @returns {Function}
 */
export function handleLobbyMessageReceived(message: string, participantId: string, messageId?: string) {
    return async (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        _handleReceivedMessage({ dispatch,
            getState }, { participantId,
            message,
            privateMessage: false,
            lobbyChat: true,
            messageId,
            timestamp: Date.now() });
    };
}

/**
 * Handles a retracted message received from the lobby room.
 *
 * @param {string} messageId - The id of the message that is retracted.
 * @param {string} participantId - Id of the participant that sent the message.
 * @returns {Function}
 */
export function handleLobbyMessageRetracted(messageId: string, participantId: string) {
    return (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        const { messages } = getState()['features/chat'];

        const originalMessage = messages.find(message => message.messageId === messageId);

        if (!originalMessage) {
            return;
        }

        if (originalMessage.participantId !== participantId) {
            return;
        }

        dispatch(retractMessage(messageId, participantId));
    };
}

/**
 * Function to get lobby chat user display name.
 *
 * @param {Store} state - The Redux store.
 * @param {string} participantId - The knocking participant id.
 * @returns {string}
 */
function getLobbyChatDisplayName(state: IReduxState, participantId: string) {
    const { knockingParticipants } = state['features/lobby'];
    const { lobbyMessageRecipient } = state['features/chat'];

    if (participantId === lobbyMessageRecipient?.id) {
        return lobbyMessageRecipient.name;
    }

    const knockingParticipant = knockingParticipants.find(p => p.id === participantId);

    if (knockingParticipant) {
        return knockingParticipant.name;
    }

}


/**
 * Function to handle an incoming chat message.
 *
 * @param {Store} store - The Redux store.
 * @param {Object} message - The message object.
 * @param {boolean} shouldPlaySound - Whether to play the incoming message sound.
 * @param {boolean} isReaction - Whether the message is a reaction message.
 * @returns {void}
 */
function _handleReceivedMessage({ dispatch, getState }: IStore,
        { displayName, isFromVisitor, lobbyChat, message, messageId, participantId, privateMessage, replyToMessageId, source, timestamp }: {
            displayName?: string; isFromVisitor?: boolean; lobbyChat: boolean; message: string;
            messageId?: string; participantId: string; privateMessage: boolean; replyToMessageId?: string;
            source?: string; timestamp: number; },
        shouldPlaySound = true,
        isReaction = false
) {
    // Logic for all platforms:
    const state = getState();
    const isChatOpen = state['features/chat'].isOpen && getFocusedTab(state) === ChatTabs.CHAT;
    const { soundsIncomingMessage: soundEnabled, userSelectedNotifications } = state['features/base/settings'];

    // Don't play sound or show notifications if chat is disabled.
    if (isChatDisabled(state)) {
        return;
    }

    // A visitor is not a participant of the main room. Only a message that came through the visitors relay
    // has isFromVisitor set, so its id must not be resolved to a participant.
    const participant = isFromVisitor ? undefined : getParticipantById(state, participantId);

    // The local user's own message is not an incoming message, so it does not play the
    // sound. Remote messages do, including while another side-panel tab is open.
    if (soundEnabled && shouldPlaySound && !isChatOpen && !participant?.local) {
        dispatch(playSound(INCOMING_MSG_SOUND_ID));
    }

    const localParticipant = getLocalParticipant(getState);
    let _displayName;

    if (lobbyChat) {
        _displayName = getLobbyChatDisplayName(state, participantId);
    } else if (participant) {
        _displayName = getParticipantDisplayName(state, participantId);
    } else {
        // A live message of a voice agent has no display name.
        _displayName = getDisplayName(state, displayName || getVoiceAgentDisplayName(state, participantId));
    }

    // An agent writes only to the public chat of the room. In the lobby, anyone can take an id like an agent's.
    const isFromAgent = !lobbyChat && !privateMessage && isVoiceAgentMessage(state, participantId, source);
    const hasRead = participant?.local || isChatOpen;
    const timestampToDate = timestamp ? new Date(timestamp) : new Date();
    const millisecondsTimestamp = timestampToDate.getTime();

    // skip message notifications on join (the messages having timestamp - coming from the history)
    const shouldShowNotification = userSelectedNotifications?.['notify.chatMessages']
        && !hasRead && !isReaction && (!timestamp || lobbyChat);
    const newMessage = {
        displayName: _displayName,
        hasRead,
        participantId,
        messageType: participant?.local ? MESSAGE_TYPE_LOCAL : MESSAGE_TYPE_REMOTE,
        message,
        privateMessage,
        lobbyChat,
        recipient: getParticipantDisplayName(state, localParticipant?.id ?? ''),
        timestamp: millisecondsTimestamp,
        messageId,
        replyToMessageId,
        isReaction,
        isFromVisitor,
        isFromAgent,
        isFromGuest: source === 'guest'
    };

    dispatch(addMessage(newMessage));

    // A message moderated before it arrived is added as removed (see the reducer), so its text must
    // not reach the notification or the external API either.
    const { pendingModerations } = state['features/chat'];
    const isModerated = Boolean(messageId && Object.prototype.hasOwnProperty.call(pendingModerations, messageId));

    let notificationDisplayName = _displayName;

    // source can be 'token' or 'guest'. When it is 'guest', we append a guest indicator
    // to the display name to notify users that this message can be anything, while the token one is coming
    // from a trusted source (the jwt token, the name can be locked from the backend if the
    // token has the feature 'name-readonly')
    if (isFromVisitor || isFromAgent || (!participant && source === 'guest')) {
        // @ts-ignore
        notificationDisplayName = `${_displayName} ${getDisplayNameSuffix(newMessage)}`;
    }

    if (shouldShowNotification && !isModerated) {
        dispatch(showMessageNotification({
            title: notificationDisplayName,
            description: message,
            customActionNameKey: [ 'notify.openChat' ],
            customActionHandler: [ () => dispatch(openChat()) ]
        }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM));
    }

    if (typeof APP !== 'undefined') {
        // Logic for web only:

        APP.API.notifyReceivedChatMessage({
            body: isModerated ? i18next.t('chat.moderatedMessage') : message,
            from: participantId,
            nick: notificationDisplayName,
            privateMessage,
            ts: timestamp,
            messageId: newMessage.messageId,
            replyToMessageId: newMessage.replyToMessageId
        });
    }
}

/**
 * Interface for recipient objects used in private messaging.
 */
interface IRecipient {
    id: string;
    isVisitor?: boolean;
    name?: string;
}

/**
 * Persists the sent private messages as if they were received over the muc.
 *
 * This is required as we rely on the fact that we receive all messages from the muc that we send
 * (as they are sent to everybody), but we don't receive the private messages we send to another participant.
 * But those messages should be in the store as well, otherwise they don't appear in the chat window.
 *
 * @param {Store} store - The Redux store.
 * @param {IRecipient} recipient - The recipient the private message was sent to.
 * @param {string} message - The sent message.
 * @param {boolean} isLobbyPrivateMessage - Is a lobby message.
 * @param {string} messageId - The id of sent message.
 * @returns {void}
 */
function _persistSentPrivateMessage({ dispatch, getState }: IStore, recipient: IRecipient,
        message: string, isLobbyPrivateMessage = false, messageId?: string) {
    const state = getState();
    const localParticipant = getLocalParticipant(state);

    if (!localParticipant?.id) {
        return;
    }
    const displayName = getParticipantDisplayName(state, localParticipant.id);
    const { lobbyMessageRecipient } = state['features/chat'];

    const recipientName
        = recipient.isVisitor
            ? getDisplayName(state, recipient.name)
            : (isLobbyPrivateMessage
                ? lobbyMessageRecipient?.name
                : getParticipantDisplayName(getState, recipient?.id));

    dispatch(addMessage({
        displayName,
        hasRead: true,
        participantId: localParticipant.id,
        messageType: MESSAGE_TYPE_LOCAL,
        message,
        messageId,
        privateMessage: !isLobbyPrivateMessage,
        lobbyChat: isLobbyPrivateMessage,
        recipient: recipientName,
        recipientId: recipient.id,
        sentToVisitor: recipient.isVisitor,
        timestamp: Date.now()
    }));
}

/**
 * Returns the participant info for who we may have wanted to send the message
 * that we're about to send.
 *
 * @param {Object} state - The Redux state.
 * @param {Object} action - The action being dispatched now.
 * @returns {IRecipient?} - The recipient info or undefined if no notice should be shown.
 */
function _shouldSendPrivateMessageTo(state: IReduxState, action: AnyAction) {
    if (action.ignorePrivacy) {
        // Shortcut: this is only true, if we already displayed the notice, so no need to show it again.
        return undefined;
    }

    const { messages, privateMessageRecipient } = state['features/chat'];

    if (privateMessageRecipient) {
        // We're already sending a private message, no need to warn about privacy.
        return undefined;
    }

    if (!messages.length) {
        // No messages yet, no need to warn for privacy.
        return undefined;
    }

    // Platforms sort messages differently
    const lastMessage = navigator.product === 'ReactNative'
        ? messages[0] : messages[messages.length - 1];

    if (lastMessage.messageType === MESSAGE_TYPE_LOCAL) {
        // The sender is probably aware of any private messages as already sent
        // a message since then. Doesn't make sense to display the notice now.
        return undefined;
    }

    if (lastMessage.privateMessage) {
        if (!lastMessage.participantId) {
            // this is a system message we can ignore
            return undefined;
        }

        // We show the notice if the last received message was private.
        return {
            id: lastMessage.participantId,
            isFromVisitor: Boolean(lastMessage.isFromVisitor),
            name: lastMessage.displayName
        };
    }

    // But messages may come rapidly, we want to protect our users from mis-sending a message
    // even when there was a reasonable recently received private message.
    const now = Date.now();
    const recentPrivateMessages = messages.filter(
        message =>
            message.messageType !== MESSAGE_TYPE_LOCAL
            && message.privateMessage
            && message.timestamp + PRIVACY_NOTICE_TIMEOUT > now);
    const recentPrivateMessage = navigator.product === 'ReactNative'
        ? recentPrivateMessages[0] : recentPrivateMessages[recentPrivateMessages.length - 1];

    if (recentPrivateMessage) {
        return {
            id: recentPrivateMessage.participantId,
            isFromVisitor: Boolean(recentPrivateMessage.isFromVisitor),
            name: recentPrivateMessage.displayName
        };
    }

    return undefined;
}
