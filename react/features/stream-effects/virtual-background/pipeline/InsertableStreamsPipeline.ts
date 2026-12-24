import logger from '../../../virtual-background/logger';
import BackgroundFrameProcessor from '../BackgroundFrameProcessor';

/**
 * Frame delivery pipeline using the Insertable Streams API.
 *
 * Reads {@code VideoFrame} objects from a {@code MediaStreamTrackProcessor}, passes them through
 * the processor, and writes the results to a {@code MediaStreamTrackGenerator}. No
 * {@code requestVideoFrameCallback} or keepalive Worker is needed — the readable stream delivers
 * frames directly from the camera regardless of tab visibility.
 */
export default class InsertableStreamsPipeline {
    _loop: Promise<void> = Promise.resolve();
    _outputCanvasElement: HTMLCanvasElement;
    _processor: BackgroundFrameProcessor | null = null;
    _trackGenerator: (MediaStreamTrack & { writable: WritableStream<VideoFrame>; }) | null = null;
    _trackProcessor: { readable: ReadableStream<VideoFrame>; } | null = null;
    _trackReader: ReadableStreamDefaultReader<VideoFrame> | null = null;

    /**
     * Creates a new insertable streams pipeline.
     */
    constructor() {
        // Output canvas is used as the composited-frame source for creating VideoFrames.
        // Size is set in start() when the input stream dimensions are known.
        this._outputCanvasElement = document.createElement('canvas');
        this._outputCanvasElement.getContext('2d');
    }

    /**
     * Returns true when the browser supports the insertable streams API.
     *
     * @returns {boolean}
     */
    static isSupported(): boolean {
        return 'MediaStreamTrackProcessor' in window
            && 'MediaStreamTrackGenerator' in window;
    }

    /**
     * Starts the insertable streams pipeline on the given input stream.
     *
     * @param {MediaStream} inputStream - Camera media stream.
     * @param {BackgroundFrameProcessor} processor - Per-frame processing callback.
     * @returns {MediaStream} Processed output stream via MediaStreamTrackGenerator.
     */
    start(inputStream: MediaStream, processor: BackgroundFrameProcessor): MediaStream {
        this._processor = processor;

        const firstVideoTrack = inputStream.getVideoTracks()[0];
        const { height, width } = firstVideoTrack.getSettings
            ? firstVideoTrack.getSettings()
            : firstVideoTrack.getConstraints();
        const videoWidth = parseInt(String(width), 10);
        const videoHeight = parseInt(String(height), 10);

        // Size the output canvas for the Canvas 2D compositor fallback.
        this._outputCanvasElement.width = videoWidth;
        this._outputCanvasElement.height = videoHeight;

        this._trackProcessor = new window.MediaStreamTrackProcessor(
            { track: firstVideoTrack, maxBufferSize: 2 }
        );
        this._trackGenerator = new window.MediaStreamTrackGenerator({ kind: 'video' });

        // Patch getSettings() on the generator so JitsiLocalTrack's constructor can read
        // dimensions immediately (before frames flow). MediaStreamTrackGenerator.getSettings()
        // returns {} until the first frame is written; this causes the constraint-caching code
        // in JitsiLocalTrack's constructor to crash. We proxy the input track's settings until
        // the generator has its own, making the IS path safe to pass to the constructor directly.
        // Any browser that supports IS also supports getSettings().
        const inputSettings = firstVideoTrack.getSettings();
        const generator = this._trackGenerator;
        const originalGetSettings = generator.getSettings.bind(generator);

        generator.getSettings = () => {
            const settings = originalGetSettings();

            // Once the generator reports its own width, stop proxying.
            if (settings.width) {
                return settings;
            }

            return { ...inputSettings, ...settings };
        };

        logger.debug('[InsertableStreamsPipeline] Using insertable streams path');

        // Start the async frame loop. The loop processes frames immediately
        // once the processor signals readiness via processFrame returning non-null.
        this._loop = this._runLoop(this._loop);

        return new MediaStream([ this._trackGenerator as MediaStreamTrack ]);
    }

