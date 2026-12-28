// @vitest-environment jsdom
import EventEmitter from 'events';
import { AnyAction, applyMiddleware, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { JitsiConferenceEvents } from '../base/lib-jitsi-meet';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { ADD_MESSAGE, OPEN_CHAT } from '../chat/actionTypes';
import { closeChat, setFocusedTab } from '../chat/actions.any';
import { ChatTabs, MESSAGE_TYPE_LOCAL, MESSAGE_TYPE_REMOTE } from '../chat/constants';
import { getUnreadCount } from '../chat/functions';
import { IMessage } from '../chat/types';
import { showErrorNotification, showNotification, showSuccessNotification } from '../notifications/actions';

import { ADD_FILE, UPDATE_FILE_UPLOAD_PROGRESS, _FILE_LIST_RECEIVED, _FILE_REMOVED } from './actionTypes';
import { uploadFiles } from './actions';
import logger from './logger';
import { IFileMetadata } from './types';

const currentConference = vi.hoisted(() => vi.fn());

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
        FILE_SHARING_FILE_ADDED: 'file-added',
        FILE_SHARING_FILE_REMOVED: 'file-removed',
        FILE_SHARING_FILES_RECEIVED: 'files-received'
    }
}));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: currentConference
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
    showErrorNotification: vi.fn(() => ({ type: 'UPLOAD_ERROR' })),
    showNotification: vi.fn(() => ({ type: 'SHOW_NOTIFICATION' })),
    showSuccessNotification: vi.fn(() => ({ type: 'UPLOAD_SUCCESS' }))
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
vi.mock('../toolbox/actions', () => ({ showToolbox: () => ({ type: 'SHOW_TOOLBOX' }) }));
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
 * @returns {Object} The store, conference, recorded actions and chatUpdated listener.
 */
