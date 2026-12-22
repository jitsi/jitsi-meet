import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { IConfig } from '../base/config/configType';
import { MEET_FEATURES } from '../base/jwt/constants';

import {
    canAddTranscriber,
    determineTranscriptionLanguage,
    getTranscriptionLanguage,
    isAsyncTranscriptionActive,
    isRecorderTranscriptionsRunning,
    isSubtitlesOnlyTranscriberRunning,
    isTranscribing
} from './functions';

const mocks = vi.hoisted(() => ({
    i18next: {
        language: 'en'
    },
    isJwtFeatureEnabled: vi.fn(),
    logger: {
        info: vi.fn(),
        warn: vi.fn()
    }
}));

vi.mock('i18next', () => ({
    default: mocks.i18next
}));

vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: mocks.isJwtFeatureEnabled
}));

vi.mock('./logger', () => ({
    default: mocks.logger
}));

interface IStateOverrides {
    asyncTranscription?: boolean;
    isTranscribing?: boolean;
    isTranscribingEnabled?: boolean;
    omitMetadata?: boolean;
    transcriptionEnabled?: boolean;
}

/**
 * Builds a minimal Redux state for testing transcribing functions.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    return {
        'features/base/conference': {
            metadata: overrides.omitMetadata
                ? undefined
                : {
                    asyncTranscription: overrides.asyncTranscription,
                    recording: {
                        isTranscribingEnabled: overrides.isTranscribingEnabled
                    }
                }
        },
        'features/base/config': {
            transcription: overrides.transcriptionEnabled === undefined
                ? undefined
                : {
                    enabled: overrides.transcriptionEnabled
                }
        },
        'features/transcribing': {
            isTranscribing: overrides.isTranscribing ?? false,
            transcriberJID: null
        }
    } as unknown as IReduxState;
}

describe('Transcribing Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.i18next.language = 'en';
        mocks.isJwtFeatureEnabled.mockReturnValue(false);
    });

    describe('getTranscriptionLanguage and determineTranscriptionLanguage', () => {
        it('returns undefined without logging when transcription is disabled', () => {
            const config: IConfig = { transcription: { enabled: false } };

            expect(getTranscriptionLanguage(config)).toBeUndefined();
            expect(determineTranscriptionLanguage(config)).toBeUndefined();
            expect(mocks.logger.info).not.toHaveBeenCalled();
            expect(mocks.logger.warn).not.toHaveBeenCalled();
        });

        it('maps i18next app language to BCP-47 when useAppLanguage defaults to true', () => {
            mocks.i18next.language = 'de';
            const config: IConfig = { transcription: { enabled: true } };

            expect(getTranscriptionLanguage(config)).toBe('de-DE');
            expect(determineTranscriptionLanguage(config)).toBe('de-DE');
            expect(mocks.logger.warn).not.toHaveBeenCalled();
            expect(mocks.logger.info).toHaveBeenCalledWith('Transcriber language set to de-DE');
        });

        it('uses preferredLanguage when useAppLanguage is false', () => {
            mocks.i18next.language = 'de';
            const config: IConfig = {
                transcription: {
                    enabled: true,
                    preferredLanguage: 'es-ES',
                    useAppLanguage: false
                }
            };

            expect(getTranscriptionLanguage(config)).toBe('es-ES');
        });

        it('accepts customLanguages when useAppLanguage is false', () => {
            const config: IConfig = {
                transcription: {
                    customLanguages: {
                        'xx-CUSTOM': 'Custom Language'
                    },
                    enabled: true,
                    preferredLanguage: 'xx-CUSTOM',
                    useAppLanguage: false
                }
            };

            expect(getTranscriptionLanguage(config)).toBe('xx-CUSTOM');
            expect(determineTranscriptionLanguage(config)).toBe('xx-CUSTOM');
            expect(mocks.logger.warn).not.toHaveBeenCalled();
        });

        it('falls back to en-US and logs warning when requested language is unsupported', () => {
            mocks.i18next.language = 'unsupported-lang';
            const config: IConfig = { transcription: { enabled: true } };

            expect(getTranscriptionLanguage(config)).toBe('en-US');
            expect(determineTranscriptionLanguage(config)).toBe('en-US');
            expect(mocks.logger.warn).toHaveBeenCalledWith(
                'Transcriber language undefined is not supported, using default en-US'
            );
            expect(mocks.logger.info).toHaveBeenCalledWith('Transcriber language set to en-US');
        });
    });

    describe('transcription state selectors', () => {
        it('isTranscribing reflects features/transcribing.isTranscribing', () => {
            expect(isTranscribing(makeState({ isTranscribing: false }))).toBe(false);
            expect(isTranscribing(makeState({ isTranscribing: true }))).toBe(true);
        });

        it('isAsyncTranscriptionActive requires strict true on both asyncTranscription and isTranscribingEnabled', () => {
            expect(isAsyncTranscriptionActive(makeState({ omitMetadata: true }))).toBe(false);
            expect(isAsyncTranscriptionActive(makeState({
                asyncTranscription: true,
                isTranscribingEnabled: false
            }))).toBe(false);
            expect(isAsyncTranscriptionActive(makeState({
                asyncTranscription: false,
                isTranscribingEnabled: true
            }))).toBe(false);
            expect(isAsyncTranscriptionActive(makeState({
                asyncTranscription: true,
                isTranscribingEnabled: true
            }))).toBe(true);
        });

        it('isRecorderTranscriptionsRunning and isSubtitlesOnlyTranscriberRunning distinguish recorder vs subtitles-only', () => {
            expect(isRecorderTranscriptionsRunning(makeState({
                isTranscribing: false,
                isTranscribingEnabled: true
            }))).toBe(false);
            expect(isSubtitlesOnlyTranscriberRunning(makeState({
                isTranscribing: false,
                isTranscribingEnabled: false
            }))).toBe(false);

            const recorderState = makeState({
                isTranscribing: true,
                isTranscribingEnabled: true
            });

            expect(isRecorderTranscriptionsRunning(recorderState)).toBe(true);
            expect(isSubtitlesOnlyTranscriberRunning(recorderState)).toBe(false);

            const subtitlesOnlyState = makeState({
                isTranscribing: true,
                isTranscribingEnabled: false
            });

            expect(isRecorderTranscriptionsRunning(subtitlesOnlyState)).toBe(false);
            expect(isSubtitlesOnlyTranscriberRunning(subtitlesOnlyState)).toBe(true);
        });

        it('canAddTranscriber requires both config.transcription.enabled and JWT permission', () => {
            mocks.isJwtFeatureEnabled.mockReturnValue(true);
            expect(canAddTranscriber(makeState({ transcriptionEnabled: false }))).toBe(false);
            expect(canAddTranscriber(makeState({ transcriptionEnabled: true }))).toBe(true);
            expect(mocks.isJwtFeatureEnabled).toHaveBeenCalledWith(
                expect.any(Object),
                MEET_FEATURES.TRANSCRIPTION,
                false
            );

            mocks.isJwtFeatureEnabled.mockReturnValue(false);
            expect(canAddTranscriber(makeState({ transcriptionEnabled: true }))).toBe(false);
        });
    });
});
