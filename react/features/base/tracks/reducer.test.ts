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
    TRACK_NO_DATA_FROM_SOURCE,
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
    const reducer: Reducer<ITracksState> = ReducerRegistry._elements['features/base/tracks'];
    const noSrcDataReducer: Reducer<INoSrcDataState> = ReducerRegistry._elements['features/base/no-src-data'];
    const jitsiTrack = { isReceivingData: () => true };
    const createState = (): ITracksState => [
        {
            isReceivingData: true,
            jitsiTrack,
            muted: false,
            participantId: 'p1'
        } as ITrack,
        {
            isReceivingData: true,
            jitsiTrack: { isReceivingData: () => true },
            muted: false,
            participantId: 'p2'
        } as ITrack
    ];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
        expect(noSrcDataReducer).toBeDefined();
    });

    it('returns empty array as default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual([]);
    });

    describe('TRACK_ADDED', () => {
        it('adds remote track on TRACK_ADDED', () => {
            const mockRemoteTrack = createMockTrack({
                jitsiTrack: { id: 'remote-track-1' },
                local: false,
                mediaType: MEDIA_TYPE.VIDEO,
                participantId: 'remote-part-1'
            });

            const state = reducer([], {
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
            const nextState = reducer(initialState, {
                track: realLocalVideoTrack,
                type: TRACK_ADDED
            });

            expect(nextState).toHaveLength(2);
            expect(nextState[0]).toBe(localAudioStub);
            expect(nextState[1]).toBe(realLocalVideoTrack);
        });
    });

    describe('TRACK_REMOVED', () => {
        it('removes track matching jitsiTrack reference on TRACK_REMOVED', () => {
            const track1 = createMockTrack({ jitsiTrack: { id: 'track-1' }, local: true });
            const track2 = createMockTrack({ jitsiTrack: { id: 'track-2' }, local: false });
            const initialState: ITracksState = [ track1, track2 ];

            const nextState = reducer(initialState, {
                track: { jitsiTrack: track1.jitsiTrack },
                type: TRACK_REMOVED
            });

            expect(nextState).toHaveLength(1);
            expect(nextState[0]).toBe(track2);
        });
    });

    describe('TRACK_UPDATED', () => {
        it('returns the same tracks when nothing changed', () => {
            const state = createState();

            expect(reducer(state, {
                track: {
                    jitsiTrack,
                    muted: false
                },
                type: TRACK_UPDATED
            })).toBe(state);
        });

        it('changes only the updated track', () => {
            const state = createState();
            const nextState = reducer(state, {
                track: {
                    jitsiTrack,
                    muted: true
                },
                type: TRACK_UPDATED
            });

            expect(nextState).not.toBe(state);
            expect(nextState[0].muted).toBe(true);
            expect(nextState[1]).toBe(state[1]);
            expect(state[0].muted).toBe(false);
        });
    });

    describe('TRACK_NO_DATA_FROM_SOURCE', () => {
        it('returns the same tracks when the receiving state did not change', () => {
            const state = createState();

            expect(reducer(state, {
                track: { jitsiTrack },
                type: TRACK_NO_DATA_FROM_SOURCE
            })).toBe(state);
        });

        it('changes only the track whose receiving state changed', () => {
            const state = createState();
            const silentTrack = { isReceivingData: () => false };

            state[0].jitsiTrack = silentTrack;

            const nextState = reducer(state, {
                track: { jitsiTrack: silentTrack },
                type: TRACK_NO_DATA_FROM_SOURCE
            });

            expect(nextState).not.toBe(state);
            expect(nextState[0].isReceivingData).toBe(false);
            expect(nextState[1]).toBe(state[1]);
        });
    });

    describe('PARTICIPANT_ID_CHANGED', () => {
        it('returns the same tracks when no track belongs to the old id', () => {
            const state = createState();

            expect(reducer(state, {
                newValue: 'p4',
                oldValue: 'p3',
                type: PARTICIPANT_ID_CHANGED
            })).toBe(state);
        });

        it('changes only the tracks of the old id', () => {
            const state = createState();
            const nextState = reducer(state, {
                newValue: 'p3',
                oldValue: 'p1',
                type: PARTICIPANT_ID_CHANGED
            });

            expect(nextState).not.toBe(state);
            expect(nextState[0].participantId).toBe('p3');
            expect(nextState[1]).toBe(state[1]);
        });
    });

    describe('TRACK_CREATE_CANCELED & TRACK_CREATE_ERROR', () => {
        it('removes local track stub on TRACK_CREATE_CANCELED and TRACK_CREATE_ERROR', () => {
            const localAudioTrack = createMockTrack({ local: true, mediaType: MEDIA_TYPE.AUDIO });
            const localVideoTrack = createMockTrack({ local: true, mediaType: MEDIA_TYPE.VIDEO });
            const initialState: ITracksState = [ localAudioTrack, localVideoTrack ];

            const stateAfterCancel = reducer(initialState, {
                trackType: MEDIA_TYPE.AUDIO,
                type: TRACK_CREATE_CANCELED
            });

            expect(stateAfterCancel).toHaveLength(1);
            expect(stateAfterCancel[0].mediaType).toBe(MEDIA_TYPE.VIDEO);

            const stateAfterError = reducer(initialState, {
                trackType: MEDIA_TYPE.VIDEO,
                type: TRACK_CREATE_ERROR
            });

            expect(stateAfterError).toHaveLength(1);
            expect(stateAfterError[0].mediaType).toBe(MEDIA_TYPE.AUDIO);
        });
    });

    describe('TRACK_WILL_CREATE', () => {
        it('adds pending track on TRACK_WILL_CREATE', () => {
            const pendingTrack = createMockTrack({ local: true, mediaType: MEDIA_TYPE.AUDIO });
            const nextState = reducer([], {
                track: pendingTrack,
                type: TRACK_WILL_CREATE
            });

            expect(nextState).toHaveLength(1);
            expect(nextState[0]).toBe(pendingTrack);
        });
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
