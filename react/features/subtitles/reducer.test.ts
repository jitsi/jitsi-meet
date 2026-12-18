import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { CONFERENCE_WILL_JOIN } from '../base/conference/actionTypes';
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
import './reducer';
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
            _language: null,
            _requestingSubtitles: false,
            _transcriptMessages: new Map(),
            _userRequested: false,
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
    });

    describe('user request tracking', () => {
        it('marks requests made by the user and clears the mark when the subtitles are turned off', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const requested = reducer(initial, {
                type: SET_REQUESTING_SUBTITLES,
                displaySubtitles: true,
                enabled: true,
                language: 'en'
            });

            expect(requested._userRequested).toBe(true);

            const stopped = reducer(requested, {
                type: SET_REQUESTING_SUBTITLES,
                displaySubtitles: false,
                enabled: false,
                language: null
            });

            expect(stopped._userRequested).toBe(false);

            const toggledOn = reducer(stopped, { type: TOGGLE_REQUESTING_SUBTITLES });

            expect(toggledOn._userRequested).toBe(true);
            expect(reducer(toggledOn, { type: TOGGLE_REQUESTING_SUBTITLES })._userRequested).toBe(false);
        });

        it('does not mark requests made along with a recording or for a transcriber started by someone else', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const withRecording = reducer(initial, {
                type: SET_REQUESTING_SUBTITLES,
                displaySubtitles: false,
                enabled: true,
                forceBackendRecordingOn: true,
                language: null
            });
            const autoCaptions = reducer(initial, {
                type: SET_REQUESTING_SUBTITLES,
                displaySubtitles: true,
                enabled: true,
                language: null,
                skipMetadataUpdate: true
            });

            expect(withRecording._requestingSubtitles).toBe(true);
            expect(withRecording._userRequested).toBe(false);
            expect(autoCaptions._requestingSubtitles).toBe(true);
            expect(autoCaptions._userRequested).toBe(false);
        });

        it('keeps an earlier user request when a recording or auto captions turn the subtitles on again', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const requested = reducer(initial, { type: TOGGLE_REQUESTING_SUBTITLES });
            const withRecording = reducer(requested, {
                type: SET_REQUESTING_SUBTITLES,
                displaySubtitles: true,
                enabled: true,
                forceBackendRecordingOn: true,
                language: null
            });

            expect(withRecording._userRequested).toBe(true);
        });
    });

    describe('CONFERENCE_WILL_JOIN', () => {
        const seedTranscript = (state: ISubtitlesState): ISubtitlesState => {
            let next = reducer(state, {
                type: UPDATE_TRANSCRIPT_MESSAGE,
                transcriptMessageID: 'msg-1',
                newTranscriptMessage: createTranscriptMessage()
            });

            next = reducer(next, { type: STORE_SUBTITLE, subtitle: createSubtitle() });

            return reducer(next, { type: SET_SUBTITLES_ERROR, hasError: true });
        };

        it('drops the previous room\'s transcript but keeps a request the user made', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const requested = reducer(initial, {
                type: SET_REQUESTING_SUBTITLES,
                displaySubtitles: true,
                enabled: true,
                language: 'translation-languages:de'
            });
            const inRoom = seedTranscript(requested);

            expect(inRoom._transcriptMessages.size).toBe(1);
            expect(inRoom.subtitlesHistory).toHaveLength(1);

            const afterMove = reducer(inRoom, { type: CONFERENCE_WILL_JOIN });

            expect(afterMove).toEqual({
                ...initial,
                _displaySubtitles: true,
                _language: 'translation-languages:de',
                _requestingSubtitles: true,
                _userRequested: true
            });
        });

        it('clears a request that was not made by the user', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const autoCaptions = reducer(initial, {
                type: SET_REQUESTING_SUBTITLES,
                displaySubtitles: true,
                enabled: true,
                language: null,
                skipMetadataUpdate: true
            });

            expect(reducer(seedTranscript(autoCaptions), { type: CONFERENCE_WILL_JOIN })).toEqual(initial);
        });

        it('resets to defaults when no subtitles were requested', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

            expect(reducer(seedTranscript(initial), { type: CONFERENCE_WILL_JOIN })).toEqual(initial);
        });
    });
});
