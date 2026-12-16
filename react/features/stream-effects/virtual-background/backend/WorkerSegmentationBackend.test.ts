import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendType, DeviceTier } from '../DeviceTierDetector';

import WorkerSegmentationBackend from './WorkerSegmentationBackend';

vi.mock('../../../base/util/helpers', () => ({ getBaseUrl: () => 'https://meet.example.com/' }));
vi.mock('../../../virtual-background/logger', () => ({ default: { debug: vi.fn(), warn: vi.fn() } }));

class MockWorker extends EventTarget {
    postMessage = vi.fn();
    terminate = vi.fn();
}

const makeBitmap = () => ({ close: vi.fn() }) as unknown as ImageBitmap;

describe('WorkerSegmentationBackend', () => {
    let backend: WorkerSegmentationBackend;
    let worker: MockWorker;

    const send = (data: object) => worker.dispatchEvent(new MessageEvent('message', { data }));

    beforeEach(async () => {
        vi.useFakeTimers();
        worker = new MockWorker();
        vi.stubGlobal('Worker', vi.fn(function() {
            return worker;
        }));
        vi.stubGlobal('window', { URL });
        vi.stubGlobal('ImageData', vi.fn(function(data: Uint8ClampedArray, width: number, height: number) {
            return { data, height, width };
        }));

        backend = new WorkerSegmentationBackend({
            backend: BackendType.TFLITE,
            hardwareTier: DeviceTier.LOW,
            segHeight: 144,
            segWidth: 256,
            targetFps: 30,
            tier: DeviceTier.LOW
        });

        const init = backend.init();

        send({ backend: BackendType.TFLITE, type: 'init_done' });
        await init;
    });

    afterEach(async () => {
        await backend.stop();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('ends an inference that never receives a reply', async () => {
        const bitmap = makeBitmap();
        const onResult = vi.fn();

        backend.infer(bitmap).then(onResult);
        expect(worker.postMessage).toHaveBeenLastCalledWith({ bitmap, type: 'infer' }, [ bitmap ]);

        await vi.advanceTimersByTimeAsync(10_000);

        expect(onResult).toHaveBeenCalledExactlyOnceWith(null);
        expect(worker.terminate).toHaveBeenCalledOnce();
        expect(bitmap.close).not.toHaveBeenCalled();

        const nextBitmap = makeBitmap();

        await expect(backend.infer(nextBitmap)).resolves.toBeNull();
        expect(nextBitmap.close).toHaveBeenCalledOnce();
        expect(worker.postMessage).toHaveBeenCalledTimes(2);
    });

    it.each([ 'error', 'messageerror' ])('ends inference immediately on a worker %s event', async eventType => {
        const onResult = vi.fn();

        backend.infer(makeBitmap()).then(onResult);
        worker.dispatchEvent(new Event(eventType));
        await Promise.resolve();

        expect(onResult).toHaveBeenCalledExactlyOnceWith(null);
        expect(worker.terminate).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(10_000);
        expect(worker.terminate).toHaveBeenCalledOnce();
    });

    it('reuses the worker after a reported inference error and clears completed deadlines', async () => {
        const failed = backend.infer(makeBitmap());

        send({ error: 'Inference failed', type: 'infer_error' });
        await expect(failed).resolves.toBeNull();

        const next = backend.infer(makeBitmap());
        const data = new Uint8ClampedArray([ 255, 0, 0, 255 ]);

        send({ data, height: 1, type: 'mask', width: 1 });
        await expect(next).resolves.toEqual({ data, height: 1, width: 1 });
        await vi.advanceTimersByTimeAsync(10_000);
        expect(worker.terminate).not.toHaveBeenCalled();
    });

    it('declines a second frame while the first inference is pending', async () => {
        const first = backend.infer(makeBitmap());
        const second = makeBitmap();

        await expect(backend.infer(second)).resolves.toBeNull();
        expect(second.close).toHaveBeenCalledOnce();
        expect(worker.postMessage).toHaveBeenCalledTimes(2);

        const data = new Uint8ClampedArray([ 255, 0, 0, 255 ]);

        send({ data, height: 1, type: 'mask', width: 1 });
        await expect(first).resolves.toEqual({ data, height: 1, width: 1 });
    });

    it('settles an in-flight inference when stopped', async () => {
        const pending = backend.infer(makeBitmap());

        await backend.stop();
        await expect(pending).resolves.toBeNull();
        await vi.advanceTimersByTimeAsync(10_000);
        expect(worker.terminate).toHaveBeenCalledOnce();
    });

    it('closes the bitmap when posting a frame throws before transfer', async () => {
        const bitmap = makeBitmap();

        worker.postMessage.mockImplementationOnce(() => {
            throw new DOMException('Cannot transfer frame', 'DataCloneError');
        });

        await expect(backend.infer(bitmap)).resolves.toBeNull();
        expect(bitmap.close).toHaveBeenCalledOnce();
    });
});
