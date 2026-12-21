import { describe, expect, it, vi } from 'vitest';

import { IStore } from '../../app/types';

import { createLocalTracksF } from './functions.web';

const mocks = vi.hoisted(() => {
    return {
        createLocalTracks: vi.fn((): Promise<object[]> => Promise.resolve([])),
        loadEffects: vi.fn((): Promise<Array<object | undefined>> => Promise.resolve([ undefined, undefined ]))
    };
});

// Keep the import graph away from i18n, which needs a browser.
vi.mock('../media/actions', () => ({}));
vi.mock('../media/functions', () => ({}));
vi.mock('../settings/functions.web', () => ({}));
vi.mock('./loadEffects', () => ({ default: mocks.loadEffects }));
vi.mock('../lib-jitsi-meet', () => {
    return {
        default: { createLocalTracks: mocks.createLocalTracks },
        JitsiTrackErrors: {},
        browser: {}
    };
});
vi.mock('../config/functions.any', () => ({ isAdvancedAudioSettingsEnabled: () => false }));
vi.mock('./functions.any', () => ({ getCameraFacingMode: () => 'user' }));
vi.mock('./logger', () => ({ default: { error: vi.fn() } }));

const store = { getState: () => ({ 'features/base/config': {} }) } as unknown as IStore;

describe('createLocalTracksF', () => {
    it('passes the requested devices to loadEffects', async () => {
        await createLocalTracksF({ cameraDeviceId: 'camera', devices: [ 'desktop' ], micDeviceId: 'mic' }, store);

        expect(mocks.loadEffects).toHaveBeenCalledWith(store, [ 'desktop' ]);
        expect(mocks.createLocalTracks).toHaveBeenCalledWith(expect.objectContaining({
            devices: [ 'desktop' ],
            effects: []
        }));
    });

    it('disposes the effects when the tracks cannot be created', async () => {
        const background = { dispose: vi.fn() };
        const noiseSuppression = {};

        mocks.loadEffects.mockResolvedValueOnce([ background, noiseSuppression ]);
        mocks.createLocalTracks.mockRejectedValueOnce(new Error('gum.permission_denied'));

        await expect(createLocalTracksF({ cameraDeviceId: 'camera', micDeviceId: 'mic' }, store))
            .rejects.toThrow('gum.permission_denied');

        expect(background.dispose).toHaveBeenCalledTimes(1);
    });
});
