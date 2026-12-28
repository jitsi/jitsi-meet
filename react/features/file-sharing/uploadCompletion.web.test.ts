// @vitest-environment jsdom

import { AnyAction, combineReducers, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import { CONFERENCE_WILL_JOIN } from '../base/conference/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { ADD_MESSAGE } from '../chat/actionTypes';
import { SHOW_NOTIFICATION } from '../notifications/actionTypes';

import { uploadFiles } from './actions';
import './middleware.web';
import './reducer';

const { getCurrentConference } = vi.hoisted(() => {
    return { getCurrentConference: vi.fn() };
});

// The real modules need a running app.
vi.mock('../base/conference/functions', () => ({ getCurrentConference }));
vi.mock('../base/lib-jitsi-meet', () => ({ JitsiConferenceEvents: {} }));
vi.mock('../base/participants/functions', () => {
    return {
        getLocalParticipant: () => ({ id: 'local' }),
        getParticipantDisplayName: () => 'Me'
    };
});
vi.mock('../chat/functions', () => ({ isChatTabVisible: () => false }));
vi.mock('./functions.any', () => ({ getFileExtension: () => 'txt' }));
vi.mock('./logger', () => ({ default: { error: vi.fn(), warn: vi.fn() } }));

const makeConference = (addFile = vi.fn(), name = 'room') => ({
    getFileSharing: () => ({ addFile, getIdentityType: () => 'identity' }),
    getMeetingUniqueId: () => 'session',
    getName: () => name,
    getShortTermCredentials: () => Promise.resolve('token')
});

/**
 * Starts an upload in a conference and keeps the request pending until complete() is called.
 *
 * @returns {Promise<Object>}
 */
async function startUpload() {
    const addFile = vi.fn();
    const sent: AnyAction[] = [];
    const send = vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(() => undefined);
    const store = createStore(combineReducers({
        'features/base/config': () => ({ fileSharing: { apiUrl: 'https://files.example' } }),
        'features/base/connection': () => ({ connection: { getJid: () => 'me@example' } }),
        'features/file-sharing': ReducerRegistry._elements['features/file-sharing']
    }), MiddlewareRegistry.applyMiddleware(thunk, () => next => action => {
        sent.push(action);

        return next(action);
    })) as unknown as IStore;
    const files = () => (store.getState() as IReduxState)['features/file-sharing'].files;

    getCurrentConference.mockReturnValue(makeConference(addFile));
    store.dispatch(uploadFiles([ new File([ 'abc' ], 'notes.txt') ]));
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(files().size).toBe(1);

    return {
        addFile,
        complete: () => {
            const xhr = send.mock.contexts[0] as XMLHttpRequest;

            Object.defineProperty(xhr, 'status', { value: 200 });
            xhr.dispatchEvent(new Event('load'));
        },
        files,
        messages: () => sent.filter(a => a.type === ADD_MESSAGE),
        store,
        titles: () => sent.filter(a => a.type === SHOW_NOTIFICATION).map(a => a.props.titleKey)
    };
}

describe('file upload completion', () => {
    beforeEach(() => {
        vi.stubGlobal('APP', { API: { notifyFileUploaded: vi.fn(), notifyNotificationTriggered: vi.fn() } });
    });

    afterEach(() => {
        getCurrentConference.mockReset();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('shares the file when the conference stays the same', async () => {
        const { addFile, complete, files, messages, titles } = await startUpload();

        complete();

        expect(addFile).toHaveBeenCalledTimes(1);
        expect(addFile).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'notes.txt' }));
        expect(titles()).toEqual([ 'fileSharing.fileUploadedSuccessfully' ]);
        expect(messages()).toHaveLength(1);
        expect([ ...files().values() ]).toEqual([ expect.objectContaining({ progress: 100 }) ]);
    });

    it('does not share the file after leaving the conference', async () => {
        const { addFile, complete, messages, titles } = await startUpload();

        getCurrentConference.mockReturnValue(undefined);
        complete();

        expect(addFile).not.toHaveBeenCalled();
        expect(titles()).toEqual([]);
        expect(messages()).toEqual([]);
    });

    it('does not share the file after switching conferences', async () => {
        const { addFile, complete, files, messages, store, titles } = await startUpload();
        const newRoomAddFile = vi.fn();

        getCurrentConference.mockReturnValue(makeConference(newRoomAddFile, 'other-room'));
        store.dispatch({ type: CONFERENCE_WILL_JOIN });
        complete();

        expect(addFile).not.toHaveBeenCalled();
        expect(newRoomAddFile).not.toHaveBeenCalled();
        expect(titles()).toEqual([]);
        expect(messages()).toEqual([]);
        expect(files().size).toBe(0);
    });
});
