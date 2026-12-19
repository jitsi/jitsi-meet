import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { CONFERENCE_PROPERTIES_CHANGED, CONFERENCE_WILL_JOIN } from '../base/conference/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { transcriberJoined, transcriberLeft } from './actions';
import './reducer';
// eslint-disable-next-line no-duplicate-imports, import/no-duplicates
import type { ITranscribingState } from './reducer';

describe('features/transcribing reducer', () => {
    const reducer: Reducer<ITranscribingState>
        = ReducerRegistry._elements['features/transcribing'];

    it('returns the default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toEqual({
            isTranscribing: false,
            transcriberJID: null
        });
    });

    it('returns the current state for an unknown action', () => {
        const state: ITranscribingState = {
            isTranscribing: true,
            transcriberJID: 'transcriber-1'
        };

        expect(reducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    it('handles CONFERENCE_PROPERTIES_CHANGED when audio-recording-enabled changes', () => {
        const state: ITranscribingState = {
            isTranscribing: false,
            transcriberJID: 'transcriber-1'
        };
        const enabledState = reducer(state, {
            type: CONFERENCE_PROPERTIES_CHANGED,
            properties: {
                'audio-recording-enabled': 'true'
            }
        });

        expect(enabledState).not.toBe(state);
        expect(enabledState).toEqual({
            isTranscribing: true,
            transcriberJID: 'transcriber-1'
        });

        const disabledState = reducer(enabledState, {
            type: CONFERENCE_PROPERTIES_CHANGED,
            properties: {
                'audio-recording-enabled': 'false'
            }
        });

        expect(disabledState).not.toBe(enabledState);
        expect(disabledState).toEqual({
            isTranscribing: false,
            transcriberJID: 'transcriber-1'
        });
    });

    it('ignores CONFERENCE_PROPERTIES_CHANGED when value is unchanged, undefined, or properties are absent', () => {
        const state: ITranscribingState = {
            isTranscribing: true,
            transcriberJID: 'transcriber-1'
        };

        expect(reducer(state, {
            type: CONFERENCE_PROPERTIES_CHANGED,
            properties: {
                'audio-recording-enabled': 'true'
            }
        })).toBe(state);

        expect(reducer(state, {
            type: CONFERENCE_PROPERTIES_CHANGED,
            properties: {}
        })).toBe(state);

        expect(reducer(state, {
            type: CONFERENCE_PROPERTIES_CHANGED
        })).toBe(state);
    });

    it('handles CONFERENCE_WILL_JOIN by resetting to initial state', () => {
        const state: ITranscribingState = {
            isTranscribing: true,
            transcriberJID: 'transcriber-1'
        };
        const nextState = reducer(state, {
            type: CONFERENCE_WILL_JOIN
        });

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            isTranscribing: false,
            transcriberJID: null
        });
    });

    it('handles TRANSCRIBER_JOINED', () => {
        const state: ITranscribingState = {
            isTranscribing: false,
            transcriberJID: null
        };
        const nextState = reducer(state, transcriberJoined('transcriber@muc.example.com'));

        expect(nextState).not.toBe(state);
        expect(nextState).toEqual({
            isTranscribing: true,
            transcriberJID: 'transcriber@muc.example.com'
        });
    });

    it('handles TRANSCRIBER_LEFT', () => {
        const state: ITranscribingState = {
            isTranscribing: true,
            transcriberJID: 'transcriber@muc.example.com'
        };
        const nextState = reducer(state, transcriberLeft('transcriber@muc.example.com', false));

        expect(nextState).not.toBe(state);
        expect(nextState).toStrictEqual({
            isTranscribing: false,
            transcriberJID: undefined
        });
    });
});
