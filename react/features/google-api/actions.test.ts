import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { loadGoogleAPI, setGoogleAPIState, signIn } from './actions';
import { GOOGLE_API_STATES } from './constants';

const googleApi = vi.hoisted(() => ({
    get: vi.fn(),
    initializeClient: vi.fn(),
    isSignedIn: vi.fn(),
    signInIfNotSignedIn: vi.fn()
}));

vi.mock('../invite/functions', () => ({}));
vi.mock('../recording/components/LiveStream/functions', () => ({
    getLiveStreaming: () => ({ enabled: false })
}));
vi.mock('./googleApi', () => ({ default: googleApi }));

describe('Google API sign-in', () => {
    const dispatch = vi.fn();
    const getState = () => ({
        'features/base/config': {
            enableCalendarIntegration: true,
            googleApiApplicationClientID: 'calendar-client-id'
        },
        'features/google-api': { googleAPIState: GOOGLE_API_STATES.NEEDS_LOADING }
    }) as IReduxState;

    beforeEach(() => {
        vi.resetAllMocks();
        googleApi.get.mockResolvedValue(undefined);
        googleApi.initializeClient.mockResolvedValue(undefined);
        googleApi.isSignedIn.mockResolvedValue(false);
        googleApi.signInIfNotSignedIn.mockResolvedValue(undefined);
    });

    it('loads the calendar client without prompting a signed-out user', async () => {
        await loadGoogleAPI()(dispatch, getState);

        expect(googleApi.initializeClient).toHaveBeenCalledWith('calendar-client-id', false, true);
        expect(googleApi.signInIfNotSignedIn).not.toHaveBeenCalled();
        expect(dispatch.mock.calls).toEqual([ [ setGoogleAPIState(GOOGLE_API_STATES.LOADED) ] ]);
    });

    it('recognizes a user with an existing session without prompting again', async () => {
        googleApi.isSignedIn.mockResolvedValue(true);

        await loadGoogleAPI()(dispatch, getState);

        expect(googleApi.signInIfNotSignedIn).not.toHaveBeenCalled();
        expect(dispatch.mock.calls).toEqual([
            [ setGoogleAPIState(GOOGLE_API_STATES.LOADED) ],
            [ setGoogleAPIState(GOOGLE_API_STATES.SIGNED_IN) ]
        ]);
    });

    it('allows an explicit sign-in to request consent', async () => {
        await signIn()(dispatch);

        expect(googleApi.signInIfNotSignedIn).toHaveBeenCalledExactlyOnceWith(true);
        expect(dispatch).toHaveBeenCalledWith(setGoogleAPIState(GOOGLE_API_STATES.SIGNED_IN));
    });

    it('leaves the API state unchanged when loading fails', async () => {
        const error = new Error('Google API script did not load');

        googleApi.get.mockRejectedValue(error);

        await expect(loadGoogleAPI()(dispatch, getState)).rejects.toBe(error);
        expect(googleApi.signInIfNotSignedIn).not.toHaveBeenCalled();
        expect(dispatch).not.toHaveBeenCalled();
    });
});
