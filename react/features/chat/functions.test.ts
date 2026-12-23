import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { getLocalizedDateFormatter } from '../base/i18n/dateUtil';
import { MEET_FEATURES } from '../base/jwt/constants';
import { isJwtFeatureEnabled } from '../base/jwt/functions';
import {
    getParticipantById,
    isLocalParticipantModerator,
    isPrivateChatEnabled
} from '../base/participants/functions';
import { IParticipant } from '../base/participants/types';
import { arePollsDisabled } from '../conference/functions.any';
import { getCustomPanelWidth } from '../custom-panel/functions';
import { isFileSharingEnabled } from '../file-sharing/functions.any';
import { IFileMetadata } from '../file-sharing/types';
import { getParticipantsPaneWidth } from '../participants-pane/functions';
import { isCCTabEnabled } from '../subtitles/functions.any';
import { VIDEO_SPACE_MIN_SIZE } from '../video-layout/constants';

import {
    ChatTabs,
    MAX_PENDING_ENTRIES,
    MESSAGE_TYPE_ERROR,
    MESSAGE_TYPE_LOCAL,
    MESSAGE_TYPE_REMOTE,
    QUICK_REACTIONS,
    TIMESTAMP_FORMAT
} from './constants';
import {
    addPendingEntry,
    areSmileysDisabled,
    canEditMessage,
    canModerateMessage,
    canReactToMessage,
    canRetractMessage,
    escapeSearchRegExp,
    getActiveChatSearchMatch,
    getCanReplyToMessage,
    getChatMaxSize,
    getChatMessageById,
    getChatSearchMatchIndex,
    getChatSearchMatches,
    getChatSearchQuery,
    getDefaultFocusedTab,
    getDisplayNameSuffix,
    getFocusedTab,
    getFormattedTimestamp,
    getHighlightSegments,
    getMessageText,
    getPrivateNoticeMessage,
    getUnreadCount,
    getUnreadFilesCount,
    isChatDisabled,
    isChatTabVisible,
    isFileMessage,
    isFileSharingTabVisible,
    isGroupChatRestricted,
    isSendGroupChatDisabled,
    isSendPrivateChatDisabled,
    isVisitorChatParticipant,
    parseQuickReactions,
    replaceNonUnicodeEmojis
} from './functions';
import { IMessage } from './types';

// Keep the import graph away from browser-only i18n, lib-jitsi-meet globals, and unrelated features.
vi.mock('../base/i18n/i18next', () => ({
    default: {
        t: (key: string, params?: Record<string, unknown>) =>
            params ? `${key}:${JSON.stringify(params)}` : key
    }
}));
vi.mock('../base/i18n/dateUtil', () => ({
    getLocalizedDateFormatter: vi.fn()
}));
vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: vi.fn(() => false)
}));
vi.mock('../base/participants/functions', () => ({
    getParticipantById: vi.fn(),
    isLocalParticipantModerator: vi.fn(() => false),
    isPrivateChatEnabled: vi.fn(() => true)
}));
vi.mock('../conference/functions.any', () => ({
    arePollsDisabled: vi.fn(() => false)
}));
vi.mock('../custom-panel/functions', () => ({
    getCustomPanelWidth: vi.fn(() => 0)
}));
vi.mock('../dynamic-branding/functions.any', () => ({}));
vi.mock('../file-sharing/functions.any', () => ({
    isFileSharingEnabled: vi.fn(() => false)
}));
vi.mock('../participants-pane/functions', () => ({
    getParticipantsPaneWidth: vi.fn(() => 0)
}));
vi.mock('../subtitles/functions.any', () => ({
    isCCTabEnabled: vi.fn(() => false)
}));
vi.mock('../visitors/functions', () => ({}));

const createMessage = (overrides: Partial<IMessage> = {}): IMessage => ({
    displayName: 'Alice',
    isReaction: false,
    lobbyChat: false,
    message: 'Hello world',
    messageId: 'msg-1',
    messageType: MESSAGE_TYPE_REMOTE,
    participantId: 'p1',
    privateMessage: false,
    reactions: new Map(),
    recipient: 'Bob',
    timestamp: 1000,
    ...overrides
});

const defaultConfig: Partial<IReduxState['features/base/config']> = {};
const defaultResponsiveUi: Partial<IReduxState['features/base/responsive-ui']> = { clientWidth: 1200 };
const defaultChat: Partial<IReduxState['features/chat']> = {
    focusedTab: undefined,
    groupChatWithPermissions: false,
    isLobbyChatActive: false,
    isOpen: false,
    isResizing: false,
    messageModerationSupported: false,
    messages: [],
    pendingEdits: {},
    pendingModerations: {},
    privateChatWithPermissions: false,
    searchMatchIndex: 0,
    searchQuery: '',
    unreadFilesCount: 0,
    unreadMessagesCount: 0,
    width: { current: 315, userSet: null }
};
const defaultBranding: Partial<IReduxState['features/dynamic-branding']> = {};
const defaultLobby: Partial<IReduxState['features/lobby']> = { knocking: false };