function createStoreForFiles(chatOverrides: Partial<IReduxState['features/chat']>, localParticipantId = 'local-1') {
    const chatReducer = ReducerRegistry._elements['features/chat'];
    const fileReducer = ReducerRegistry._elements['features/file-sharing'];
    const baseChat = chatReducer(undefined, { type: '@@INIT' });
    const conference = new EventEmitter();
    const notifyChatUpdated = vi.fn();

    vi.stubGlobal('APP', {
        API: {
            notifyChatUpdated,
            notifyFileDeleted: vi.fn(),
            notifyFileUploaded: vi.fn()
        }
    });

    const initialState = {
        'features/base/conference': { conference } as unknown as IReduxState['features/base/conference'],
        'features/base/config': { fileSharing: { apiUrl: 'https://files.example.com' } },
        'features/base/connection': { connection: { getJid: () => 'local@example.com' } },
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

    const store = createStore(reducer, initialState, applyMiddleware(...MiddlewareRegistry._elements, recordActions));

    StateListenerRegistry.subscribe(store);
    store.dispatch({ type: '@@INIT' });

    return { conference, notifyChatUpdated, seen, store };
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
        const { conference, store } = createStoreForFiles({});
        const file = createFile();

        store.dispatch({ conference: undefined, type: 'TEST_SET_CONFERENCE' });

        conference.emit('files-received', { [file.fileId]: file });
        expect(APP.API.notifyFileUploaded).not.toHaveBeenCalled();

        store.dispatch({ conference, type: 'TEST_SET_CONFERENCE' });
        conference.emit('files-received', { [file.fileId]: file });
        expect(APP.API.notifyFileUploaded).toHaveBeenCalledTimes(1);
    });

    it.each([
        [ 'left', undefined ],
        [ 'replaced', new EventEmitter() ]
    ])('clears the files when the conference is %s', (_label, next) => {
        const { conference, store } = createStoreForFiles({});
        const files = () => store.getState()['features/file-sharing'].files;

        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILES_RECEIVED, { 'file-1': createFile() });
        expect(files().size).toBe(1);

        // The next conference sends no list, as a room without files does.
        store.dispatch({ conference: next, type: 'TEST_SET_CONFERENCE' });
        expect(files().size).toBe(0);
    });

    it('counts only new remote files after the user reads the list and closes the panel', () => {
        const { conference, seen, store } = createStoreForFiles({ unreadMessagesCount: 3 });
        const files = {
            'file-1': createFile(),
            'file-2': createFile({ fileId: 'file-2' })
        };

        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILES_RECEIVED, files);
        expect(store.getState()['features/chat'].unreadFilesCount).toBe(2);

        store.dispatch(setFocusedTab(ChatTabs.FILE_SHARING));
        store.dispatch({ type: OPEN_CHAT });
        expect(store.getState()['features/chat']).toMatchObject({ isOpen: true, unreadFilesCount: 0 });

        store.dispatch(closeChat());
        expect(store.getState()['features/chat'].isOpen).toBe(false);

        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILES_RECEIVED, files);
        expect(store.getState()['features/chat'].unreadFilesCount).toBe(0);

        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILES_RECEIVED, {
            ...files,
            'file-3': createFile({ fileId: 'file-3' })
        });

        const lists = seen.filter(action => action.type === _FILE_LIST_RECEIVED);

        expect(lists.map(action => action.newRemoteFilesCount)).toEqual([ 2, 0, 1 ]);
        expect(store.getState()['features/chat']).toMatchObject({ unreadFilesCount: 1, unreadMessagesCount: 3 });
    });

    it('remembers files received while Files is visible when the list is sent again', () => {
        const { conference, store } = createStoreForFiles({ focusedTab: ChatTabs.FILE_SHARING, isOpen: true });

        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILES_RECEIVED, { 'file-1': createFile() });
        expect(store.getState()['features/chat'].unreadFilesCount).toBe(0);

        store.dispatch(closeChat());
        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILES_RECEIVED, { 'file-1': createFile() });
        expect(store.getState()['features/chat'].unreadFilesCount).toBe(0);
    });

    it('excludes local files and preserves unread files on repeated lists while Chat is visible', () => {
        const { conference, store } = createStoreForFiles({ focusedTab: ChatTabs.CHAT, isOpen: true });
        const files = {
            'file-1': createFile(),
            'file-2': createFile({ fileId: 'file-2' }),
            'local': createFile({ authorParticipantId: 'local-1', fileId: 'local' })
        };

        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILES_RECEIVED, files);
        expect(store.getState()['features/chat'].unreadFilesCount).toBe(2);

        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILES_RECEIVED, files);
        expect(store.getState()['features/chat'].unreadFilesCount).toBe(2);
    });

    it.each([ true, false ])('only notifies about local file removal when Files is hidden (isOpen=%s)', isOpen => {
        const { conference, store } = createStoreForFiles({ focusedTab: ChatTabs.FILE_SHARING, isOpen });

        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILES_RECEIVED, {
            'file-1': createFile({ authorParticipantId: 'local-1' })
        });
        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILE_REMOVED, 'file-1');

        expect(store.getState()['features/file-sharing'].files.has('file-1')).toBe(false);
        expect(showNotification).toHaveBeenCalledTimes(isOpen ? 0 : 1);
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
        { focusedTab: ChatTabs.POLLS, isOpen: true, label: 'the polls tab is open', unreadFiles: 1 },
        { focusedTab: ChatTabs.FILE_SHARING, isOpen: true, label: 'the files tab is open', unreadFiles: 0 },
        { focusedTab: ChatTabs.CHAT, isOpen: false, label: 'the panel is closed', unreadFiles: 1 }
    ])('counts a remote file as an unread chat message when $label', ({ focusedTab, isOpen, unreadFiles }) => {
        const { conference, notifyChatUpdated, seen, store } = createStoreForFiles({
            focusedTab,
            isOpen,
            messages: [],
            unreadMessagesCount: 0
        });

        conference.emit(JitsiConferenceEvents.FILE_SHARING_FILE_ADDED, createFile());

        const chatState = store.getState()['features/chat'];

        expect(seen).toContainEqual(expect.objectContaining({
            hasRead: false,
            messageId: 'file-1',
            messageType: MESSAGE_TYPE_REMOTE,
            type: ADD_MESSAGE
        }));
        expect(chatState.messages[0].messageType).toBe(MESSAGE_TYPE_REMOTE);
        expect(chatState.lastReadMessage).toBeUndefined();
        expect(chatState.unreadFilesCount).toBe(unreadFiles);
        expect(showNotification).toHaveBeenCalledTimes(unreadFiles);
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

describe('file uploads', () => {
    const addFile = vi.fn();
    const fileSharing = { addFile, getIdentityType: () => 'file-sharing' };
    const conference = {
        getFileSharing: vi.fn(),
        getMeetingUniqueId: () => 'room-a',
        getName: vi.fn(),
        getShortTermCredentials: vi.fn()
    };
    const files = [ new File([ 'a' ], 'a.txt'), new File([ 'b' ], 'b.txt') ];
    let credentials: PromiseWithResolvers<string>;
    let room: string;
    let testCount = 0;

    beforeEach(() => {
        vi.clearAllMocks();
        currentConference.mockReturnValue(conference);

        // The middleware remembers the aborted uploads of a room, so each test has its own.
        room = `room-${++testCount}`;
        conference.getName.mockReturnValue(room);
        conference.getFileSharing.mockReturnValue(fileSharing);
        credentials = Promise.withResolvers<string>();
        conference.getShortTermCredentials.mockReturnValue(credentials.promise);
        vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(function(this: XMLHttpRequest) {
            Object.defineProperty(this, 'status', { value: 200 });
            this.dispatchEvent(new Event('load'));
        });
    });

    afterEach(() => {
        currentConference.mockReset();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it.each([
        [ 'leaving', undefined ],
        [ 'switching rooms', { ...conference, getMeetingUniqueId: () => 'room-b' } ]
    ])('does not start pending uploads after %s', async (_, nextConference) => {
        const { store } = createStoreForFiles({});

        store.dispatch(uploadFiles(files));
        currentConference.mockReturnValue(nextConference);
        credentials.resolve('token');
        await credentials.promise;

        expect(XMLHttpRequest.prototype.send).not.toHaveBeenCalled();
        expect(store.getState()['features/file-sharing'].files.size).toBe(0);
        expect(showErrorNotification).not.toHaveBeenCalled();
        expect(showSuccessNotification).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    it('uploads each selected file when the conference stays the same', async () => {
        const { store } = createStoreForFiles({});

        store.dispatch(uploadFiles(files));
        credentials.resolve('token');
        await credentials.promise;

        expect(XMLHttpRequest.prototype.send).toHaveBeenCalledTimes(2);
        expect(addFile.mock.calls.map(([ file ]) => file.fileName)).toEqual([ 'a.txt', 'b.txt' ]);
        expect(showSuccessNotification).toHaveBeenCalledTimes(2);
    });

    it.each([ true, false ])('reports credential errors only in the original conference (left: %s)', async left => {
        const { store } = createStoreForFiles({});

        store.dispatch(uploadFiles(files));
        if (left) {
            currentConference.mockReturnValue(undefined);
        }
        credentials.reject(new Error('No credentials'));
        await expect(credentials.promise).rejects.toThrow('No credentials');

        expect(showErrorNotification).toHaveBeenCalledTimes(left ? 0 : 1);
        expect(logger.warn).toHaveBeenCalledTimes(left ? 1 : 0);
        expect(logger.error).toHaveBeenCalledTimes(left ? 0 : 1);
        expect(XMLHttpRequest.prototype.send).not.toHaveBeenCalled();
    });

    describe.each([
        [ 'leaving', undefined ],
        [ 'switching rooms', { ...conference, getFileSharing: () => fileSharing, getName: () => 'other-room' } ]
    ])('that finish after %s', (_, nextConference) => {
        it.each([
            [ 'a successful response', 'onload', 200 ],
            [ 'an HTTP error', 'onload', 500 ],
            [ 'a network error', 'onerror', 0 ]
        ] as const)('removes the file without notifying on %s', async (__, handler, status) => {
            const requests: XMLHttpRequest[] = [];

            vi.mocked(XMLHttpRequest.prototype.send).mockImplementation(function(this: XMLHttpRequest) {
                requests.push(this);
            });
            const { seen, store } = createStoreForFiles({});

            store.dispatch(uploadFiles([ files[0] ]));
            credentials.resolve('token');
            await credentials.promise;

            const [ fileId ] = store.getState()['features/file-sharing'].files.keys();

            expect(fileId).toBeDefined();

            // JitsiConference.leave() clears the room, so getFileSharing() returns undefined from then on.
            conference.getFileSharing.mockReturnValue(undefined);
            currentConference.mockReturnValue(nextConference);
            seen.length = 0;

            const [ xhr ] = requests;

            Object.defineProperty(xhr, 'status', { value: status });

            // Call the handler directly: dispatchEvent() would not rethrow its exceptions.
            expect(() => xhr[handler]?.(new ProgressEvent('done'))).not.toThrow();

            expect(seen).toContainEqual({ type: _FILE_REMOVED, fileId });
            expect(seen.map(({ type }) => type)).not.toContain(UPDATE_FILE_UPLOAD_PROGRESS);
            expect(store.getState()['features/file-sharing'].files.size).toBe(0);
            expect(addFile).not.toHaveBeenCalled();
            expect(APP.API.notifyFileUploaded).not.toHaveBeenCalled();
            expect(showErrorNotification).not.toHaveBeenCalled();
            expect(showSuccessNotification).not.toHaveBeenCalled();
        });
    });

    describe('that are still running when the conference changes', () => {
        type Store = ReturnType<typeof createStoreForFiles>['store'];

        const requests: XMLHttpRequest[] = [];
        const filesOf = (store: Store) => store.getState()['features/file-sharing'].files;
        const failedFor = (fileName: string) => expect.objectContaining({
            titleArguments: { fileName },
            titleKey: 'fileSharing.uploadFileFailedTitle'
        });
        const sendEvent = (xhr: XMLHttpRequest, event: string) => {
            if (event === 'progress') {
                xhr.upload.dispatchEvent(
                    new ProgressEvent('progress', { lengthComputable: true, loaded: 1, total: 2 }));
            } else {
                xhr.dispatchEvent(new Event(event));
            }
        };

        /**
         * Changes the current conference, and lets the state listeners know.
         *
         * @param {Object} store - The redux store.
         * @param {string|undefined} name - The room of the new conference, if any.
         * @returns {void}
         */
        const moveTo = (store: Store, name?: string) => {
            currentConference.mockReturnValue(name && { ...conference, getName: () => name });
            store.dispatch({ type: '@@CONFERENCE_CHANGED' });
        };

        /**
         * Starts to upload files, and keeps the requests pending.
         *
         * @param {File[]} toUpload - The files.
         * @returns {Promise<Object>} The store and the recorded actions.
         */
        const startUploads = async (toUpload: File[]) => {
            const { seen, store } = createStoreForFiles({});

            store.dispatch(uploadFiles(toUpload));
            credentials.resolve('token');
            await credentials.promise;
            expect(requests).toHaveLength(toUpload.length);

            return { seen, store };
        };

        beforeEach(() => {
            requests.length = 0;
            vi.spyOn(XMLHttpRequest.prototype, 'abort').mockImplementation(() => undefined);
            vi.mocked(XMLHttpRequest.prototype.send).mockImplementation(function(this: XMLHttpRequest) {
                requests.push(this);
            });
        });

        it.each([
            [ 'leaving', undefined ],
            [ 'switching rooms', 'other-room' ]
        ])('aborts the request and removes the file once after %s', async (_, nextRoom) => {
            const { seen, store } = await startUploads([ files[0] ]);
            const [ fileId ] = filesOf(store).keys();

            moveTo(store, nextRoom);
            seen.length = 0;
            sendEvent(requests[0], 'progress');

            expect(XMLHttpRequest.prototype.abort).toHaveBeenCalledTimes(1);
            expect(filesOf(store).has(fileId)).toBe(false);

            // Whatever the request still fires does not repeat the cleanup.
            [ 'progress', 'load', 'error' ].forEach(event => sendEvent(requests[0], event));

            expect(seen).toEqual([ { fileId, type: _FILE_REMOVED } ]);
            expect(XMLHttpRequest.prototype.abort).toHaveBeenCalledTimes(1);
            expect(showErrorNotification).not.toHaveBeenCalled();
        });

        it('are reported once, when the user is back in the original room', async () => {
            const { store } = await startUploads(files);

            moveTo(store);
            requests.forEach(xhr => sendEvent(xhr, 'progress'));
            moveTo(store, 'other-room');

            expect(filesOf(store).size).toBe(0);
            expect(showErrorNotification).not.toHaveBeenCalled();

            moveTo(store, room);

            expect(vi.mocked(showErrorNotification).mock.calls.map(([ props ]) => props))
                .toEqual([ failedFor('a.txt'), failedFor('b.txt') ]);

            moveTo(store);
            moveTo(store, room);

            expect(showErrorNotification).toHaveBeenCalledTimes(2);
        });

        it.each([ 'progress', 'load', 'error' ])(
        'are reported when the first event (%s) comes after the user is back in the original room', async event => {
            const { store } = await startUploads([ files[0] ]);

            moveTo(store);
            moveTo(store, room);
            expect(showErrorNotification).not.toHaveBeenCalled();

            Object.defineProperty(requests[0], 'status', { value: event === 'load' ? 200 : 0 });
            sendEvent(requests[0], event);

            expect(XMLHttpRequest.prototype.abort).toHaveBeenCalledTimes(1);
            expect(filesOf(store).size).toBe(0);
            expect(addFile).not.toHaveBeenCalled();
            expect(showSuccessNotification).not.toHaveBeenCalled();
            expect(vi.mocked(showErrorNotification).mock.calls.map(([ props ]) => props))
                .toEqual([ failedFor('a.txt') ]);
        });
    });
});
