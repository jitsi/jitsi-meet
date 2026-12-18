// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import InsertableStreamsPipeline from './InsertableStreamsPipeline';

vi.mock('../../../virtual-background/logger', () => ({ default: { debug: vi.fn(), error: vi.fn() } }));
vi.mock('../BackgroundFrameProcessor', () => ({ default: class {} }));

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('InsertableStreamsPipeline', () => {
    it('does not write the raw camera frame when it is stopped while the frame is processed', async () => {
        const frame = { close: vi.fn(), timestamp: 1 };
        const write = vi.fn(() => Promise.resolve());
        const releaseLock = vi.fn();
        const { promise: result, resolve } = Promise.withResolvers<null>();
        const processFrame = vi.fn(() => result);

        vi.stubGlobal('MediaStreamTrackProcessor', class {
            readable = {
                getReader: () => {
                    return {
                        cancel: () => Promise.resolve(),
                        read: vi.fn(() => Promise.resolve({ done: true }))
                            .mockResolvedValueOnce({ done: false, value: frame } as any)
                    };
                }
            };
        });
        vi.stubGlobal('MediaStreamTrackGenerator', class {
            getSettings = () => ({});
            writable = { getWriter: () => ({ releaseLock, write }) };
        });
        vi.stubGlobal('MediaStream', class {});

        const pipeline = new InsertableStreamsPipeline();
        const camera = { getSettings: () => ({ height: 720, width: 1280 }) };

        pipeline.start({ getVideoTracks: () => [ camera ] } as any, { processFrame } as any);
        await vi.waitFor(() => expect(processFrame).toHaveBeenCalled());

        pipeline.stop();

        // What a disposed processor returns for the frame in flight.
        resolve(null);
        await vi.waitFor(() => expect(releaseLock).toHaveBeenCalled());

        expect(write).not.toHaveBeenCalled();
        expect(frame.close).toHaveBeenCalledTimes(1);
    });
});
