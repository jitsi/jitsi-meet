// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createVirtualBackgroundEffect } from './index';

const mocks = vi.hoisted(() => {
    return {
        dispose: vi.fn(),
        init: vi.fn(),
        isBackgroundTypeSupported: vi.fn()
    };
});

vi.mock('../../analytics/AnalyticsEvents', () => ({ createVirtualBackgroundV2FailedEvent: vi.fn(() => ({})) }));
vi.mock('../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../notifications/actions', () => ({}));
vi.mock('../../virtual-background/functions', () => ({ isBackgroundTypeSupported: mocks.isBackgroundTypeSupported }));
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

beforeEach(() => {
    vi.clearAllMocks();
    mocks.init.mockResolvedValue(undefined);
    mocks.isBackgroundTypeSupported.mockReturnValue(true);
    vi.stubGlobal('MediaStreamTrack', class {
        getSettings() {
            return {};
        }
    });
    vi.stubGlobal('APP', { store: { getState: () => ({ 'features/base/config': {} }) } });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('createVirtualBackgroundEffect', () => {
    it('disposes an effect that fails to initialize', async () => {
        mocks.init.mockRejectedValue(new Error('Inference worker init error'));

        await expect(createVirtualBackgroundEffect({ backgroundType: 'blur' } as any)).rejects.toThrow();

        expect(mocks.dispose).toHaveBeenCalledTimes(1);
    });

    it('rejects a background this browser cannot draw', async () => {
        mocks.isBackgroundTypeSupported.mockReturnValue(false);

        await expect(createVirtualBackgroundEffect({ backgroundType: 'blur' }))
            .rejects.toThrow('blur background is not supported by this browser');
        expect(mocks.isBackgroundTypeSupported).toHaveBeenCalledWith(expect.anything(), 'blur');
        expect(mocks.init).not.toHaveBeenCalled();
    });

    it('builds the V2 effect for a supported background', async () => {
        await expect(createVirtualBackgroundEffect({ backgroundType: 'image' })).resolves.toBeDefined();
    });
});
