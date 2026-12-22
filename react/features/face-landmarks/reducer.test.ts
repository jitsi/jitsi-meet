import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { CONFERENCE_LEFT } from '../base/conference/actionTypes';
import { PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    ADD_FACE_LANDMARKS,
    CLEAR_FACE_LANDMARKS_BUFFER,
    UPDATE_FACE_COORDINATES
} from './actionTypes';
import './reducer';
import { FaceBox, FaceLandmarks } from './types';

type IFaceLandmarksState = IReduxState['features/face-landmarks'];

const freezeState = (state: IFaceLandmarksState): IFaceLandmarksState => {
    Object.freeze(state.faceBoxes);
    Object.freeze(state.faceLandmarks);
    Object.freeze(state.faceLandmarksBuffer);

    return Object.freeze(state);
};

describe('Face Landmarks Reducer Unit Tests', () => {
    const reducer: Reducer<IFaceLandmarksState> = ReducerRegistry._elements['features/face-landmarks'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({
            faceBoxes: {},
            faceLandmarks: [],
            faceLandmarksBuffer: [],
            recognitionActive: false
        });
    });

    it('ignores unknown actions', () => {
        const initial = freezeState({
            faceBoxes: { p1: { left: 10, right: 50, width: 40 } },
            faceLandmarks: [ { duration: 0, faceExpression: 'happy', timestamp: 1000 } ],
            faceLandmarksBuffer: [ { emotion: 'happy', timestamp: 1000 } ],
            recognitionActive: true
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('adds face landmarks and appends to buffer when addToBuffer is true', () => {
        const existingLandmark: FaceLandmarks = { duration: 0, faceExpression: 'neutral', timestamp: 1000 };
        const newLandmark: FaceLandmarks = { duration: 0, faceExpression: 'happy', timestamp: 2000 };
        const existingBox: FaceBox = { left: 10, right: 50, width: 40 };
        const initial = freezeState({
            faceBoxes: { p1: existingBox },
            faceLandmarks: [ existingLandmark ],
            faceLandmarksBuffer: [ { emotion: 'neutral', timestamp: 1000 } ],
            recognitionActive: true
        });

        const state = reducer(initial, {
            type: ADD_FACE_LANDMARKS,
            addToBuffer: true,
            faceLandmarks: newLandmark
        });

        expect(state).toStrictEqual({
            faceBoxes: { p1: existingBox },
            faceLandmarks: [ existingLandmark, newLandmark ],
            faceLandmarksBuffer: [
                { emotion: 'neutral', timestamp: 1000 },
                { emotion: 'happy', timestamp: 2000 }
            ],
            recognitionActive: true
        });
    });

    it('adds face landmarks without modifying buffer when addToBuffer is false', () => {
        const existingLandmark: FaceLandmarks = { duration: 0, faceExpression: 'neutral', timestamp: 1000 };
        const newLandmark: FaceLandmarks = { duration: 0, faceExpression: 'sad', timestamp: 2000 };
        const initial = freezeState({
            faceBoxes: {},
            faceLandmarks: [ existingLandmark ],
            faceLandmarksBuffer: [ { emotion: 'neutral', timestamp: 1000 } ],
            recognitionActive: false
        });

        const state = reducer(initial, {
            type: ADD_FACE_LANDMARKS,
            addToBuffer: false,
            faceLandmarks: newLandmark
        });

        expect(state).toStrictEqual({
            faceBoxes: {},
            faceLandmarks: [ existingLandmark, newLandmark ],
            faceLandmarksBuffer: [ { emotion: 'neutral', timestamp: 1000 } ],
            recognitionActive: false
        });
    });

    it('clears faceLandmarksBuffer while preserving other fields', () => {
        const landmark: FaceLandmarks = { duration: 0, faceExpression: 'happy', timestamp: 1000 };
        const box: FaceBox = { left: 10, right: 50, width: 40 };
        const initial = freezeState({
            faceBoxes: { p1: box },
            faceLandmarks: [ landmark ],
            faceLandmarksBuffer: [ { emotion: 'happy', timestamp: 1000 } ],
            recognitionActive: true
        });

        const state = reducer(initial, { type: CLEAR_FACE_LANDMARKS_BUFFER });

        expect(state).toStrictEqual({
            faceBoxes: { p1: box },
            faceLandmarks: [ landmark ],
            faceLandmarksBuffer: [],
            recognitionActive: true
        });
    });

    it('updates face coordinates for a participant while preserving existing ones', () => {
        const box1: FaceBox = { left: 10, right: 50, width: 40 };
        const box2: FaceBox = { left: 20, right: 80, width: 60 };
        const initial = freezeState({
            faceBoxes: { p1: box1 },
            faceLandmarks: [],
            faceLandmarksBuffer: [],
            recognitionActive: true
        });

        const state = reducer(initial, {
            type: UPDATE_FACE_COORDINATES,
            id: 'p2',
            faceBox: box2
        });

        expect(state).toStrictEqual({
            faceBoxes: { p1: box1, p2: box2 },
            faceLandmarks: [],
            faceLandmarksBuffer: [],
            recognitionActive: true
        });
    });

    it('replaces existing face coordinates for a participant while preserving others', () => {
        const box1: FaceBox = { left: 10, right: 50, width: 40 };
        const updatedBox1: FaceBox = { left: 15, right: 55, width: 40 };
        const box2: FaceBox = { left: 20, right: 80, width: 60 };
        const initial = freezeState({
            faceBoxes: { p1: box1, p2: box2 },
            faceLandmarks: [],
            faceLandmarksBuffer: [],
            recognitionActive: true
        });

        const state = reducer(initial, {
            type: UPDATE_FACE_COORDINATES,
            id: 'p1',
            faceBox: updatedBox1
        });

        expect(state).toStrictEqual({
            faceBoxes: { p1: updatedBox1, p2: box2 },
            faceLandmarks: [],
            faceLandmarksBuffer: [],
            recognitionActive: true
        });
    });

    it('removes participant faceBox on PARTICIPANT_LEFT', () => {
        const box1: FaceBox = { left: 10, right: 50, width: 40 };
        const box2: FaceBox = { left: 20, right: 80, width: 60 };
        const initial = freezeState({
            faceBoxes: { p1: box1, p2: box2 },
            faceLandmarks: [],
            faceLandmarksBuffer: [],
            recognitionActive: true
        });

        const state = reducer(initial, {
            type: PARTICIPANT_LEFT,
            participant: { id: 'p1' }
        });

        expect(state).toStrictEqual({
            faceBoxes: { p2: box2 },
            faceLandmarks: [],
            faceLandmarksBuffer: [],
            recognitionActive: true
        });
    });

    it('returns same state reference on PARTICIPANT_LEFT when participant has no faceBox', () => {
        const initial = freezeState({
            faceBoxes: { p2: { left: 20, right: 80, width: 60 } },
            faceLandmarks: [],
            faceLandmarksBuffer: [],
            recognitionActive: false
        });

        expect(reducer(initial, {
            type: PARTICIPANT_LEFT,
            participant: { id: 'p1' }
        })).toBe(initial);
    });

    it('clears faceBoxes on CONFERENCE_LEFT while preserving landmarks and recognitionActive', () => {
        const landmark: FaceLandmarks = { duration: 0, faceExpression: 'happy', timestamp: 1000 };
        const initial = freezeState({
            faceBoxes: { p1: { left: 10, right: 50, width: 40 } },
            faceLandmarks: [ landmark ],
            faceLandmarksBuffer: [ { emotion: 'happy', timestamp: 1000 } ],
            recognitionActive: true
        });

        const state = reducer(initial, { type: CONFERENCE_LEFT });

        expect(state).toStrictEqual({
            faceBoxes: {},
            faceLandmarks: [ landmark ],
            faceLandmarksBuffer: [ { emotion: 'happy', timestamp: 1000 } ],
            recognitionActive: true
        });
    });
});
