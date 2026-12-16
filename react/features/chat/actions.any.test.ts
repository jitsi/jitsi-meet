import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import { IParticipant } from '../base/participants/types';
import { LOBBY_CHAT_INITIALIZED } from '../lobby/constants';

const mocks = vi.hoisted(() => {
    return {
        getCurrentConference: vi.fn(),
        getLocalParticipant: vi.fn(),
        getParticipantById: vi.fn()
    };
});

// Keep imports isolated from browser globals (`window`, `interfaceConfig`, localStorage).
vi.mock('../base/conference/functions', () => ({ getCurrentConference: mocks.getCurrentConference }));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: mocks.getLocalParticipant,
    getParticipantById: mocks.getParticipantById
}));

import {
    ADD_MESSAGE,
    ADD_MESSAGE_REACTION,
    CLEAR_CHAT_SEARCH,
    CLEAR_CHAT_STATE,
    CLOSE_CHAT,
    EDIT_MESSAGE,
    MODERATE_MESSAGE,
    NOTIFY_PRIVATE_RECIPIENTS_CHANGED,
    OPEN_CHAT,
    REMOVE_LOBBY_CHAT_PARTICIPANT,
    RETRACT_MESSAGE,
    SEND_MESSAGE,
    SEND_MESSAGE_EDIT,
    SEND_MESSAGE_MODERATION,
    SEND_MESSAGE_RETRACTION,
    SEND_REACTION,
    SET_CHAT_SEARCH_MATCH_INDEX,
    SET_CHAT_SEARCH_QUERY,
    SET_FOCUSED_TAB,
    SET_LOBBY_CHAT_ACTIVE_STATE,
    SET_LOBBY_CHAT_RECIPIENT,
    SET_MESSAGE_DISPLAY_NAME,
    SET_MESSAGE_MODERATION_SUPPORTED,
    SET_PRIVATE_MESSAGE_RECIPIENT
} from './actionTypes';
import {
    addMessage,
    addMessageReaction,
    clearChatSearch,
    clearChatState,
    closeChat,
    editMessage,
    handleLobbyChatInitialized,
    moderateMessage,
    notifyPrivateRecipientsChanged,
    onLobbyChatInitialized,
    openCCPanel,
    openFileSharingPanel,
    openPollsPanel,
    removeLobbyChatParticipant,
    retractMessage,
    sendMessage,
    sendMessageEdit,
    sendMessageModeration,
    sendMessageRetraction,
    sendReaction,
    setChatSearchMatchIndex,
    setChatSearchQuery,
    setFocusedTab,
    setLobbyChatActiveState,
    setMessageDisplayName,
    setMessageModerationSupported,
    setPrivateMessageRecipient,
    setPrivateMessageRecipientById
} from './actions.any';
import { ChatTabs, MESSAGE_TYPE_LOCAL, MESSAGE_TYPE_REMOTE } from './constants';
import { IMessage } from './types';

/**
 * Creates a minimal participant fixture for testing chat actions.
 *
 * @param {Partial<IParticipant>} overrides - Properties to override on the participant.
 * @returns {IParticipant}
 */
function createParticipant(overrides: Partial<IParticipant> = {}): IParticipant {
    return {
        id: 'participant-1',
        name: 'Alice',
        ...overrides
    } as IParticipant;
}

/**
 * Creates a minimal chat message fixture.
 *
 * @param {Partial<IMessage>} overrides - Properties to override on the message.
 * @returns {IMessage}
 */
function createMessage(overrides: Partial<IMessage> = {}): IMessage {
    return {
        displayName: 'Alice',
        isReaction: false,
        lobbyChat: false,
        message: 'Hello',
        messageId: 'msg-1',
        messageType: MESSAGE_TYPE_REMOTE,
        participantId: 'participant-1',
        privateMessage: false,
        reactions: new Map(),
        recipient: 'Local User',
        timestamp: 1000,
        ...overrides
    };
}

