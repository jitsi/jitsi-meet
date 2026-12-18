import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toggleBackgroundEffect } from './actions';

const mocks = vi.hoisted(() => ({ createVirtualBackgroundEffect: vi.fn() }));

vi.mock('../notifications/actions', () => ({ showWarningNotification: () => ({ type: 'NOTIFICATION' }) }));
vi.mock('../stream-effects/virtual-background', () => mocks);
vi.mock('./logger', () => ({ default: { error: vi.fn(), warn: vi.fn() } }));

const getState = () => ({ 'features/virtual-background': {} }) as any;
const enable = (track: object) =>
    toggleBackgroundEffect({ backgroundEffectEnabled: true } as any, track)(vi.fn() as any, getState);

describe('toggleBackgroundEffect', () => {
    const effect = { dispose: vi.fn(), initPromise: Promise.resolve(), onInferenceFailure: null };

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.createVirtualBackgroundEffect.mockResolvedValue(effect);
    });

    it('leaves an applied effect to its track', async () => {
        const track = { setEffect: vi.fn(() => Promise.resolve()) };

        await enable(track);

        expect(track.setEffect).toHaveBeenCalledExactlyOnceWith(effect);
        expect(effect.dispose).not.toHaveBeenCalled();
    });

    it('disposes an effect that the track rejects', async () => {
        await enable({ setEffect: vi.fn(() => Promise.reject(new Error('setEffect already in progress!'))) });

        expect(effect.dispose).toHaveBeenCalledTimes(1);
    });

    it('disposes the effect when the track was disposed while the effect was loading', async () => {
        const track = { disposed: false, setEffect: vi.fn() };

        mocks.createVirtualBackgroundEffect.mockImplementation(() => {
            track.disposed = true;

            return Promise.resolve(effect);
        });

        await enable(track);

        expect(track.setEffect).not.toHaveBeenCalled();
        expect(effect.dispose).toHaveBeenCalledTimes(1);
    });
});
