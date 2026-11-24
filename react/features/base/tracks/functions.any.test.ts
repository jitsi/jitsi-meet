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

    it('keeps only what differs from the config', () => {
        expect(getAudioSettingsOverrides(createState(), { ...allOn, echoCancellation: false }))
            .toEqual({ echoCancellation: false });
    });

    it('keeps nothing when it matches the config, so that the config applies again', () => {
        expect(getAudioSettingsOverrides(createState(), allOn)).toBeUndefined();
    });

    it('compares with the config of the meeting', () => {
        expect(getAudioSettingsOverrides(createState({ audioQuality: { stereo: true } }), {
            ...allOn,
            autoGainControl: false,
            noiseSuppression: false
        })).toEqual({ channelCount: 1, echoCancellation: true });
    });

    it('ignores what the microphone doesn\'t report', () => {
        expect(getAudioSettingsOverrides(createState(), { ...allOn, channelCount: undefined })).toBeUndefined();
    });
});
