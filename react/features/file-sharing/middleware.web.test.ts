// @vitest-environment happy-dom

import { combineReducers, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { SHOW_NOTIFICATION } from '../notifications/actionTypes';

import { uploadFiles } from './actions';
import './middleware.web';
import './reducer';

// The real modules need a running app: lib-jitsi-meet, and i18n, which fails with 'interfaceConfig is not defined'.
vi.mock('../base/conference/functions', () => {
    return {
        getCurrentConference: (state: any) => state['features/base/conference'].conference
    };
});
vi.mock('../base/lib-jitsi-meet', () => ({ JitsiConferenceEvents: {} }));
vi.mock('../base/participants/functions', () => {
    return {
        getLocalParticipant: () => ({ id: 'local' }),
        getParticipantDisplayName: () => 'Me'
    };
});
vi.mock('./functions.any', () => ({ getFileExtension: () => 'txt' }));

/**
 * Stands in for the browser XMLHttpRequest, so the test decides how the upload ends.
 */
class FakeXMLHttpRequest {
    static last: FakeXMLHttpRequest;
    onload?: () => void;
    status = 0;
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

describe('file upload', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('removes the file from the list when the upload fails', async () => {
        vi.stubGlobal('XMLHttpRequest', FakeXMLHttpRequest);

        const conference = {
            getFileSharing: () => ({ getIdentityType: () => 'identity' }),
            getMeetingUniqueId: () => 'session',
            getShortTermCredentials: () => Promise.resolve('token')
        };
        const actions: { props?: { titleKey?: string; }; type: string; }[] = [];
        const state = {
            'features/base/conference': () => ({ conference }),
            'features/base/config': () => ({ fileSharing: { apiUrl: 'https://files.example' } }),
            'features/base/connection': () => ({ connection: { getJid: () => 'me@example' } }),
            'features/file-sharing': ReducerRegistry._elements['features/file-sharing']
        };
        const store = createStore(
            combineReducers(state as any),
            MiddlewareRegistry.applyMiddleware(thunk, () => next => action => {
                actions.push(action);

                return next(action);
            })
        );
        const files = () => (store.getState() as IReduxState)['features/file-sharing'].files;

        store.dispatch(uploadFiles([ new File([ 'abc' ], 'notes.txt') ]) as any);
        await vi.waitFor(() => expect(files().size).toBe(1));

        // The file server refuses the upload.
        FakeXMLHttpRequest.last.status = 500;
        FakeXMLHttpRequest.last.onload?.();

        expect(files().size).toBe(0);
        expect(actions).toContainEqual(expect.objectContaining({
            props: expect.objectContaining({ titleKey: 'fileSharing.uploadFailedTitle' }),
            type: SHOW_NOTIFICATION
        }));
    });
});
