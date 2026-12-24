import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
    mockDetector,
    mockGetCurrentConference,
    mockGetLocalParticipant,
    mockGetParticipantCount,
    mockSendFaceBoxToParticipants,
    mockSendFaceExpressionToParticipants
} = vi.hoisted(() => ({
    mockDetector: {
        init: vi.fn(),
        startDetection: vi.fn(),
        stopDetection: vi.fn()
    },
    mockGetCurrentConference: vi.fn(),
    mockGetLocalParticipant: vi.fn(() => ({ id: 'local-1' })),
    mockGetParticipantCount: vi.fn(() => 2),
    mockSendFaceBoxToParticipants: vi.fn(),
    mockSendFaceExpressionToParticipants: vi.fn()
}));

vi.mock('./FaceLandmarksDetector', () => ({
    default: mockDetector
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: mockGetCurrentConference
}));

vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: mockGetLocalParticipant,
    getParticipantCount: mockGetParticipantCount
}));

vi.mock('./functions', () => ({
    sendFaceBoxToParticipants: mockSendFaceBoxToParticipants,
    sendFaceExpressionToParticipants: mockSendFaceExpressionToParticipants
}));

import {
    CONFERENCE_JOINED,
    CONFERENCE_WILL_LEAVE,
    ENDPOINT_MESSAGE_RECEIVED
} from '../base/conference/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { TRACK_ADDED, TRACK_REMOVED, TRACK_UPDATED } from '../base/tracks/actionTypes';

import { ADD_FACE_LANDMARKS, NEW_FACE_COORDINATES, UPDATE_FACE_COORDINATES } from './actionTypes';
import { FACE_BOX_EVENT_TYPE } from './constants';
import './middleware';

const middleware = MiddlewareRegistry._elements[MiddlewareRegistry._elements.length - 1];

const createStore = (faceLandmarksConfig: Record<string, any> = {}) => {
    const state = {
        'features/base/config': {
            faceLandmarks: faceLandmarksConfig
        }
    };
    const dispatched: Array<any> = [];
    const passedToNext: Array<any> = [];

    const store = {
        dispatch: vi.fn((action: any) => {
            dispatched.push(action);

            return action;
        }),
        getState: () => state
    };

    const run = (action: any) => middleware(store as any)((a: any) => {
        passedToNext.push(a);

        return a;
    })(action);

    return { dispatched, passedToNext, run, store };
};

describe('face-landmarks middleware', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetCurrentConference.mockReturnValue({ id: 'conf-1' });
        mockGetLocalParticipant.mockReturnValue({ id: 'local-1' });
        mockGetParticipantCount.mockReturnValue(2);
    });

    it('initializes detector on CONFERENCE_JOINED only when enabled', () => {
        const disabled = createStore({});

        disabled.run({ type: CONFERENCE_JOINED });
        expect(mockDetector.init).not.toHaveBeenCalled();

        const enabled = createStore({ enableFaceCentering: true });

        enabled.run({ type: CONFERENCE_JOINED });
        expect(mockDetector.init).toHaveBeenCalledWith(enabled.store);
    });

    it('dispatches UPDATE_FACE_COORDINATES on remote FACE_BOX_EVENT_TYPE even when locally disabled', () => {
        const { dispatched, run } = createStore({});
        const faceBox = { left: 10, right: 60, width: 50 };

        run({
            type: ENDPOINT_MESSAGE_RECEIVED,
            participant: { getId: () => 'remote-1' },
            data: { type: FACE_BOX_EVENT_TYPE, faceBox }
        });

        expect(dispatched).toContainEqual({
            type: UPDATE_FACE_COORDINATES,
            faceBox,
            id: 'remote-1'
        });
    });

    it('starts and stops detection for local camera tracks and conference leave when enabled', () => {
        const { run, store } = createStore({ enableFaceExpressionsDetection: true });
        const localCam = {
            jitsiTrack: { isLocal: () => true, videoType: 'camera' },
            muted: false
        };

        run({ type: TRACK_ADDED, track: localCam });
        expect(mockDetector.startDetection).toHaveBeenCalledWith(store, localCam);

        run({
            type: TRACK_UPDATED,
            track: { jitsiTrack: { isLocal: () => true, videoType: 'camera' }, muted: true }
        });
        expect(mockDetector.stopDetection).toHaveBeenCalledWith(store);

        run({
            type: TRACK_UPDATED,
            track: { jitsiTrack: { isLocal: () => true, videoType: 'camera' }, muted: false }
        });
        expect(mockDetector.startDetection).toHaveBeenCalledTimes(2);

        // Remote track is ignored.
        vi.clearAllMocks();
        run({
            type: TRACK_ADDED,
            track: { jitsiTrack: { isLocal: () => false, videoType: 'camera' }, muted: false }
        });
        expect(mockDetector.startDetection).not.toHaveBeenCalled();

        run({ type: TRACK_REMOVED, track: localCam });
        expect(mockDetector.stopDetection).toHaveBeenCalledWith(store);

        run({ type: CONFERENCE_WILL_LEAVE });
        expect(mockDetector.stopDetection).toHaveBeenCalledTimes(2);
    });

    it('broadcasts ADD_FACE_LANDMARKS and NEW_FACE_COORDINATES only when participant count > 1', () => {
        const { dispatched, run } = createStore({ enableFaceCentering: true });
        const faceLandmarks = { duration: 1000, faceExpression: 'happy', timestamp: 100 };
        const faceBox = { left: 20, right: 70, width: 50 };

        mockGetParticipantCount.mockReturnValue(1);
        run({ type: ADD_FACE_LANDMARKS, faceLandmarks });
        run({ type: NEW_FACE_COORDINATES, faceBox });

        expect(mockSendFaceExpressionToParticipants).not.toHaveBeenCalled();
        expect(mockSendFaceBoxToParticipants).not.toHaveBeenCalled();
        expect(dispatched).toContainEqual({ type: UPDATE_FACE_COORDINATES, faceBox, id: 'local-1' });

        mockGetParticipantCount.mockReturnValue(2);
        run({ type: ADD_FACE_LANDMARKS, faceLandmarks });
        run({ type: NEW_FACE_COORDINATES, faceBox });

        expect(mockSendFaceExpressionToParticipants).toHaveBeenCalledWith({ id: 'conf-1' }, faceLandmarks);
        expect(mockSendFaceBoxToParticipants).toHaveBeenCalledWith({ id: 'conf-1' }, faceBox);
    });
});
