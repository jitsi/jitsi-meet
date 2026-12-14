// @vitest-environment jsdom

import { AnyAction } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';

import { ADD_FACE_LANDMARKS } from './actionTypes';
import { DETECT_FACE, FACE_LANDMARKS_DETECTION_ERROR_THRESHOLD, NO_DETECTION } from './constants';
import { FaceLandmarks } from './types';

const { DETECTION_INTERVAL } = vi.hoisted(() => {
    return {

        /**
         * How often a frame is sent to the worker, in milliseconds.
         */
        DETECTION_INTERVAL: 1000
    };
});

vi.mock('image-capture', () => ({}));
vi.mock('../base/environment/utils', () => ({ isMobileBrowser: () => false }));
vi.mock('../base/tracks/functions', () => ({ getLocalVideoTrack: () => undefined }));
vi.mock('../base/util/helpers', () => ({ getBaseUrl: () => '' }));
vi.mock('./functions', () => ({
    getDetectionInterval: () => DETECTION_INTERVAL,
    sendFaceExpressionsWebhook: vi.fn()
}));
vi.mock('./logger', () => ({
    default: {
        debug: vi.fn(),
        info: vi.fn(),
        log: vi.fn(),
        warn: vi.fn()
    }
}));

/**
 * Ten minutes, in milliseconds.
 */
const TEN_MINUTES = 10 * 60 * 1000;

/**
 * The worker the detector creates, which the test answers for.
 */
class FakeWorker {
    static instance: FakeWorker | undefined;

    onmessage: ((event: { data: unknown; }) => void) | null = null;

    /**
     * The frames sent for detection and not answered yet, oldest first.
     */
    pendingFrames: Array<{ runId?: number; }> = [];

    /**
     * How many frames were sent for detection.
     */
    sentFrames = 0;

    /**
     * Keeps the instance the detector created.
     */
    constructor() {
        FakeWorker.instance = this;
    }

    /**
     * Keeps the frames the detector sends, for reply() to answer.
     *
     * @param {Object} message - The message.
     * @returns {void}
     */
    postMessage(message: { runId?: number; type: string; }) {
        if (message.type === DETECT_FACE) {
            this.pendingFrames.push(message);
            this.sentFrames++;
        }
    }

    /**
     * Answers the oldest frame not answered yet as the worker would, with the run id the frame was sent with.
     *
     * @param {Object} data - The detection result.
     * @param {boolean} echoRunId - False to answer as a worker from an older build, which sends no run id.
     * @returns {void}
     */
    reply(data: { faceCount: number; faceExpression?: { expression: string; }; }, echoRunId = true) {
        const sentFrame = this.pendingFrames.shift();

        if (!sentFrame) {
            throw new Error('No frame to answer');
        }

        this.onmessage?.({
            data: echoRunId ? {
                ...data,
                runId: sentFrame.runId
            } : data
        });
    }
}

/**
 * The worker the detector created.
 *
 * @returns {FakeWorker}
 */
function worker(): FakeWorker {
    if (!FakeWorker.instance) {
        throw new Error('No worker');
    }

    return FakeWorker.instance;
}

const grabFrame = vi.fn();

/**
 * Grabs the frames of the camera; the test decides whether a frame can be grabbed.
 */
class FakeImageCapture {
    track = { readyState: 'live' };

    /**
     * Grabs a frame.
     *
     * @returns {Promise}
     */
    grabFrame() {
        return grabFrame();
    }
}

/**
 * A grabbed frame.
 *
 * @returns {Object}
 */
function frame() {
    return {
        close: vi.fn(),
        height: 720,
        width: 1280
    };
}

/**
 * A frame grab that the test settles when it wants to.
 *
 * @returns {Object}
 */
function pendingGrab() {
    let resolve: (value: ReturnType<typeof frame>) => void = () => undefined;
    let reject: (reason: Error) => void = () => undefined;
    const promise = new Promise<ReturnType<typeof frame>>((res, rej) => {
        resolve = res;
        reject = rej;
    });

    grabFrame.mockImplementationOnce(() => promise);

    return {
        reject,
        resolve
    };
}

const track = {
    jitsiTrack: {
        getOriginalStream: () => {
            return {
                getVideoTracks: () => [ {} ]
            };
        },
        isMuted: () => false
    }
};

