import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { AUDIO_TRANSLATION_ENABLED } from '../base/flags/constants';
import { MEET_FEATURES } from '../base/jwt/constants';

import {
    canManageAudioTranslation,
    isAudioTranslationActiveInMeeting,
    isAudioTranslationAvailable,
    isAudioTranslationRoomEnabled,
    isTranslationPlayingOut
} from './functions';

const { getFeatureFlagMock } = vi.hoisted(() => ({
    getFeatureFlagMock: vi.fn((_, flag, def) => def)
}));

const { isJwtFeatureEnabledMock } = vi.hoisted(() => ({
    isJwtFeatureEnabledMock: vi.fn()
}));

const { isLocalParticipantModeratorMock } = vi.hoisted(() => ({
    isLocalParticipantModeratorMock: vi.fn()
}));

vi.mock('../base/flags/functions', () => ({
    getFeatureFlag: getFeatureFlagMock
}));

vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: isJwtFeatureEnabledMock
}));

vi.mock('../base/participants/functions', () => ({
    isLocalParticipantModerator: isLocalParticipantModeratorMock
}));

interface IStateOverrides {
    audioTranslationAvailable?: boolean;
    conferenceSupportsTranslation?: boolean | undefined;
    configAudioTranslationEnabled?: boolean;
    featureFlagEnabled?: boolean;
    isModerator?: boolean;
    jwtFeatureEnabled?: boolean;
    language?: string | null;
    metadataAudioTranslationEnabled?: boolean | undefined;
    metadataListenerCounts?: Record<string, Record<string, number>>;
    participantLanguages?: Record<string, string | null>;
    receivingSources?: string[];
    translationListeners?: string[];
}

function makeState(overrides: IStateOverrides = {}): IReduxState {
    const {
        language = null,
        participantLanguages = {},
        receivingSources = [],
        translationListeners = [],
        audioTranslationAvailable = true,
        metadataAudioTranslationEnabled = undefined,
        metadataListenerCounts = {},
        conferenceSupportsTranslation = undefined,
        configAudioTranslationEnabled = true,
        featureFlagEnabled = true,
        jwtFeatureEnabled = undefined,
        isModerator = false
    } = overrides;

    getFeatureFlagMock.mockImplementation((_, flag, def) => {
        if (flag === AUDIO_TRANSLATION_ENABLED) return featureFlagEnabled;

        return def;
    });

    isLocalParticipantModeratorMock.mockReturnValue(isModerator);
    isJwtFeatureEnabledMock.mockImplementation((_, __, fallback) =>
        jwtFeatureEnabled === undefined ? fallback : jwtFeatureEnabled
    );

    return {
        'features/audio-translation': {
            language,
            participantLanguages,
            receivingSources,
            translationListeners
        },
        'features/base/conference': {
            metadata: {
                audioTranslation: {
                    enabled: metadataAudioTranslationEnabled
                },
                audioTranslationListenerCounts: metadataListenerCounts,
                audioTranslationAvailable
            },
            conference: {
                isAudioTranslationSupported: () => conferenceSupportsTranslation
            }
        },
        'features/base/config': {
            audioTranslation: {
                enabled: configAudioTranslationEnabled
            }
        },
        'features/base/flags': {},
        'features/base/jwt': {}
    } as unknown as IReduxState;
}

