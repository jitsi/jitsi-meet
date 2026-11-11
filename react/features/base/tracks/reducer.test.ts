// @vitest-environment happy-dom

import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import { MEDIA_TYPE } from '../media/constants';
import { PARTICIPANT_ID_CHANGED } from '../participants/actionTypes';
import ReducerRegistry from '../redux/ReducerRegistry';

import {
    SET_NO_SRC_DATA_NOTIFICATION_UID,
    TRACK_ADDED,
    TRACK_CREATE_CANCELED,
    TRACK_CREATE_ERROR,
    TRACK_REMOVED,
    TRACK_UPDATED,
    TRACK_WILL_CREATE
} from './actionTypes';
import './reducer';
import { ITrack } from './types';

type ITracksState = IReduxState['features/base/tracks'];
type INoSrcDataState = IReduxState['features/base/no-src-data'];

/**
 * Helper to create a partial mock {@link ITrack}.
 *
 * @param {Partial<ITrack>} partial - Partial track fields.
 * @returns {ITrack} The cast track object.
 */
function createMockTrack(partial: Partial<ITrack>): ITrack {
    return partial as ITrack;
}

describe('Tracks Reducer Unit Tests', () => {
    const tracksReducer: Reducer<ITracksState> = ReducerRegistry._elements['features/base/tracks'];
    const noSrcDataReducer: Reducer<INoSrcDataState> = ReducerRegistry._elements['features/base/no-src-data'];

    it('is registered in ReducerRegistry', () => {
        expect(tracksReducer).toBeDefined();
        expect(noSrcDataReducer).toBeDefined();
    });

    it('returns empty array as default state', () => {
        const state = tracksReducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state).toEqual([]);
    });

    it('adds remote track on TRACK_ADDED', () => {
        const mockRemoteTrack = createMockTrack({
            jitsiTrack: { id: 'remote-track-1' },
            local: false,
            mediaType: MEDIA_TYPE.VIDEO,
            participantId: 'remote-part-1'
        });

        const state = tracksReducer([], {
            track: mockRemoteTrack,
            type: TRACK_ADDED
        });

        expect(state).toHaveLength(1);
        expect(state[0]).toBe(mockRemoteTrack);
    });

    it('replaces local track stub of same mediaType while keeping other mediaType tracks on TRACK_ADDED', () => {
        const localAudioStub = createMockTrack({
            jitsiTrack: null,
            local: true,
            mediaType: MEDIA_TYPE.AUDIO,
            participantId: 'local-user'
        });
        const localVideoStub = createMockTrack({
            jitsiTrack: null,
            local: true,
            mediaType: MEDIA_TYPE.VIDEO,
            participantId: 'local-user'
        });
        const realLocalVideoTrack = createMockTrack({
            jitsiTrack: { id: 'real-local-video-track' },
            local: true,
            mediaType: MEDIA_TYPE.VIDEO,
            participantId: 'local-user'
        });

        const initialState: ITracksState = [ localAudioStub, localVideoStub ];
        const nextState = tracksReducer(initialState, {
            track: realLocalVideoTrack,
            type: TRACK_ADDED
        });

        expect(nextState).toHaveLength(2);
        expect(nextState[0]).toBe(localAudioStub);
        expect(nextState[1]).toBe(realLocalVideoTrack);
    });

    it('removes track matching jitsiTrack reference on TRACK_REMOVED', () => {
        const track1 = createMockTrack({ jitsiTrack: { id: 'track-1' }, local: true });
        const track2 = createMockTrack({ jitsiTrack: { id: 'track-2' }, local: false });
        const initialState: ITracksState = [ track1, track2 ];

        const nextState = tracksReducer(initialState, {
            track: { jitsiTrack: track1.jitsiTrack },
            type: TRACK_REMOVED
        });

        expect(nextState).toHaveLength(1);
        expect(nextState[0]).toBe(track2);
    });

    it('updates matching track on TRACK_UPDATED and preserves unchanged/non-matching tracks', () => {
        const originalTrack = createMockTrack({
            jitsiTrack: { id: 'track-1' },
            muted: false,
            videoType: 'camera'
        });
        const otherTrack = createMockTrack({
            jitsiTrack: { id: 'track-2' },
            muted: false,
            videoType: 'desktop'
        });
        const initialState: ITracksState = [ originalTrack, otherTrack ];

        // Identical values should preserve exact object references to avoid unnecessary re-renders.
        const unchangedState = tracksReducer(initialState, {
            track: {
                jitsiTrack: originalTrack.jitsiTrack,
                muted: false
            },
            type: TRACK_UPDATED
        });

        expect(unchangedState[0]).toBe(originalTrack);
        expect(unchangedState[1]).toBe(otherTrack);

        const nextState = tracksReducer(initialState, {
            track: {
                jitsiTrack: originalTrack.jitsiTrack,
                muted: true
            },
            type: TRACK_UPDATED
        });

        expect(nextState).toHaveLength(2);
        expect(nextState[0].muted).toBe(true);
        expect(nextState[0].videoType).toBe('camera');
        expect(nextState[1]).toBe(otherTrack);
    });

    it('updates matching participantId and leaves non-matching tracks untouched on PARTICIPANT_ID_CHANGED', () => {
        const matchingTrack = createMockTrack({
            jitsiTrack: { id: 'track-1' },
            participantId: 'old-endpoint-id'
        });
        const otherTrack = createMockTrack({
            jitsiTrack: { id: 'track-2' },
            participantId: 'other-endpoint-id'
        });
        const initialState: ITracksState = [ matchingTrack, otherTrack ];

        const nextState = tracksReducer(initialState, {
            newValue: 'new-endpoint-id',
            oldValue: 'old-endpoint-id',
            type: PARTICIPANT_ID_CHANGED
        });

        expect(nextState).toHaveLength(2);
        expect(nextState[0].participantId).toBe('new-endpoint-id');
        expect(nextState[1]).toBe(otherTrack);
    });

    it('removes local track stub on TRACK_CREATE_CANCELED and TRACK_CREATE_ERROR', () => {
        const localAudioTrack = createMockTrack({ local: true, mediaType: MEDIA_TYPE.AUDIO });
        const localVideoTrack = createMockTrack({ local: true, mediaType: MEDIA_TYPE.VIDEO });
        const initialState: ITracksState = [ localAudioTrack, localVideoTrack ];

        const stateAfterCancel = tracksReducer(initialState, {
            trackType: MEDIA_TYPE.AUDIO,
            type: TRACK_CREATE_CANCELED
        });

        expect(stateAfterCancel).toHaveLength(1);
        expect(stateAfterCancel[0].mediaType).toBe(MEDIA_TYPE.VIDEO);

        const stateAfterError = tracksReducer(initialState, {
            trackType: MEDIA_TYPE.VIDEO,
            type: TRACK_CREATE_ERROR
        });

        expect(stateAfterError).toHaveLength(1);
        expect(stateAfterError[0].mediaType).toBe(MEDIA_TYPE.AUDIO);
    });

    it('adds pending track on TRACK_WILL_CREATE', () => {
        const pendingTrack = createMockTrack({ local: true, mediaType: MEDIA_TYPE.AUDIO });
        const nextState = tracksReducer([], {
            track: pendingTrack,
            type: TRACK_WILL_CREATE
        });

        expect(nextState).toHaveLength(1);
        expect(nextState[0]).toBe(pendingTrack);
    });

    describe('no-src-data reducer', () => {
        it('sets notification uid on SET_NO_SRC_DATA_NOTIFICATION_UID', () => {
            const nextState = noSrcDataReducer(undefined, {
                type: SET_NO_SRC_DATA_NOTIFICATION_UID,
                uid: 'notif-xyz-123'
            });

            expect(nextState.noSrcDataNotificationUid).toBe('notif-xyz-123');
        });
    });
});
