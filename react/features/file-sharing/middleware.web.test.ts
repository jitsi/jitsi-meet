// @vitest-environment jsdom
import { EventEmitter } from 'events';
import { AnyAction, applyMiddleware, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { ADD_MESSAGE } from '../chat/actionTypes';
import { ChatTabs, MESSAGE_TYPE_LOCAL, MESSAGE_TYPE_REMOTE } from '../chat/constants';
import { getUnreadCount } from '../chat/functions';
import { IMessage } from '../chat/types';

import { ADD_FILE } from './actionTypes';
import { IFileMetadata } from './types';

vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({ default: {} }));
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({}));
vi.mock('../chat/actions', async () => {
    const actual = await vi.importActual<typeof import('../chat/actions.any')>('../chat/actions.any');

    return {
        ...actual,
        openChat: vi.fn()
    };
});
vi.mock('../base/i18n/dateUtil', () => ({}));
vi.mock('../base/i18n/i18next', () => ({
    default: { t: (key: string) => key }
}));
vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: vi.fn(() => false)
}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceEvents: {
        FILE_SHARING_FILES_RECEIVED: 'files-received',
        FILE_SHARING_FILE_ADDED: 'file-added',
        FILE_SHARING_FILE_REMOVED: 'file-removed'
    }
}));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: () => undefined
}));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: (state: { getState?: () => IReduxState; } | IReduxState) => {
        const resolved = typeof (state as { getState?: () => IReduxState; }).getState === 'function'
            ? (state as { getState: () => IReduxState; }).getState()
            : state as IReduxState;

        return resolved['features/base/participants']?.local;
    },
    getParticipantById: () => undefined,
    getParticipantDisplayName: () => 'Fellow Jitster',
    isLocalParticipantModerator: () => false,
    isPrivateChatEnabled: () => true
}));
vi.mock('../conference/functions.any', () => ({
    arePollsDisabled: () => false
}));
vi.mock('../custom-panel/functions', () => ({
    getCustomPanelWidth: () => 0
}));
vi.mock('../participants-pane/functions', () => ({
    getParticipantsPaneWidth: () => 0
}));
vi.mock('../subtitles/functions.any', () => ({
    isCCTabEnabled: () => false
}));
vi.mock('./functions.any', () => ({
    getFileExtension: () => '',
    isFileSharingEnabled: () => true
}));
vi.mock('./logger', () => ({
    default: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }
}));
vi.mock('./utils', () => ({
    downloadFile: vi.fn()
}));
vi.mock('../notifications/actions', () => ({
    showErrorNotification: vi.fn(),
    showNotification: vi.fn(),
    showSuccessNotification: vi.fn()
}));
vi.mock('../notifications/constants', () => ({
    NOTIFICATION_TIMEOUT_TYPE: { MEDIUM: 'medium', SHORT: 'short' },
    NOTIFICATION_TYPE: { WARNING: 'warning' }
}));
vi.mock('../chat/components', () => ({
    ChatPrivacyDialog: 'ChatPrivacyDialog'
}));
vi.mock('../chat/subscriber', () => ({}));
vi.mock('../chat/logger', () => ({
    default: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }
}));
vi.mock('../chat/sounds', () => ({
    INCOMING_MSG_SOUND_FILE: 'incomingMessage.mp3'
}));
vi.mock('../gifs/actions', () => ({ addGif: vi.fn() }));
vi.mock('../gifs/function.any', () => ({
    extractGifURL: vi.fn(),
    getGifDisplayMode: vi.fn(),
    isGifEnabled: () => false,
    isGifMessage: () => false
}));
vi.mock('../base/sounds/actions', () => ({
    playSound: vi.fn(),
    registerSound: vi.fn(),
    unregisterSound: vi.fn()
}));
vi.mock('../base/dialog/actions', () => ({ openDialog: vi.fn() }));
vi.mock('../polls/actions', () => ({ resetUnreadPollsCount: vi.fn() }));
vi.mock('../reactions/actions.any', () => ({ pushReactions: vi.fn() }));
vi.mock('../reactions/constants', () => ({
    ENDPOINT_REACTION_NAME: 'endpoint_reaction',
    REACTIONS: {}
}));
vi.mock('../reactions/functions.any', () => ({
    getReactionMessageFromBuffer: () => '',
    isReactionsEnabled: () => false
}));
vi.mock('../toolbox/actions', () => ({ showToolbox: vi.fn() }));
vi.mock('../visitors/functions', () => ({
    getDisplayName: (_state: IReduxState, fallback?: string) => fallback ?? 'Visitor'
}));

