import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEVICE_PERMISSION_STATUS_CHANGED, NOTIFY_CAMERA_ERROR, NOTIFY_MIC_ERROR } from '../base/devices/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { TRACK_CREATE_ERROR, TRACK_STOPPED } from '../base/tracks/actionTypes';
import { SET_PREJOIN_DEVICE_ERRORS } from '../prejoin/actionTypes';

import './middleware.web';

vi.mock('../base/redux/MiddlewareRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiTrackErrors: { PERMISSION_DENIED: 'gum.permission_denied' },
    browser: {},
    default: {}
}));
vi.mock('../base/tracks/functions.any', () => ({
    getLocalTrack: (tracks: any[], mediaType: string) =>
        tracks.find(track => track.local && track.mediaType === mediaType)
}));
vi.mock('./actions.web', () => ({
    handleEndedTrack: (jitsiTrack: object) => ({
        jitsiTrack,
        type: 'HANDLE_ENDED_TRACK'
    }),
    showPermissionGuidance: (kinds: string[]) => ({
        kinds,
        type: 'SHOW_PERMISSION_GUIDANCE'
    })
}));

const middleware = vi.mocked(MiddlewareRegistry.register).mock.lastCall?.[0] as Function;
const denied = { name: 'gum.permission_denied' };
const otherError = { name: 'gum.not_found' };

const createTrack = (mediaType: string, ended: boolean) => ({
    jitsiTrack: { isEnded: () => ended },
    local: true,
    mediaType
});

const run = (action: object, tracks: object[] = []) => {
    const dispatch = vi.fn();
    const next = vi.fn(a => a);

    expect(middleware({
        dispatch,
        getState: () => ({ 'features/base/tracks': tracks })
    })(next)(action)).toBe(action);
    expect(next).toHaveBeenCalledExactlyOnceWith(action);

    return dispatch;
};

describe('device-permissions/middleware.web', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('permission guidance', () => {
        it.each([
            [ 'a denied camera', { error: denied, type: NOTIFY_CAMERA_ERROR }, [ 'video' ] ],
            [ 'a denied microphone', { error: denied, type: NOTIFY_MIC_ERROR }, [ 'audio' ] ],
            [ 'both devices denied on prejoin', {
                type: SET_PREJOIN_DEVICE_ERRORS,
                value: {
                    audioOnlyError: denied,
                    videoOnlyError: denied
                }
            }, [ 'audio', 'video' ] ],
            [ 'only the camera denied on prejoin', {
                type: SET_PREJOIN_DEVICE_ERRORS,
                value: {
                    audioOnlyError: otherError,
                    videoOnlyError: denied
                }
            }, [ 'video' ] ],
            [ 'a denied audio track', {
                permissionDenied: true,
                trackType: 'audio',
                type: TRACK_CREATE_ERROR
            }, [ 'audio' ] ],
            [ 'a denied video track', {
                permissionDenied: true,
                trackType: 'video',
                type: TRACK_CREATE_ERROR
            }, [ 'video' ] ]
        ])('is shown once for %s', (_, action, kinds) => {
            expect(run(action)).toHaveBeenCalledExactlyOnceWith({
                kinds,
                type: 'SHOW_PERMISSION_GUIDANCE'
            });
        });

        it.each([
            [ 'another camera error', { error: otherError, type: NOTIFY_CAMERA_ERROR } ],
            [ 'a missing microphone error', { type: NOTIFY_MIC_ERROR } ],
            [ 'cleared prejoin errors', { type: SET_PREJOIN_DEVICE_ERRORS, value: {} } ],
            [ 'a missing prejoin value', { type: SET_PREJOIN_DEVICE_ERRORS } ],
            [ 'a track which failed for another reason', {
                permissionDenied: false,
                trackType: 'audio',
                type: TRACK_CREATE_ERROR
            } ],
            [ 'a denied screen share', {
                permissionDenied: true,
                trackType: 'desktop',
                type: TRACK_CREATE_ERROR
            } ],
            [ 'an unrelated action', { type: 'UNRELATED' } ]
        ])('is not shown for %s', (_, action) => {
            expect(run(action)).not.toHaveBeenCalled();
        });
    });

    describe('DEVICE_PERMISSION_STATUS_CHANGED', () => {
        const change = (permissionStatus: object, tracks: object[]) => run({
            permissionStatus,
            type: DEVICE_PERMISSION_STATUS_CHANGED
        }, tracks);

        it.each([ 'denied', 'prompt' ])('handles the ended tracks when the state becomes %s', state => {
            const audio = createTrack('audio', true);
            const video = createTrack('video', true);

            expect(change({
                audio: { state },
                video: { state }
            }, [ audio, video ]).mock.calls).toStrictEqual([ audio, video ].map(({ jitsiTrack }) => [ {
                jitsiTrack,
                type: 'HANDLE_ENDED_TRACK'
            } ]));
        });

        it.each([
            [ 'the permission is granted', { audio: { state: 'granted' } }, [ createTrack('audio', true) ] ],
            [ 'the track is still running', { audio: { state: 'denied' } }, [ createTrack('audio', false) ] ],
            [ 'there is no track', { audio: { state: 'denied' } }, [] ],
            [ 'only the other device changed', { video: { state: 'denied' } }, [ createTrack('audio', true) ] ]
        ])('does nothing when %s', (_, permissionStatus, tracks) => {
            expect(change(permissionStatus, tracks)).not.toHaveBeenCalled();
        });
    });

    it('waits for the permission change before it handles a stopped track', () => {
        const jitsiTrack = {};
        const dispatch = run({
            track: { jitsiTrack },
            type: TRACK_STOPPED
        });

        vi.advanceTimersByTime(999);
        expect(dispatch).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(dispatch).toHaveBeenCalledExactlyOnceWith({
            jitsiTrack,
            type: 'HANDLE_ENDED_TRACK'
        });
    });
});