const createState = (overrides: {
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/base/responsive-ui'?: Partial<IReduxState['features/base/responsive-ui']>;
    'features/chat'?: Partial<IReduxState['features/chat']>;
    'features/dynamic-branding'?: Partial<IReduxState['features/dynamic-branding']>;
    'features/lobby'?: Partial<IReduxState['features/lobby']>;
} = {}): IReduxState => ({
    'features/base/config': {
        ...defaultConfig,
        ...overrides['features/base/config']
    },
    'features/base/responsive-ui': {
        ...defaultResponsiveUi,
        ...overrides['features/base/responsive-ui']
    },
    'features/chat': {
        ...defaultChat,
        ...overrides['features/chat']
    },
    'features/dynamic-branding': {
        ...defaultBranding,
        ...overrides['features/dynamic-branding']
    },
    'features/lobby': {
        ...defaultLobby,
        ...overrides['features/lobby']
    }
}) as unknown as IReduxState;

describe('Chat Functions Unit Tests', () => {
    const formatMock = vi.fn(() => '12:34');

    beforeEach(() => {
        formatMock.mockReset().mockReturnValue('12:34');
        vi.mocked(getLocalizedDateFormatter).mockReset().mockReturnValue({
            format: formatMock
        } as unknown as ReturnType<typeof getLocalizedDateFormatter>);
        vi.mocked(arePollsDisabled).mockReset().mockReturnValue(false);
        vi.mocked(getCustomPanelWidth).mockReset().mockReturnValue(0);
        vi.mocked(getParticipantById).mockReset();
        vi.mocked(getParticipantsPaneWidth).mockReset().mockReturnValue(0);
        vi.mocked(isCCTabEnabled).mockReset().mockReturnValue(false);
        vi.mocked(isFileSharingEnabled).mockReset().mockReturnValue(false);
        vi.mocked(isJwtFeatureEnabled).mockReset().mockReturnValue(false);
        vi.mocked(isLocalParticipantModerator).mockReset().mockReturnValue(false);
        vi.mocked(isPrivateChatEnabled).mockReset().mockReturnValue(true);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('replaceNonUnicodeEmojis', () => {
        it('replaces slack aliases with unicode emojis', () => {
            expect(replaceNonUnicodeEmojis('Hello :smile:')).toBe('Hello 😄');
        });

        it('replaces ASCII emoticons with unicode emojis', () => {
            expect(replaceNonUnicodeEmojis('Good job :)')).toBe('Good job 😃');
        });

        it('preserves URLs intact', () => {
            expect(replaceNonUnicodeEmojis('Visit https://meet.jit.si')).toBe('Visit https://meet.jit.si');
        });
    });

    describe('getUnreadCount', () => {
        it('returns 0 when messages list is empty', () => {
            expect(getUnreadCount(createState())).toBe(0);
        });

        it('counts unread non-reaction messages after lastReadMessage on web', () => {
            const m1 = createMessage({ messageId: 'm1' });
            const m2 = createMessage({ isReaction: true, messageId: 'm2' });
            const m3 = createMessage({ messageId: 'm3' });
            const m4 = createMessage({ messageId: 'm4' });

            const state = createState({
                'features/chat': {
                    lastReadMessage: m1,
                    messages: [ m1, m2, m3, m4 ]
                }
            });

            expect(getUnreadCount(state)).toBe(2);
        });

        it('counts all non-reaction messages when lastReadMessage is undefined on web', () => {
            const m1 = createMessage({ messageId: 'm1' });
            const m2 = createMessage({ isReaction: true, messageId: 'm2' });
            const m3 = createMessage({ messageId: 'm3' });

            const state = createState({
                'features/chat': {
                    lastReadMessage: undefined,
                    messages: [ m1, m2, m3 ]
                }
            });

            expect(getUnreadCount(state)).toBe(2);
        });

        it('counts unread non-reaction messages before lastReadMessage on ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            const m1 = createMessage({ messageId: 'm1' });
            const m2 = createMessage({ isReaction: true, messageId: 'm2' });
            const m3 = createMessage({ messageId: 'm3' });

            // Reversed chronological order on native: newest at index 0.
            const state = createState({
                'features/chat': {
                    lastReadMessage: m1,
                    messages: [ m3, m2, m1 ]
                }
            });

            expect(getUnreadCount(state)).toBe(1);
        });

        it('counts all non-reaction messages when lastReadMessage is undefined on ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            const m1 = createMessage({ messageId: 'm1' });
            const m2 = createMessage({ isReaction: true, messageId: 'm2' });
            const m3 = createMessage({ messageId: 'm3' });

            const state = createState({
                'features/chat': {
                    lastReadMessage: undefined,
                    messages: [ m3, m2, m1 ]
                }
            });

            expect(getUnreadCount(state)).toBe(2);
        });

        it('skips local messages after lastReadMessage on web', () => {
            const read = createMessage({ messageId: 'read' });
            const local = createMessage({ messageId: 'local', messageType: MESSAGE_TYPE_LOCAL });
            const remote = createMessage({ messageId: 'remote' });

            const state = createState({
                'features/chat': {
                    lastReadMessage: read,
                    messages: [ read, local, remote ]
                }
            });

            expect(getUnreadCount(state)).toBe(1);
        });

        it('skips local messages when lastReadMessage is undefined on web', () => {
            const local = createMessage({ messageId: 'local', messageType: MESSAGE_TYPE_LOCAL });
            const remote = createMessage({ messageId: 'remote' });
            const reaction = createMessage({ isReaction: true, messageId: 'reaction' });

            const state = createState({
                'features/chat': {
                    lastReadMessage: undefined,
                    messages: [ local, reaction, remote ]
                }
            });

            expect(getUnreadCount(state)).toBe(1);
        });

        it('skips local messages before lastReadMessage on ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            const read = createMessage({ messageId: 'read' });
            const local = createMessage({ messageId: 'local', messageType: MESSAGE_TYPE_LOCAL });
            const remote = createMessage({ messageId: 'remote' });

            // Newest first: the local message and the unread remote come before the read marker.
            const state = createState({
                'features/chat': {
                    lastReadMessage: read,
                    messages: [ local, remote, read ]
                }
            });

            expect(getUnreadCount(state)).toBe(1);
        });

        it('skips local messages when lastReadMessage is undefined on ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            const local = createMessage({ messageId: 'local', messageType: MESSAGE_TYPE_LOCAL });
            const remote = createMessage({ messageId: 'remote' });

            const state = createState({
                'features/chat': {
                    lastReadMessage: undefined,
                    messages: [ local, remote ]
                }
            });

            expect(getUnreadCount(state)).toBe(1);
        });

        it('skips chat errors after lastReadMessage on web', () => {
            const first = createMessage({ messageId: 'm1' });
            const second = createMessage({ messageId: 'm2' });
            const error = createMessage({ messageId: 'error', messageType: MESSAGE_TYPE_ERROR });

            const state = createState({
                'features/chat': {
                    lastReadMessage: undefined,
                    messages: [ first, second, error ]
                }
            });

            expect(getUnreadCount(state)).toBe(2);
        });

        it('skips chat errors before lastReadMessage on ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            const read = createMessage({ messageId: 'read' });
            const error = createMessage({ messageId: 'error', messageType: MESSAGE_TYPE_ERROR });
            const remote = createMessage({ messageId: 'remote' });

            const state = createState({
                'features/chat': {
                    lastReadMessage: read,
                    messages: [ error, remote, read ]
                }
            });

            expect(getUnreadCount(state)).toBe(1);
        });
    });

    describe('isChatTabVisible', () => {
        it('is true on web only when the panel is open on the chat tab', () => {
            expect(isChatTabVisible({ focusedTab: ChatTabs.CHAT, isOpen: false })).toBe(false);
            expect(isChatTabVisible({ focusedTab: ChatTabs.POLLS, isOpen: true })).toBe(false);
            expect(isChatTabVisible({ focusedTab: ChatTabs.CHAT, isOpen: true })).toBe(true);
        });

        it('follows the focused tab on ReactNative even when the panel flag is closed', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            expect(isChatTabVisible({ focusedTab: ChatTabs.CHAT, isOpen: false })).toBe(true);
            expect(isChatTabVisible({ focusedTab: ChatTabs.FILE_SHARING, isOpen: true })).toBe(false);
        });
    });

    describe('isFileSharingTabVisible', () => {
        it('is true only when the panel is open on the Files tab', () => {
            expect(isFileSharingTabVisible({ focusedTab: ChatTabs.FILE_SHARING, isOpen: false })).toBe(false);
            expect(isFileSharingTabVisible({ focusedTab: ChatTabs.CHAT, isOpen: true })).toBe(false);
            expect(isFileSharingTabVisible({ focusedTab: ChatTabs.FILE_SHARING, isOpen: true })).toBe(true);
        });
    });

    describe('getUnreadFilesCount', () => {
        it('returns unreadFilesCount when set', () => {
            expect(getUnreadFilesCount(createState({ 'features/chat': { unreadFilesCount: 4 } }))).toBe(4);
        });

        it('defaults to 0', () => {
            expect(getUnreadFilesCount(createState())).toBe(0);
        });
    });

    describe('areSmileysDisabled', () => {
        it('returns false by default', () => {
            expect(areSmileysDisabled(createState())).toBe(false);
        });

        it('returns true when disableChatSmileys is enabled', () => {
            expect(areSmileysDisabled(createState({ 'features/base/config': { disableChatSmileys: true } }))).toBe(true);
        });
    });

    describe('isChatDisabled', () => {
        it('returns false by default', () => {
            expect(isChatDisabled(createState())).toBe(false);
        });

        it('returns true when disableChat is enabled', () => {
            expect(isChatDisabled(createState({ 'features/base/config': { disableChat: true } }))).toBe(true);
        });
    });

    describe('isGroupChatRestricted', () => {
        it('returns false by default', () => {
            expect(isGroupChatRestricted(createState())).toBe(false);
        });

        it('returns true when groupChatWithPermissions is set', () => {
            expect(isGroupChatRestricted(createState({ 'features/chat': { groupChatWithPermissions: true } }))).toBe(true);
        });
    });

    describe('getDefaultFocusedTab', () => {
        it('selects CHAT when chat is enabled', () => {
            expect(getDefaultFocusedTab(createState())).toBe(ChatTabs.CHAT);
        });

        it('falls back to POLLS when chat is disabled and polls are enabled', () => {
            const noChatState = createState({ 'features/base/config': { disableChat: true } });

            expect(getDefaultFocusedTab(noChatState)).toBe(ChatTabs.POLLS);
        });

        it('falls back to FILE_SHARING when chat and polls are disabled', () => {
            const noChatState = createState({ 'features/base/config': { disableChat: true } });

            vi.mocked(arePollsDisabled).mockReturnValue(true);
            vi.mocked(isFileSharingEnabled).mockReturnValue(true);

            expect(getDefaultFocusedTab(noChatState)).toBe(ChatTabs.FILE_SHARING);
        });

        it('falls back to CLOSED_CAPTIONS when only captions are enabled', () => {
            const noChatState = createState({ 'features/base/config': { disableChat: true } });

            vi.mocked(arePollsDisabled).mockReturnValue(true);
            vi.mocked(isFileSharingEnabled).mockReturnValue(false);
            vi.mocked(isCCTabEnabled).mockReturnValue(true);

            expect(getDefaultFocusedTab(noChatState)).toBe(ChatTabs.CLOSED_CAPTIONS);
        });

        it('returns undefined when all tabs are disabled', () => {
            const noChatState = createState({ 'features/base/config': { disableChat: true } });

            vi.mocked(arePollsDisabled).mockReturnValue(true);

            expect(getDefaultFocusedTab(noChatState)).toBeUndefined();
        });
    });

    describe('getFocusedTab', () => {
        it('returns explicit focusedTab when set', () => {
            expect(getFocusedTab(createState({ 'features/chat': { focusedTab: ChatTabs.POLLS } }))).toBe(ChatTabs.POLLS);
        });

        it('falls back to getDefaultFocusedTab otherwise', () => {
            expect(getFocusedTab(createState())).toBe(ChatTabs.CHAT);
        });
    });

    describe('getFormattedTimestamp', () => {
        it('passes new Date(timestamp) and TIMESTAMP_FORMAT to getLocalizedDateFormatter', () => {
            const timestamp = 1700000000000;

            expect(getFormattedTimestamp(createMessage({ timestamp }))).toBe('12:34');
            expect(getLocalizedDateFormatter).toHaveBeenCalledWith(new Date(timestamp));
            expect(formatMock).toHaveBeenCalledWith(TIMESTAMP_FORMAT);
        });
    });

    describe('getMessageText', () => {
        it('returns the message text for non-error messages', () => {
            expect(getMessageText(createMessage({ message: 'Hi', messageType: MESSAGE_TYPE_REMOTE }))).toBe('Hi');
        });

        it('formats error messages via i18n chat.error key', () => {
            expect(getMessageText(createMessage({ message: 'Failed', messageType: MESSAGE_TYPE_ERROR }))).toBe(
                'chat.error:{"error":"Failed"}'
            );
        });
    });

    describe('getPrivateNoticeMessage', () => {
        it('shows recipient name for local private messages', () => {
            expect(getPrivateNoticeMessage(createMessage({
                messageType: MESSAGE_TYPE_LOCAL,
                recipient: 'Bob',
                sentToVisitor: false
            }))).toBe('chat.privateNotice:{"recipient":"Bob"}');
        });

        it('appends visitor indicator when local message was sent to a visitor', () => {
            expect(getPrivateNoticeMessage(createMessage({
                messageType: MESSAGE_TYPE_LOCAL,
                recipient: 'Guest',
                sentToVisitor: true
            }))).toBe('chat.privateNotice:{"recipient":"Guest visitors.chatIndicator"}');
        });

        it('uses chat.you as recipient for incoming remote private messages', () => {
            expect(getPrivateNoticeMessage(createMessage({ messageType: MESSAGE_TYPE_REMOTE }))).toBe(
                'chat.privateNotice:{"recipient":"chat.you"}'
            );
        });
    });

    describe('getDisplayNameSuffix', () => {
        it('returns visitors indicator suffix for visitor messages', () => {
            expect(getDisplayNameSuffix(createMessage({ isFromVisitor: true }))).toBe(' visitors.chatIndicator');
        });

        it('returns guests indicator suffix for guest messages', () => {
            expect(getDisplayNameSuffix(createMessage({ isFromGuest: true }))).toBe(' chat.guestsChatIndicator');
        });

        it('returns empty string for regular participant messages', () => {
            expect(getDisplayNameSuffix(createMessage())).toBe('');
        });
    });

    describe('escapeSearchRegExp', () => {
        it('escapes regex metacharacters', () => {
            expect(escapeSearchRegExp('a+b(c)?')).toBe('a\\+b\\(c\\)\\?');
        });
    });

    describe('getHighlightSegments', () => {
        it('returns a single unhighlighted segment when query is empty', () => {
            expect(getHighlightSegments('Hello World', '')).toEqual([
                { match: false, text: 'Hello World' }
            ]);
        });

        it('splits text into case-insensitive match and non-match segments', () => {
            expect(getHighlightSegments('Say hi to HI there', 'hi')).toEqual([
                { match: false, text: 'Say ' },
                { match: true, text: 'hi' },
                { match: false, text: ' to ' },
                { match: true, text: 'HI' },
                { match: false, text: ' there' }
            ]);
        });

        it('ignores leading and trailing whitespace in the query', () => {
            expect(getHighlightSegments('Say hello', 'hello ')).toEqual([
                { match: false, text: 'Say ' },
                { match: true, text: 'hello' }
            ]);
        });

        it('returns a single unhighlighted segment when query is whitespace only', () => {
            expect(getHighlightSegments('Say hello', ' ')).toEqual([
                { match: false, text: 'Say hello' }
            ]);
        });
    });

    describe('isSendGroupChatDisabled', () => {
        it('returns false without checking JWT when neither room nor branding restricts group chat', () => {
            expect(isSendGroupChatDisabled(createState())).toBe(false);
            expect(isJwtFeatureEnabled).not.toHaveBeenCalled();
        });

        it('returns true when room metadata restricts group chat and JWT feature is disabled', () => {
            const state = createState({ 'features/chat': { groupChatWithPermissions: true } });

            expect(isSendGroupChatDisabled(state)).toBe(true);
            expect(isJwtFeatureEnabled).toHaveBeenCalledWith(state, MEET_FEATURES.SEND_GROUPCHAT, false);
        });

        it('returns true when dynamic branding requires permission and JWT feature is disabled', () => {
            const state = createState({ 'features/dynamic-branding': { groupChatRequiresPermission: true } });

            expect(isSendGroupChatDisabled(state)).toBe(true);
            expect(isJwtFeatureEnabled).toHaveBeenCalledWith(state, MEET_FEATURES.SEND_GROUPCHAT, false);
        });

        it('returns false when dynamic branding requires permission and JWT feature is enabled', () => {
            vi.mocked(isJwtFeatureEnabled).mockReturnValue(true);
            const state = createState({ 'features/dynamic-branding': { groupChatRequiresPermission: true } });

            expect(isSendGroupChatDisabled(state)).toBe(false);
            expect(isJwtFeatureEnabled).toHaveBeenCalledWith(state, MEET_FEATURES.SEND_GROUPCHAT, false);
        });
    });

    describe('isSendPrivateChatDisabled', () => {
        it('returns false without checking JWT when private chat is not restricted', () => {
            expect(isSendPrivateChatDisabled(createState())).toBe(false);
            expect(isJwtFeatureEnabled).not.toHaveBeenCalled();
        });

        it('returns true when privateChatWithPermissions is true and JWT feature is disabled', () => {
            const state = createState({ 'features/chat': { privateChatWithPermissions: true } });

            expect(isSendPrivateChatDisabled(state)).toBe(true);
            expect(isJwtFeatureEnabled).toHaveBeenCalledWith(state, MEET_FEATURES.SEND_PRIVATE_MESSAGE, false);
        });

        it('returns false when privateChatWithPermissions is true and JWT feature is enabled', () => {
            vi.mocked(isJwtFeatureEnabled).mockReturnValue(true);
            const state = createState({ 'features/chat': { privateChatWithPermissions: true } });

            expect(isSendPrivateChatDisabled(state)).toBe(false);
        });
    });

    describe('getCanReplyToMessage', () => {
        const participant = { id: 'p1', name: 'Alice' } as IParticipant;

        it('returns false for local messages', () => {
            const state = createState();

            vi.mocked(getParticipantById).mockReturnValue(participant);

            expect(getCanReplyToMessage(state, createMessage({
                messageType: MESSAGE_TYPE_LOCAL,
                privateMessage: true
            }))).toBe(false);
        });

        it('returns false for regular group messages', () => {
            const state = createState();

            vi.mocked(getParticipantById).mockReturnValue(participant);

            expect(getCanReplyToMessage(state, createMessage({
                lobbyChat: false,
                privateMessage: false
            }))).toBe(false);
        });

        it('returns false for lobby chat messages while local participant is knocking', () => {
            vi.mocked(getParticipantById).mockReturnValue(participant);

            expect(getCanReplyToMessage(
                createState({ 'features/lobby': { knocking: true } }),
                createMessage({ lobbyChat: true })
            )).toBe(false);
        });

        it('returns true for lobby chat messages when not knocking and private chat is enabled', () => {
            const state = createState({ 'features/lobby': { knocking: false } });

            vi.mocked(getParticipantById).mockReturnValue(participant);

            expect(getCanReplyToMessage(state, createMessage({ lobbyChat: true }))).toBe(true);
            expect(isPrivateChatEnabled).toHaveBeenCalledWith(participant, state);
        });

        it('returns true for private messages from an existing participant when enabled', () => {
            const state = createState();

            vi.mocked(getParticipantById).mockReturnValue(participant);

            expect(getCanReplyToMessage(state, createMessage({ privateMessage: true }))).toBe(true);
            expect(isPrivateChatEnabled).toHaveBeenCalledWith(participant, state);
        });

        it('returns false for private messages when sender is no longer in participants', () => {
            expect(getCanReplyToMessage(createState(), createMessage({ privateMessage: true }))).toBe(false);
        });

        it('checks private chat availability using visitor info for visitor messages', () => {
            const state = createState();

            expect(getCanReplyToMessage(state, createMessage({
                displayName: 'Visitor',
                isFromVisitor: true,
                participantId: 'v1',
                privateMessage: true
            }))).toBe(true);
            expect(isPrivateChatEnabled).toHaveBeenLastCalledWith(
                { id: 'v1', isVisitor: true, name: 'Visitor' },
                state
            );
        });
    });

    describe('getChatMessageById', () => {
        it('returns the matching message or undefined if absent', () => {
            const localMsg = createMessage({ messageId: 'local-1', messageType: MESSAGE_TYPE_LOCAL });
            const state = createState({ 'features/chat': { messages: [ localMsg ] } });

            expect(getChatMessageById(state, 'local-1')).toBe(localMsg);
            expect(getChatMessageById(state, 'missing')).toBeUndefined();
        });
    });

    describe('canRetractMessage', () => {
        const localMsg = createMessage({ messageId: 'local-1', messageType: MESSAGE_TYPE_LOCAL });
        const supportedState = createState({ 'features/chat': { messageModerationSupported: true } });

        it('returns true for an active local message when moderation is supported', () => {
            expect(canRetractMessage(supportedState, localMsg)).toBe(true);
        });

        it('returns false when messageModerationSupported is false', () => {
            expect(canRetractMessage(createState({ 'features/chat': { messageModerationSupported: false } }), localMsg))
                .toBe(false);
        });

        it('returns false for remote or already deleted/moderated messages', () => {
            expect(canRetractMessage(supportedState, createMessage({ messageType: MESSAGE_TYPE_REMOTE }))).toBe(false);
            expect(canRetractMessage(supportedState, { ...localMsg, isDeleted: true })).toBe(false);
            expect(canRetractMessage(supportedState, { ...localMsg, isModerated: true })).toBe(false);
        });
    });

    describe('canEditMessage', () => {
        const localMsg = createMessage({ messageId: 'local-1', messageType: MESSAGE_TYPE_LOCAL });
        const privateLocalMsg = createMessage({
            messageId: 'priv-1',
            messageType: MESSAGE_TYPE_LOCAL,
            privateMessage: true
        });
        const supportedState = createState({ 'features/chat': { messageModerationSupported: true } });

        it('returns true for a local text message when moderation and sending are allowed', () => {
            expect(canEditMessage(supportedState, localMsg)).toBe(true);
        });

        it('returns false when messageModerationSupported is false', () => {
            expect(canEditMessage(createState({ 'features/chat': { messageModerationSupported: false } }), localMsg))
                .toBe(false);
        });

        it('returns false for group messages when group chat is not allowed', () => {
            const restrictedGroupState = createState({
                'features/chat': {
                    groupChatWithPermissions: true,
                    messageModerationSupported: true
                }
            });

            expect(canEditMessage(restrictedGroupState, localMsg)).toBe(false);
            expect(canEditMessage(restrictedGroupState, privateLocalMsg)).toBe(true);
        });

        it('returns false for private messages when private chat is not allowed', () => {
            const restrictedPrivateState = createState({
                'features/chat': {
                    messageModerationSupported: true,
                    privateChatWithPermissions: true
                }
            });

            expect(canEditMessage(restrictedPrivateState, privateLocalMsg)).toBe(false);
            expect(canEditMessage(restrictedPrivateState, localMsg)).toBe(true);
        });

        it('returns false for file messages, lobby messages, reactions, and visitor, deleted, or moderated messages', () => {
            const fileMsg = createMessage({
                fileMetadata: { fileId: 'f1' } as IFileMetadata,
                messageId: 'file-1',
                messageType: MESSAGE_TYPE_LOCAL
            });

            expect(canEditMessage(supportedState, fileMsg)).toBe(false);
            expect(canEditMessage(supportedState, { ...localMsg, lobbyChat: true })).toBe(false);
            expect(canEditMessage(supportedState, { ...localMsg, isReaction: true })).toBe(false);
            expect(canEditMessage(supportedState, { ...localMsg, isFromVisitor: true })).toBe(false);
            expect(canEditMessage(supportedState, { ...localMsg, isDeleted: true })).toBe(false);
            expect(canEditMessage(supportedState, { ...localMsg, isModerated: true })).toBe(false);
        });
    });

    describe('canReactToMessage', () => {
        const remoteMsg = createMessage({ hasLocalId: false, messageId: 'remote-1', messageType: MESSAGE_TYPE_REMOTE });
        const localMsg = createMessage({ messageId: 'local-1', messageType: MESSAGE_TYPE_LOCAL });

        it('returns true for a remote group message when group chat is allowed', () => {
            expect(canReactToMessage(createState(), remoteMsg)).toBe(true);
        });

        it('returns false when group chat is not allowed', () => {
            const restrictedState = createState({ 'features/chat': { groupChatWithPermissions: true } });

            expect(canReactToMessage(restrictedState, remoteMsg)).toBe(false);
        });

        it('returns false for local, private, lobby, reaction, deleted, or moderated messages', () => {
            expect(canReactToMessage(createState(), localMsg)).toBe(false);
            expect(canReactToMessage(createState(), { ...remoteMsg, privateMessage: true })).toBe(false);
            expect(canReactToMessage(createState(), { ...remoteMsg, lobbyChat: true })).toBe(false);
            expect(canReactToMessage(createState(), { ...remoteMsg, isReaction: true })).toBe(false);
            expect(canReactToMessage(createState(), { ...remoteMsg, isDeleted: true })).toBe(false);
            expect(canReactToMessage(createState(), { ...remoteMsg, isModerated: true })).toBe(false);
        });
    });

    describe('canModerateMessage', () => {
        const remoteMsg = createMessage({ hasLocalId: false, messageId: 'remote-1', messageType: MESSAGE_TYPE_REMOTE });
        const localOnlyRemote = createMessage({ hasLocalId: true, messageId: 'sys-1', messageType: MESSAGE_TYPE_REMOTE });
        const supportedState = createState({ 'features/chat': { messageModerationSupported: true } });

        it('returns true for a non-local server message when moderator and moderation supported', () => {
            vi.mocked(isLocalParticipantModerator).mockReturnValue(true);

            expect(canModerateMessage(supportedState, remoteMsg)).toBe(true);
        });

        it('returns false when messageModerationSupported is false', () => {
            vi.mocked(isLocalParticipantModerator).mockReturnValue(true);

            expect(canModerateMessage(
                createState({ 'features/chat': { messageModerationSupported: false } }),
                remoteMsg
            )).toBe(false);
        });

        it('returns false when local participant is not a moderator', () => {
            vi.mocked(isLocalParticipantModerator).mockReturnValue(false);

            expect(canModerateMessage(supportedState, remoteMsg)).toBe(false);
        });

        it('returns false for local-only, deleted, or moderated messages', () => {
            vi.mocked(isLocalParticipantModerator).mockReturnValue(true);

            expect(canModerateMessage(supportedState, localOnlyRemote)).toBe(false);
            expect(canModerateMessage(supportedState, { ...remoteMsg, isDeleted: true })).toBe(false);
            expect(canModerateMessage(supportedState, { ...remoteMsg, isModerated: true })).toBe(false);
        });
    });

    describe('isFileMessage', () => {
        it('returns true only when fileMetadata is present', () => {
            expect(isFileMessage(createMessage({ fileMetadata: { fileId: 'f1' } as IFileMetadata }))).toBe(true);
            expect(isFileMessage(createMessage())).toBe(false);
        });
    });

    describe('isVisitorChatParticipant', () => {
        it('returns true only for participants with isVisitor: true', () => {
            expect(isVisitorChatParticipant({ id: 'v1', isVisitor: true, name: 'V' })).toBe(true);
            expect(isVisitorChatParticipant({ id: 'p1', name: 'P' })).toBe(false);
            expect(isVisitorChatParticipant(undefined)).toBe(false);
        });
    });

    describe('getChatMaxSize', () => {
        it('subtracts participants pane, custom panel, and minimum video space', () => {
            vi.mocked(getParticipantsPaneWidth).mockReturnValue(250);
            vi.mocked(getCustomPanelWidth).mockReturnValue(150);

            expect(getChatMaxSize(createState({ 'features/base/responsive-ui': { clientWidth: 1200 } })))
                .toBe(1200 - 250 - 150 - VIDEO_SPACE_MIN_SIZE);
        });

        it('clamps negative results to 0', () => {
            vi.mocked(getParticipantsPaneWidth).mockReturnValue(250);
            vi.mocked(getCustomPanelWidth).mockReturnValue(150);

            expect(getChatMaxSize(createState({ 'features/base/responsive-ui': { clientWidth: 200 } })))
                .toBe(0);
        });
    });

    describe('addPendingEntry', () => {
        it('inserts entries immutably and evicts the oldest entry when exceeding MAX_PENDING_ENTRIES', () => {
            let map: Record<string, { value: number; }> = {};

            for (let i = 0; i < MAX_PENDING_ENTRIES; i++) {
                map = addPendingEntry(map, `k${i}`, { value: i });
            }

            expect(Object.keys(map)).toHaveLength(MAX_PENDING_ENTRIES);

            const nextMap = addPendingEntry(map, 'overflow', { value: 999 });

            expect(nextMap).not.toBe(map);
            expect(Object.keys(nextMap)).toHaveLength(MAX_PENDING_ENTRIES);
            expect(nextMap.k0).toBeUndefined();
            expect(nextMap.overflow).toEqual({ value: 999 });
            expect(map.k0).toEqual({ value: 0 });
            expect(map.overflow).toBeUndefined();
        });
    });

    describe('getChatSearchQuery', () => {
        it('returns searchQuery or empty string', () => {
            expect(getChatSearchQuery(createState({ 'features/chat': { searchQuery: 'hello' } }))).toBe('hello');
            expect(getChatSearchQuery(createState())).toBe('');
        });
    });

    describe('getChatSearchMatches', () => {
        it('returns a stable empty array when search query is empty or whitespace', () => {
            const s1 = createState({ 'features/chat': { searchQuery: '' } });
            const s2 = createState({ 'features/chat': { searchQuery: '   ' } });

            const r1 = getChatSearchMatches(s1);
            const r2 = getChatSearchMatches(s2);

            expect(r1).toEqual([]);
            expect(r1).toBe(r2);
        });

        it('filters non-searchable messages and memoizes results across identical inputs', () => {
            const match1 = createMessage({ message: 'Meeting notes', messageId: 'm1' });
            const reactionMsg = createMessage({ isReaction: true, message: 'Meeting', messageId: 'm2' });
            const deletedMsg = createMessage({ isDeleted: true, message: 'Meeting', messageId: 'm3' });
            const moderatedMsg = createMessage({ isModerated: true, message: 'Meeting', messageId: 'm4' });
            const fileMsg = createMessage({
                fileMetadata: { fileId: 'f1' } as IFileMetadata,
                message: 'Meeting',
                messageId: 'm5'
            });
            const match2 = createMessage({
                message: 'meeting link',
                messageId: 'm6',
                messageType: MESSAGE_TYPE_ERROR
            });

            const state = createState({
                'features/chat': {
                    messages: [ match1, reactionMsg, deletedMsg, moderatedMsg, fileMsg, match2 ],
                    searchQuery: '  MEETING '
                }
            });

            const matches = getChatSearchMatches(state);

            expect(matches).toEqual([ match1, match2 ]);
            expect(getChatSearchMatches(state)).toBe(matches);
        });
    });

    describe('getChatSearchMatchIndex', () => {
        it('clamps searchMatchIndex to the last valid match index', () => {
            const match1 = createMessage({ message: 'Meeting notes', messageId: 'm1' });
            const match2 = createMessage({ message: 'meeting link', messageId: 'm2' });
            const state = createState({
                'features/chat': {
                    messages: [ match1, match2 ],
                    searchMatchIndex: 5,
                    searchQuery: 'meeting'
                }
            });

            expect(getChatSearchMatchIndex(state)).toBe(1);
        });

        it('returns 0 when there are no search matches', () => {
            const state = createState({
                'features/chat': {
                    messages: [ createMessage({ message: 'Meeting notes', messageId: 'm1' }) ],
                    searchMatchIndex: 2,
                    searchQuery: 'absent'
                }
            });

            expect(getChatSearchMatchIndex(state)).toBe(0);
        });
    });

    describe('getActiveChatSearchMatch', () => {
        it('returns the match at the clamped index or undefined when empty', () => {
            const match1 = createMessage({ message: 'Meeting notes', messageId: 'm1' });
            const match2 = createMessage({ message: 'meeting link', messageId: 'm2' });

            const matchedState = createState({
                'features/chat': {
                    messages: [ match1, match2 ],
                    searchMatchIndex: 5,
                    searchQuery: 'meeting'
                }
            });

            expect(getActiveChatSearchMatch(matchedState)).toBe(match2);

            const emptyState = createState({
                'features/chat': {
                    messages: [ match1 ],
                    searchMatchIndex: 2,
                    searchQuery: 'absent'
                }
            });

            expect(getActiveChatSearchMatch(emptyState)).toBeUndefined();
        });
    });
});

describe('parseQuickReactions', () => {
    it('offers the default emoji without a config or a valid entry', () => {
        expect(parseQuickReactions(undefined)).toBe(QUICK_REACTIONS);
        expect(parseQuickReactions([ '', 42, ' ' ])).toBe(QUICK_REACTIONS);
    });

    it('keeps the order, drops duplicates and caps at the default length', () => {
        expect(parseQuickReactions([ '🎉', ' 🎉', '👍', '🚀', '🥳', '🙏', '💯', '🍕' ])).toEqual([
            { emoji: '🎉' },
            { emoji: '👍', labelKey: 'toolbar.accessibilityLabel.like' },
            { emoji: '🚀' },
            { emoji: '🥳' },
            { emoji: '🙏' }
        ]);
    });
});