import '../chat/middleware';
import '../chat/reducer';

import './middleware.web';
import './reducer';

const createMessage = (overrides: Partial<IMessage> = {}): IMessage => ({
    displayName: 'Alice',
    isReaction: false,
    lobbyChat: false,
    message: 'Hello',
    messageId: 'remote-1',
    messageType: MESSAGE_TYPE_REMOTE,
    participantId: 'remote-1',
    privateMessage: false,
    reactions: new Map(),
    recipient: '',
    timestamp: 1,
    ...overrides
});

const createFile = (overrides: Partial<IFileMetadata> = {}): IFileMetadata => ({
    authorParticipantId: 'remote-1',
    authorParticipantJid: 'remote@example.com',
    authorParticipantName: 'Alice',
    conferenceFullName: 'conference@example.com',
    fileId: 'file-1',
    fileName: 'notes.txt',
    fileSize: 12,
    fileType: 'text/plain',
    timestamp: 2,
    ...overrides
});

/**
 * Store with the real chat and file-sharing reducers so hasRead, the badge, and chatUpdated agree.
 *
 * @param {Object} chatOverrides - Chat state for the scenario.
 * @param {string} localParticipantId - Local participant id used to detect a local file.
 * @returns {Object} The store and the chatUpdated listener.
 */
function createStoreForFiles(chatOverrides: Partial<IReduxState['features/chat']>, localParticipantId = 'local-1') {
    const chatReducer = ReducerRegistry._elements['features/chat'];
    const fileReducer = ReducerRegistry._elements['features/file-sharing'];
    const baseChat = chatReducer(undefined, { type: '@@INIT' });
    const notifyChatUpdated = vi.fn();

    vi.stubGlobal('APP', {
        API: {
            notifyChatUpdated,
            notifyFileDeleted: vi.fn(),
            notifyFileUploaded: vi.fn()
        }
    });

    const initialState = {
        'features/base/config': {},
        'features/base/participants': {
            local: { id: localParticipantId, local: true, name: 'Local' }
        },
        'features/base/settings': {
            soundsIncomingMessage: false,
            userSelectedNotifications: {}
        },
        'features/chat': {
            ...baseChat,
            ...chatOverrides
        },
        'features/file-sharing': fileReducer(undefined, { type: '@@INIT' })
    } as IReduxState;

    const seen: AnyAction[] = [];
    const reducer = (state = initialState, action: AnyAction) => ({
        ...state,
        'features/base/conference': action.type === 'TEST_SET_CONFERENCE'
            ? { conference: action.conference } as IReduxState['features/base/conference']
            : state['features/base/conference'],
        'features/chat': chatReducer(state['features/chat'], action),
        'features/file-sharing': fileReducer(state['features/file-sharing'], action)
    });
    const recordActions = () => (next: (action: AnyAction) => unknown) => (action: AnyAction) => {
        seen.push(action);

        return next(action);
    };

    return {
        notifyChatUpdated,
        seen,
        store: createStore(
            reducer,
            initialState,
            applyMiddleware(...MiddlewareRegistry._elements, recordActions)
        )
    };
}