/**
 * Creates a mock Redux thunk runner with typed dispatch and getState.
 *
 * @param {Partial<IReduxState>} stateOverrides - Partial Redux state slices.
 * @returns {Object} Thunk dispatch and getState helpers.
 */
function createThunkContext(stateOverrides: Partial<IReduxState> = {}) {
    const dispatch = vi.fn();
    const state = stateOverrides as IReduxState;
    const getState = () => state;

    return {
        dispatch,
        getState
    };
}

describe('chat/actions.any', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.resetAllMocks();
    });

    describe('synchronous action creators', () => {
        const message = createMessage({ messageType: MESSAGE_TYPE_LOCAL });
        const messageDetails = {
            displayName: 'Bob',
            hasRead: true,
            message: 'Hi',
            messageType: MESSAGE_TYPE_LOCAL,
            timestamp: 1234
        };
        const participant = createParticipant();
        const reactionDetails = {
            messageId: 'msg-1',
            participantId: 'p-2',
            reactionList: [ '👍' ]
        };

        it.each([
            [ 'addMessage', addMessage(messageDetails), { ...messageDetails, type: ADD_MESSAGE } ],
            [
                'addMessageReaction',
                addMessageReaction(reactionDetails),
                { ...reactionDetails, type: ADD_MESSAGE_REACTION }
            ],
            [ 'clearChatSearch', clearChatSearch(), { type: CLEAR_CHAT_SEARCH } ],
            [ 'clearChatState', clearChatState(), { type: CLEAR_CHAT_STATE } ],
            [ 'closeChat', closeChat(), { type: CLOSE_CHAT } ],
            [ 'editMessage', editMessage(message), { message, type: EDIT_MESSAGE } ],
            [
                'moderateMessage',
                moderateMessage('msg-1', 'off-topic'),
                { messageId: 'msg-1', reason: 'off-topic', type: MODERATE_MESSAGE }
            ],
            [
                'removeLobbyChatParticipant without an argument',
                removeLobbyChatParticipant(),
                { removeLobbyChatMessages: undefined, type: REMOVE_LOBBY_CHAT_PARTICIPANT }
            ],
            [
                'removeLobbyChatParticipant with an argument',
                removeLobbyChatParticipant(true),
                { removeLobbyChatMessages: true, type: REMOVE_LOBBY_CHAT_PARTICIPANT }
            ],
            [
                'retractMessage',
                retractMessage('msg-1', 'mod-1'),
                { messageId: 'msg-1', retractedBy: 'mod-1', type: RETRACT_MESSAGE }
            ],
            [
                'sendMessage with the default ignorePrivacy',
                sendMessage('Hello world'),
                { ignorePrivacy: false, message: 'Hello world', type: SEND_MESSAGE }
            ],
            [
                'sendMessage with ignorePrivacy',
                sendMessage('Secret', true),
                { ignorePrivacy: true, message: 'Secret', type: SEND_MESSAGE }
            ],
            [
                'sendMessageEdit',
                sendMessageEdit('msg-1', 'Edited'),
                { message: 'Edited', messageId: 'msg-1', type: SEND_MESSAGE_EDIT }
            ],
            [
                'sendMessageModeration',
                sendMessageModeration(message, 'spam'),
                { message, reason: 'spam', type: SEND_MESSAGE_MODERATION }
            ],
            [
                'sendMessageRetraction',
                sendMessageRetraction(message),
                { message, type: SEND_MESSAGE_RETRACTION }
            ],
            [
                'sendReaction',
                sendReaction('🔥', 'msg-1', 'p-2'),
                { messageId: 'msg-1', reaction: '🔥', receiverId: 'p-2', type: SEND_REACTION }
            ],
            [ 'setChatSearchMatchIndex', setChatSearchMatchIndex(2), { index: 2, type: SET_CHAT_SEARCH_MATCH_INDEX } ],
            [ 'setChatSearchQuery', setChatSearchQuery('jitsi'), { query: 'jitsi', type: SET_CHAT_SEARCH_QUERY } ],
            [ 'setFocusedTab', setFocusedTab(ChatTabs.POLLS), { tabId: ChatTabs.POLLS, type: SET_FOCUSED_TAB } ],
            [
                'setLobbyChatActiveState',
                setLobbyChatActiveState(true),
                { payload: true, type: SET_LOBBY_CHAT_ACTIVE_STATE }
            ],
            [
                'setMessageDisplayName',
                setMessageDisplayName('msg-1', 'Updated Name'),
                { displayName: 'Updated Name', messageId: 'msg-1', type: SET_MESSAGE_DISPLAY_NAME }
            ],
            [
                'setMessageModerationSupported',
                setMessageModerationSupported(true),
                { supported: true, type: SET_MESSAGE_MODERATION_SUPPORTED }
            ],
            [
                'setPrivateMessageRecipient',
                setPrivateMessageRecipient(participant),
                { participant, type: SET_PRIVATE_MESSAGE_RECIPIENT }
            ]
        ])('%s', (_name, action, expected) => {
            expect(action).toStrictEqual(expected);
        });
    });

    describe('setPrivateMessageRecipientById', () => {
        it('dispatches SET_PRIVATE_MESSAGE_RECIPIENT when the participant exists', () => {
            const target = createParticipant({ id: 'remote-1', name: 'Bob' });
            const { dispatch, getState } = createThunkContext();

            mocks.getParticipantById.mockReturnValue(target);

            setPrivateMessageRecipientById('remote-1')(dispatch as unknown as IStore['dispatch'], getState);

            expect(mocks.getParticipantById).toHaveBeenCalledWith(getState(), 'remote-1');
            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({
                participant: target,
                type: SET_PRIVATE_MESSAGE_RECIPIENT
            });
        });

        it('does not dispatch when no participant matches the ID', () => {
            const { dispatch, getState } = createThunkContext();

            mocks.getParticipantById.mockReturnValue(undefined);

            setPrivateMessageRecipientById('missing-id')(dispatch as unknown as IStore['dispatch'], getState);

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('panel opening thunks', () => {
        it('openCCPanel switches focus to CLOSED_CAPTIONS and opens chat', async () => {
            const dispatch = vi.fn();

            await openCCPanel()(dispatch as unknown as IStore['dispatch']);

            expect(dispatch).toHaveBeenNthCalledWith(1, {
                tabId: ChatTabs.CLOSED_CAPTIONS,
                type: SET_FOCUSED_TAB
            });
            expect(dispatch).toHaveBeenNthCalledWith(2, {
                type: OPEN_CHAT
            });
        });

        it('openPollsPanel switches focus to POLLS and opens chat', async () => {
            const dispatch = vi.fn();

            await openPollsPanel()(dispatch as unknown as IStore['dispatch']);

            expect(dispatch).toHaveBeenNthCalledWith(1, {
                tabId: ChatTabs.POLLS,
                type: SET_FOCUSED_TAB
            });
            expect(dispatch).toHaveBeenNthCalledWith(2, {
                type: OPEN_CHAT
            });
        });

        it('openFileSharingPanel switches focus to FILE_SHARING and opens chat', async () => {
            const dispatch = vi.fn();

            await openFileSharingPanel()(dispatch as unknown as IStore['dispatch']);

            expect(dispatch).toHaveBeenNthCalledWith(1, {
                tabId: ChatTabs.FILE_SHARING,
                type: SET_FOCUSED_TAB
            });
            expect(dispatch).toHaveBeenNthCalledWith(2, {
                type: OPEN_CHAT
            });
        });
    });

    describe('notifyPrivateRecipientsChanged', () => {
        it('dispatches NOTIFY_PRIVATE_RECIPIENTS_CHANGED with Date.now payload', () => {
            vi.spyOn(Date, 'now').mockReturnValue(1700000000123);
            const dispatch = vi.fn(action => action);

            const result = notifyPrivateRecipientsChanged()(dispatch as unknown as IStore['dispatch']);

            expect(dispatch).toHaveBeenCalledWith({
                payload: 1700000000123,
                type: NOTIFY_PRIVATE_RECIPIENTS_CHANGED
            });
            expect(result).toEqual({
                payload: 1700000000123,
                type: NOTIFY_PRIVATE_RECIPIENTS_CHANGED
            });
        });
    });

    describe('onLobbyChatInitialized', () => {
        const attendee = createParticipant({ id: 'lobby-attendee', name: 'Guest' });
        const moderator = createParticipant({ id: 'lobby-mod', name: 'Moderator' });

        it('does nothing when myLobbyUserId is unavailable', async () => {
            const { dispatch, getState } = createThunkContext();

            mocks.getCurrentConference.mockReturnValue(undefined);

            await onLobbyChatInitialized({ attendee, moderator })(
                dispatch as unknown as IStore['dispatch'],
                getState
            );

            expect(dispatch).not.toHaveBeenCalled();
        });

        it('opens lobby chat with attendee when local user is the moderator', async () => {
            const { dispatch, getState } = createThunkContext();

            mocks.getCurrentConference.mockReturnValue({ myLobbyUserId: () => 'lobby-mod' });

            await onLobbyChatInitialized({ attendee, moderator })(
                dispatch as unknown as IStore['dispatch'],
                getState
            );

            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({
                open: true,
                participant: attendee,
                type: SET_LOBBY_CHAT_RECIPIENT
            });
        });

        it('sets lobby chat recipient to moderator (closed) when local user is the attendee', async () => {
            const { dispatch, getState } = createThunkContext();

            mocks.getCurrentConference.mockReturnValue({ myLobbyUserId: () => 'lobby-attendee' });

            await onLobbyChatInitialized({ attendee, moderator })(
                dispatch as unknown as IStore['dispatch'],
                getState
            );

            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({
                open: false,
                participant: moderator,
                type: SET_LOBBY_CHAT_RECIPIENT
            });
        });

        it('does nothing when the local user is neither the moderator nor the attendee', async () => {
            const { dispatch, getState } = createThunkContext();

            mocks.getCurrentConference.mockReturnValue({ myLobbyUserId: () => 'another-mod' });

            await onLobbyChatInitialized({ attendee, moderator })(
                dispatch as unknown as IStore['dispatch'],
                getState
            );

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('handleLobbyChatInitialized', () => {
        const localParticipant = createParticipant({ id: 'mod-real-id', local: true, name: 'Mod Real' });

        it('returns early when participantId is empty', async () => {
            const { dispatch, getState } = createThunkContext();

            await handleLobbyChatInitialized('')(
                dispatch as unknown as IStore['dispatch'],
                getState
            );

            expect(dispatch).not.toHaveBeenCalled();
        });

        it('re-activates lobby chat when participantId is already the lobbyMessageRecipient', async () => {
            const { dispatch, getState } = createThunkContext({
                'features/base/conference': {
                    conference: { myLobbyUserId: () => 'mod-lobby-id' }
                } as unknown as IReduxState['features/base/conference'],
                'features/chat': {
                    lobbyMessageRecipient: { id: 'knocker-1', name: 'Knocker' }
                } as unknown as IReduxState['features/chat'],
                'features/lobby': {
                    knockingParticipants: []
                } as unknown as IReduxState['features/lobby']
            });

            await handleLobbyChatInitialized('knocker-1')(
                dispatch as unknown as IStore['dispatch'],
                getState
            );

            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({
                payload: true,
                type: SET_LOBBY_CHAT_ACTIVE_STATE
            });
        });

        it('reopens chat when knocking participant is already chatting with this moderator', async () => {
            const attendee = { chattingWithModerator: 'mod-lobby-id', id: 'knocker-1', name: 'Knocker' };
            const { dispatch, getState } = createThunkContext({
                'features/base/conference': {
                    conference: { myLobbyUserId: () => 'mod-lobby-id' }
                } as unknown as IReduxState['features/base/conference'],
                'features/chat': {
                    lobbyMessageRecipient: undefined
                } as unknown as IReduxState['features/chat'],
                'features/lobby': {
                    knockingParticipants: [ attendee ]
                } as unknown as IReduxState['features/lobby']
            });

            await handleLobbyChatInitialized('knocker-1')(
                dispatch as unknown as IStore['dispatch'],
                getState
            );

            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({
                open: true,
                participant: attendee,
                type: SET_LOBBY_CHAT_RECIPIENT
            });
        });

        // Both IDs are undefined here, so they compare as equal.
        it('opens the chat when neither the lobby user ID nor chattingWithModerator is set', async () => {
            const sendLobbyMessage = vi.fn();
            const attendee = { id: 'knocker-1', name: 'Knocker' };
            const { dispatch, getState } = createThunkContext({
                'features/base/conference': {
                    conference: { myLobbyUserId: () => undefined, sendLobbyMessage }
                } as unknown as IReduxState['features/base/conference'],
                'features/chat': {
                    lobbyMessageRecipient: undefined
                } as unknown as IReduxState['features/chat'],
                'features/lobby': {
                    knockingParticipants: [ attendee ]
                } as unknown as IReduxState['features/lobby']
            });

            await handleLobbyChatInitialized('knocker-1')(
                dispatch as unknown as IStore['dispatch'],
                getState
            );

            expect(dispatch).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({
                open: true,
                participant: attendee,
                type: SET_LOBBY_CHAT_RECIPIENT
            });
            expect(sendLobbyMessage).not.toHaveBeenCalled();
        });

        it('returns without sending lobby messages when attendee is not in knockingParticipants', async () => {
            const sendLobbyMessage = vi.fn();
            const { dispatch, getState } = createThunkContext({
                'features/base/conference': {
                    conference: { myLobbyUserId: () => 'mod-lobby-id', sendLobbyMessage }
                } as unknown as IReduxState['features/base/conference'],
                'features/chat': {
                    lobbyMessageRecipient: undefined
                } as unknown as IReduxState['features/chat'],
                'features/lobby': {
                    knockingParticipants: []
                } as unknown as IReduxState['features/lobby']
            });

            await handleLobbyChatInitialized('unknown-knocker')(
                dispatch as unknown as IStore['dispatch'],
                getState
            );

            expect(dispatch).not.toHaveBeenCalled();
            expect(sendLobbyMessage).not.toHaveBeenCalled();
        });

        it('sends private and broadcast LOBBY_CHAT_INITIALIZED messages for a new knocking attendee', async () => {
            const sendLobbyMessage = vi.fn();
            const attendee = { id: 'knocker-2', name: 'Guest 2' };

            mocks.getLocalParticipant.mockReturnValue(localParticipant);

            const { dispatch, getState } = createThunkContext({
                'features/base/conference': {
                    conference: { myLobbyUserId: () => 'mod-lobby-id', sendLobbyMessage }
                } as unknown as IReduxState['features/base/conference'],
                'features/chat': {
                    lobbyMessageRecipient: undefined
                } as unknown as IReduxState['features/chat'],
                'features/lobby': {
                    knockingParticipants: [ attendee ]
                } as unknown as IReduxState['features/lobby']
            });

            await handleLobbyChatInitialized('knocker-2')(
                dispatch as unknown as IStore['dispatch'],
                getState
            );

            const expectedPayload = {
                attendee,
                moderator: {
                    ...localParticipant,
                    id: 'mod-lobby-id',
                    name: 'Moderator'
                },
                type: LOBBY_CHAT_INITIALIZED
            };

            expect(dispatch).not.toHaveBeenCalled();
            expect(sendLobbyMessage).toHaveBeenCalledTimes(2);
            expect(sendLobbyMessage).toHaveBeenNthCalledWith(1, expectedPayload, 'knocker-2');
            expect(sendLobbyMessage).toHaveBeenNthCalledWith(2, expectedPayload);
        });
    });
});
