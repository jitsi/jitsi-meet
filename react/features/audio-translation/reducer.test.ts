import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { PARTICIPANT_LEFT } from '../base/participants/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CLEAR_AUDIO_TRANSLATION,
    CLEAR_RECEIVING_TRANSLATED_SOURCES,
    SET_AUDIO_TRANSLATION_LANGUAGE,
    SET_PARTICIPANT_AUDIO_TRANSLATION_LANGUAGE,
    SET_TRANSLATION_LISTENERS,
    UPDATE_TRANSLATED_SOURCE_SENDING
} from './actionTypes';
import './reducer';

type IAudioTranslationState = IReduxState['features/audio-translation'];

const freezeState = (state: IAudioTranslationState): IAudioTranslationState => {
    Object.values(state).forEach(Object.freeze);

    return Object.freeze(state);
};

describe('Audio Translation Reducer Unit Tests', () => {
    const reducer: Reducer<IAudioTranslationState> = ReducerRegistry._elements['features/audio-translation'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            language: null,
            participantLanguages: {},
            receivingSources: [],
            translationListeners: []
        });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    describe('CLEAR_AUDIO_TRANSLATION', () => {
        it('clears local language and participantLanguages, preserves receivingSources and translationListeners', () => {
            const stateWithData: IAudioTranslationState = Object.freeze({
                language: 'es',
                participantLanguages: { 'p1': 'fr' },
                receivingSources: [ 'endpoint1-a0.en' ],
                translationListeners: [ 'endpoint2' ]
            });

            const cleared = reducer(stateWithData, { type: CLEAR_AUDIO_TRANSLATION });

            expect(cleared.language).toBeNull();
            expect(cleared.participantLanguages).toEqual({});
            expect(cleared.receivingSources).toEqual([ 'endpoint1-a0.en' ]);
            expect(cleared.translationListeners).toEqual([ 'endpoint2' ]);
        });
    });

    describe('CLEAR_RECEIVING_TRANSLATED_SOURCES', () => {
        it('clears receivingSources only', () => {
            const stateWithData: IAudioTranslationState = Object.freeze({
                language: 'es',
                participantLanguages: { 'p1': 'fr' },
                receivingSources: [ 'endpoint1-a0.en' ],
                translationListeners: [ 'endpoint2' ]
            });

            const cleared = reducer(stateWithData, { type: CLEAR_RECEIVING_TRANSLATED_SOURCES });

            expect(cleared.receivingSources).toEqual([]);
            expect(cleared.language).toBe('es');
            expect(cleared.participantLanguages).toEqual({ 'p1': 'fr' });
            expect(cleared.translationListeners).toEqual([ 'endpoint2' ]);
        });
    });

    describe('SET_AUDIO_TRANSLATION_LANGUAGE', () => {
        it('sets the default target language', () => {
            const state = reducer(undefined, { type: SET_AUDIO_TRANSLATION_LANGUAGE, language: 'es' });

            expect(state.language).toBe('es');
        });

        it('can set language to null to disable', () => {
            const initial: IAudioTranslationState = Object.freeze({ language: 'es', participantLanguages: {}, receivingSources: [], translationListeners: [] });
            const state = reducer(initial, { type: SET_AUDIO_TRANSLATION_LANGUAGE, language: null });

            expect(state.language).toBeNull();
        });
    });

    describe('SET_PARTICIPANT_AUDIO_TRANSLATION_LANGUAGE', () => {
        it('sets per-participant override language', () => {
            const state = reducer(undefined, { type: SET_PARTICIPANT_AUDIO_TRANSLATION_LANGUAGE, participantId: 'p1', language: 'fr' });

            expect(state.participantLanguages).toEqual({ 'p1': 'fr' });
        });

        it('can set participant language to null to disable for that participant', () => {
            const initial: IAudioTranslationState = Object.freeze({ language: 'es', participantLanguages: { 'p1': 'fr' }, receivingSources: [], translationListeners: [] });
            const state = reducer(initial, { type: SET_PARTICIPANT_AUDIO_TRANSLATION_LANGUAGE, participantId: 'p1', language: null });

            expect(state.participantLanguages).toEqual({ 'p1': null });
        });

        it('preserves other participant languages', () => {
            const initial = freezeState({ language: 'es', participantLanguages: { 'p1': 'fr', 'p2': 'de' }, receivingSources: [], translationListeners: [] });
            const state = reducer(initial, { type: SET_PARTICIPANT_AUDIO_TRANSLATION_LANGUAGE, participantId: 'p1', language: 'it' });

            expect(state.participantLanguages).toEqual({ 'p1': 'it', 'p2': 'de' });
        });
    });

    describe('PARTICIPANT_LEFT', () => {
        it('removes participant from participantLanguages and filters their receivingSources', () => {
            const initial: IAudioTranslationState = Object.freeze({
                language: 'es',
                participantLanguages: { 'p1': 'fr', 'p2': 'de' },
                receivingSources: [ 'p1-a0.en', 'p1-a1.es', 'p2-a0.fr' ],
                translationListeners: []
            });

            const state = reducer(initial, { type: PARTICIPANT_LEFT, participant: { id: 'p1' } });

            expect(state.participantLanguages).toEqual({ 'p2': 'de' });
            expect(state.receivingSources).toEqual([ 'p2-a0.fr' ]);
        });

        it('returns same state reference if participant had no entries', () => {
            const initial: IAudioTranslationState = Object.freeze({
                language: 'es',
                participantLanguages: { 'p2': 'de' },
                receivingSources: [ 'p2-a0.fr' ],
                translationListeners: []
            });

            const state = reducer(initial, { type: PARTICIPANT_LEFT, participant: { id: 'p1' } });

            expect(state).toBe(initial);
        });

        it('handles participant with no receivingSources but has language override', () => {
            const initial: IAudioTranslationState = Object.freeze({
                language: 'es',
                participantLanguages: { 'p1': 'fr' },
                receivingSources: [],
                translationListeners: []
            });

            const state = reducer(initial, { type: PARTICIPANT_LEFT, participant: { id: 'p1' } });

            expect(state.participantLanguages).toEqual({});
            expect(state.receivingSources).toEqual([]);
        });

        it('removes participant with a null language override and no sources', () => {
            const initial = freezeState({
                language: 'es',
                participantLanguages: { 'p1': null, 'p2': 'de' },
                receivingSources: [],
                translationListeners: []
            });

            const state = reducer(initial, { type: PARTICIPANT_LEFT, participant: { id: 'p1' } });

            expect(state.participantLanguages).toEqual({ 'p2': 'de' });
        });

        it('keeps p10-a0.en when p1 leaves and removes source when participant has no override', () => {
            const initial = freezeState({
                language: 'es',
                participantLanguages: {},
                receivingSources: [ 'p1-a0.en', 'p10-a0.en' ],
                translationListeners: []
            });

            const state = reducer(initial, { type: PARTICIPANT_LEFT, participant: { id: 'p1' } });

            expect(state.receivingSources).toEqual([ 'p10-a0.en' ]);
        });
    });

    describe('SET_TRANSLATION_LISTENERS', () => {
        it('sets translationListeners array', () => {
            const state = reducer(undefined, { type: SET_TRANSLATION_LISTENERS, ids: [ 'endpoint1', 'endpoint2' ] });

            expect(state.translationListeners).toEqual([ 'endpoint1', 'endpoint2' ]);
        });

        it('can clear listeners with empty array', () => {
            const initial: IAudioTranslationState = Object.freeze({ language: null, participantLanguages: {}, receivingSources: [], translationListeners: [ 'ep1' ] });
            const state = reducer(initial, { type: SET_TRANSLATION_LISTENERS, ids: [] });

            expect(state.translationListeners).toEqual([]);
        });
    });

    describe('UPDATE_TRANSLATED_SOURCE_SENDING', () => {
        it('adds source to receivingSources when sending is true and source not present', () => {
            const initial: IAudioTranslationState = Object.freeze({ language: null, participantLanguages: {}, receivingSources: [], translationListeners: [] });
            const state = reducer(initial, { type: UPDATE_TRANSLATED_SOURCE_SENDING, sourceName: 'ep1-a0.en', sending: true });

            expect(state.receivingSources).toEqual([ 'ep1-a0.en' ]);
        });

        it('removes source from receivingSources when sending is false and source present', () => {
            const initial: IAudioTranslationState = Object.freeze({ language: null, participantLanguages: {}, receivingSources: [ 'ep1-a0.en' ], translationListeners: [] });
            const state = reducer(initial, { type: UPDATE_TRANSLATED_SOURCE_SENDING, sourceName: 'ep1-a0.en', sending: false });

            expect(state.receivingSources).toEqual([]);
        });

        it('returns same state reference when sending matches current presence (true + present)', () => {
            const initial: IAudioTranslationState = Object.freeze({ language: null, participantLanguages: {}, receivingSources: [ 'ep1-a0.en' ], translationListeners: [] });
            const state = reducer(initial, { type: UPDATE_TRANSLATED_SOURCE_SENDING, sourceName: 'ep1-a0.en', sending: true });

            expect(state).toBe(initial);
        });

        it('returns same state reference when sending matches current presence (false + absent)', () => {
            const initial: IAudioTranslationState = Object.freeze({ language: null, participantLanguages: {}, receivingSources: [], translationListeners: [] });
            const state = reducer(initial, { type: UPDATE_TRANSLATED_SOURCE_SENDING, sourceName: 'ep1-a0.en', sending: false });

            expect(state).toBe(initial);
        });

        it('handles multiple sources independently without mutating input array', () => {
            const initial = freezeState({
                language: null,
                participantLanguages: {},
                receivingSources: [ 'ep1-a0.en' ],
                translationListeners: []
            });
            const state = reducer(initial, { type: UPDATE_TRANSLATED_SOURCE_SENDING, sourceName: 'ep2-a0.es', sending: true });

            expect(state.receivingSources).toEqual([ 'ep1-a0.en', 'ep2-a0.es' ]);
        });
    });
});