let detector: typeof import('./FaceLandmarksDetector').default;
let dispatch: ReturnType<typeof vi.fn>;
let notifyFaceLandmarkDetected: ReturnType<typeof vi.fn>;
let store: IStore;

/**
 * Lets the detection interval fire once and the frame it grabs settle.
 *
 * @returns {Promise<void>}
 */
function nextFrame() {
    return vi.advanceTimersByTimeAsync(DETECTION_INTERVAL);
}

/**
 * Lets what a settled frame grab started run, without letting the detection interval fire.
 *
 * @returns {Promise<void>}
 */
function settle() {
    return vi.advanceTimersByTimeAsync(0);
}

/**
 * Stops and starts the detection again at once, as a quick mute and unmute of the camera does.
 *
 * @returns {void}
 */
function restart() {
    detector.stopDetection(store);
    detector.startDetection(store, track);
}

/**
 * Makes every frame grab from now on fail.
 *
 * @returns {void}
 */
function failFrames() {
    grabFrame.mockImplementation(() => Promise.reject(new Error('The track is not ready')));
}

/**
 * The face expression segments the detector reported.
 *
 * @returns {Array<FaceLandmarks>}
 */
function reportedSegments(): FaceLandmarks[] {
    return dispatch.mock.calls
        .map(([ action ]: AnyAction[]) => action)
        .filter(action => action.type === ADD_FACE_LANDMARKS)
        .map(action => action.faceLandmarks);
}

beforeEach(async () => {
    vi.useFakeTimers({ now: 0 });

    // The detector is created when its module is loaded, and uses a canvas only without OffscreenCanvas.
    vi.stubGlobal('OffscreenCanvas', class {});
    vi.stubGlobal('ImageCapture', FakeImageCapture);
    vi.stubGlobal('Worker', FakeWorker);
    notifyFaceLandmarkDetected = vi.fn();
    vi.stubGlobal('APP', { API: { notifyFaceLandmarkDetected } });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:face-landmarks-worker');
    grabFrame.mockReset();
    grabFrame.mockImplementation(() => Promise.resolve(frame()));

    dispatch = vi.fn();
    store = {
        dispatch,
        getState: () => {
            return {
                'features/base/config': {
                    faceLandmarks: {
                        enableFaceExpressionsDetection: true
                    }
                },
                'features/base/tracks': []
            };
        }
    } as unknown as IStore;

    // A new detector for every test.
    vi.resetModules();
    detector = (await import('./FaceLandmarksDetector')).default;
    detector.init(store);
});