describe('Audio Translation Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('isAudioTranslationRoomEnabled', () => {
        it('returns true when metadata.audioTranslation.enabled is not false', () => {
            const state = makeState({ metadataAudioTranslationEnabled: undefined });

            expect(isAudioTranslationRoomEnabled(state)).toBe(true);
        });

        it('returns true when metadata.audioTranslation.enabled is true', () => {
            const state = makeState({ metadataAudioTranslationEnabled: true });

            expect(isAudioTranslationRoomEnabled(state)).toBe(true);
        });

        it('returns false when metadata.audioTranslation.enabled is explicitly false', () => {
            const state = makeState({ metadataAudioTranslationEnabled: false });

            expect(isAudioTranslationRoomEnabled(state)).toBe(false);
        });

        it('returns true when metadata is missing', () => {
            const state = makeState();

            state['features/base/conference'].metadata = undefined as any;
            expect(isAudioTranslationRoomEnabled(state)).toBe(true);
        });
    });

    describe('isAudioTranslationActiveInMeeting', () => {
        it('returns true when translationListeners has entries', () => {
            const state = makeState({ translationListeners: [ 'ep1' ] });

            expect(isAudioTranslationActiveInMeeting(state)).toBe(true);
        });

        it('returns true when default language is set', () => {
            const state = makeState({ language: 'es' });

            expect(isAudioTranslationActiveInMeeting(state)).toBe(true);
        });

        it('returns true when participantLanguages has non-null values', () => {
            const state = makeState({ participantLanguages: { 'p1': 'fr', 'p2': null } });

            expect(isAudioTranslationActiveInMeeting(state)).toBe(true);
        });

        it('returns true when listenerCounts has positive counts', () => {
            const state = makeState({ metadataListenerCounts: { 'ep1': { 'es': 1 } } });

            expect(isAudioTranslationActiveInMeeting(state)).toBe(true);
        });

        it('returns false when listenerCounts has only zero counts', () => {
            const state = makeState({ metadataListenerCounts: { 'ep1': { 'es': 0 } } });

            expect(isAudioTranslationActiveInMeeting(state)).toBe(false);
        });

        it('returns false when all signals are empty', () => {
            const state = makeState();

            expect(isAudioTranslationActiveInMeeting(state)).toBe(false);
        });

        it('ignores null participant languages', () => {
            const state = makeState({ participantLanguages: { 'p1': null } });

            expect(isAudioTranslationActiveInMeeting(state)).toBe(false);
        });
    });

    describe('isTranslationPlayingOut', () => {
        it('returns true when receivingSources has entries', () => {
            const state = makeState({ receivingSources: [ 'ep1-a0.en' ] });

            expect(isTranslationPlayingOut(state)).toBe(true);
        });

        it('returns false when receivingSources is empty', () => {
            const state = makeState({ receivingSources: [] });

            expect(isTranslationPlayingOut(state)).toBe(false);
        });
    });

    describe('canManageAudioTranslation', () => {
        it('returns true when JWT feature explicitly enabled', () => {
            const state = makeState({ jwtFeatureEnabled: true });

            expect(canManageAudioTranslation(state)).toBe(true);
            expect(isJwtFeatureEnabledMock).toHaveBeenCalledWith(state, MEET_FEATURES.LIVE_TRANSLATION, false);
        });

        it('returns false when moderator has JWT feature explicitly set to false', () => {
            const state = makeState({ jwtFeatureEnabled: false, isModerator: true });

            expect(canManageAudioTranslation(state)).toBe(false);
            expect(isJwtFeatureEnabledMock).toHaveBeenCalledWith(state, MEET_FEATURES.LIVE_TRANSLATION, true);
        });

        it('returns true when moderator and JWT feature not explicitly set', () => {
            const state = makeState({ jwtFeatureEnabled: undefined, isModerator: true });

            expect(canManageAudioTranslation(state)).toBe(true);
        });

        it('returns false when not moderator and JWT feature not enabled', () => {
            const state = makeState({ jwtFeatureEnabled: false, isModerator: false });

            expect(canManageAudioTranslation(state)).toBe(false);
        });
    });

    describe('isAudioTranslationAvailable', () => {
        it('returns false when feature flag is disabled', () => {
            const state = makeState({ featureFlagEnabled: false });

            expect(isAudioTranslationAvailable(state)).toBe(false);
            expect(getFeatureFlagMock).toHaveBeenCalledWith(state, AUDIO_TRANSLATION_ENABLED, true);
        });

        it('returns false when config.audioTranslation.enabled is false', () => {
            const state = makeState({ configAudioTranslationEnabled: false });

            expect(isAudioTranslationAvailable(state)).toBe(false);
        });

        it('returns false when conference does not support translation', () => {
            const state = makeState({ conferenceSupportsTranslation: false });

            expect(isAudioTranslationAvailable(state)).toBe(false);
        });

        it('returns false when metadata.audioTranslationAvailable is explicitly false', () => {
            const state = makeState({ audioTranslationAvailable: false });

            expect(isAudioTranslationAvailable(state)).toBe(false);
        });

        it('returns true when metadata.audioTranslationAvailable is missing', () => {
            const state = makeState();

            delete (state['features/base/conference'].metadata as any).audioTranslationAvailable;

            expect(isAudioTranslationAvailable(state)).toBe(true);
        });

        it('returns true when user can manage translation even if room translation is disabled', () => {
            const state = makeState({ jwtFeatureEnabled: true, metadataAudioTranslationEnabled: false });

            expect(isAudioTranslationAvailable(state)).toBe(true);
        });

        it('returns true when room has translation enabled', () => {
            const state = makeState({ metadataAudioTranslationEnabled: true, jwtFeatureEnabled: false, isModerator: false });

            expect(isAudioTranslationAvailable(state)).toBe(true);
        });

        it('returns false when room has translation disabled and user cannot manage', () => {
            const state = makeState({ metadataAudioTranslationEnabled: false, jwtFeatureEnabled: false, isModerator: false });

            expect(isAudioTranslationAvailable(state)).toBe(false);
        });

        it('returns true when config is enabled but deployment does not explicitly disable', () => {
            const state = makeState({ conferenceSupportsTranslation: undefined });

            expect(isAudioTranslationAvailable(state)).toBe(true);
        });
    });
});
