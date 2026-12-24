import { AnyAction, createStore } from 'redux';
import thunk from 'redux-thunk';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_WILL_MOUNT } from '../../base/app/actionTypes';
import { PARTICIPANT_JOINED, PARTICIPANT_LEFT } from '../../base/participants/actionTypes';
import MiddlewareRegistry from '../../base/redux/MiddlewareRegistry';
import { SET_START_RECORDING_INTENT, SET_STOP_RECORDING_INTENT } from '../../recording/actionTypes';

import './middleware';

const {
    activeSession,
    conference,
    isE2EEOnInMeeting,
    isJwtFeatureEnabled,
    isRecorderTranscriptionsRunning,
    listeners,
    sendEvent
} = vi.hoisted(() => {
    const metadata = { getMetadata: vi.fn(), setMetadata: vi.fn() };

    return {
        activeSession: { current: undefined as { id: string; } | undefined },
        conference: {
            getMetadataHandler: () => metadata,
            getTranscriptionStatus: vi.fn(),
            startRecording: vi.fn(),
            stopRecording: vi.fn()
        },
        isE2EEOnInMeeting: vi.fn(),
        isJwtFeatureEnabled: vi.fn(),
        isRecorderTranscriptionsRunning: vi.fn(),
        listeners: {} as Record<string, (data: any) => void>,
        sendEvent: vi.fn<(store: unknown, type: string, data: { id: string; }) => void>()
    };
});

vi.mock('react-native', () => {
    return {
        NativeEventEmitter: class {
            addListener(name: string, listener: (data: any) => void) {
                listeners[name] = listener;
            }
        },
        NativeModules: { ExternalAPI: { START_RECORDING: 'START_RECORDING', STOP_RECORDING: 'STOP_RECORDING' } }
    };
});

vi.mock('../../../../modules/API/constants', () => ({}));
vi.mock('../../app/actions.native', () => ({}));
vi.mock('../../base/conference/constants', () => ({}));
vi.mock('../../base/conference/functions', () => ({ getCurrentConference: () => conference }));
vi.mock('../../base/config/actions', () => ({}));
vi.mock('../../base/config/functions', () => ({}));
vi.mock('../../base/config/functions.native', () => ({}));
vi.mock('../../base/connection/constants', () => ({}));
vi.mock('../../base/connection/utils', () => ({}));
vi.mock('../../base/jwt/functions', () => ({ isJwtFeatureEnabled }));
vi.mock('../../base/lib-jitsi-meet', () => ({
    default: { constants: { transcriptionStatus: { OFF: 'off' } } },
    JitsiRecordingConstants: {
        mode: { FILE: 'file', STREAM: 'stream' },
        status: { OFF: 'off', ON: 'on', PENDING: 'pending' }
    }
}));
vi.mock('../../base/media/actions', () => ({}));
vi.mock('../../base/tracks/actions.native', () => ({}));
vi.mock('../../base/tracks/constants', () => ({}));
vi.mock('../../base/tracks/functions.native', () => ({}));
vi.mock('../../chat/actions.native', () => ({}));
vi.mock('../../base/util/copyText', () => ({}));
vi.mock('../../dropbox/functions', () => ({ isEnabled: () => false }));
vi.mock('../../e2ee/functions', () => ({ isE2EEOnInMeeting }));
vi.mock('../../jaas/functions', () => ({}));
vi.mock('../../lobby/actions.native', () => ({}));
vi.mock('../../lobby/functions', () => ({}));
vi.mock('../../notifications/actions', () => ({}));
vi.mock('../../notifications/constants', () => ({}));
vi.mock('../../recording/functions', () => ({
    getActiveSession: (_state: unknown, mode: string) => mode === 'file' ? activeSession.current : undefined
}));
vi.mock('../../recording/logger', () => ({ default: {} }));
vi.mock('../../subtitles/actions.any', () => ({
    setRequestingSubtitles: (...args: unknown[]) => ({ args, type: 'SET_SUBTITLES' })
}));
vi.mock('../../transcribing/functions', () => ({ isRecorderTranscriptionsRunning }));
vi.mock('../../video-menu/actions.native', () => ({}));
vi.mock('../react-native-sdk/functions', () => ({ isExternalAPIAvailable: () => true }));
vi.mock('./actions', () => ({}));
vi.mock('./logger', () => ({ default: {} }));

vi.mock('./functions', () => {
    return {
        participantToParticipantInfo: (participant: { id: string; }) => ({ id: participant.id }),
        sendEvent
    };
});

vi.mock('../../base/participants/functions', () => {
    const isScreenShareParticipant = (participant?: { fakeParticipant?: string; }) =>
        participant?.fakeParticipant === 'RemoteScreenShare';

    return {
        isScreenShareParticipant,
        isScreenShareParticipantById: (state: any, id: string) =>
            isScreenShareParticipant(state['features/base/participants'].remote.get(id))
    };
});

const seenActions: AnyAction[] = [];

