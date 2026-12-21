// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';

import '../../settings/reducer';
import PersistenceRegistry from '../redux/PersistenceRegistry';

import './reducer';

describe('audio settings persistence', () => {
    it('keeps the audio processing the user chose, not what the microphone reports', () => {
        expect(PersistenceRegistry._getFilteredState({
            'features/base/settings': {
                micDeviceId: 'mic',
                userSelectedAudioSettings: { echoCancellation: false }
            },
            'features/settings': {
                audioSettings: { echoCancellation: true },
                audioSettingsVisible: true,
                previewAudioTrack: {}
            }
        })).toEqual({
            'features/base/settings': {
                userSelectedAudioSettings: { echoCancellation: false }
            }
        });
    });
});
