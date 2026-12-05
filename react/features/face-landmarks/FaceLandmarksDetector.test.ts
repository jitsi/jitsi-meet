// @vitest-environment jsdom

import { AnyAction } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';

import { ADD_FACE_LANDMARKS } from './actionTypes';
import { NO_DETECTION } from './constants';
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
     * Keeps the instance the detector created.
     */
    constructor() {
        FakeWorker.instance = this;
    }

    /**
     * Drops what the detector sends.
     *
     * @returns {void}
     */
    postMessage() {
        // The test answers through reply().
    }

    /**
     * Answers the detector as the worker would.
     *
     * @param {Object} data - The detection result.
     * @returns {void}
     */
    reply(data: { faceCount: number; faceExpression?: { expression: string; }; }) {
        this.onmessage?.({ data });
    }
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
    vi.stubGlobal('APP', { API: { notifyFaceLandmarkDetected: vi.fn() } });
    URL.createObjectURL = () => 'blob:face-landmarks-worker';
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
        FakeWorker.instance?.reply({
            faceCount: 1,
            faceExpression: { expression: 'happy' }
        });

        // No face in the last frames before the camera is turned off; too few for a run without a face.
        for (let i = 0; i < 3; i++) {
            await nextFrame();
            FakeWorker.instance?.reply({ faceCount: 0 });
        }
        detector.stopDetection(store);

        await vi.advanceTimersByTimeAsync(TEN_MINUTES);

        const restartedAt = Date.now();

        detector.startDetection(store, track);

        // No face in the first frames after the camera is turned on again, enough for a run without a face.
        for (let i = 0; i < 5; i++) {
            await nextFrame();
            FakeWorker.instance?.reply({ faceCount: 0 });
        }
        await nextFrame();
        FakeWorker.instance?.reply({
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
        FakeWorker.instance?.reply({
            faceCount: 1,
            faceExpression: { expression: 'happy' }
        });
        await nextFrame();
        detector.stopDetection(store);

        // The worker was still busy with the last frame when the camera was turned off.
        FakeWorker.instance?.reply({
            faceCount: 1,
            faceExpression: { expression: 'neutral' }
        });

        await vi.advanceTimersByTimeAsync(TEN_MINUTES);

        const restartedAt = Date.now();

        detector.startDetection(store, track);
        await nextFrame();
        FakeWorker.instance?.reply({
            faceCount: 1,
            faceExpression: { expression: 'sad' }
        });
        await nextFrame();
        FakeWorker.instance?.reply({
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
});
