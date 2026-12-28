import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';

import JitsiMeetJS from './_';
import {
    createLocalTrack,
    isAnalyticsEnabled,
    isFatalJitsiConferenceError,
    isFatalJitsiConnectionError
} from './functions.any';

vi.mock('./_', () => ({
    default: {
        createLocalTracks: vi.fn(),
        errors: {
            conference: {
                CONNECTION_ERROR: 'conference.connectionError',
                FOCUS_DISCONNECTED: 'conference.focusDisconnected',
                FOCUS_LEFT: 'conference.focusLeft',
                ICE_FAILED: 'conference.iceFailed',
                OFFER_ANSWER_FAILED: 'conference.offerAnswerFailed',
                PASSWORD_REQUIRED: 'conference.passwordRequired',
                VIDEOBRIDGE_NOT_AVAILABLE: 'conference.videobridgeNotAvailable'
            },
            connection: {
                CONNECTION_DROPPED_ERROR: 'connection.droppedError',
                OTHER_ERROR: 'connection.otherError',
                PASSWORD_REQUIRED: 'connection.passwordRequired',
                SERVER_ERROR: 'connection.serverError'
            }
        }
    }
}));

const createError = (name: string) => Object.assign(new Error('message'), { name });

describe('base/lib-jitsi-meet/functions.any', () => {
    describe('createLocalTrack', () => {
        const createLocalTracks = vi.mocked(JitsiMeetJS.createLocalTracks);

        beforeEach(() => {
            createLocalTracks.mockReset();
        });

        it('requests a single device type and resolves with its track', async () => {
            const track = {};

            createLocalTracks.mockResolvedValue([ track ] as any);

            await expect(createLocalTrack('audio', 'mic-1', 5000)).resolves.toBe(track);
            expect(createLocalTracks).toHaveBeenCalledExactlyOnceWith({
                cameraDeviceId: 'mic-1',
                devices: [ 'audio' ],
                micDeviceId: 'mic-1',
                timeout: 5000
            });
        });

        it('lets the additional options override the defaults', async () => {
            createLocalTracks.mockResolvedValue([] as any);

            await expect(createLocalTrack('video', null, null, {
                resolution: 720,
                timeout: 100
            })).resolves.toBeUndefined();
            expect(createLocalTracks).toHaveBeenCalledExactlyOnceWith({
                cameraDeviceId: null,
                devices: [ 'video' ],
                micDeviceId: null,
                resolution: 720,
                timeout: 100
            });
        });

        it('propagates the errors from lib-jitsi-meet', async () => {
            const error = createError('gum.permission_denied');

            createLocalTracks.mockRejectedValue(error);

            await expect(createLocalTrack('video', 'camera-1')).rejects.toBe(error);
        });
    });

    describe('isAnalyticsEnabled', () => {
        it.each([
            [ {}, true ],
            [ { analytics: {} }, true ],
            [ { analytics: { disabled: false } }, true ],
            [ { analytics: { disabled: true } }, false ],
            [ { disableThirdPartyRequests: true }, false ],
            [ {
                analytics: { disabled: false },
                disableThirdPartyRequests: true
            }, false ]
        ])('resolves the config %j to %s', (config, expected) => {
            const state = { 'features/base/config': config } as unknown as IReduxState;

            expect(isAnalyticsEnabled(state)).toBe(expected);
            expect(isAnalyticsEnabled(() => state)).toBe(expected);
        });
    });

    describe('isFatalJitsiConferenceError', () => {
        it.each([
            [ 'conference.focusDisconnected', true ],
            [ 'conference.focusLeft', true ],
            [ 'conference.iceFailed', true ],
            [ 'conference.offerAnswerFailed', true ],
            [ 'conference.videobridgeNotAvailable', true ],
            [ 'conference.connectionError', false ],
            [ 'conference.passwordRequired', false ],
            [ 'connection.serverError', false ],
            [ '', false ]
        ])('classifies %j as %s for names and errors', (name, expected) => {
            expect(isFatalJitsiConferenceError(name)).toBe(expected);
            expect(isFatalJitsiConferenceError(createError(name))).toBe(expected);
        });
    });

    describe('isFatalJitsiConnectionError', () => {
        it.each([
            [ 'connection.droppedError', true ],
            [ 'connection.otherError', true ],
            [ 'connection.serverError', true ],
            [ 'connection.passwordRequired', false ],
            [ 'conference.iceFailed', false ],
            [ '', false ]
        ])('classifies %j as %s for names and errors', (name, expected) => {
            expect(isFatalJitsiConnectionError(name)).toBe(expected);
            expect(isFatalJitsiConnectionError(createError(name))).toBe(expected);
        });
    });
});
