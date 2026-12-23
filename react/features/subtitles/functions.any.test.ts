import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import {
    areClosedCaptionsEnabled,
    canStartSubtitles,
    getAvailableSubtitlesLanguages,
    isCCTabEnabled,
    isTranslationEnabled
} from './functions.any';

const mocks = vi.hoisted(() => ({
    canAddTranscriber: vi.fn(),
    isInBreakoutRoom: vi.fn(),
    isTranscribing: vi.fn()
}));

vi.mock('../base/i18n/i18next', () => ({
    TRANSLATION_LANGUAGES: [ 'en', 'es', 'fr', 'de' ],
    TRANSLATION_LANGUAGES_HEAD: [ 'en' ]
}));

vi.mock('../breakout-rooms/functions', () => ({
    isInBreakoutRoom: mocks.isInBreakoutRoom
}));
vi.mock('../transcribing/functions', () => ({
    canAddTranscriber: mocks.canAddTranscriber,
    isTranscribing: mocks.isTranscribing
}));

interface IStateOverrides {
    omitSettings?: boolean;
    showSubtitlesOnStage?: boolean;
    transcription?: {
        disableClosedCaptions?: boolean;
        enabled?: boolean;
        translationEnabled?: boolean;
        translationLanguages?: Array<string>;
        translationLanguagesHead?: Array<string>;
    };
}

/**
 * Builds a minimal Redux state for testing subtitles functions.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    return {
        'features/base/config': {
            transcription: overrides.transcription
        },
        'features/base/settings': overrides.omitSettings
            ? {}
            : {
                showSubtitlesOnStage: overrides.showSubtitlesOnStage
            }
    } as unknown as IReduxState;
}

describe('Subtitles Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.canAddTranscriber.mockReturnValue(false);
        mocks.isTranscribing.mockReturnValue(false);
        mocks.isInBreakoutRoom.mockReturnValue(false);
    });

    describe('canStartSubtitles', () => {
        it.each([
            [ false, false, false ],
            [ true, false, true ],
            [ false, true, true ],
            [ true, true, true ]
        ])('canAddTranscriber=%s, isTranscribing=%s -> %s', (canAdd, transcribing, expected) => {
            mocks.canAddTranscriber.mockReturnValue(canAdd);
            mocks.isTranscribing.mockReturnValue(transcribing);

            expect(canStartSubtitles(makeState())).toBe(expected);
        });
    });

    describe('getAvailableSubtitlesLanguages', () => {
        it('uses configured head and translation languages without duplicating head entries', () => {
            const state = makeState({
                transcription: {
                    translationLanguages: [ 'en', 'fr', 'de', 'es' ],
                    translationLanguagesHead: [ 'en', 'de' ]
                }
            });

            expect(getAvailableSubtitlesLanguages(state)).toEqual([ 'en', 'de', 'fr', 'es' ]);
        });

        it('places selectedLanguage right after head languages when not in head', () => {
            const state = makeState({
                transcription: {
                    translationLanguages: [ 'en', 'fr', 'de', 'es' ],
                    translationLanguagesHead: [ 'en', 'de' ]
                }
            });

            expect(getAvailableSubtitlesLanguages(state, 'es')).toEqual([ 'en', 'de', 'es', 'fr' ]);
            expect(getAvailableSubtitlesLanguages(state, 'ja')).toEqual([ 'en', 'de', 'ja', 'fr', 'es' ]);
        });

        it('does not duplicate selectedLanguage when it is already in head languages', () => {
            const state = makeState({
                transcription: {
                    translationLanguages: [ 'en', 'fr', 'de' ],
                    translationLanguagesHead: [ 'en', 'de' ]
                }
            });

            expect(getAvailableSubtitlesLanguages(state, 'en')).toEqual([ 'en', 'de', 'fr' ]);
        });

        it('ignores null, undefined, or empty selectedLanguage and falls back to default i18n lists', () => {
            const state = makeState();
            const expectedDefaults = [ 'en', 'es', 'fr', 'de' ];

            expect(getAvailableSubtitlesLanguages(state)).toEqual(expectedDefaults);
            expect(getAvailableSubtitlesLanguages(state, undefined)).toEqual(expectedDefaults);
            expect(getAvailableSubtitlesLanguages(state, null)).toEqual(expectedDefaults);
            expect(getAvailableSubtitlesLanguages(state, '')).toEqual(expectedDefaults);
        });
    });

    describe('isTranslationEnabled', () => {
        it.each([
            [ undefined, true ],
            [ true, true ],
            [ false, false ]
        ])('translationEnabled=%s -> %s', (translationEnabled, expected) => {
            const state = makeState({
                transcription: translationEnabled === undefined ? undefined : { translationEnabled }
            });

            expect(isTranslationEnabled(state)).toBe(expected);
        });
    });

    describe('areClosedCaptionsEnabled', () => {
        it.each([
            [ false, 'transcription config is missing', undefined ],
            [ false, 'transcription is disabled', { enabled: false, disableClosedCaptions: false } ],
            [ false, 'closed captions are explicitly disabled', { enabled: true, disableClosedCaptions: true } ],
            [ true, 'transcription is enabled and closed captions are allowed', { enabled: true, disableClosedCaptions: false } ]
        ])('returns %s when %s', (expected, _, transcription) => {
            expect(areClosedCaptionsEnabled(makeState({ transcription }))).toBe(expected);
        });
    });

    describe('isCCTabEnabled', () => {
        it('returns true when closed captions are enabled, subtitles are not on stage, and not in breakout room', () => {
            const state = makeState({
                omitSettings: true,
                transcription: { enabled: true, disableClosedCaptions: false }
            });

            expect(isCCTabEnabled(state)).toBe(true);
        });

        it.each([
            [ 'closed captions are disabled', false, false, false ],
            [ 'showSubtitlesOnStage is true', true, true, false ],
            [ 'participant is in a breakout room', true, false, true ]
        ])('returns false when %s', (_, ccEnabled, showOnStage, inBreakout) => {
            mocks.isInBreakoutRoom.mockReturnValue(inBreakout);
            const state = makeState({
                showSubtitlesOnStage: showOnStage,
                transcription: { enabled: ccEnabled, disableClosedCaptions: false }
            });

            expect(isCCTabEnabled(state)).toBe(false);
        });
    });
});
