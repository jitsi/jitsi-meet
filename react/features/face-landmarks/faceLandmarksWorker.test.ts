import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DETECT_FACE, INIT_WORKER } from './constants';

const { detect } = vi.hoisted(() => {
    return {
        detect: vi.fn()
    };
});

vi.mock('./FaceLandmarksHelper', () => {
    return {
        HumanHelper: class {
            detect = detect;
            getDetectionInProgress = () => false;
        }
    };
});

const postMessage = vi.fn();

/**
 * Sends a message to the worker as the detector does.
 *
 * @param {Object} data - The message.
 * @returns {Promise<void>}
 */
function send(data: Object) {
    return (globalThis as unknown as { onmessage: (event: { data: Object; }) => Promise<void>; })
        .onmessage({ data });
}

beforeEach(async () => {
    // The worker's globals.
    vi.stubGlobal('onmessage', null);
    vi.stubGlobal('self', { postMessage });
    postMessage.mockReset();
    detect.mockReset();

    vi.resetModules();
    await import('./faceLandmarksWorker');
    await send({
        type: INIT_WORKER,
        baseUrl: '',
        detectionTypes: []
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('faceLandmarksWorker', () => {
    it('answers each frame with the detection run it was sent for', async () => {
        detect.mockResolvedValueOnce({ faceCount: 1 });
        await send({
            type: DETECT_FACE,
            image: {},
            runId: 1,
            threshold: 10
        });

        detect.mockResolvedValueOnce({ faceCount: 0 });
        await send({
            type: DETECT_FACE,
            image: {},
            runId: 2,
            threshold: 10
        });

        expect(postMessage.mock.calls).toEqual([
            [ {
                faceCount: 1,
                runId: 1
            } ],
            [ {
                faceCount: 0,
                runId: 2
            } ]
        ]);
    });
});
