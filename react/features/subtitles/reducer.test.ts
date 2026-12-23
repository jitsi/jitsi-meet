import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import { TRANSCRIBER_LEFT } from '../transcribing/actionTypes';

import {
    REMOVE_CACHED_TRANSCRIPT_MESSAGE,
    REMOVE_TRANSCRIPT_MESSAGE,
    SET_REQUESTING_SUBTITLES,
    SET_SUBTITLES_ERROR,
    STORE_SUBTITLE,
    TOGGLE_REQUESTING_SUBTITLES,
    UPDATE_TRANSCRIPT_MESSAGE
} from './actionTypes';
import { MAX_SUBTITLES_HISTORY } from './reducer';
import { ISubtitle, ITranscriptMessage } from './types';

type ISubtitlesState = IReduxState['features/subtitles'];

/**
 * Creates a sample transcript message for reducer tests.
 *
 * @param {Partial<ITranscriptMessage>} overrides - Optional fields to override.
 * @returns {ITranscriptMessage}
 */
function createTranscriptMessage(overrides: Partial<ITranscriptMessage> = {}): ITranscriptMessage {
    return {
        clearTimeOut: undefined,
        final: undefined,
        participant: { id: 'p1', name: 'Alice' },
        stable: 'Hello',
        unstable: 'world',
        ...overrides
    };
}

/**
 * Creates a sample subtitle entry for reducer tests.
 *
 * @param {Partial<ISubtitle>} overrides - Optional fields to override.
 * @returns {ISubtitle}
 */
function createSubtitle(overrides: Partial<ISubtitle> = {}): ISubtitle {
    return {
        id: 'sub-1',
        interim: true,
        participantId: 'p1',
        text: 'Hello',
        timestamp: 1000,
        ...overrides
    };
}

