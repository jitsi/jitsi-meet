import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_AUDIO_SETTINGS,
    SET_AUDIO_SETTINGS_VISIBILITY,
    SET_PREVIEW_AUDIO_TRACK,
    SET_VIDEO_SETTINGS_VISIBILITY
} from './actionTypes';
import './reducer';
// eslint-disable-next-line no-duplicate-imports
import type { ISettingsState } from './reducer';

const reducer = ReducerRegistry._elements['features/settings'];

describe('settings reducer', () => {
    it('returns initial empty state for unknown action', () => {
        expect(reducer(undefined, { type: 'UNKNOWN' })).toEqual({});
    });

    it('updates audioSettingsVisible and videoSettingsVisible', () => {
        const state = Object.freeze({}) as ISettingsState;
        const withAudio = reducer(state, { type: SET_AUDIO_SETTINGS_VISIBILITY, value: true });

        expect(withAudio.audioSettingsVisible).toBe(true);

        const withVideo = reducer(Object.freeze(withAudio), { type: SET_VIDEO_SETTINGS_VISIBILITY, value: true });

        expect(withVideo.audioSettingsVisible).toBe(true);
        expect(withVideo.videoSettingsVisible).toBe(true);
    });

    it('updates previewAudioTrack and audioSettings', () => {
        const track = { id: 'preview-1' };
        const audioSettings = { noiseSuppression: true };
        const state = Object.freeze({}) as ISettingsState;

        const withTrack = reducer(state, { type: SET_PREVIEW_AUDIO_TRACK, track });

        expect(withTrack.previewAudioTrack).toBe(track);

        const withAudioSettings = reducer(Object.freeze(withTrack), {
            type: SET_AUDIO_SETTINGS,
            settings: audioSettings
        });

        expect(withAudioSettings.audioSettings).toEqual(audioSettings);
        expect(withAudioSettings.previewAudioTrack).toBe(track);
    });
});
