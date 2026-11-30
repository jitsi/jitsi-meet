import { describe, expect, it, vi } from 'vitest';

import { getAudioSettingsOverrides, getLocalJitsiAudioTrackSettings } from './functions.any';

// Keep the import graph away from i18n, which needs a browser.
vi.mock('../config/functions.any', () => ({}));
vi.mock('../lib-jitsi-meet', () => ({ JitsiTrackErrors: {}, browser: {} }));
vi.mock('../media/actions', () => ({}));
vi.mock('../participants/functions', () => ({}));
vi.mock('./logger', () => ({ default: {} }));

const createState = (config = {}, userSelectedAudioSettings?: object) => {
    return {
        'features/base/config': config,
        'features/base/settings': { userSelectedAudioSettings },
        'features/base/tracks': []
    } as any;
};

describe('getLocalJitsiAudioTrackSettings', () => {
    it('follows the config before there is a microphone', () => {
        expect(getLocalJitsiAudioTrackSettings(createState({ audioQuality: { stereo: true } }))).toEqual({
            autoGainControl: false,
            channelCount: 2,
            echoCancellation: false,
            noiseSuppression: false
        });
    });

    it('applies what the user chose over the config', () => {
        expect(getLocalJitsiAudioTrackSettings(createState({ disableAGC: true }, { echoCancellation: false })))
            .toEqual({
                autoGainControl: false,
                channelCount: 1,
                echoCancellation: false,
                noiseSuppression: true
            });
    });
});

describe('getAudioSettingsOverrides', () => {
    const allOn = { autoGainControl: true, channelCount: 1 as const, echoCancellation: true, noiseSuppression: true };

    it('keeps what the user changed', () => {
        expect(getAudioSettingsOverrides(createState(), allOn, { ...allOn, echoCancellation: false }))
            .toEqual({ echoCancellation: false });
    });

    it('keeps the earlier choices that this meeting\'s config happens to match', () => {
        const previous = { ...allOn, echoCancellation: false };

        expect(getAudioSettingsOverrides(createState({ disableAEC: true }, { echoCancellation: false }), previous,
            { ...previous, noiseSuppression: false }))
            .toEqual({ echoCancellation: false, noiseSuppression: false });
    });

    it('drops a choice set back to the config, so that the config applies again', () => {
        const previous = { ...allOn, echoCancellation: false };

        expect(getAudioSettingsOverrides(createState({}, { echoCancellation: false }), previous, allOn))
            .toBeUndefined();
    });

    it('doesn\'t keep what the microphone reports but the user didn\'t change', () => {
        const previous = { ...allOn, noiseSuppression: false };

        expect(getAudioSettingsOverrides(createState(), previous, { ...previous, autoGainControl: false }))
            .toEqual({ autoGainControl: false });
    });

    it('compares with the config of the meeting', () => {
        const stereo = { autoGainControl: false, channelCount: 2 as const, echoCancellation: false,
            noiseSuppression: false };

        expect(getAudioSettingsOverrides(createState({ audioQuality: { stereo: true } }), stereo,
            { ...stereo, channelCount: 1, echoCancellation: true }))
            .toEqual({ channelCount: 1, echoCancellation: true });
    });

    it('ignores what the microphone doesn\'t report', () => {
        expect(getAudioSettingsOverrides(createState(), allOn, { ...allOn, channelCount: undefined }))
            .toBeUndefined();
    });
});
