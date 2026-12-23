// @vitest-environment happy-dom

import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { CONFERENCE_FAILED, CONFERENCE_LEFT } from '../conference/actionTypes';
import ReducerRegistry from '../redux/ReducerRegistry';
import { TRACK_REMOVED } from '../tracks/actionTypes';

import {
    GUM_PENDING,
    SET_AUDIO_AVAILABLE,
    SET_AUDIO_MUTED,
    SET_AUDIO_UNMUTE_PERMISSIONS,
    SET_CAMERA_FACING_MODE,
    SET_VIDEO_AVAILABLE,
    SET_VIDEO_MUTED,
    SET_VIDEO_UNMUTE_PERMISSIONS,
    STORE_VIDEO_TRANSFORM,
    TOGGLE_CAMERA_FACING_MODE
} from './actionTypes';
import { CAMERA_FACING_MODE, MEDIA_TYPE } from './constants';
import { IMediaState, _VIDEO_INITIAL_MEDIA_STATE } from './reducer';
import { IGUMPendingState } from './types';

describe('Media Reducer Unit Tests', () => {
    const reducer: Reducer<IMediaState> = ReducerRegistry._elements['features/base/media'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default initial state for audio and video', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state.audio).toBeDefined();
        expect(state.video).toBeDefined();

        expect(state.audio.available).toBe(true);
        expect(state.audio.muted).toBe(false);
        expect(state.audio.unmuteBlocked).toBe(false);
        expect(state.audio.gumPending).toBe(IGUMPendingState.NONE);

        expect(state.video.available).toBe(true);
        expect(state.video.muted).toBe(0);
        expect(state.video.facingMode).toBe(CAMERA_FACING_MODE.USER);
        expect(state.video.gumPending).toBe(IGUMPendingState.NONE);
    });

    describe('audio media reducer', () => {
        it('updates audio availability on SET_AUDIO_AVAILABLE', () => {
            const nextState = reducer(undefined, {
                available: false,
                type: SET_AUDIO_AVAILABLE
            });

            expect(nextState.audio.available).toBe(false);
        });

        it('updates audio mute state on SET_AUDIO_MUTED', () => {
            const nextState = reducer(undefined, {
                muted: true,
                type: SET_AUDIO_MUTED
            });

            expect(nextState.audio.muted).toBe(true);
        });

        it('updates audio unmute permissions on SET_AUDIO_UNMUTE_PERMISSIONS', () => {
            const nextState = reducer(undefined, {
                blocked: true,
                type: SET_AUDIO_UNMUTE_PERMISSIONS
            });

            expect(nextState.audio.unmuteBlocked).toBe(true);
        });

        it('updates gumPending state for audio media type without affecting video', () => {
            const nextState = reducer(undefined, {
                mediaTypes: [ MEDIA_TYPE.AUDIO ],
                status: IGUMPendingState.PENDING_UNMUTE,
                type: GUM_PENDING
            });

            expect(nextState.audio.gumPending).toBe(IGUMPendingState.PENDING_UNMUTE);
            expect(nextState.video.gumPending).toBe(IGUMPendingState.NONE);
        });
    });

    describe('GUM_PENDING non-matching media type', () => {
        it('leaves audio and video gumPending unchanged for non-matching media type', () => {
            const initialState = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const nextState = reducer(initialState, {
                mediaTypes: [ MEDIA_TYPE.SCREENSHARE ],
                status: IGUMPendingState.PENDING_UNMUTE,
                type: GUM_PENDING
            });

            expect(nextState.audio.gumPending).toBe(IGUMPendingState.NONE);
            expect(nextState.video.gumPending).toBe(IGUMPendingState.NONE);
        });
    });

    describe('video media reducer', () => {
        it('updates video availability on SET_VIDEO_AVAILABLE', () => {
            const nextState = reducer(undefined, {
                available: false,
                type: SET_VIDEO_AVAILABLE
            });

            expect(nextState.video.available).toBe(false);
        });

        it('updates gumPending state for video media type without affecting audio', () => {
            const nextState = reducer(undefined, {
                mediaTypes: [ MEDIA_TYPE.VIDEO ],
                status: IGUMPendingState.PENDING_UNMUTE,
                type: GUM_PENDING
            });

            expect(nextState.video.gumPending).toBe(IGUMPendingState.PENDING_UNMUTE);
            expect(nextState.audio.gumPending).toBe(IGUMPendingState.NONE);
        });

        it('sets camera facing mode on SET_CAMERA_FACING_MODE', () => {
            const nextState = reducer(undefined, {
                cameraFacingMode: CAMERA_FACING_MODE.ENVIRONMENT,
                type: SET_CAMERA_FACING_MODE
            });

            expect(nextState.video.facingMode).toBe(CAMERA_FACING_MODE.ENVIRONMENT);
        });

        it('toggles camera facing mode between user and environment', () => {
            const toggledToEnv = reducer(undefined, {
                type: TOGGLE_CAMERA_FACING_MODE
            });

            expect(toggledToEnv.video.facingMode).toBe(CAMERA_FACING_MODE.ENVIRONMENT);

            const toggledBackToUser = reducer(toggledToEnv, {
                type: TOGGLE_CAMERA_FACING_MODE
            });

            expect(toggledBackToUser.video.facingMode).toBe(CAMERA_FACING_MODE.USER);
        });

        it('updates video mute state on SET_VIDEO_MUTED', () => {
            const nextState = reducer(undefined, {
                muted: 1,
                type: SET_VIDEO_MUTED
            });

            expect(nextState.video.muted).toBe(1);
        });

        it('stores custom video transform on STORE_VIDEO_TRANSFORM', () => {
            const nextState = reducer(undefined, {
                streamId: 'stream-xyz',
                transform: { scaleX: -1 },
                type: STORE_VIDEO_TRANSFORM
            });

            expect(nextState.video.transforms).toEqual({
                'stream-xyz': { scaleX: -1 }
            });
        });

        it('removes stored video transform when track is removed on TRACK_REMOVED', () => {
            const initialState = {
                video: {
                    ..._VIDEO_INITIAL_MEDIA_STATE,
                    transforms: {
                        'stream-xyz': { scaleX: -1 }
                    }
                }
            } as Partial<IMediaState> as IMediaState;

            const nextState = reducer(initialState, {
                track: {
                    jitsiTrack: {
                        getStreamId: () => 'stream-xyz'
                    }
                },
                type: TRACK_REMOVED
            });

            expect(nextState.video.transforms).toEqual({});
        });

        it('clears all video transforms on CONFERENCE_LEFT', () => {
            const initialState = {
                video: {
                    ..._VIDEO_INITIAL_MEDIA_STATE,
                    transforms: {
                        'stream-1': { scaleX: -1 },
                        'stream-2': { scaleY: -1 }
                    }
                }
            } as Partial<IMediaState> as IMediaState;

            const nextState = reducer(initialState, {
                type: CONFERENCE_LEFT
            });

            expect(nextState.video.transforms).toEqual({});
        });

        it('clears all video transforms on CONFERENCE_FAILED', () => {
            const initialState = {
                video: {
                    ..._VIDEO_INITIAL_MEDIA_STATE,
                    transforms: {
                        'stream-1': { scaleX: -1 },
                        'stream-2': { scaleY: -1 }
                    }
                }
            } as Partial<IMediaState> as IMediaState;

            const nextState = reducer(initialState, {
                type: CONFERENCE_FAILED
            });

            expect(nextState.video.transforms).toEqual({});
        });

        it('updates video and screenshare unmute blocked status on SET_VIDEO_UNMUTE_PERMISSIONS', () => {
            const nextState = reducer(undefined, {
                blocked: true,
                type: SET_VIDEO_UNMUTE_PERMISSIONS
            });

            expect(nextState.video.unmuteBlocked).toBe(true);
            expect(nextState.screenshare.unmuteBlocked).toBe(true);
        });
    });
});
