// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import BackgroundFrameProcessor from './BackgroundFrameProcessor';
import { BackendType, DeviceTier } from './DeviceTierDetector';
import WorkerSegmentationBackend from './backend/WorkerSegmentationBackend';

function createProcessor(backendType = BackendType.TFLITE, temporalBlendRatio?: number) {
    const backend = new WorkerSegmentationBackend({
        backend: backendType,
        hardwareTier: DeviceTier.LOW,
        segHeight: 144,
        segWidth: 256,
        targetFps: 15,
        tier: DeviceTier.LOW
    });
    const processor = new BackgroundFrameProcessor({
        backend,
        compositor: {
            composite: vi.fn(),
            dispose: vi.fn(),
            isAvailable: true,
            outputCanvas: document.createElement('canvas'),
            resize: vi.fn()
        },
        vbConfig: { temporalBlendRatio },
        virtualBackground: {
            backgroundType: 'blur',
            blurValue: 25
        }
    });

    return {
        backend,
        processor
    };
}

function smooth(processor: BackgroundFrameProcessor, ...values: number[]) {
    let result = 0;

    for (const value of values) {
        const mask = { data: new Uint8ClampedArray([ value, 0, 0, value ]), height: 1, width: 1 } as ImageData;

        result = processor._applyMaskEMA(mask).data[0];
    }

    return result;
}

describe('BackgroundFrameProcessor', () => {
    it('deduplicates concurrent init() calls', async () => {
        const { backend, processor } = createProcessor();
        const backendInitSpy = vi.spyOn(backend, 'init')
            .mockImplementation(() => new Promise<void>(resolve => setTimeout(resolve, 10)));

        await Promise.all([ processor.init(), processor.init() ]);

        expect(backendInitSpy).toHaveBeenCalledTimes(1);
    });

    it('clears _initPromise on failure so a subsequent init() retries and resolves', async () => {
        const { backend, processor } = createProcessor();
        const backendInitSpy = vi.spyOn(backend, 'init')
            .mockRejectedValueOnce(new Error('Init failed'))
            .mockResolvedValueOnce(undefined);

        const first = processor.init();
        const second = processor.init();

        await expect(first).rejects.toThrow('Init failed');
        await expect(second).rejects.toThrow('Init failed');
        expect(backendInitSpy).toHaveBeenCalledTimes(1);

        await expect(processor.init()).resolves.toBeUndefined();
        expect(backendInitSpy).toHaveBeenCalledTimes(2);
    });

    it('smooths small mask changes strongly and large ones lightly on GPU tiers', () => {
        expect(smooth(createProcessor(BackendType.WEBGPU).processor, 200, 160)).toBe(194);
        expect(smooth(createProcessor(BackendType.WEBGPU).processor, 250, 0)).toBe(75);
        expect(smooth(createProcessor(BackendType.WEBGPU).processor, 0, 250)).toBe(175);
    });

    it('smooths all mask changes equally on the LOW tier', () => {
        expect(smooth(createProcessor().processor, 200, 160)).toBe(190);
        expect(smooth(createProcessor().processor, 200, 0)).toBe(150);
    });

    it('never smooths motion more than the configured ratio', () => {
        expect(smooth(createProcessor(BackendType.WEBGPU, 0).processor, 200, 0)).toBe(0);
        expect(smooth(createProcessor(BackendType.WEBGPU, 0.5).processor, 200, 0)).toBe(60);
    });
});