const createTestStore = () => {
    const reducer = (state: any = {
        'features/base/conference': { conference },
        'features/base/config': { recordingService: { enabled: true } },
        'features/base/media': { audio: { muted: false } },
        'features/base/participants': { remote: new Map() }
    }, action: AnyAction) => {
        seenActions.push(action);

        const remote = new Map(state['features/base/participants'].remote);

        if (action.type === PARTICIPANT_JOINED) {
            remote.set(action.participant.id, action.participant);
        } else if (action.type === PARTICIPANT_LEFT) {
            remote.delete(action.participant.id);
        } else {
            return state;
        }

        return {
            ...state,
            'features/base/participants': { remote }
        };
    };

    return createStore(reducer, MiddlewareRegistry.applyMiddleware(thunk));
};

const setupRecording = () => {
    const store = createTestStore();

    seenActions.length = 0;
    store.dispatch({ type: APP_WILL_MOUNT });

    return seenActions;
};

const findAction = (type: string) => seenActions.find(action => action.type === type);

const sentEvents = () => sendEvent.mock.calls.map(([ , type, data ]) => `${type} ${data.id}`);

describe('mobile external API middleware', () => {
    beforeEach(() => {
        sendEvent.mockClear();
    });

    it('does not report a screen share tile joining or leaving', () => {
        const store = createTestStore();
        const tile = {
            fakeParticipant: 'RemoteScreenShare',
            id: 'abcd-v1'
        };

        store.dispatch({
            participant: tile,
            type: PARTICIPANT_JOINED
        });
        store.dispatch({
            participant: tile,
            type: PARTICIPANT_LEFT
        });

        expect(sentEvents()).toEqual([]);
    });

    it('reports a participant joining and leaving', () => {
        const store = createTestStore();
        const participant = { id: 'abcd' };

        store.dispatch({
            participant,
            type: PARTICIPANT_JOINED
        });
        store.dispatch({
            participant,
            type: PARTICIPANT_LEFT
        });

        expect(sentEvents()).toEqual([ `${PARTICIPANT_JOINED} abcd`, `${PARTICIPANT_LEFT} abcd` ]);
    });

    describe('recording commands', () => {
        const fileStart = { mode: 'file', shouldShare: true };

        const { getMetadata, setMetadata } = conference.getMetadataHandler();

        beforeEach(() => {
            activeSession.current = undefined;
            getMetadata.mockReset().mockReturnValue({});
            setMetadata.mockClear();
            conference.getTranscriptionStatus.mockReset().mockReturnValue('off');
            isE2EEOnInMeeting.mockReset().mockReturnValue(false);
            isJwtFeatureEnabled.mockReset().mockReturnValue(true);
            isRecorderTranscriptionsRunning.mockReset().mockReturnValue(false);
            conference.startRecording.mockClear();
            conference.stopRecording.mockClear();
        });

        it('seeds the start intent and requests the recording in the room metadata', () => {
            const dispatched = setupRecording();

            listeners.START_RECORDING(fileStart);

            expect(dispatched).toContainEqual({
                intent: { recording: true,
                    transcription: false },
                type: SET_START_RECORDING_INTENT
            });
            expect(conference.startRecording).toHaveBeenCalledTimes(1);
            expect(setMetadata).toHaveBeenCalledExactlyOnceWith('recording', { isRecordingRequested: true });
        });

        it('lets the subtitles action write the metadata when transcription is requested too', () => {
            const dispatched = setupRecording();

            listeners.START_RECORDING({ ...fileStart,
                transcription: true });

            expect(dispatched).toContainEqual({
                intent: { recording: true,
                    transcription: true },
                type: SET_START_RECORDING_INTENT
            });
            expect(dispatched).toContainEqual({
                args: [ true, false, null, true, true ],
                type: 'SET_SUBTITLES'
            });
            expect(setMetadata).not.toHaveBeenCalled();
        });

        it.each([
            { e2ee: false, featureEnabled: false, reason: 'the user lacks the transcription feature' },
            { e2ee: true, featureEnabled: true, reason: 'E2EE blocks transcription' }
        ])('publishes the file recording request when $reason', ({ e2ee, featureEnabled }) => {
            isE2EEOnInMeeting.mockReturnValue(e2ee);
            isJwtFeatureEnabled.mockReturnValue(featureEnabled);
            setupRecording();

            listeners.START_RECORDING({ ...fileStart, transcription: true });

            expect(findAction(SET_START_RECORDING_INTENT)?.intent).toEqual({
                recording: true,
                transcription: false
            });
            expect(conference.startRecording).toHaveBeenCalledTimes(1);
            expect(findAction('SET_SUBTITLES')?.args).toEqual([ true, false, null, true, true ]);
            expect(setMetadata).toHaveBeenCalledExactlyOnceWith('recording', { isRecordingRequested: true });
        });

        it('does not seed another start intent for an active file recording', () => {
            activeSession.current = { id: 'session' };
            setupRecording();

            listeners.START_RECORDING(fileStart);

            expect(conference.startRecording).toHaveBeenCalledTimes(1);
            expect(findAction(SET_START_RECORDING_INTENT)).toBeUndefined();
            expect(setMetadata).not.toHaveBeenCalled();
        });

        it('publishes the file recording request when transcription is already running', () => {
            conference.getTranscriptionStatus.mockReturnValue('on');
            getMetadata.mockReturnValue({ recording: { isTranscribingEnabled: true } });
            setupRecording();

            listeners.START_RECORDING({ ...fileStart, transcription: true });

            expect(findAction(SET_START_RECORDING_INTENT)?.intent).toEqual({
                recording: true,
                transcription: false
            });
            expect(setMetadata).toHaveBeenCalledExactlyOnceWith('recording', {
                isRecordingRequested: true,
                isTranscribingEnabled: true
            });
        });

        it('keeps the recording requested when transcription starts during a recording', () => {
            activeSession.current = { id: 'session' };
            const dispatched = setupRecording();

            listeners.START_RECORDING({ mode: 'stream',
                rtmpStreamKey: 'key',
                transcription: true });

            expect(dispatched).toContainEqual({
                args: [ true, false, null, true, true ],
                type: 'SET_SUBTITLES'
            });
        });

        it('does not request a file recording for a stream', () => {
            setupRecording();

            listeners.START_RECORDING({ mode: 'stream',
                rtmpStreamKey: 'key' });

            expect(conference.startRecording).toHaveBeenCalledTimes(1);
            expect(findAction(SET_START_RECORDING_INTENT)).toBeUndefined();
            expect(setMetadata).not.toHaveBeenCalled();
        });

        it('seeds the stop intent and clears the recording request when a session is active', () => {
            activeSession.current = { id: 'session' };
            const dispatched = setupRecording();

            listeners.STOP_RECORDING({ mode: 'file' });

            expect(dispatched).toContainEqual({
                intent: { recording: true,
                    transcription: false },
                type: SET_STOP_RECORDING_INTENT
            });
            expect(setMetadata).toHaveBeenCalledExactlyOnceWith('recording', { isRecordingRequested: false });
            expect(conference.stopRecording).toHaveBeenCalledWith('session');
        });

        it('stops the transcription together with the recording', () => {
            activeSession.current = { id: 'session' };
            isRecorderTranscriptionsRunning.mockReturnValue(true);
            const dispatched = setupRecording();

            listeners.STOP_RECORDING({ mode: 'file',
                transcription: true });

            expect(dispatched).toContainEqual({
                intent: { recording: true,
                    transcription: true },
                type: SET_STOP_RECORDING_INTENT
            });
            expect(dispatched).toContainEqual({
                args: [ false, false, null, true, false, false ],
                type: 'SET_SUBTITLES'
            });
            expect(setMetadata).toHaveBeenCalledExactlyOnceWith('recording', {
                isRecordingRequested: false,
                isTranscribingEnabled: false
            });
        });

        it('seeds a recording-only stop intent when transcription has not started', () => {
            activeSession.current = { id: 'session' };
            setupRecording();

            listeners.STOP_RECORDING({ mode: 'file', transcription: true });

            expect(findAction(SET_STOP_RECORDING_INTENT)?.intent).toEqual({
                recording: true,
                transcription: false
            });
            expect(findAction('SET_SUBTITLES')?.args).toEqual([ false, false, null, true, false, false ]);
            expect(conference.stopRecording).toHaveBeenCalledWith('session');
        });

        it('keeps the recording requested when only the transcription is stopped', () => {
            activeSession.current = { id: 'session' };
            isRecorderTranscriptionsRunning.mockReturnValue(true);
            const dispatched = setupRecording();

            listeners.STOP_RECORDING({ mode: 'stream',
                transcription: true });

            expect(dispatched).toContainEqual({
                intent: { recording: false,
                    transcription: true },
                type: SET_STOP_RECORDING_INTENT
            });
            expect(dispatched).toContainEqual({
                args: [ false, false, null, true, false, true ],
                type: 'SET_SUBTITLES'
            });
            expect(setMetadata).toHaveBeenCalledExactlyOnceWith('recording', { isTranscribingEnabled: false });
        });

        it('lets the subtitles action write the metadata when only the transcription was running', () => {
            isRecorderTranscriptionsRunning.mockReturnValue(true);
            const dispatched = setupRecording();

            listeners.STOP_RECORDING({ mode: 'file',
                transcription: true });

            expect(dispatched).toContainEqual({
                args: [ false, false, null, true, false, false ],
                type: 'SET_SUBTITLES'
            });
            expect(setMetadata).not.toHaveBeenCalled();
        });

        it.each([
            { caseName: 'stopping only recording', options: { mode: 'file' }, subtitlesArgs: undefined },
            { caseName: 'cancelling pending transcription', options: { mode: 'file', transcription: true },
                subtitlesArgs: [ false, false, null, true, false, false ] }
        ])('does not seed a stop intent with no active session when $caseName', ({ options, subtitlesArgs }) => {
            setupRecording();

            listeners.STOP_RECORDING(options);

            expect(findAction(SET_STOP_RECORDING_INTENT)).toBeUndefined();
            expect(findAction('SET_SUBTITLES')?.args).toEqual(subtitlesArgs);
            expect(setMetadata).not.toHaveBeenCalled();
            expect(conference.stopRecording).toHaveBeenCalledWith(undefined);
        });
    });
});
