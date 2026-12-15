import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { CONFERENCE_PROPERTIES_CHANGED, CONFERENCE_WILL_JOIN } from '../base/conference/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { TRANSCRIBER_JOINED, TRANSCRIBER_LEFT } from './actionTypes';
import './reducer';

type ITranscribingState = IReduxState['features/transcribing'];

describe('Transcribing Reducer Unit Tests', () => {
    const reducer: Reducer<ITranscribingState> = ReducerRegistry._elements['features/transcribing'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns initial state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            isTranscribing: false,
            transcriberJID: null
        });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('handles TRANSCRIBER_JOINED', () => {
        const initial: ITranscribingState = Object.freeze({
            isTranscribing: false,
            transcriberJID: null
        });
        const state = reducer(initial, {
            type: TRANSCRIBER_JOINED,
            transcriberJID: 'transcriber@example.com'
        });

        expect(state).toEqual({
            isTranscribing: true,
            transcriberJID: 'transcriber@example.com'
        });
    });

    it('handles TRANSCRIBER_LEFT', () => {
        const activeState: ITranscribingState = Object.freeze({
            isTranscribing: true,
            transcriberJID: 'transcriber@example.com'
        });
        const state = reducer(activeState, {
            type: TRANSCRIBER_LEFT,
            transcriberJID: 'transcriber@example.com'
        });

        expect(state).toEqual({
            isTranscribing: false,
            transcriberJID: undefined
        });
    });

    it('resets to initial state on CONFERENCE_WILL_JOIN', () => {
        const activeState: ITranscribingState = Object.freeze({
            isTranscribing: true,
            transcriberJID: 'transcriber@example.com'
        });
        const state = reducer(activeState, { type: CONFERENCE_WILL_JOIN });

        expect(state).toEqual({
            isTranscribing: false,
            transcriberJID: null
        });
    });

    it('updates isTranscribing on CONFERENCE_PROPERTIES_CHANGED when audio-recording-enabled changes', () => {
        const initial: ITranscribingState = Object.freeze({
            isTranscribing: false,
            transcriberJID: null
        });

        const unchanged = reducer(initial, {
            type: CONFERENCE_PROPERTIES_CHANGED,
            properties: {}
        });

        expect(unchanged).toBe(initial);

        const enabled = reducer(initial, {
            type: CONFERENCE_PROPERTIES_CHANGED,
            properties: { 'audio-recording-enabled': 'true' }
        });

        expect(enabled).toEqual({
            isTranscribing: true,
            transcriberJID: null
        });

        const sameAgain = reducer(Object.freeze(enabled), {
            type: CONFERENCE_PROPERTIES_CHANGED,
            properties: { 'audio-recording-enabled': 'true' }
        });

        expect(sameAgain).toBe(enabled);

        const disabled = reducer(Object.freeze(enabled), {
            type: CONFERENCE_PROPERTIES_CHANGED,
            properties: { 'audio-recording-enabled': 'false' }
        });

        expect(disabled).toEqual({
            isTranscribing: false,
            transcriberJID: null
        });
    });
});
