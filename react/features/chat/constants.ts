/**
 * Maximum number of characters allowed.
 */
export const CHAR_LIMIT = 500;

/**
 * The quick reactions offered on a chat message, on web and native.
 */
export const QUICK_REACTIONS = [
    { name: 'thumbsUp', emoji: '👍', labelKey: 'toolbar.accessibilityLabel.like' },
    { name: 'redHeart', emoji: '❤️', labelKey: 'chat.reactions.redHeart' },
    { name: 'faceWithTearsOfJoy', emoji: '😂', labelKey: 'chat.reactions.faceWithTearsOfJoy' },
    { name: 'faceWithOpenMouth', emoji: '😮', labelKey: 'toolbar.accessibilityLabel.surprised' },
    { name: 'fire', emoji: '🔥', labelKey: 'chat.reactions.fire' }
] as const;

/**
 * The initial size of the chat.
 */
export const CHAT_SIZE = 315;

/**
 * The feature the server advertises when it enforces the group and private chat restrictions (mod_filter_messages).
 */
export const CHAT_PERMISSIONS_FEATURE = 'http://jitsi.org/protocol/filter_messages#chat_permissions';

/**
 * The audio ID of the audio element for which the {@link playAudio} action is
 * triggered when new chat message is received.
 *
 * @type {string}
 */
export const INCOMING_MSG_SOUND_ID = 'INCOMING_MSG_SOUND';

/**
 * The {@code messageType} of error (system) messages.
 */
export const MESSAGE_TYPE_ERROR = 'error' as const;

/**
 * The {@code messageType} of local messages.
 */
export const MESSAGE_TYPE_LOCAL = 'local' as const;

/**
 * The {@code messageType} of remote messages.
 */
export const MESSAGE_TYPE_REMOTE = 'remote' as const;

export const SMALL_WIDTH_THRESHOLD = 580;

/**
 * Drag handle dimensions for resizable chat.
 */
export const CHAT_DRAG_HANDLE_WIDTH = 9;
export const CHAT_DRAG_HANDLE_HEIGHT = 100;

/**
 * Touch target size for chat drag handle on touch devices.
 * Provides adequate hit area (44px) for comfortable tapping.
 */
export const CHAT_TOUCH_HANDLE_SIZE = 44;

/**
 * Offset from edge for positioning the chat drag handle.
 */
export const CHAT_DRAG_HANDLE_OFFSET = 4;


/**
 * Lobby message type.
 */
export const LOBBY_CHAT_MESSAGE = 'LOBBY_CHAT_MESSAGE';

export const CHAT_HEADER_ID = 'chat-header';

export enum ChatTabs {
    CHAT = 'chat-tab',
    CLOSED_CAPTIONS = 'cc-tab',
    FILE_SHARING = 'file_sharing-tab',
    POLLS = 'polls-tab'
}

/**
 * Formatter string to display the message timestamp.
 */
export const TIMESTAMP_FORMAT = 'H:mm';

/**
 * The namespace for system messages.
 */
export const MESSAGE_TYPE_SYSTEM = 'system_chat_message';

export const OPTION_GROUPCHAT = 'groupchat';

export const MODERATE_CHAT_MESSAGE = 'MODERATE_CHAT_MESSAGE';


/**
 * Maximum number of pending edits, or pending moderations, kept for messages that have not arrived yet.
 */
export const MAX_PENDING_ENTRIES = 200;

/**
 * Maximum number of chat messages kept in the Redux store.
 */
export const MAX_CHAT_MESSAGES = 500;

/**
 * The prefix of the id of a group chat message from a visitor. Such a message has no participant id, so its id
 * is built from the display name of the visitor. The prefix keeps the id apart from participant ids only where
 * mod_muc_resource_validate rejects ':' in a MUC resource, so the chat does not rely on it: for a message with
 * isFromVisitor set, it does not look up a participant or an avatar by the id, and grouping checks the flag too.
 */
export const VISITOR_ID_PREFIX = 'visitor:';
