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

    it('delivers frames again when it is restarted while a frame is still processed', async () => {
        const processed = [ Promise.withResolvers<null>(), Promise.withResolvers<null>() ];
        const processFrame = vi.fn();
        const generators: Record<'releaseLock' | 'write', ReturnType<typeof vi.fn>>[] = [];

        processed.forEach(({ promise }) => processFrame.mockReturnValueOnce(promise));

        // Every camera delivers a single frame and then waits for the reader to be cancelled.
        vi.stubGlobal('MediaStreamTrackProcessor', class {
            readable: any;

            constructor({ track }: any) {
                const { promise: cancelled, resolve: cancel } = Promise.withResolvers<{ done: boolean; }>();

                this.readable = {
                    getReader: () => {
                        return {
                            cancel: () => Promise.resolve(cancel({ done: true })),
                            read: vi.fn(() => cancelled)
                                .mockResolvedValueOnce({ done: false, value: track.frame } as any)
                        };
                    }
                };
            }
        });
        vi.stubGlobal('MediaStreamTrackGenerator', class {
            getSettings = () => ({});
            releaseLock = vi.fn();
            write = vi.fn(() => Promise.resolve());
            writable = { getWriter: () => this };

            constructor() {
                generators.push(this);
            }
        });
        vi.stubGlobal('MediaStream', class {});

        const [ first, second ] = [ 1, 2 ].map(timestamp => {
            return {
                frame: { close: vi.fn(), timestamp },
                getSettings: () => ({ height: 720, width: 1280 })
            };
        });
        const pipeline = new InsertableStreamsPipeline();
        const start = (camera: Object) =>
            pipeline.start({ getVideoTracks: () => [ camera ] } as any, { processFrame } as any);

        start(first);
        await vi.waitFor(() => expect(processFrame).toHaveBeenCalledWith(first.frame));

        // The camera is turned off and on again.
        pipeline.stop();
        start(second);
        await new Promise(resolve => setTimeout(resolve));

        // The processor handles one frame at a time.
        expect(processFrame).toHaveBeenCalledTimes(1);

        processed[0].resolve(null);
        await vi.waitFor(() => expect(processFrame).toHaveBeenCalledWith(second.frame));
        processed[1].resolve(null);
        await vi.waitFor(() => expect(generators[1].write).toHaveBeenCalledWith(second.frame));

        expect(generators[0].write).not.toHaveBeenCalled();
        expect(first.frame.close).toHaveBeenCalledTimes(1);

        // The restarted run can still be stopped.
        pipeline.stop();
        await vi.waitFor(() => expect(generators[1].releaseLock).toHaveBeenCalled());
    });
});
