import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_NS_ENABLED_BEFORE_SHARE,
    SET_SCREENSHARE_CAPTURE_FRAME_RATE,
    SET_SCREENSHARE_TRACKS,
    SET_SCREEN_AUDIO_SHARE_STATE
} from './actionTypes';

vi.mock('../base/redux/PersistenceRegistry', () => ({
    default: {
        register: vi.fn()
    }
}));

import './reducer';

type IScreenShareState = IReduxState['features/screen-share'];

describe('Screen Share Reducer Unit Tests', () => {
    const reducer: Reducer<IScreenShareState> = ReducerRegistry._elements['features/screen-share'];

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual({});
    });

    it('ignores unknown actions', () => {
        const initial: IScreenShareState = Object.freeze({
            captureFrameRate: 30,
            isSharingAudio: true
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('updates isSharingAudio on SET_SCREEN_AUDIO_SHARE_STATE while preserving other fields', () => {
        const initial: IScreenShareState = Object.freeze({
            captureFrameRate: 30,
            isSharingAudio: false
        });

        expect(reducer(initial, {
            type: SET_SCREEN_AUDIO_SHARE_STATE,
            isSharingAudio: true
        })).toStrictEqual({
            captureFrameRate: 30,
            isSharingAudio: true
        });
    });

    it('updates captureFrameRate on SET_SCREENSHARE_CAPTURE_FRAME_RATE while preserving other fields', () => {
        const initial: IScreenShareState = Object.freeze({
            captureFrameRate: 15,
            isSharingAudio: true
        });

        expect(reducer(initial, {
            type: SET_SCREENSHARE_CAPTURE_FRAME_RATE,
            captureFrameRate: 30
        })).toStrictEqual({
            captureFrameRate: 30,
            isSharingAudio: true
        });
    });

    it('updates desktopAudioTrack on SET_SCREENSHARE_TRACKS while preserving other fields', () => {
        const track = { id: 'audio-track-1' };
        const initial: IScreenShareState = Object.freeze({
            captureFrameRate: 30,
            isSharingAudio: true
        });

        const state = reducer(initial, {
            type: SET_SCREENSHARE_TRACKS,
            desktopAudioTrack: track
        });

        expect(state).toStrictEqual({
            captureFrameRate: 30,
            desktopAudioTrack: track,
            isSharingAudio: true
        });
        expect(state.desktopAudioTrack).toBe(track);
    });

    it('clears desktopAudioTrack on SET_SCREENSHARE_TRACKS with null', () => {
        const initial: IScreenShareState = Object.freeze({
            captureFrameRate: 30,
            desktopAudioTrack: { id: 'audio-track-1' },
            isSharingAudio: true
        });

        expect(reducer(initial, {
            type: SET_SCREENSHARE_TRACKS,
            desktopAudioTrack: null
        })).toStrictEqual({
            captureFrameRate: 30,
            desktopAudioTrack: null,
            isSharingAudio: true
        });
    });

    it('updates nsEnabledBeforeShare on SET_NS_ENABLED_BEFORE_SHARE while preserving other fields', () => {
        const initial: IScreenShareState = Object.freeze({
            captureFrameRate: 30,
            isSharingAudio: true
        });

        const saved = reducer(initial, {
            type: SET_NS_ENABLED_BEFORE_SHARE,
            nsEnabledBeforeShare: true
        });

        expect(saved).toStrictEqual({
            captureFrameRate: 30,
            isSharingAudio: true,
            nsEnabledBeforeShare: true
        });

        expect(reducer(Object.freeze(saved), {
            type: SET_NS_ENABLED_BEFORE_SHARE,
            nsEnabledBeforeShare: false
        })).toStrictEqual({
            captureFrameRate: 30,
            isSharingAudio: true,
            nsEnabledBeforeShare: false
        });
    });
});
