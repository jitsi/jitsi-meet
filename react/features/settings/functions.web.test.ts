import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createLocalVideoTrack } from './functions.web';

const mocks = vi.hoisted(() => {
    return {
        createLocalTrack: vi.fn()
    };
});

vi.mock('../base/lib-jitsi-meet', () => ({ JitsiTrackErrors: { PERMISSION_DENIED: 'gum.permission_denied' } }));
vi.mock('../base/lib-jitsi-meet/functions', () => ({ createLocalTrack: mocks.createLocalTrack }));
vi.mock('../base/media/constants', () => ({ MEDIA_TYPE: { AUDIO: 'audio', VIDEO: 'video' } }));
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../base/redux/functions', () => ({}));
vi.mock('../base/settings/functions.web', () => ({}));
vi.mock('../keyboard-shortcuts/functions', () => ({}));
vi.mock('../participants-pane/functions', () => ({}));
vi.mock('../prejoin/functions', () => ({}));
vi.mock('./configOptions', () => ({}));
vi.mock('./functions.any', () => ({}));

describe('createLocalVideoTrack', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('resolves with the track', async () => {
        const jitsiTrack = {};

        mocks.createLocalTrack.mockResolvedValue(jitsiTrack);

        expect(await createLocalVideoTrack('cam1')).toEqual({
            deviceId: 'cam1',
            jitsiTrack
        });
        expect(mocks.createLocalTrack).toHaveBeenCalledWith('video', 'cam1', undefined);
    });

    it.each([
        [ 'gum.permission_denied', true ],
        [ 'gum.timeout', false ]
    ])('resolves with the error %s, access denied: %s', async (name, permissionDenied) => {
        mocks.createLocalTrack.mockRejectedValue({ name });

        expect(await createLocalVideoTrack('cam1', 5000)).toEqual({
            deviceId: 'cam1',
            error: 'deviceSelection.previewUnavailable',
            jitsiTrack: null,
            permissionDenied
        });
    });
});
