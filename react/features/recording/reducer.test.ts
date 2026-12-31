import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { SET_ROOM } from '../base/conference/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CLEAR_RECORDING_SESSIONS,
    MARK_CONSENT_REQUESTED,
    RECORDING_SESSION_UPDATED,
    SET_LOCAL_RECORDING_RUNNING,
    SET_MEETING_HIGHLIGHT_BUTTON_STATE,
    SET_PENDING_CONSENT,
    SET_PENDING_RECORDING_NOTIFICATION_UID,
    SET_SELECTED_RECORDING_SERVICE,
    SET_START_RECORDING_INTENT,
    SET_START_RECORDING_NOTIFICATION_SHOWN,
    SET_STOP_RECORDING_INTENT,
    SET_STREAM_KEY
} from './actionTypes';
import './reducer';

type IRecordingState = IReduxState['features/recording'];
type ISessionData = IRecordingState['sessionDatas'][number];

const createSession = (overrides: Partial<ISessionData> = {}): ISessionData => Object.freeze({
    id: 'session-1',
    mode: 'file',
    status: 'on',
    ...overrides
});

describe('Recording Reducer Unit Tests', () => {
    const reducer: Reducer<IRecordingState> = ReducerRegistry._elements['features/recording'];
    const baseState = reducer(undefined, { type: 'UNKNOWN_ACTION' });

    const createState = (changes: Partial<IRecordingState> = {}): IRecordingState => {
        const frozenSessions = Object.freeze(
            (changes.sessionDatas ?? baseState.sessionDatas).map(session =>
                Object.isFrozen(session) ? session : Object.freeze(session)
            )
        ) as ISessionData[];

        return Object.freeze({
            ...baseState,
            ...changes,
            consentRequested: Object.freeze(new Set(changes.consentRequested ?? baseState.consentRequested)),
            pendingNotificationUids: Object.freeze({
                ...baseState.pendingNotificationUids,
                ...changes.pendingNotificationUids
            }),
            sessionDatas: frozenSessions
        });
    };

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state for unknown action', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state.consentRequested).toEqual(new Set());
        expect(state.disableHighlightMeetingMoment).toBe(false);
        expect(state.pendingNotificationUids).toEqual({});
        expect(state.selectedRecordingService).toBe('');
        expect(state.sessionDatas).toEqual([]);
    });

    describe('CLEAR_RECORDING_SESSIONS', () => {
        it('clears sessionDatas and recording intents while preserving other fields', () => {
            const state = createState({
                selectedRecordingService: 'dropbox',
                sessionDatas: [ createSession() ],
                startRecordingIntent: { recording: true, transcription: false },
                stopRecordingIntent: { recording: true, transcription: false }
            });

            const nextState = reducer(state, { type: CLEAR_RECORDING_SESSIONS });

            expect(nextState.sessionDatas).toEqual([]);
            expect(nextState.startRecordingIntent).toBeNull();
            expect(nextState.stopRecordingIntent).toBeNull();
            expect(nextState.selectedRecordingService).toBe('dropbox');
        });
    });

    describe('MARK_CONSENT_REQUESTED', () => {
        it('adds sessionId to consentRequested without mutating previous Set', () => {
            const state = createState({ consentRequested: new Set([ 's1' ]) });
            const nextState = reducer(state, { sessionId: 's2', type: MARK_CONSENT_REQUESTED });

            expect(nextState.consentRequested).toEqual(new Set([ 's1', 's2' ]));
            expect(state.consentRequested).toEqual(new Set([ 's1' ]));
        });
    });

    describe('SET_PENDING_CONSENT', () => {
        it('stores the unanswered consent request and clears it', () => {
            const pendingConsent = { audioWasMuted: false, videoWasMuted: true };
            const pendingState = reducer(createState(), { pendingConsent, type: SET_PENDING_CONSENT });

            expect(pendingState.pendingConsent).toEqual(pendingConsent);
            expect(reducer(pendingState, { type: SET_PENDING_CONSENT }).pendingConsent).toBeUndefined();
        });
    });

    describe('SET_ROOM', () => {
        it('forgets an unanswered consent request, so that it is asked again if the user returns', () => {
            const state = createState({
                consentRequested: new Set([ 's1' ]),
                pendingConsent: { audioWasMuted: false, videoWasMuted: true }
            });
            const nextState = reducer(state, { type: SET_ROOM });

            expect(nextState.pendingConsent).toBeUndefined();
            expect(nextState.consentRequested).toEqual(new Set());
        });

        it('keeps the sessions the user has already answered for', () => {
            const state = createState({ consentRequested: new Set([ 's1' ]) });

            expect(reducer(state, { type: SET_ROOM })).toBe(state);
        });
    });

    describe('RECORDING_SESSION_UPDATED', () => {
        it('appends a new session when id is not present', () => {
            const state = createState({ sessionDatas: [ createSession({ id: 's1' }) ] });
            const nextState = reducer(state, {
                sessionData: { id: 's2', mode: 'stream', status: 'pending' },
                type: RECORDING_SESSION_UPDATED
            });

            expect(nextState.sessionDatas).toHaveLength(2);
            expect(nextState.sessionDatas[1]).toEqual({ id: 's2', mode: 'stream', status: 'pending' });
        });

        it('updates matching session by id while keeping other sessions intact', () => {
            const s1 = createSession({ id: 's1', status: 'pending' });
            const s2 = createSession({ id: 's2', mode: 'stream', status: 'on' });
            const state = createState({ sessionDatas: [ s1, s2 ] });

            const nextState = reducer(state, {
                sessionData: { id: 's1', mode: 'file', status: 'on' },
                type: RECORDING_SESSION_UPDATED
            });

            expect(nextState.sessionDatas).toHaveLength(2);
            expect(nextState.sessionDatas[0]).toEqual({ id: 's1', mode: 'file', status: 'on' });
            expect(nextState.sessionDatas[1]).toBe(s2);
        });
    });

    describe('SET_PENDING_RECORDING_NOTIFICATION_UID', () => {
        it('stores notification uid per streamType immutably', () => {
            const state = createState({ pendingNotificationUids: { file: 'uid-1' } });
            const nextState = reducer(state, {
                streamType: 'stream',
                type: SET_PENDING_RECORDING_NOTIFICATION_UID,
                uid: 'uid-2'
            });

            expect(nextState.pendingNotificationUids).toEqual({ file: 'uid-1', stream: 'uid-2' });
            expect(state.pendingNotificationUids).toEqual({ file: 'uid-1' });
        });
    });

    describe('SET_SELECTED_RECORDING_SERVICE', () => {
        it('sets selectedRecordingService', () => {
            const nextState = reducer(createState(), {
                selectedRecordingService: 'jitsi',
                type: SET_SELECTED_RECORDING_SERVICE
            });

            expect(nextState.selectedRecordingService).toBe('jitsi');
        });
    });

    describe('SET_STREAM_KEY', () => {
        it('sets streamKey', () => {
            const nextState = reducer(createState(), {
                streamKey: 'live-key-123',
                type: SET_STREAM_KEY
            });

            expect(nextState.streamKey).toBe('live-key-123');
        });
    });

    describe('SET_MEETING_HIGHLIGHT_BUTTON_STATE', () => {
        it('sets disableHighlightMeetingMoment', () => {
            const nextState = reducer(createState(), {
                disabled: true,
                type: SET_MEETING_HIGHLIGHT_BUTTON_STATE
            });

            expect(nextState.disableHighlightMeetingMoment).toBe(true);
        });
    });

    describe('SET_START_RECORDING_INTENT', () => {
        it('sets and clears startRecordingIntent', () => {
            const intent = { recording: true, recordingStarted: false, transcription: true };
            const withIntent = reducer(createState(), { intent, type: SET_START_RECORDING_INTENT });

            expect(withIntent.startRecordingIntent).toEqual(intent);

            const cleared = reducer(createState(withIntent), { intent: null, type: SET_START_RECORDING_INTENT });

            expect(cleared.startRecordingIntent).toBeNull();
        });
    });

    describe('SET_STOP_RECORDING_INTENT', () => {
        it('sets and clears stopRecordingIntent', () => {
            const intent = { recording: true, transcription: false };
            const withIntent = reducer(createState(), { intent, type: SET_STOP_RECORDING_INTENT });

            expect(withIntent.stopRecordingIntent).toEqual(intent);

            const cleared = reducer(createState(withIntent), { intent: null, type: SET_STOP_RECORDING_INTENT });

            expect(cleared.stopRecordingIntent).toBeNull();
        });
    });

    describe('SET_START_RECORDING_NOTIFICATION_SHOWN', () => {
        it('sets wasStartRecordingSuggested to true', () => {
            const nextState = reducer(createState(), { type: SET_START_RECORDING_NOTIFICATION_SHOWN });

            expect(nextState.wasStartRecordingSuggested).toBe(true);
        });
    });

    describe('SET_LOCAL_RECORDING_RUNNING', () => {
        it('sets localRecordingRunning', () => {
            const nextState = reducer(createState(), {
                running: true,
                type: SET_LOCAL_RECORDING_RUNNING
            });

            expect(nextState.localRecordingRunning).toBe(true);
        });
    });
});