    /**
     * Stops the pipeline and releases all I/O resources.
     *
     * @returns {Promise<void>}
     */
    async stop(): Promise<void> {
        this._processor = null;

        // Cancel the reader immediately so any VideoFrames buffered in the processor's
        // queue are flushed and closed, preventing "VideoFrame GC'd without close()" warnings.
        this._trackReader?.cancel().catch(() => undefined);
        this._trackReader = null;
        this._trackProcessor = null;
        this._trackGenerator = null;
    }

    /**
     * Drives the frame processing loop via the readable stream from the track processor.
     *
     * @private
     * @param {Promise<void>} previousLoop - The loop of the previous run, which can still have a frame in flight.
     * @returns {Promise<void>}
     */
    async _runLoop(previousLoop: Promise<void>): Promise<void> {
        const processor = this._trackProcessor;
        const generator = this._trackGenerator;

        if (!processor || !generator) {
            return;
        }

        // The pipeline can be stopped, and started again for another track, while this loop awaits.
        const isRunning = () => this._trackGenerator === generator;
        const reader = processor.readable.getReader();

        // Expose the reader so stop() can cancel it immediately, causing the pending
        // reader.read() to reject and the loop to exit without waiting for the next frame.
        this._trackReader = reader;
        const writer = generator.writable.getWriter();

        // Returns false if the writer is closed; the caller must break the loop to
        // avoid an infinite cycle of failed writes burning CPU on a dead generator.
        const tryWrite = async (f: VideoFrame, label: string): Promise<boolean> => {
            try {
                await writer.write(f);

                return true;
            } catch (err) {
                if (err instanceof DOMException && err.name === 'InvalidStateError') {
                    return false;
                }
                logger.error(label, err);

                return true;
            }
        };

        try {
            // The processor handles one frame at a time.
            await previousLoop;

            while (isRunning()) {
                const { value: frame, done } = await reader.read();

                if (done || !frame) {
                    break;
                }

                if (!this._processor) {
                    const alive = await tryWrite(frame, '[InsertableStreamsPipeline] Write error');

                    frame.close();
                    if (!alive) {
                        break;
                    }
                    continue;
                }

                let resultCanvas: HTMLCanvasElement | null = null;

                try {
                    resultCanvas = await this._processor.processFrame(frame);
                } catch (err) {
                    logger.error('[InsertableStreamsPipeline] Frame processing error', err);
                }

                // Stopped while the frame was in flight. A disposed processor returns no result for it, so
                // writing it would pass the raw camera frame through.
                if (!isRunning()) {
                    frame.close();
                    break;
                }

                let alive = true;

                if (resultCanvas) {
                    // Construct the frame outside the try so the catch path doesn't have a
                    // partially-initialised reference, and close it in finally so the frame is
                    // always released even when writer.write rejects.
                    const outFrame = new VideoFrame(
                        resultCanvas, { timestamp: frame.timestamp }
                    );

                    try {
                        alive = await tryWrite(outFrame, '[InsertableStreamsPipeline] Write error');
                    } finally {
                        outFrame.close();
                    }
                } else {
                    // Passthrough — write the raw frame to the generator.
                    alive = await tryWrite(frame, '[InsertableStreamsPipeline] Passthrough write error');
                }

                frame.close();
                if (!alive) {
                    break;
                }
            }
        } catch (err) {
            // When stop() cancels the reader, reader.read() rejects — that is expected.
            if (isRunning()) {
                logger.error('[InsertableStreamsPipeline] Loop error', err);
            }
        } finally {
            if (this._trackReader === reader) {
                this._trackReader = null;
            }

            // Cancel reader to flush any VideoFrames still buffered in the processor's queue.
            try {
                await reader.cancel();
            } catch { /* ignore — may have already been cancelled by stop() */ }

            writer.releaseLock();
        }
    }
}
