// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../../app/types';

import loadEffects from './loadEffects.web';

const mocks = vi.hoisted(() => {
    return {
        createVirtualBackgroundEffect: vi.fn(),
        getLocalJitsiVideoTrack: vi.fn()
    };
});

vi.mock('../../stream-effects/virtual-background', () => {
    return { createVirtualBackgroundEffect: mocks.createVirtualBackgroundEffect };
});
vi.mock('../../stream-effects/noise-suppression/NoiseSuppressionEffect', () => {
    return {
        NoiseSuppressionEffect: class {
            kind = 'noise-suppression';
        }
    };
});
vi.mock('../../virtual-background/actions', () => ({
    backgroundEffectFailed: vi.fn(track => ({ type: 'BACKGROUND_EFFECT_FAILED', track }))
}));
vi.mock('./functions.any', () => ({
    getConfigAudioSettings: (state: any) => ({
        channelCount: state['features/base/config']?.audioQuality?.stereo ? 2 : 1
    }),
    getLocalJitsiVideoTrack: mocks.getLocalJitsiVideoTrack
}));
vi.mock('./logger', () => ({ default: { debug: vi.fn(), error: vi.fn() } }));

const backgroundEffect = { kind: 'background' };

function makeStore({ background = true, noiseSuppression = false, stereo = false, sharingAudio = false } = {}) {
    const state = {
        'features/base/config': stereo ? { audioQuality: { stereo: true } } : {},
        'features/noise-suppression': { enabled: noiseSuppression },
        'features/screen-share': { isSharingAudio: sharingAudio },
        'features/virtual-background': { backgroundEffectEnabled: background }
    };

    return { dispatch: vi.fn(), getState: () => state } as unknown as IStore;
}

beforeEach(() => {
    mocks.createVirtualBackgroundEffect.mockReset();
    mocks.createVirtualBackgroundEffect.mockResolvedValue(backgroundEffect);
    mocks.getLocalJitsiVideoTrack.mockReset();
});

describe('loadEffects', () => {
    it('does not build the background effect for a screen share', async () => {
        const effects = await loadEffects(makeStore(), [ 'desktop' ]);

        expect(mocks.createVirtualBackgroundEffect).not.toHaveBeenCalled();
        expect(effects.filter(Boolean)).toEqual([]);
    });

    it('does not build the background effect for a microphone track', async () => {
        await loadEffects(makeStore(), [ 'audio' ]);

        expect(mocks.createVirtualBackgroundEffect).not.toHaveBeenCalled();
    });

    it.each([
        [ 'a camera track', [ 'video' ] ],
        [ 'camera and microphone tracks', [ 'audio', 'video' ] ],
        [ 'no device list', undefined ]
    ])('builds the background effect for %s', async (_name, devices) => {
        const effects = await loadEffects(makeStore(), devices);

        expect(mocks.createVirtualBackgroundEffect).toHaveBeenCalledTimes(1);
        expect(effects).toContain(backgroundEffect);
    });

    it('does not build the background effect when it is off', async () => {
        await loadEffects(makeStore({ background: false }), [ 'video' ]);

        expect(mocks.createVirtualBackgroundEffect).not.toHaveBeenCalled();
    });

    it.each([
        [ 'fails', () => mocks.createVirtualBackgroundEffect.mockRejectedValue(new Error('unsupported')) ],
        [ 'returns no effect', () => mocks.createVirtualBackgroundEffect.mockResolvedValue(undefined) ]
    ])('leaves the state to the track check when the effect factory %s', async (_name, setup) => {
        setup();
        const store = makeStore();
        const effects = await loadEffects(store, [ 'video' ]);

        expect(effects.filter(Boolean)).toEqual([]);
        expect(store.dispatch).not.toHaveBeenCalled();
    });

    it('builds only noise suppression for a microphone track', async () => {
        const effects = await loadEffects(makeStore({ noiseSuppression: true }), [ 'audio' ]);

        expect(effects.filter(Boolean)).toEqual([ expect.objectContaining({ kind: 'noise-suppression' }) ]);
    });

    it('does not build noise suppression for a stereo audio track and resets enabled state', async () => {
        const store = makeStore({ noiseSuppression: true, stereo: true });
        const effects = await loadEffects(store, [ 'audio' ]);

        expect(effects.filter(Boolean)).toEqual([]);
        expect(store.dispatch).toHaveBeenCalledWith({
            type: 'SET_NOISE_SUPPRESSION_ENABLED',
            enabled: false
        });
    });

    it('does not build noise suppression when screen audio is shared and resets enabled state', async () => {
        const store = makeStore({ noiseSuppression: true, sharingAudio: true });
        const effects = await loadEffects(store, [ 'audio' ]);

        expect(effects.filter(Boolean)).toEqual([]);
        expect(store.dispatch).toHaveBeenCalledWith({
            type: 'SET_NOISE_SUPPRESSION_ENABLED',
            enabled: false
        });
    });

    it('does not build noise suppression for a video-only track', async () => {
        const store = makeStore({ background: false, noiseSuppression: true });
        const effects = await loadEffects(store, [ 'video' ]);

        expect(effects.filter(Boolean)).toEqual([]);
        expect(store.dispatch).not.toHaveBeenCalled();
    });
});