describe('Subtitles Reducer Unit Tests', () => {
    const reducer: Reducer<ISubtitlesState> = ReducerRegistry._elements['features/subtitles'];

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            _cachedTranscriptMessages: new Map(),
            _displaySubtitles: false,
            _hasError: false,
            _interimSubtitleIndexById: new Map(),
            _language: null,
            _requestingSubtitles: false,
            _transcriptMessages: new Map(),
            messages: [],
            subtitlesHistory: []
        });
        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    describe('transcript message lifecycle', () => {
        it('adds/updates message in _transcriptMessages and removes matching key from _cachedTranscriptMessages', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const cachedMsg = createTranscriptMessage({ stable: 'Old' });
            const seededState: ISubtitlesState = {
                ...initial,
                _cachedTranscriptMessages: new Map([ [ 'msg-1', cachedMsg ] ])
            };
            const updatedMsg = createTranscriptMessage({ stable: 'New', final: 'New' });

            const nextState = reducer(seededState, {
                type: UPDATE_TRANSCRIPT_MESSAGE,
                transcriptMessageID: 'msg-1',
                newTranscriptMessage: updatedMsg
            });

            expect(nextState._transcriptMessages.get('msg-1')).toBe(updatedMsg);
            expect(nextState._cachedTranscriptMessages.has('msg-1')).toBe(false);
            expect(seededState._cachedTranscriptMessages.has('msg-1')).toBe(true);
        });

        it('caches non-final message when removed and skips caching for final or missing messages', () => {
            const nonFinalMsg = createTranscriptMessage({ final: undefined });
            const finalMsg = createTranscriptMessage({ final: 'Final text' });
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const seededState: ISubtitlesState = {
                ...initial,
                _transcriptMessages: new Map([
                    [ 'msg-interim', nonFinalMsg ],
                    [ 'msg-final', finalMsg ]
                ])
            };

            const afterInterimRemove = reducer(seededState, {
                type: REMOVE_TRANSCRIPT_MESSAGE,
                transcriptMessageID: 'msg-interim'
            });

            expect(afterInterimRemove._transcriptMessages.has('msg-interim')).toBe(false);
            expect(afterInterimRemove._cachedTranscriptMessages.get('msg-interim')).toBe(nonFinalMsg);

            const afterFinalRemove = reducer(afterInterimRemove, {
                type: REMOVE_TRANSCRIPT_MESSAGE,
                transcriptMessageID: 'msg-final'
            });

            expect(afterFinalRemove._transcriptMessages.has('msg-final')).toBe(false);
            expect(afterFinalRemove._cachedTranscriptMessages.has('msg-final')).toBe(false);

            const afterMissingRemove = reducer(afterFinalRemove, {
                type: REMOVE_TRANSCRIPT_MESSAGE,
                transcriptMessageID: 'msg-missing'
            });

            expect(afterMissingRemove._cachedTranscriptMessages.has('msg-missing')).toBe(false);
        });

        it('deletes message from _cachedTranscriptMessages on REMOVE_CACHED_TRANSCRIPT_MESSAGE', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const seededState: ISubtitlesState = {
                ...initial,
                _cachedTranscriptMessages: new Map([ [ 'msg-1', createTranscriptMessage() ] ])
            };

            const nextState = reducer(seededState, {
                type: REMOVE_CACHED_TRANSCRIPT_MESSAGE,
                transcriptMessageID: 'msg-1'
            });

            expect(nextState._cachedTranscriptMessages.has('msg-1')).toBe(false);
            expect(seededState._cachedTranscriptMessages.has('msg-1')).toBe(true);
        });
    });

    describe('requesting, error, and transcriber leave actions', () => {
        it('updates requesting state and clears error on SET_REQUESTING_SUBTITLES and TOGGLE_REQUESTING_SUBTITLES', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const withError = reducer(initial, { type: SET_SUBTITLES_ERROR, hasError: true });

            expect(withError._hasError).toBe(true);

            const requesting = reducer(withError, {
                type: SET_REQUESTING_SUBTITLES,
                displaySubtitles: true,
                enabled: true,
                language: 'en'
            });

            expect(requesting).toMatchObject({
                _displaySubtitles: true,
                _hasError: false,
                _language: 'en',
                _requestingSubtitles: true
            });

            const toggled = reducer({ ...requesting, _hasError: true }, { type: TOGGLE_REQUESTING_SUBTITLES });

            expect(toggled._requestingSubtitles).toBe(false);
            expect(toggled._hasError).toBe(false);
        });

        it('resets state to defaults on TRANSCRIBER_LEFT', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const active = reducer(initial, {
                type: SET_REQUESTING_SUBTITLES,
                displaySubtitles: true,
                enabled: true,
                language: 'fr'
            });

            const afterLeave = reducer(active, { type: TRANSCRIBER_LEFT });

            expect(afterLeave).toEqual(initial);
        });
    });

    describe('STORE_SUBTITLE', () => {
        it('appends new subtitles, updates interim subtitles in place when interleaved, and appends after non-interim ones', () => {
            const interim1 = createSubtitle({ id: 'sub-1', interim: true, text: 'Hel' });
            const sub2 = createSubtitle({ id: 'sub-2', interim: false, participantId: 'p2', text: 'Hi there' });
            const final1 = createSubtitle({ id: 'sub-1', interim: false, text: 'Hello' });
            const duplicateIdAfterFinal = createSubtitle({ id: 'sub-1', interim: false, text: 'Hello again' });

            let state = reducer(undefined, { type: STORE_SUBTITLE, subtitle: interim1 });

            state = reducer(state, { type: STORE_SUBTITLE, subtitle: sub2 });
            expect(state.subtitlesHistory).toEqual([ interim1, sub2 ]);

            state = reducer(state, { type: STORE_SUBTITLE, subtitle: final1 });
            expect(state.subtitlesHistory).toEqual([ final1, sub2 ]);

            state = reducer(state, { type: STORE_SUBTITLE, subtitle: duplicateIdAfterFinal });
            expect(state.subtitlesHistory).toEqual([ final1, sub2, duplicateIdAfterFinal ]);
        });

        it('caps subtitlesHistory at MAX_SUBTITLES_HISTORY and keeps interim index in sync', () => {
            let state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

            for (let i = 0; i < MAX_SUBTITLES_HISTORY; i++) {
                state = reducer(state, {
                    type: STORE_SUBTITLE,
                    subtitle: createSubtitle({ id: `sub-${i}`, interim: false, text: `msg-${i}` })
                });
            }

            const trailingInterim = createSubtitle({
                id: 'sub-trailing',
                interim: true,
                text: 'partial'
            });

            state = reducer(state, { type: STORE_SUBTITLE, subtitle: trailingInterim });

            expect(state.subtitlesHistory).toHaveLength(MAX_SUBTITLES_HISTORY);
            expect(state.subtitlesHistory[0].id).toBe('sub-1');
            expect(state.subtitlesHistory[MAX_SUBTITLES_HISTORY - 1]).toEqual(trailingInterim);

            const trailingFinal = createSubtitle({
                id: 'sub-trailing',
                interim: false,
                text: 'complete'
            });

            state = reducer(state, { type: STORE_SUBTITLE, subtitle: trailingFinal });

            expect(state.subtitlesHistory).toHaveLength(MAX_SUBTITLES_HISTORY);
            expect(state.subtitlesHistory[MAX_SUBTITLES_HISTORY - 1]).toEqual(trailingFinal);
        });
    });
});
