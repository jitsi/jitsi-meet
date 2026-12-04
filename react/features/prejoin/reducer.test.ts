import { describe, expect, it, vi } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_PREJOIN_AUDIO_CHOICE, SET_PREJOIN_DEVICE_ERRORS } from './actionTypes';
import { PrejoinAudio } from './constants';
import './reducer';

vi.mock('../base/redux/PersistenceRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('../device-permissions/functions', () => ({
    isPermissionDenied: (error?: { name?: string; }) => error?.name === 'gum.permission_denied'
}));

const denied = { message: 'Permission denied', name: 'gum.permission_denied' };
const failed = { message: 'Could not start video source', name: 'gum.general' };

/**
 * Returns the pre-join device status for the errors of the initial tracks.
 *
 * @param {Object} errors - The errors.
 * @returns {string}
 */
function statusFor(errors: object) {
    const state = ReducerRegistry.combineReducers()(undefined, {
        type: SET_PREJOIN_DEVICE_ERRORS,
        value: errors
    });

    return state['features/prejoin'].deviceStatusText;
}

describe('prejoin device status', () => {
    it.each([
        [ 'a denied camera', { videoOnlyError: denied }, 'prejoin.errorNoCameraPermission' ],
        [ 'a denied microphone', { audioOnlyError: denied }, 'prejoin.errorNoMicPermission' ],
        [ 'both denied', { audioAndVideoError: denied, audioOnlyError: denied, videoOnlyError: denied },
            'prejoin.errorNoPermissions' ],
        [ 'a camera that fails', { videoOnlyError: failed }, 'deviceError.cameraError' ],
        [ 'a microphone that fails', { audioOnlyError: failed }, 'deviceError.microphoneError' ],
        [ 'both failing, one of them denied', { audioAndVideoError: failed, audioOnlyError: denied, videoOnlyError: failed },
            'prejoin.devicesError' ],
        [ 'no errors', {}, 'prejoin.lookGood' ]
    ])('names the problem for %s', (_, errors, text) => {
        expect(statusFor(errors)).toBe(text);
    });
});

describe('prejoin audio choice', () => {
    it('remembers that the user chose the audio, even after the app picks it again', () => {
        const reducer = ReducerRegistry.combineReducers();
        let state = reducer(undefined, { byUser: false, type: SET_PREJOIN_AUDIO_CHOICE, value: PrejoinAudio.CALL_ME });

        expect(state['features/prejoin'].audioChosenByUser).toBeFalsy();

        state = reducer(state, { byUser: true, type: SET_PREJOIN_AUDIO_CHOICE, value: PrejoinAudio.COMPUTER });
        state = reducer(state, { byUser: false, type: SET_PREJOIN_AUDIO_CHOICE, value: PrejoinAudio.DIAL_IN });

        expect(state['features/prejoin']).toMatchObject({ audioChoice: PrejoinAudio.DIAL_IN, audioChosenByUser: true });
    });
});
