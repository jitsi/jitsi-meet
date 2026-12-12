// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../../app/types';

import loadEffects from './loadEffects.web';

const mocks = vi.hoisted(() => {
    return {
        createVirtualBackgroundEffect: vi.fn()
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
vi.mock('../../virtual-background/actions', () => ({ backgroundEffectFailed: vi.fn() }));
vi.mock('./functions.any', () => ({ getLocalJitsiVideoTrack: vi.fn() }));
vi.mock('./logger', () => ({ default: { debug: vi.fn(), error: vi.fn() } }));

const backgroundEffect = { kind: 'background' };

function makeStore({ background = true, noiseSuppression = false } = {}) {
    const state = {
        'features/base/config': {},
        'features/noise-suppression': { enabled: noiseSuppression },
        'features/virtual-background': { backgroundEffectEnabled: background }
    };

    return { dispatch: vi.fn(), getState: () => state } as unknown as IStore;
}

beforeEach(() => {
    mocks.createVirtualBackgroundEffect.mockReset();
    mocks.createVirtualBackgroundEffect.mockResolvedValue(backgroundEffect);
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

    it('builds only noise suppression for a microphone track', async () => {
        const effects = await loadEffects(makeStore({ noiseSuppression: true }), [ 'audio' ]);

        expect(effects.filter(Boolean)).toEqual([ expect.objectContaining({ kind: 'noise-suppression' }) ]);
    });
});
