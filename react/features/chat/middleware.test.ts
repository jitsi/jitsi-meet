import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
    middlewareRef,
    mockAddGif,
    mockAddMessage,
    mockIsGifEnabled,
    participants
} = vi.hoisted(() => {
    vi.stubGlobal('navigator', {
        maxTouchPoints: 0,
        platform: 'Linux',
        product: 'Gecko',
        userAgent: 'vitest'
    });

    return {
        middlewareRef: { fn: null as any },
        mockAddGif: vi.fn((participantId: string, url: string) => ({ type: 'ADD_GIF', participantId, url })),
        mockAddMessage: vi.fn((message: any) => ({ type: 'ADD_MESSAGE', ...message })),
        mockIsGifEnabled: vi.fn(() => false),
        participants: new Map<string, { id: string; local?: boolean; name: string; }>()
    };
});

vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (fn: any) => {
            middlewareRef.fn = fn;
        }
    }
}));

vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: vi.fn()
    }
}));

vi.mock('../base/lib-jitsi-meet', () => {
    const names = new Proxy({}, { get: (_target, key) => key });

    return {
        JitsiConferenceErrors: names,
        JitsiConferenceEvents: names
    };
});

vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: () => [ ...participants.values() ].find(p => p.local),
    getParticipantById: (_state: any, id: string) => participants.get(id),
    getParticipantDisplayName: (_state: any, id: string) => participants.get(id)?.name ?? '',
    isLocalParticipantModerator: () => false
}));

vi.mock('../visitors/functions', () => ({
    getDisplayName: (_state: any, name: string) => name
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: vi.fn()
}));

vi.mock('../base/dialog/actions', () => ({
    openDialog: vi.fn()
}));

vi.mock('../base/i18n/i18next', () => ({
    default: {
        t: (key: string) => key
    }
}));

vi.mock('../base/sounds/actions', () => ({
    playSound: vi.fn(),
    registerSound: vi.fn(),
    unregisterSound: vi.fn()
}));

vi.mock('../conference/functions.any', () => ({
    arePollsDisabled: vi.fn(() => false)
}));

vi.mock('../file-sharing/functions.any', () => ({
    isFileSharingEnabled: vi.fn(() => false)
}));

vi.mock('../gifs/actions', () => ({
    addGif: mockAddGif
}));

vi.mock('../gifs/function.any', () => ({
    extractGifURL: (message: string) => message,
    getGifDisplayMode: () => 'all',
    isGifEnabled: mockIsGifEnabled,
    isGifMessage: () => true
}));

vi.mock('../notifications/actions', () => ({
    showMessageNotification: vi.fn()
}));

vi.mock('../polls/actions', () => ({
    resetUnreadPollsCount: vi.fn()
}));

vi.mock('../reactions/actions.any', () => ({
    pushReactions: vi.fn()
}));

vi.mock('../reactions/constants', () => ({
    ENDPOINT_REACTION_NAME: 'endpoint-reaction',
    REACTIONS: {}
}));

vi.mock('../reactions/functions.any', () => ({
    getReactionMessageFromBuffer: vi.fn(),
    isReactionsEnabled: vi.fn(() => false)
}));

vi.mock('../subtitles/functions.any', () => ({
    isCCTabEnabled: vi.fn(() => false)
}));

vi.mock('../toolbox/actions', () => ({
    showToolbox: vi.fn()
}));

vi.mock('./actions', () => ({
    addMessage: mockAddMessage,
    addMessageReaction: vi.fn(),
    clearChatState: vi.fn(),
    closeChat: vi.fn(),
    editMessage: vi.fn(),
    moderateMessage: vi.fn(),
    notifyPrivateRecipientsChanged: vi.fn(),
    openChat: vi.fn(),
    retractMessage: vi.fn(),
    setMessageModerationSupported: vi.fn(),
    setPrivateMessageRecipient: vi.fn()
}));

vi.mock('./components', () => ({
    ChatPrivacyDialog: {}
}));

vi.mock('./functions', () => ({
    canModerateMessage: vi.fn(),
    getDisplayNameSuffix: vi.fn(() => ''),
    getFocusedTab: vi.fn(),
    getUnreadCount: vi.fn(() => 0),
    isChatDisabled: vi.fn(() => false),
    isGroupChatRestricted: vi.fn(() => false),
    isSendGroupChatDisabled: vi.fn(() => false),
    isSendPrivateChatDisabled: vi.fn(() => false),
    isVisitorChatParticipant: vi.fn(() => false)
}));