afterEach(() => {
    detector.stopDetection(store);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('FaceLandmarksDetector', () => {
    it('gives a restarted detection the same tolerance for frames that fail', async () => {
        // The frames fail until the detection gives up.
        grabFrame.mockImplementation(() => Promise.reject(new Error('The track is not ready')));
        detector.startDetection(store, track);

        for (let i = 0; i < 10; i++) {
            await nextFrame();
        }

        expect(grabFrame).toHaveBeenCalledTimes(5);

        // The camera comes back: its first frame fails while it starts, the next ones are fine.
        grabFrame.mockReset();
        grabFrame.mockImplementationOnce(() => Promise.reject(new Error('The track is not ready')));
        grabFrame.mockImplementation(() => Promise.resolve(frame()));
        detector.startDetection(store, track);

        for (let i = 0; i < 3; i++) {
            await nextFrame();
        }

        expect(grabFrame).toHaveBeenCalledTimes(3);
    });

    it('does not start a run without a face before the camera was turned off', async () => {
        detector.startDetection(store, track);

        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'happy' }
        });

        // No face in the last frames before the camera is turned off; too few for a run without a face.
        for (let i = 0; i < 3; i++) {
            await nextFrame();
            worker().reply({ faceCount: 0 });
        }
        detector.stopDetection(store);

        await vi.advanceTimersByTimeAsync(TEN_MINUTES);

        const restartedAt = Date.now();

        detector.startDetection(store, track);

        // No face in the first frames after the camera is turned on again, enough for a run without a face.
        for (let i = 0; i < 5; i++) {
            await nextFrame();
            worker().reply({ faceCount: 0 });
        }
        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'neutral' }
        });

        // The run without a face is the one after the camera was turned on again.
        expect(reportedSegments()).toEqual([
            {
                duration: 3 * DETECTION_INTERVAL,
                faceExpression: 'happy',
                timestamp: DETECTION_INTERVAL
            },
            {
                duration: 5 * DETECTION_INTERVAL,
                faceExpression: NO_DETECTION,
                timestamp: restartedAt + DETECTION_INTERVAL
            }
        ]);
    });

    it('ignores a detection which comes back after the camera was turned off', async () => {
        detector.startDetection(store, track);

        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'happy' }
        });
        await nextFrame();
        detector.stopDetection(store);

        // The worker was still busy with the last frame when the camera was turned off.
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'neutral' }
        });

        await vi.advanceTimersByTimeAsync(TEN_MINUTES);

        const restartedAt = Date.now();

        detector.startDetection(store, track);
        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'sad' }
        });
        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'happy' }
        });

        // Nothing is reported for the time the camera was off.
        expect(reportedSegments()).toEqual([
            {
                duration: DETECTION_INTERVAL,
                faceExpression: 'happy',
                timestamp: DETECTION_INTERVAL
            },
            {
                duration: DETECTION_INTERVAL,
                faceExpression: 'sad',
                timestamp: restartedAt + DETECTION_INTERVAL
            }
        ]);
    });

    it('ignores a detection of the previous run which comes back after a quick restart', async () => {
        detector.startDetection(store, track);

        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'happy' }
        });

        // The worker is still busy with the next frame when the camera is muted and unmuted.
        await nextFrame();
        await vi.advanceTimersByTimeAsync(DETECTION_INTERVAL / 2);

        const restartedAt = Date.now();

        restart();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'neutral' }
        });

        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'sad' }
        });
        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'happy' }
        });

        // The restarted run's first expression is its own.
        expect(reportedSegments()).toEqual([
            {
                duration: restartedAt - DETECTION_INTERVAL,
                faceExpression: 'happy',
                timestamp: DETECTION_INTERVAL
            },
            {
                duration: DETECTION_INTERVAL,
                faceExpression: 'sad',
                timestamp: restartedAt + DETECTION_INTERVAL
            }
        ]);
    });

    it('ignores a frame without a face of the previous run which comes back after a quick restart', async () => {
        detector.startDetection(store, track);

        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'happy' }
        });

        // The worker is still busy with the next frame when the camera is muted and unmuted.
        await nextFrame();
        await vi.advanceTimersByTimeAsync(DETECTION_INTERVAL / 2);

        const restartedAt = Date.now();

        restart();
        worker().reply({ faceCount: 0 });

        for (let i = 0; i < 5; i++) {
            await nextFrame();
            worker().reply({ faceCount: 0 });
        }
        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'neutral' }
        });

        // The run without a face starts with the restarted run's first frame.
        expect(reportedSegments()).toEqual([
            {
                duration: restartedAt - DETECTION_INTERVAL,
                faceExpression: 'happy',
                timestamp: DETECTION_INTERVAL
            },
            {
                duration: 5 * DETECTION_INTERVAL,
                faceExpression: NO_DETECTION,
                timestamp: restartedAt + DETECTION_INTERVAL
            }
        ]);
    });

    it('does not send a frame grabbed after the detection stopped', async () => {
        const grab = pendingGrab();

        detector.startDetection(store, track);
        await nextFrame();
        detector.stopDetection(store);

        const grabbed = frame();

        grab.resolve(grabbed);
        await settle();

        expect(worker().sentFrames).toBe(0);
        expect(grabbed.close).toHaveBeenCalled();
    });

    it('does not send a frame of the previous run grabbed after a quick restart', async () => {
        const grab = pendingGrab();

        detector.startDetection(store, track);
        await nextFrame();

        const restartedAt = Date.now();

        restart();

        const grabbed = frame();

        grab.resolve(grabbed);
        await settle();

        expect(worker().sentFrames).toBe(0);
        expect(grabbed.close).toHaveBeenCalled();

        // The restarted run's own frames are sent and their detections reported.
        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'happy' }
        });
        await nextFrame();
        worker().reply({
            faceCount: 1,
            faceExpression: { expression: 'sad' }
        });

        expect(worker().sentFrames).toBe(2);
        expect(reportedSegments()).toEqual([
            {
                duration: DETECTION_INTERVAL,
                faceExpression: 'happy',
                timestamp: restartedAt + DETECTION_INTERVAL
            }
        ]);
    });

    it('does not let a frame of the previous run clear the errors of a quick restart', async () => {
        const grab = pendingGrab();

        detector.startDetection(store, track);
        await nextFrame();
        restart();

        // The restarted run's frames fail up to the threshold.
        failFrames();
        for (let i = 0; i < FACE_LANDMARKS_DETECTION_ERROR_THRESHOLD; i++) {
            await nextFrame();
        }

        grab.resolve(frame());
        await settle();

        // One more failed frame, and the restarted run gives up.
        for (let i = 0; i < 5; i++) {
            await nextFrame();
        }

        expect(grabFrame).toHaveBeenCalledTimes(1 + FACE_LANDMARKS_DETECTION_ERROR_THRESHOLD + 1);
    });

    it('does not count a failed frame of the previous run against a quick restart', async () => {
        const grab = pendingGrab();

        detector.startDetection(store, track);
        await nextFrame();
        restart();

        // The restarted run's frames fail until one more failed frame would be tolerated.
        failFrames();
        for (let i = 0; i < FACE_LANDMARKS_DETECTION_ERROR_THRESHOLD - 1; i++) {
            await nextFrame();
        }

        grab.reject(new Error('The track ended'));
        await settle();

        // That failed frame is tolerated, and the frames are fine again after it.
        await nextFrame();
        grabFrame.mockImplementation(() => Promise.resolve(frame()));
        for (let i = 0; i < 3; i++) {
            await nextFrame();
        }

        expect(grabFrame).toHaveBeenCalledTimes(1 + FACE_LANDMARKS_DETECTION_ERROR_THRESHOLD + 3);
    });

    it('does not let a failed frame of the previous run stop a quick restart', async () => {
        const grab = pendingGrab();

        detector.startDetection(store, track);
        await nextFrame();
        restart();

        // The restarted run's frames fail up to the threshold, and are fine again after it.
        failFrames();
        for (let i = 0; i < FACE_LANDMARKS_DETECTION_ERROR_THRESHOLD; i++) {
            await nextFrame();
        }
        grabFrame.mockImplementation(() => Promise.resolve(frame()));

        grab.reject(new Error('The track ended'));
        await settle();

        for (let i = 0; i < 3; i++) {
            await nextFrame();
        }

        expect(grabFrame).toHaveBeenCalledTimes(1 + FACE_LANDMARKS_DETECTION_ERROR_THRESHOLD + 3);
    });

    describe('with a cached worker from an older build, which sends no run id', () => {
        it('takes its replies while the detection is active', async () => {
            detector.startDetection(store, track);

            await nextFrame();
            worker().reply({
                faceCount: 1,
                faceExpression: { expression: 'happy' }
            }, false);
            for (let i = 0; i < 5; i++) {
                await nextFrame();
                worker().reply({ faceCount: 0 }, false);
            }
            await nextFrame();
            worker().reply({
                faceCount: 1,
                faceExpression: { expression: 'sad' }
            }, false);

            expect(reportedSegments()).toEqual([
                {
                    duration: DETECTION_INTERVAL,
                    faceExpression: 'happy',
                    timestamp: DETECTION_INTERVAL
                },
                {
                    duration: 5 * DETECTION_INTERVAL,
                    faceExpression: NO_DETECTION,
                    timestamp: 2 * DETECTION_INTERVAL
                }
            ]);
            expect(notifyFaceLandmarkDetected).toHaveBeenCalledTimes(2);
        });

        it('ignores its reply after the detection stopped', async () => {
            detector.startDetection(store, track);

            await nextFrame();
            worker().reply({
                faceCount: 1,
                faceExpression: { expression: 'happy' }
            }, false);
            await nextFrame();
            detector.stopDetection(store);

            // The worker was still busy with the last frame when the camera was turned off.
            worker().reply({
                faceCount: 1,
                faceExpression: { expression: 'neutral' }
            }, false);

            expect(reportedSegments()).toEqual([
                {
                    duration: DETECTION_INTERVAL,
                    faceExpression: 'happy',
                    timestamp: DETECTION_INTERVAL
                }
            ]);
            expect(notifyFaceLandmarkDetected).toHaveBeenCalledTimes(1);
        });
    });
});
