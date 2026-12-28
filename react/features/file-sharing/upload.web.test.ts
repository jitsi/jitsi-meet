// @vitest-environment jsdom

import { AnyAction, combineReducers, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { ADD_MESSAGE } from '../chat/actionTypes';
import { SHOW_NOTIFICATION } from '../notifications/actionTypes';

import { uploadFiles } from './actions';
import './middleware.web';
import './reducer';

const mocks = vi.hoisted(() => {
    return { warn: vi.fn() };
});

// The real modules need a running app: lib-jitsi-meet, and i18n, which fails with 'interfaceConfig is not defined'.
vi.mock('../base/conference/functions', () => {
    return {
        getCurrentConference: (state: IReduxState) => state['features/base/conference'].conference
    };
});
vi.mock('../base/lib-jitsi-meet', () => ({ JitsiConferenceEvents: {} }));
vi.mock('../base/participants/functions', () => {
    return {
        getLocalParticipant: () => ({ id: 'local' }),
        getParticipantDisplayName: () => 'Me'
    };
});
vi.mock('../chat/functions', () => ({ isChatTabVisible: () => false }));
vi.mock('./functions.any', () => ({ getFileExtension: () => 'txt' }));
vi.mock('./logger', () => ({ default: { error: vi.fn(), warn: mocks.warn } }));

/**
 * Stands in for the browser XMLHttpRequest, so the test decides how the upload ends.
 */
class FakeXMLHttpRequest {
    static last?: FakeXMLHttpRequest;
    onerror?: () => void;
    onload?: () => void;
    status = 0;
    statusText = '';
    upload = {};

    /**
     * Remembers the request that the middleware created.
     */
    constructor() {
        FakeXMLHttpRequest.last = this;
    }

    /**
     * Does nothing.
     *
     * @returns {void}
     */
    open() { /* noop */ }

    /**
     * Does nothing.
     *
     * @returns {void}
     */
    send() { /* noop */ }

    /**
     * Does nothing.
     *
     * @returns {void}
     */
    setRequestHeader() { /* noop */ }
}

/**
 * Creates a store with the real file-sharing reducer and middleware, and records the actions that reach the reducer.
 *
 * @param {Function} getShortTermCredentials - Gets the token for the file server.
 * @returns {Object}
 */
function setUp(getShortTermCredentials: () => Promise<string>) {
    const api = { notifyFileDeleted: vi.fn(), notifyFileUploaded: vi.fn(), notifyNotificationTriggered: vi.fn() };
    const fetch = vi.fn();
    const fileSharing = { addFile: vi.fn(), getIdentityType: () => 'identity', removeFile: vi.fn() };
    const conference = {
        getFileSharing: () => fileSharing,
        getMeetingUniqueId: () => 'session',
        getName: () => 'room',
        getShortTermCredentials
    };
    const sent: AnyAction[] = [];
    const reducer = combineReducers({
        'features/base/conference': () => ({ conference }),
        'features/base/config': () => ({ fileSharing: { apiUrl: 'https://files.example' } }),
        'features/base/connection': () => ({ connection: { getJid: () => 'me@example' } }),
        'features/file-sharing': ReducerRegistry._elements['features/file-sharing']
    });
    const store = createStore(reducer, MiddlewareRegistry.applyMiddleware(thunk, () => next => action => {
        sent.push(action);

        return next(action);
    })) as unknown as IStore;

    vi.stubGlobal('APP', { API: api });
    vi.stubGlobal('fetch', fetch);

    return {
        api,
        fetch,
        fileSharing,
        files: () => store.getState()['features/file-sharing'].files,
        sent,
        store,
        titles: () => sent.filter(a => a.type === SHOW_NOTIFICATION).map(a => a.props.titleKey)
    };
}

describe('file upload', () => {
    beforeEach(() => {
        FakeXMLHttpRequest.last = undefined;
        mocks.warn.mockReset();
        vi.stubGlobal('XMLHttpRequest', FakeXMLHttpRequest);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it.each([
        [ 'the file server refuses it', 'HTTP 500 Internal Server Error', (xhr: FakeXMLHttpRequest) => {
            xhr.status = 500;
            xhr.statusText = 'Internal Server Error';
            xhr.onload?.();
        } ],
        [ 'the connection fails', 'network error', (xhr: FakeXMLHttpRequest) => xhr.onerror?.() ]
    ])('removes the file from the list when %s', async (_, reason, fail) => {
        const { api, fetch, fileSharing, files, sent, store, titles } = setUp(() => Promise.resolve('token'));

        store.dispatch(uploadFiles([ new File([ 'abc' ], 'notes.txt') ]));
        await vi.waitFor(() => expect(files().size).toBe(1));

        const [ fileId ] = files().keys();

        fail(FakeXMLHttpRequest.last!);

        expect(files().size).toBe(0);
        expect(titles()).toEqual([ 'fileSharing.uploadFileFailedTitle' ]);
        expect(sent.find(a => a.type === SHOW_NOTIFICATION)?.props.titleArguments).toEqual({ fileName: 'notes.txt' });
        expect(mocks.warn).toHaveBeenCalledWith(`Could not upload file ${fileId}: ${reason}`);

        // Nobody else was told about the file, so there is nothing to announce, or to delete from the server.
        expect(sent.map(a => a.type)).not.toContain(ADD_MESSAGE);
        expect(fileSharing.addFile).not.toHaveBeenCalled();
        expect(api.notifyFileUploaded).not.toHaveBeenCalled();
        expect(fileSharing.removeFile).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
        expect(api.notifyFileDeleted).not.toHaveBeenCalled();
    });

    it('shows one upload failed notification when it cannot get a token for the file server', async () => {
        const error = new Error('no credentials');
        const { files, store, titles } = setUp(() => Promise.reject(error));

        store.dispatch(uploadFiles([ new File([ 'abc' ], 'a.txt'), new File([ 'def' ], 'b.txt') ]));

        await vi.waitFor(() => expect(titles()).toEqual([ 'fileSharing.uploadFailedTitle' ]));
        expect(FakeXMLHttpRequest.last).toBeUndefined();
        expect(files().size).toBe(0);
    });
});