vi.mock('./logger', () => ({
    default: {
        debug: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn()
    }
}));

vi.mock('./sounds', () => ({
    INCOMING_MSG_SOUND_FILE: 'incoming.mp3'
}));

vi.mock('./subscriber', () => ({}));

import { CONFERENCE_JOINED } from '../base/conference/actionTypes';

import { MESSAGE_TYPE_LOCAL, MESSAGE_TYPE_REMOTE } from './constants';
import './middleware';

/**
 * Joins a conference through the chat middleware and returns the listeners that it adds to the conference.
 *
 * @returns {Object} The listeners, by event name.
 */
function joinConference() {
    const listeners: Record<string, Function> = {};
    const conference = {
        on: (event: string, listener: Function) => {
            listeners[event] = listener;
        }
    };
    const store = {
        dispatch: vi.fn(),
        getState: () => ({
            'features/base/config': {},
            'features/chat': {
                isOpen: false,
                messages: [],
                pendingModerations: {}
            },
            'features/base/settings': {
                soundsIncomingMessage: false
            },
            'features/notifications': {
                enabledTypes: []
            }
        })
    };

    middlewareRef.fn(store)(vi.fn())({
        conference,
        type: CONFERENCE_JOINED
    });

    return listeners;
}

/**
 * Delivers a group chat message to the MESSAGE_RECEIVED listener, with the arguments that lib-jitsi-meet uses.
 *
 * @param {Object} listeners - The conference listeners.
 * @param {Object} message - The message.
 * @returns {void}
 */
function receiveGroupMessage(listeners: Record<string, Function>, { displayName, isFromVisitor, participantId }: {
    displayName: string; isFromVisitor: boolean; participantId: string | null;
}) {
    listeners.MESSAGE_RECEIVED(participantId, 'hello', undefined, displayName, isFromVisitor, 'message-1');
}

describe('chat middleware: group messages from visitors', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockIsGifEnabled.mockReturnValue(false);
        participants.clear();
        participants.set('a1b2c3d4', { id: 'a1b2c3d4', name: 'Alice Host' });
        participants.set('e5f6a7b8', { id: 'e5f6a7b8', local: true, name: 'Bob Local' });
    });

    it('keeps the visitor display name and uses an id that is not a participant id', () => {
        receiveGroupMessage(joinConference(), {
            displayName: 'a1b2c3d4',
            isFromVisitor: true,
            participantId: null
        });

        expect(mockAddMessage).toHaveBeenCalledTimes(1);
        expect(mockAddMessage.mock.calls[0][0]).toMatchObject({
            displayName: 'a1b2c3d4',
            isFromVisitor: true,
            messageType: MESSAGE_TYPE_REMOTE,
            participantId: 'visitor:a1b2c3d4'
        });
    });

    it('does not mark the message as local when the display name is the local participant id', () => {
        receiveGroupMessage(joinConference(), {
            displayName: 'e5f6a7b8',
            isFromVisitor: true,
            participantId: null
        });

        expect(mockAddMessage.mock.calls[0][0]).toMatchObject({
            displayName: 'e5f6a7b8',
            hasRead: false,
            messageType: MESSAGE_TYPE_REMOTE,
            participantId: 'visitor:e5f6a7b8'
        });
    });

    it('shows a GIF from a visitor with the visitor id', () => {
        mockIsGifEnabled.mockReturnValue(true);

        receiveGroupMessage(joinConference(), {
            displayName: 'a1b2c3d4',
            isFromVisitor: true,
            participantId: null
        });

        expect(mockAddGif).toHaveBeenCalledWith('visitor:a1b2c3d4', 'hello');
    });

    it('uses the participant display name for a message from a participant', () => {
        const listeners = joinConference();

        receiveGroupMessage(listeners, {
            displayName: 'a1b2c3d4',
            isFromVisitor: false,
            participantId: 'a1b2c3d4'
        });
        receiveGroupMessage(listeners, {
            displayName: 'Bob Local',
            isFromVisitor: false,
            participantId: 'e5f6a7b8'
        });

        expect(mockAddMessage.mock.calls[0][0]).toMatchObject({
            displayName: 'Alice Host',
            isFromVisitor: false,
            messageType: MESSAGE_TYPE_REMOTE,
            participantId: 'a1b2c3d4'
        });
        expect(mockAddMessage.mock.calls[1][0]).toMatchObject({
            messageType: MESSAGE_TYPE_LOCAL,
            participantId: 'e5f6a7b8'
        });
    });
});