describe('file-sharing middleware chat messages', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.unstubAllGlobals();
    });

    it('handles file events on a replacement conference and ignores the previous one', () => {
        const { store } = createStoreForFiles({ focusedTab: ChatTabs.FILE_SHARING, isOpen: true });
        const first = new EventEmitter();
        const second = new EventEmitter();
        const file = createFile();
        const files = () => store.getState()['features/file-sharing'].files;

        StateListenerRegistry.subscribe(store);
        store.dispatch({ conference: first, type: 'TEST_SET_CONFERENCE' });
        store.dispatch({ conference: second, type: 'TEST_SET_CONFERENCE' });

        second.emit('files-received', { [file.fileId]: file });
        expect(files().get(file.fileId)).toEqual(file);

        first.emit('file-removed', file.fileId);
        first.emit('files-received', {});
        first.emit('file-added', createFile({ fileId: 'stale' }));
        expect(Array.from(files().keys())).toEqual([ file.fileId ]);
        expect(APP.API.notifyFileDeleted).not.toHaveBeenCalled();

        second.emit('file-removed', file.fileId);
        expect(files().size).toBe(0);
        second.emit('file-added', file);
        expect(files().get(file.fileId)).toEqual(file);
    });

    it('ignores file events after leaving and handles them once when the same conference returns', () => {
        const { store } = createStoreForFiles({});
        const conference = new EventEmitter();
        const file = createFile();

        StateListenerRegistry.subscribe(store);
        store.dispatch({ conference, type: 'TEST_SET_CONFERENCE' });
        store.dispatch({ conference: undefined, type: 'TEST_SET_CONFERENCE' });

        conference.emit('files-received', { [file.fileId]: file });
        expect(APP.API.notifyFileUploaded).not.toHaveBeenCalled();

        store.dispatch({ conference, type: 'TEST_SET_CONFERENCE' });
        conference.emit('files-received', { [file.fileId]: file });
        expect(APP.API.notifyFileUploaded).toHaveBeenCalledTimes(1);
    });

    it('marks a remote file read when the chat tab is visible', () => {
        const { notifyChatUpdated, seen, store } = createStoreForFiles({
            focusedTab: ChatTabs.CHAT,
            isOpen: true,
            messages: [],
            unreadMessagesCount: 0
        });

        store.dispatch({
            file: createFile(),
            shouldIncrementUnread: false,
            type: ADD_FILE
        });

        const chatState = store.getState()['features/chat'];
        const added = chatState.messages[0];

        expect(seen).toContainEqual(expect.objectContaining({
            hasRead: true,
            messageId: 'file-1',
            messageType: MESSAGE_TYPE_REMOTE,
            type: ADD_MESSAGE
        }));
        expect(added.messageType).toBe(MESSAGE_TYPE_REMOTE);
        expect(chatState.lastReadMessage).toBe(added);
        expect(chatState.unreadMessagesCount).toBe(0);
        expect(getUnreadCount(store.getState())).toBe(0);
        expect(notifyChatUpdated).toHaveBeenLastCalledWith(0, true);
    });

    it.each([
        { focusedTab: ChatTabs.POLLS, isOpen: true, label: 'the polls tab is open' },
        { focusedTab: ChatTabs.FILE_SHARING, isOpen: true, label: 'the files tab is open' },
        { focusedTab: ChatTabs.CHAT, isOpen: false, label: 'the panel is closed' }
    ])('counts a remote file as unread when $label', ({ focusedTab, isOpen }) => {
        const { notifyChatUpdated, seen, store } = createStoreForFiles({
            focusedTab,
            isOpen,
            messages: [],
            unreadMessagesCount: 0
        });

        store.dispatch({
            file: createFile(),
            shouldIncrementUnread: !isOpen || focusedTab !== ChatTabs.FILE_SHARING,
            type: ADD_FILE
        });

        const chatState = store.getState()['features/chat'];

        expect(seen).toContainEqual(expect.objectContaining({
            hasRead: false,
            messageId: 'file-1',
            messageType: MESSAGE_TYPE_REMOTE,
            type: ADD_MESSAGE
        }));
        expect(chatState.messages[0].messageType).toBe(MESSAGE_TYPE_REMOTE);
        expect(chatState.lastReadMessage).toBeUndefined();
        expect(chatState.unreadMessagesCount).toBe(1);
        expect(getUnreadCount(store.getState())).toBe(1);
        expect(notifyChatUpdated).toHaveBeenLastCalledWith(1, isOpen);
    });

    it('does not clear earlier unread messages when a local file is shared from another tab', () => {
        const first = createMessage({ messageId: 'm1' });
        const second = createMessage({ messageId: 'm2', timestamp: 2 });
        const { notifyChatUpdated, seen, store } = createStoreForFiles({
            focusedTab: ChatTabs.FILE_SHARING,
            isOpen: true,
            messages: [ first, second ],
            unreadMessagesCount: 2
        });

        store.dispatch({
            file: createFile({
                authorParticipantId: 'local-1',
                authorParticipantName: 'Local',
                fileId: 'file-local',
                progress: 100
            }),
            shouldIncrementUnread: false,
            type: ADD_FILE
        });

        const chatState = store.getState()['features/chat'];
        const added = chatState.messages[2];

        expect(seen).toContainEqual(expect.objectContaining({
            hasRead: true,
            messageId: 'file-local',
            messageType: MESSAGE_TYPE_LOCAL,
            type: ADD_MESSAGE
        }));
        expect(added.messageType).toBe(MESSAGE_TYPE_LOCAL);
        expect(added.messageId).toBe('file-local');
        expect(chatState.lastReadMessage).toBeUndefined();
        expect(chatState.unreadMessagesCount).toBe(2);
        expect(getUnreadCount(store.getState())).toBe(2);
        expect(notifyChatUpdated).toHaveBeenLastCalledWith(2, true);
    });
});
