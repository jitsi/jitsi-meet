// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';

import { createVirtualBackgroundEffect } from './index';

const mocks = vi.hoisted(() => {
    return {
        dispose: vi.fn(),
        init: vi.fn(() => Promise.reject(new Error('Inference worker init error')))
    };
});

vi.mock('../../analytics/AnalyticsEvents', () => ({ createVirtualBackgroundV2FailedEvent: vi.fn(() => ({})) }));
vi.mock('../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../notifications/actions', () => ({}));
vi.mock('../../virtual-background/functions', () => ({}));
vi.mock('../../virtual-background/logger', () => ({ default: { info: vi.fn() } }));
vi.mock('./DeviceTierDetector', () => ({ detectDeviceTier: () => Promise.resolve({}) }));
vi.mock('./JitsiStreamBackgroundEffect', () => {
    return {
        default: class {
            dispose = mocks.dispose;
            init = mocks.init;
        }
    };
});
vi.mock('./vendor/tflite/tflite', () => ({ default: vi.fn() }));
vi.mock('./vendor/tflite/tflite-simd', () => ({ default: vi.fn() }));

it('disposes an effect that fails to initialize', async () => {
    vi.stubGlobal('MediaStreamTrack', class {
        getSettings() {
            return {};
        }
    });
    vi.stubGlobal('APP', { store: { getState: () => ({ 'features/base/config': {} }) } });

    await expect(createVirtualBackgroundEffect({ backgroundType: 'blur' } as any)).rejects.toThrow();

    expect(mocks.dispose).toHaveBeenCalledTimes(1);
});
