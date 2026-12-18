// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import BackgroundFrameProcessor from './BackgroundFrameProcessor';
import { BackendType, DeviceTier } from './DeviceTierDetector';
import WorkerSegmentationBackend from './backend/WorkerSegmentationBackend';

function createProcessor() {
    const backend = new WorkerSegmentationBackend({
        backend: BackendType.TFLITE,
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
});
