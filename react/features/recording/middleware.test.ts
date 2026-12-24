import { AnyAction, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../base/app/actionTypes';
import { CONFERENCE_JOIN_IN_PROGRESS } from '../base/conference/actionTypes';
import { getCurrentConference } from '../base/conference/functions';
import { openDialog } from '../base/dialog/actions';
import { isJwtFeatureEnabled } from '../base/jwt/functions';
import {
    setAudioMuted,
    setAudioUnmutePermissions,
    setVideoMuted,
    setVideoUnmutePermissions
} from '../base/media/actions';
import { updateLocalRecordingStatus } from '../base/participants/actions';
import { getLocalParticipant, getParticipantDisplayName, isLocalParticipantModerator } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { playSound, stopSound } from '../base/sounds/actions';
import { TRACK_ADDED, TRACK_REMOVED, TRACK_UPDATED } from '../base/tracks/actionTypes';
import { SET_NOISE_SUPPRESSION_ENABLED } from '../noise-suppression/actionTypes';
import { hideNotification, showErrorNotification, showNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';
import { SET_SCREENSHARE_TRACKS } from '../screen-share/actionTypes';
import { SET_AUDIO_SETTINGS } from '../settings/actionTypes';
import { canAddTranscriber, isRecorderTranscriptionsRunning, isTranscribing } from '../transcribing/functions';

import { RECORDING_SESSION_UPDATED, START_LOCAL_RECORDING, STOP_LOCAL_RECORDING } from './actionTypes';
import {
    clearRecordingSessions,
    hidePendingRecordingNotification,
    markConsentRequested,
    setLocalRecordingRunning,
    setStartRecordingIntent,
    setStopRecordingIntent,
    showPendingRecordingNotification,
    showRecordingError,
    showRecordingWarning,
    showStartedRecordingNotification,
    showStoppedRecordingNotification,
    updateRecordingMetadata,
    updateRecordingSessionData
} from './actions';
import LocalRecordingManager from './components/Recording/LocalRecordingManager';
import {
    LIVE_STREAMING_OFF_SOUND_ID,
    LIVE_STREAMING_ON_SOUND_ID,
    RECORDING_AND_TRANSCRIPTION_ON_SOUND_ID,
    RECORDING_OFF_SOUND_ID,
    RECORDING_ON_SOUND_ID,
    TRANSCRIPTION_ON_SOUND_ID
} from './constants';
import {
    getActiveSession,
    getResourceId,
    getSessionById,
    registerRecordingAudioFiles,
    shouldRequireRecordingConsent,
    unregisterRecordingAudioFiles
} from './functions';
import { maybeNotifyRecordingStart, maybeNotifyRecordingStop } from './middleware';
import { getNudge } from './nudge';

vi.mock('../analytics/AnalyticsEvents', () => ({
    createRecordingEvent: vi.fn(() => ({}))
}));
vi.mock('../analytics/functions', () => ({
    sendAnalytics: vi.fn()
}));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: vi.fn()
}));
vi.mock('../base/dialog/actions', () => ({
    openDialog: vi.fn()
}));
vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: vi.fn(() => false)
}));
vi.mock('../base/lib-jitsi-meet', () => ({
    default: {
        constants: {
            recording: {
                error: {
                    BAD_REQUEST: 'bad-request',
                    POLICY_VIOLATION: 'policy-violation',
                    RESOURCE_CONSTRAINT: 'resource-constraint',
                    SERVICE_UNAVAILABLE: 'service-unavailable',
                    UNEXPECTED_REQUEST: 'unexpected-request'
                },
                mode: { FILE: 'file', STREAM: 'stream' },
                status: { OFF: 'off', ON: 'on', PENDING: 'pending' }
            }
        }
    },
    JitsiConferenceEvents: {
        RECORDER_STATE_CHANGED: 'conference.recorderStateChanged'
    },
    JitsiRecordingConstants: {
        mode: { FILE: 'file', STREAM: 'stream' },
        status: { OFF: 'off', ON: 'on', PENDING: 'pending' }
    }
}));
vi.mock('../base/media/actions', () => ({
    setAudioMuted: vi.fn(),
    setAudioUnmutePermissions: vi.fn(),
    setVideoMuted: vi.fn(),
    setVideoUnmutePermissions: vi.fn()
}));
vi.mock('../base/participants/actions', () => ({
    updateLocalRecordingStatus: vi.fn()
}));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: vi.fn(),
    getParticipantDisplayName: vi.fn(),
    isLocalParticipantModerator: vi.fn(() => false)
}));
vi.mock('../base/sounds/actions', () => ({
    playSound: vi.fn(),
    stopSound: vi.fn()
}));
vi.mock('../notifications/actions', () => ({
    hideNotification: vi.fn(),
    showErrorNotification: vi.fn(),
    showNotification: vi.fn()
}));
vi.mock('../transcribing/functions', () => ({
    canAddTranscriber: vi.fn(() => false),
    isRecorderTranscriptionsRunning: vi.fn(() => false),
    isTranscribing: vi.fn(() => false)
}));
vi.mock('./actions', () => ({
    clearRecordingSessions: vi.fn(),
    hidePendingRecordingNotification: vi.fn(),
    markConsentRequested: vi.fn(),
    setLocalRecordingRunning: vi.fn(),
    setStartRecordingIntent: vi.fn(),
    setStopRecordingIntent: vi.fn(),
    showPendingRecordingNotification: vi.fn(),
    showRecordingError: vi.fn(),
    showRecordingWarning: vi.fn(),
    showStartRecordingNotification: vi.fn(),
    showStartedRecordingNotification: vi.fn(),
    showStoppedRecordingNotification: vi.fn(),
    updateRecordingMetadata: vi.fn(),
    updateRecordingSessionData: vi.fn()
}));
vi.mock('./components/Recording', () => ({
    RecordingConsentDialog: 'RecordingConsentDialog'
}));
vi.mock('./components/Recording/LocalRecordingManager', () => ({
    default: {
        isRecordingLocally: vi.fn(() => true),
        selfRecording: { on: false, withVideo: false },
        startLocalRecording: vi.fn(),
        stopLocalRecording: vi.fn(),
        updateDesktopAudio: vi.fn(),
        updateMicrophone: vi.fn()
    }
}));
vi.mock('./functions', () => ({
    getActiveSession: vi.fn(),
    getResourceId: vi.fn(),
    getSessionById: vi.fn(),
    registerRecordingAudioFiles: vi.fn(),
    shouldRequireRecordingConsent: vi.fn(() => false),
    unregisterRecordingAudioFiles: vi.fn()
}));
vi.mock('./logger', () => ({
    default: {
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn()
    }
}));
vi.mock('./nudge', () => ({
    getNudge: vi.fn()
}));

const createState = (overrides: Partial<IReduxState> = {}): IReduxState => ({
    'features/base/conference': { conference: undefined } as unknown as IReduxState['features/base/conference'],
    'features/base/config': {} as unknown as IReduxState['features/base/config'],
    'features/base/media': {
        audio: { muted: false },
        video: { muted: false }
    } as unknown as IReduxState['features/base/media'],
    'features/recording': {
        consentRequested: new Set(),
        disableHighlightMeetingMoment: false,
        pendingNotificationUids: {},
        selectedRecordingService: '',
        sessionDatas: [],
        startRecordingIntent: null,
        stopRecordingIntent: null
    } as unknown as IReduxState['features/recording'],
    'features/subtitles': { _hasError: false } as unknown as IReduxState['features/subtitles'],
    ...overrides
}) as unknown as IReduxState;

const createTestStore = (
        initialState: Partial<IReduxState> = {},
        subscribeListeners = false
) => {
    const preloadedState = createState(initialState);

    const reducer = (state = preloadedState, action: AnyAction): IReduxState => {
        if (action.type === 'TEST_SET_STATE') {
            return { ...state, ...action.state };
        }

        if (action.type === 'SET_START_INTENT') {
            return {
                ...state,
                'features/recording': {
                    ...state['features/recording'],
                    startRecordingIntent: action.intent
                }
            };
        }

        return state;
    };

    const store = createStore(
        reducer,
        preloadedState,
        MiddlewareRegistry.applyMiddleware()
    );

    if (subscribeListeners) {
        StateListenerRegistry.subscribe(store);
    }

    return {
        store,
        updateState: (patch: Partial<IReduxState>) => store.dispatch({ state: patch, type: 'TEST_SET_STATE' })
    };
};

const flushPromises = () => new Promise<void>(resolve => setTimeout(() => resolve(), 0));

describe('Recording Middleware Unit Tests', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(openDialog).mockReturnValue({ type: 'OPEN_DIALOG' } as never);
        vi.mocked(setAudioMuted).mockReturnValue({ type: 'SET_AUDIO_MUTED' } as never);
        vi.mocked(setAudioUnmutePermissions).mockReturnValue({ type: 'SET_AUDIO_UNMUTE_PERMS' } as never);
        vi.mocked(setVideoMuted).mockReturnValue({ type: 'SET_VIDEO_MUTED' } as never);
        vi.mocked(setVideoUnmutePermissions).mockReturnValue({ type: 'SET_VIDEO_UNMUTE_PERMS' } as never);
        vi.mocked(updateLocalRecordingStatus).mockReturnValue({ type: 'UPDATE_LOCAL_RECORDING_STATUS' } as never);
        vi.mocked(playSound).mockImplementation((soundId: string) => ({ soundId, type: 'PLAY_SOUND' }) as never);
        vi.mocked(stopSound).mockImplementation((soundId: string) => ({ soundId, type: 'STOP_SOUND' }) as never);
        vi.mocked(hideNotification).mockReturnValue({ type: 'HIDE_NOTIFICATION' } as never);
        vi.mocked(showErrorNotification).mockReturnValue({ type: 'SHOW_ERROR_NOTIFICATION' } as never);
        vi.mocked(showNotification).mockReturnValue({ type: 'SHOW_NOTIFICATION' } as never);
        vi.mocked(clearRecordingSessions).mockReturnValue({ type: 'CLEAR_RECORDING_SESSIONS' } as never);
        vi.mocked(hidePendingRecordingNotification).mockReturnValue({ type: 'HIDE_PENDING' } as never);
        vi.mocked(showPendingRecordingNotification).mockReturnValue({ type: 'SHOW_PENDING' } as never);
        vi.mocked(markConsentRequested).mockImplementation((sessionId: string) => ({ sessionId, type: 'MARK_CONSENT' }) as never);
        vi.mocked(setLocalRecordingRunning).mockImplementation((running: boolean) => ({ running, type: 'SET_LOCAL_RUNNING' }) as never);
        vi.mocked(setStartRecordingIntent).mockImplementation((intent: unknown) => ({ intent, type: 'SET_START_INTENT' }) as never);
        vi.mocked(setStopRecordingIntent).mockImplementation((intent: unknown) => ({ intent, type: 'SET_STOP_INTENT' }) as never);
        vi.mocked(showRecordingError).mockImplementation((props: Object) => ({ props, type: 'SHOW_RECORDING_ERROR' }) as never);
        vi.mocked(showRecordingWarning).mockImplementation((props: Object) => ({ props, type: 'SHOW_RECORDING_WARNING' }) as never);
        vi.mocked(showStartedRecordingNotification).mockImplementation((mode, initiator, sessionId, willTranscribe) =>
            ({ initiator, mode, sessionId, type: 'SHOW_STARTED_NOTIFICATION', willTranscribe }) as never);
        vi.mocked(showStoppedRecordingNotification).mockImplementation((streamType, name, withTranscription) =>
            ({ name, streamType, type: 'SHOW_STOPPED_NOTIFICATION', withTranscription }) as never);
        vi.mocked(updateRecordingMetadata).mockReturnValue({ type: 'UPDATE_RECORDING_METADATA' } as never);
        vi.mocked(updateRecordingSessionData).mockImplementation((session: unknown) =>
            ({ session, type: 'UPDATE_SESSION_DATA' }) as never);
        vi.mocked(getResourceId).mockImplementation((r: string | { getId: Function; }) =>
            typeof r === 'string' ? r : r?.getId());
        vi.mocked(canAddTranscriber).mockReturnValue(false);
        vi.mocked(isJwtFeatureEnabled).mockReturnValue(false);
        vi.mocked(isLocalParticipantModerator).mockReturnValue(false);
        vi.mocked(isRecorderTranscriptionsRunning).mockReturnValue(false);
        vi.mocked(isTranscribing).mockReturnValue(false);
        vi.mocked(shouldRequireRecordingConsent).mockReturnValue(false);
        vi.mocked(getParticipantDisplayName).mockReturnValue('Alice');
        vi.mocked(getActiveSession).mockReturnValue(undefined);
        vi.mocked(getSessionById).mockReturnValue(undefined);
        vi.mocked(getNudge).mockReturnValue(undefined as never);
        vi.mocked(LocalRecordingManager.isRecordingLocally).mockReturnValue(true);
        vi.mocked(LocalRecordingManager.startLocalRecording).mockResolvedValue(undefined);
        LocalRecordingManager.selfRecording = { on: false, withVideo: false };
    });

    describe('maybeNotifyRecordingStart', () => {
        it('does nothing when startRecordingIntent has neither recording nor transcription', () => {
            const dispatch = vi.fn();
            const state = createState();

            maybeNotifyRecordingStart(dispatch, () => state);

            expect(dispatch).not.toHaveBeenCalled();
        });

        it('waits when recording is on but initiator or session id is missing', () => {
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    sessionDatas: [ { mode: 'file', status: 'on' } ],
                    startRecordingIntent: { recording: true, transcription: false }
                } as unknown as IReduxState['features/recording']
            });

            maybeNotifyRecordingStart(dispatch, () => state);

            expect(dispatch).not.toHaveBeenCalled();
        });

        it('clears intent, plays RECORDING_ON_SOUND_ID, and shows notification when recording resolves', () => {
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    sessionDatas: [ { id: 's1', initiator: 'p1', mode: 'file', status: 'on' } ],
                    startRecordingIntent: { recording: true, transcription: false }
                } as unknown as IReduxState['features/recording']
            });

            maybeNotifyRecordingStart(dispatch, () => state);

            expect(setStartRecordingIntent).toHaveBeenCalledWith(null);
            expect(playSound).toHaveBeenCalledWith(RECORDING_ON_SOUND_ID);
            expect(showStartedRecordingNotification).toHaveBeenCalledWith('file', 'p1', 's1', false, undefined);
        });

        it('plays TRANSCRIPTION_ON_SOUND_ID and shows transcribing.on for transcription-only intent', () => {
            vi.mocked(isTranscribing).mockReturnValue(true);
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    sessionDatas: [],
                    startRecordingIntent: { recording: false, transcription: true }
                } as unknown as IReduxState['features/recording']
            });

            maybeNotifyRecordingStart(dispatch, () => state);

            expect(playSound).toHaveBeenCalledWith(TRANSCRIPTION_ON_SOUND_ID);
            expect(showNotification).toHaveBeenCalledWith(
                { descriptionKey: 'transcribing.on', titleKey: 'dialog.recording' },
                NOTIFICATION_TIMEOUT_TYPE.SHORT
            );
        });

        it('forwards nudge to showStartedRecordingNotification for recording-only when canAddTranscriber is true', () => {
            const nudge = { actionNameKey: 'nudge.action', descriptionText: 'Nudge', handler: vi.fn() };

            vi.mocked(canAddTranscriber).mockReturnValue(true);
            vi.mocked(getNudge).mockReturnValue(nudge);
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    sessionDatas: [ { id: 's1', initiator: 'p1', mode: 'file', status: 'on' } ],
                    startRecordingIntent: { recording: true, transcription: false }
                } as unknown as IReduxState['features/recording']
            });

            maybeNotifyRecordingStart(dispatch, () => state);

            expect(showStartedRecordingNotification).toHaveBeenCalledWith('file', 'p1', 's1', false, nudge);
        });

        it('attaches nudge action with LONG timeout for transcription-only when moderator has recording feature', () => {
            const nudge = { actionNameKey: 'nudge.action', descriptionText: 'Nudge', handler: vi.fn() };

            vi.mocked(isTranscribing).mockReturnValue(true);
            vi.mocked(isLocalParticipantModerator).mockReturnValue(true);
            vi.mocked(isJwtFeatureEnabled).mockReturnValue(true);
            vi.mocked(getNudge).mockReturnValue(nudge);
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    sessionDatas: [],
                    startRecordingIntent: { recording: false, transcription: true }
                } as unknown as IReduxState['features/recording']
            });

            maybeNotifyRecordingStart(dispatch, () => state);

            expect(showNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    customActionHandler: [ nudge.handler ],
                    customActionNameKey: [ 'nudge.action' ],
                    description: 'Nudge',
                    descriptionKey: 'transcribing.on',
                    titleKey: 'dialog.recording'
                }),
                NOTIFICATION_TIMEOUT_TYPE.LONG
            );
        });

        it('announces a recording that is on although an earlier one failed', () => {
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    sessionDatas: [
                        { error: 'unknown', id: 's1', mode: 'file', status: 'on' },
                        { id: 's2', initiator: 'p1', mode: 'file', status: 'on' }
                    ],
                    startRecordingIntent: { recording: true, transcription: false }
                } as unknown as IReduxState['features/recording']
            });

            maybeNotifyRecordingStart(dispatch, () => state);

            expect(setStartRecordingIntent).toHaveBeenCalledWith(null);
            expect(playSound).toHaveBeenCalledWith(RECORDING_ON_SOUND_ID);
            expect(showStartedRecordingNotification).toHaveBeenCalledWith('file', 'p1', 's2', false, undefined);
        });

        it('keeps waiting for a new recording when only an earlier one failed', () => {
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    sessionDatas: [ { error: 'unknown', id: 's1', mode: 'file', status: 'off' } ],
                    startRecordingIntent: { recording: true, transcription: false }
                } as unknown as IReduxState['features/recording']
            });

            maybeNotifyRecordingStart(dispatch, () => state);

            expect(dispatch).not.toHaveBeenCalled();
        });

        it('announces the transcription alone when the start of the recording failed without a session', () => {
            vi.mocked(isTranscribing).mockReturnValue(true);
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    sessionDatas: [],
                    startRecordingIntent: { recording: true, recordingFailed: true, transcription: true }
                } as unknown as IReduxState['features/recording']
            });

            maybeNotifyRecordingStart(dispatch, () => state);

            expect(setStartRecordingIntent).toHaveBeenCalledWith(null);
            expect(playSound).toHaveBeenCalledWith(TRANSCRIPTION_ON_SOUND_ID);
            expect(showNotification).toHaveBeenCalledWith(
                { descriptionKey: 'transcribing.on', titleKey: 'dialog.recording' },
                NOTIFICATION_TIMEOUT_TYPE.SHORT
            );
        });

        it('plays RECORDING_AND_TRANSCRIPTION_ON_SOUND_ID when both resolve', () => {
            vi.mocked(isTranscribing).mockReturnValue(true);
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    sessionDatas: [ { id: 's1', initiator: 'p1', mode: 'file', status: 'on' } ],
                    startRecordingIntent: { recording: true, transcription: true }
                } as unknown as IReduxState['features/recording']
            });

            maybeNotifyRecordingStart(dispatch, () => state);

            expect(playSound).toHaveBeenCalledWith(RECORDING_AND_TRANSCRIPTION_ON_SOUND_ID);
            expect(showStartedRecordingNotification).toHaveBeenCalledWith('file', 'p1', 's1', true, undefined);
        });
    });

    describe('maybeNotifyRecordingStop', () => {
        it('clears intent, plays RECORDING_OFF_SOUND_ID, and shows stopped notification', () => {
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    sessionDatas: [ { id: 's1', mode: 'file', status: 'off', terminator: 'p2' } ],
                    stopRecordingIntent: { recording: true, transcription: false }
                } as unknown as IReduxState['features/recording']
            });

            maybeNotifyRecordingStop(dispatch, () => state);

            expect(setStopRecordingIntent).toHaveBeenCalledWith(null);
            expect(stopSound).toHaveBeenCalledWith(RECORDING_ON_SOUND_ID);
            expect(playSound).toHaveBeenCalledWith(RECORDING_OFF_SOUND_ID);
            expect(showStoppedRecordingNotification).toHaveBeenCalledWith('file', 'Alice', false);
        });
    });

    describe('APP_WILL_MOUNT & APP_WILL_UNMOUNT', () => {
        it('registers and unregisters recording audio files', () => {
            const { store } = createTestStore();

            store.dispatch({ type: APP_WILL_MOUNT });
            expect(registerRecordingAudioFiles).toHaveBeenCalledTimes(1);

            store.dispatch({ type: APP_WILL_UNMOUNT });
            expect(unregisterRecordingAudioFiles).toHaveBeenCalledTimes(1);
        });
    });

    describe('CONFERENCE_JOIN_IN_PROGRESS', () => {
        const setupConferenceListener = () => {
            const listeners = new Map<string, (session: unknown) => void>();
            const conference = {
                on: vi.fn((event: string, cb: (session: unknown) => void) => listeners.set(event, cb))
            };
            const { store } = createTestStore();

            store.dispatch({ conference, type: CONFERENCE_JOIN_IN_PROGRESS });

            return listeners.get('conference.recorderStateChanged');
        };

        it('shows default error notification for generic recorder errors', () => {
            const listener = setupConferenceListener();
            const errorSession = {
                getError: () => 'unknown-error',
                getID: () => 's1',
                getMode: () => 'file'
            };

            listener?.(errorSession);

            expect(updateRecordingSessionData).toHaveBeenCalledWith(errorSession);
            expect(showRecordingError).toHaveBeenCalledWith({
                descriptionKey: 'recording.error',
                titleKey: 'recording.failedToStart'
            });
        });

        it('shows warning notification for POLICY_VIOLATION error', () => {
            const listener = setupConferenceListener();
            const policySession = {
                getError: () => 'policy-violation',
                getID: () => 's1',
                getMode: () => 'file'
            };

            listener?.(policySession);

            expect(showRecordingWarning).toHaveBeenCalledWith({
                descriptionKey: 'recording.policyError',
                titleKey: 'recording.failedToStart'
            });
        });

        describe('when the recording fails', () => {
            const setup = (intent: unknown, subtitles: Partial<IReduxState['features/subtitles']> = {}) => {
                const listeners = new Map<string, (session: unknown) => void>();
                const conference = {
                    on: vi.fn((event: string, cb: (session: unknown) => void) => listeners.set(event, cb))
                };
                const { store, updateState } = createTestStore({
                    'features/recording': {
                        sessionDatas: [],
                        startRecordingIntent: intent
                    } as unknown as IReduxState['features/recording'],
                    'features/subtitles': {
                        _hasError: false,
                        _requestingSubtitles: false,
                        ...subtitles
                    } as IReduxState['features/subtitles']
                }, true);

                const updateRecordingRequest = (isRecordingRequested: boolean) => updateState({
                    'features/base/conference': {
                        conference,
                        metadata: { recording: { isRecordingRequested } }
                    } as unknown as IReduxState['features/base/conference']
                });

                store.dispatch({ conference, type: CONFERENCE_JOIN_IN_PROGRESS });

                return { listener: listeners.get('conference.recorderStateChanged'), store, updateRecordingRequest };
            };
            const failedSession = (error: string, mode = 'file', id?: string, initiator?: string | { getId: () => string; }) => ({
                getError: () => error,
                getID: () => id,
                getInitiator: () => initiator,
                getMode: () => mode
            });

            it('withdraws a failed recording request after Jibri joined', () => {
                const { listener } = setup({ recording: true, recordingStarted: true, transcription: true });

                vi.mocked(getActiveSession).mockReturnValue({
                    error: 'service-unavailable' as unknown as Error,
                    id: 's1',
                    mode: 'file',
                    status: 'on'
                });
                listener?.(failedSession('service-unavailable', 'file', 's1'));

                expect(setStartRecordingIntent).toHaveBeenCalledWith({
                    recording: true,
                    recordingFailed: true,
                    recordingStarted: true,
                    transcription: true
                });
                expect(updateRecordingMetadata).toHaveBeenCalledWith({ isRecordingRequested: false });
            });

            it('preserves the active recording request when another start is rate limited', () => {
                const { listener, updateRecordingRequest } = setup({ recording: true, transcription: false });

                vi.mocked(getActiveSession).mockReturnValue({ id: 's1', mode: 'file', status: 'on' });
                updateRecordingRequest(true);

                listener?.(failedSession('policy-violation'));

                expect(updateRecordingMetadata).not.toHaveBeenCalled();
            });

            it('withdraws a request rejected without a session id without announcing a stop', () => {
                const { listener, updateRecordingRequest } = setup({ recording: true, transcription: false });

                updateRecordingRequest(true);

                listener?.(failedSession('service-unavailable'));

                expect(setStartRecordingIntent).toHaveBeenCalledWith({
                    recording: true,
                    recordingFailed: true,
                    transcription: false
                });
                expect(updateRecordingMetadata).toHaveBeenCalledWith({ isRecordingRequested: false });
                expect(setStartRecordingIntent).toHaveBeenLastCalledWith(null);

                updateRecordingRequest(false);
                expect(setStopRecordingIntent).not.toHaveBeenCalled();
            });

            it('coordinates the next recording stop when the rejected request was never echoed as active', () => {
                const { listener, store, updateRecordingRequest } = setup({ recording: true, transcription: false });

                updateRecordingRequest(false);
                listener?.(failedSession('service-unavailable'));

                updateRecordingRequest(true);
                const session = { id: 's2', initiator: { getId: () => 'p1' }, mode: 'file', status: 'on' };

                vi.mocked(getSessionById).mockReturnValueOnce(undefined).mockReturnValueOnce(session);
                store.dispatch({ sessionData: session, type: RECORDING_SESSION_UPDATED });
                updateRecordingRequest(false);

                expect(setStopRecordingIntent).toHaveBeenCalledWith({ recording: true, transcription: false });
            });

            it('preserves the transcription request when recording is rejected before the metadata echo', () => {
                const { listener } = setup({ recording: true, transcription: true }, { _requestingSubtitles: true });

                listener?.(failedSession('service-unavailable'));

                expect(updateRecordingMetadata).toHaveBeenCalledExactlyOnceWith({
                    isRecordingRequested: false,
                    isTranscribingEnabled: true
                });
            });

            it.each([ false, true ])('keeps transcription disabled after an invite failure (requesting subtitles: %s)',
                requestingSubtitles => {
                    const { listener } = setup({ recording: true, transcription: true }, {
                        _hasError: true,
                        _requestingSubtitles: requestingSubtitles
                    });

                    listener?.(failedSession('service-unavailable'));

                    expect(updateRecordingMetadata).toHaveBeenCalledExactlyOnceWith({
                        isRecordingRequested: false,
                        isTranscribingEnabled: false
                    });
                });

            it('does not withdraw a request made by somebody else', () => {
                const { listener } = setup({ recording: true, remote: true, transcription: false });

                listener?.(failedSession('service-unavailable', 'file', 's1'));

                expect(setStartRecordingIntent).toHaveBeenCalledWith({
                    recording: true,
                    recordingFailed: true,
                    remote: true,
                    transcription: false
                });
                expect(updateRecordingMetadata).not.toHaveBeenCalled();
            });

            it.each([ 'p1', { getId: () => 'p1' } ])(
                'withdraws the requester’s recording after its start was announced (initiator: %s)',
                initiator => {
                    vi.mocked(getLocalParticipant).mockReturnValue({ id: 'p1', local: true });
                    const { listener } = setup(null);

                    listener?.(failedSession('service-unavailable', 'file', 's1', initiator));

                    expect(updateRecordingMetadata).toHaveBeenCalledExactlyOnceWith({ isRecordingRequested: false });
                    expect(setStartRecordingIntent).not.toHaveBeenCalled();
                });

            it.each([ 'p2', undefined ])('leaves the metadata to the initiator after announcement (initiator: %s)',
                initiator => {
                    vi.mocked(getLocalParticipant).mockReturnValue({ id: 'p1', local: true });
                    const { listener } = setup(null);

                    listener?.(failedSession('service-unavailable', 'file', 's1', initiator));

                    expect(updateRecordingMetadata).not.toHaveBeenCalled();
                });

            it('leaves everything alone when a recording was already active', () => {
                const { listener } = setup({ recording: true, transcription: false });

                listener?.(failedSession('unexpected-request'));

                expect(setStartRecordingIntent).not.toHaveBeenCalled();
                expect(updateRecordingMetadata).not.toHaveBeenCalled();
            });

            it('ignores a failed live stream', () => {
                const { listener } = setup({ recording: true, transcription: false });

                listener?.(failedSession('service-unavailable', 'stream'));

                expect(setStartRecordingIntent).not.toHaveBeenCalled();
                expect(updateRecordingMetadata).not.toHaveBeenCalled();
            });

            it('keeps a retry pending when the earlier failure is repeated while Jibri is still on', () => {
                const { listener } = setup({ recording: true, transcription: false });

                vi.mocked(updateRecordingSessionData).mockReturnValue({
                    sessionData: { id: 's1' },
                    type: RECORDING_SESSION_UPDATED
                } as ReturnType<typeof updateRecordingSessionData>);
                vi.mocked(getSessionById).mockReturnValue({
                    error: 'service-unavailable' as unknown as Error,
                    id: 's1',
                    mode: 'file',
                    status: 'on'
                });
                listener?.(failedSession('service-unavailable', 'file', 's1'));

                expect(setStartRecordingIntent).not.toHaveBeenCalled();
                expect(updateRecordingMetadata).not.toHaveBeenCalled();
            });
        });

        it('opens RecordingConsentDialog and marks consent requested for non-error sessions when required', () => {
            vi.mocked(shouldRequireRecordingConsent).mockReturnValue(true);
            const listener = setupConferenceListener();
            const session = {
                getError: () => undefined,
                getID: () => 's1',
                getMode: () => 'file'
            };

            listener?.(session);

            expect(openDialog).toHaveBeenCalledWith(
                'RecordingConsentDialog',
                'RecordingConsentDialog',
                { audioWasMuted: false, videoWasMuted: false }
            );
            expect(markConsentRequested).toHaveBeenCalledWith('s1');
        });
    });

    describe('RECORDING_SESSION_UPDATED', () => {
        it('shows pending notification when session transitions to PENDING', () => {
            vi.mocked(getSessionById)
                .mockReturnValueOnce({ id: 's1', mode: 'file', status: 'off' })
                .mockReturnValueOnce({ id: 's1', mode: 'file', status: 'pending' });

            const { store } = createTestStore();

            store.dispatch({
                sessionData: { id: 's1', mode: 'file', status: 'pending' },
                type: RECORDING_SESSION_UPDATED
            });

            expect(showPendingRecordingNotification).toHaveBeenCalledWith('file');
        });

        it('hides pending notification and marks recordingStarted when FILE session transitions to ON', () => {
            vi.mocked(getSessionById)
                .mockReturnValueOnce({ id: 's1', mode: 'file', status: 'pending' })
                .mockReturnValueOnce({ id: 's1', mode: 'file', status: 'on' });

            const { store } = createTestStore({
                'features/recording': {
                    sessionDatas: [],
                    startRecordingIntent: { recording: true, recordingStarted: false, transcription: false }
                } as unknown as IReduxState['features/recording']
            });

            store.dispatch({
                sessionData: { id: 's1', mode: 'file', status: 'on' },
                type: RECORDING_SESSION_UPDATED
            });

            expect(hidePendingRecordingNotification).toHaveBeenCalledWith('file');
            expect(setStartRecordingIntent).toHaveBeenCalledWith({
                recording: true,
                recordingStarted: true,
                transcription: false
            });
        });

        it('plays LIVE_STREAMING_ON_SOUND_ID when STREAM session transitions to ON', () => {
            vi.mocked(getSessionById)
                .mockReturnValueOnce({ id: 's1', mode: 'stream', status: 'pending' })
                .mockReturnValueOnce({ id: 's1', initiator: { getId: () => 'p1' }, mode: 'stream', status: 'on' });

            const { store } = createTestStore();

            store.dispatch({
                sessionData: { id: 's1', initiator: 'p1', mode: 'stream', status: 'on' },
                type: RECORDING_SESSION_UPDATED
            });

            expect(playSound).toHaveBeenCalledWith(LIVE_STREAMING_ON_SOUND_ID);
        });

        it('stops live streaming sound and notifies when STREAM session transitions to OFF', () => {
            vi.mocked(getSessionById)
                .mockReturnValueOnce({ id: 's1', mode: 'stream', status: 'on' })
                .mockReturnValueOnce({ id: 's1', mode: 'stream', status: 'off', terminator: { getId: () => 'p2' } });

            const { store } = createTestStore();

            store.dispatch({
                sessionData: { id: 's1', mode: 'stream', status: 'off', terminator: 'p2' },
                type: RECORDING_SESSION_UPDATED
            });

            expect(stopSound).toHaveBeenCalledWith(LIVE_STREAMING_ON_SOUND_ID);
            expect(playSound).toHaveBeenCalledWith(LIVE_STREAMING_OFF_SOUND_ID);
            expect(showStoppedRecordingNotification).toHaveBeenCalledWith('stream', 'Alice', false);
        });

        it('calls maybeNotifyRecordingStop when FILE session transitions to OFF with stopRecordingIntent', () => {
            const offSession = { id: 's1', mode: 'file', status: 'off', terminator: { getId: () => 'p2' } };

            vi.mocked(getSessionById)
                .mockReturnValueOnce({ id: 's1', mode: 'file', status: 'on' })
                .mockReturnValueOnce(offSession);

            const { store } = createTestStore({
                'features/recording': {
                    sessionDatas: [ offSession ],
                    stopRecordingIntent: { recording: true, transcription: false }
                } as unknown as IReduxState['features/recording']
            });

            store.dispatch({
                sessionData: offSession,
                type: RECORDING_SESSION_UPDATED
            });

            expect(setStopRecordingIntent).toHaveBeenCalledWith(null);
            expect(playSound).toHaveBeenCalledWith(RECORDING_OFF_SOUND_ID);
        });

        it('calls maybeNotifyRecordingStart when initiator arrives on an already-ON FILE session', () => {
            const onWithInitiator = { id: 's1', initiator: { getId: () => 'p1' }, mode: 'file', status: 'on' };

            vi.mocked(getSessionById)
                .mockReturnValueOnce({ id: 's1', mode: 'file', status: 'on' })
                .mockReturnValueOnce(onWithInitiator);

            const { store } = createTestStore({
                'features/recording': {
                    sessionDatas: [ onWithInitiator ],
                    startRecordingIntent: { recording: true, recordingStarted: true, transcription: false }
                } as unknown as IReduxState['features/recording']
            });

            store.dispatch({
                sessionData: onWithInitiator,
                type: RECORDING_SESSION_UPDATED
            });

            expect(setStartRecordingIntent).toHaveBeenCalledWith(null);
            expect(playSound).toHaveBeenCalledWith(RECORDING_ON_SOUND_ID);
        });

        it('does nothing for iAmRecorder without iAmSipGateway', () => {
            vi.mocked(getSessionById)
                .mockReturnValueOnce({ id: 's1', mode: 'file', status: 'pending' })
                .mockReturnValueOnce({ id: 's1', mode: 'file', status: 'on' });

            const { store } = createTestStore({
                'features/base/config': {
                    iAmRecorder: true,
                    iAmSipGateway: false
                } as unknown as IReduxState['features/base/config']
            });

            store.dispatch({
                sessionData: { id: 's1', mode: 'file', status: 'on' },
                type: RECORDING_SESSION_UPDATED
            });

            expect(hidePendingRecordingNotification).not.toHaveBeenCalled();
            expect(playSound).not.toHaveBeenCalled();
        });
    });

    describe('START_LOCAL_RECORDING & STOP_LOCAL_RECORDING', () => {
        it('updates state, notifies, and plays sound when starting local recording with onlySelf=false', async () => {
            const { store } = createTestStore({
                'features/base/config': {
                    localRecording: { notifyAllParticipants: true }
                } as unknown as IReduxState['features/base/config']
            });

            store.dispatch({ onlySelf: false, type: START_LOCAL_RECORDING });
            await flushPromises();

            expect(LocalRecordingManager.startLocalRecording).toHaveBeenCalledWith(
                expect.objectContaining({ dispatch: expect.any(Function), getState: expect.any(Function) }),
                false
            );
            expect(setLocalRecordingRunning).toHaveBeenCalledWith(true);
            expect(updateLocalRecordingStatus).toHaveBeenCalledWith(true, false);
            expect(playSound).toHaveBeenCalledWith(RECORDING_ON_SOUND_ID);
            expect(showNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    descriptionKey: 'recording.on',
                    titleKey: 'dialog.recording'
                }),
                NOTIFICATION_TIMEOUT_TYPE.MEDIUM
            );
        });

        it('maps WrongSurfaceSelected error to surfaceError notification on local recording failure', async () => {
            vi.mocked(LocalRecordingManager.startLocalRecording).mockRejectedValue(new Error('WrongSurfaceSelected'));
            const { store } = createTestStore();

            store.dispatch({ onlySelf: true, type: START_LOCAL_RECORDING });
            await flushPromises();

            expect(showErrorNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    descriptionKey: 'recording.surfaceError',
                    titleKey: 'recording.failedToStart'
                })
            );
        });

        it('ignores LocalRecordingAlreadyInProgress without notifying recording stopped or failed', async () => {
            const notifyRecordingStatusChanged = vi.fn();

            vi.stubGlobal('APP', {
                API: {
                    notifyRecordingStatusChanged
                }
            });

            try {
                vi.mocked(LocalRecordingManager.startLocalRecording).mockRejectedValue(
                    new Error('LocalRecordingAlreadyInProgress')
                );
                const { store } = createTestStore();

                store.dispatch({ onlySelf: false, type: START_LOCAL_RECORDING });
                await flushPromises();

                expect(notifyRecordingStatusChanged).not.toHaveBeenCalled();
                expect(showErrorNotification).not.toHaveBeenCalled();
            } finally {
                vi.unstubAllGlobals();
            }
        });

        it('stops local recording, updates state, and plays off sound only when not selfRecording', () => {
            const { store } = createTestStore({
                'features/base/config': {
                    localRecording: { notifyAllParticipants: true }
                } as unknown as IReduxState['features/base/config']
            });

            store.dispatch({ type: STOP_LOCAL_RECORDING });

            expect(LocalRecordingManager.stopLocalRecording).toHaveBeenCalledTimes(1);
            expect(setLocalRecordingRunning).toHaveBeenCalledWith(false);
            expect(updateLocalRecordingStatus).toHaveBeenCalledWith(false);
            expect(playSound).toHaveBeenCalledWith(RECORDING_OFF_SOUND_ID);

            vi.mocked(playSound).mockClear();
            LocalRecordingManager.selfRecording = { on: true, withVideo: false };
            store.dispatch({ type: STOP_LOCAL_RECORDING });
            expect(playSound).not.toHaveBeenCalled();
        });
    });

    describe('audio of the local recording', () => {
        it.each([
            TRACK_ADDED,
            TRACK_REMOVED,
            TRACK_UPDATED,
            SET_AUDIO_SETTINGS,
            SET_NOISE_SUPPRESSION_ENABLED
        ])('updates the microphone on %s', type => {
            const { store } = createTestStore();

            store.dispatch({ type });
            expect(LocalRecordingManager.updateMicrophone).toHaveBeenCalledExactlyOnceWith(store.getState());
        });

        it('updates the shared audio when it is started or stopped', () => {
            const { store } = createTestStore();

            store.dispatch({ type: SET_SCREENSHARE_TRACKS });
            expect(LocalRecordingManager.updateDesktopAudio).toHaveBeenCalledExactlyOnceWith(store.getState());
        });

        it('is left alone when not recording', () => {
            vi.mocked(LocalRecordingManager.isRecordingLocally).mockReturnValue(false);
            const { store } = createTestStore();

            store.dispatch({ type: TRACK_ADDED });
            store.dispatch({ type: SET_SCREENSHARE_TRACKS });
            expect(LocalRecordingManager.updateMicrophone).not.toHaveBeenCalled();
            expect(LocalRecordingManager.updateDesktopAudio).not.toHaveBeenCalled();
        });
    });

    describe('StateListenerRegistry subscriptions', () => {
        it('clears recording sessions when conference becomes undefined', () => {
            const conf = { id: 'conf-1' };

            vi.mocked(getCurrentConference).mockImplementation(
                state => ((state as IReduxState)['features/base/conference'] as { conference?: unknown; })?.conference as ReturnType<typeof getCurrentConference>
            );

            const { store, updateState } = createTestStore(
                {
                    'features/base/conference': { conference: conf } as unknown as IReduxState['features/base/conference']
                },
                true
            );

            store.dispatch({ type: 'INIT' });
            updateState({
                'features/base/conference': { conference: undefined } as unknown as IReduxState['features/base/conference']
            });

            expect(clearRecordingSessions).toHaveBeenCalledTimes(1);
        });

        it('seeds startRecordingIntent on remote metadata false->true transition', () => {
            const { store, updateState } = createTestStore({}, true);

            store.dispatch({ type: 'INIT' });
            updateState({
                'features/base/conference': {
                    metadata: {
                        recording: {
                            isRecordingRequested: true,
                            isTranscribingEnabled: false
                        }
                    }
                } as unknown as IReduxState['features/base/conference']
            });

            expect(setStartRecordingIntent).toHaveBeenCalledWith({
                recording: true,
                remote: true,
                transcription: false
            });
        });

        it('announces a remote recording retried while transcription is pending', () => {
            const failedSession = { error: 'service-unavailable', id: 's1', mode: 'file', status: 'on' };
            const metadata = (isRecordingRequested: boolean) => ({
                metadata: { recording: { isRecordingRequested, isTranscribingEnabled: true } }
            }) as unknown as IReduxState['features/base/conference'];
            const { store, updateState } = createTestStore({
                'features/base/conference': metadata(true),
                'features/recording': {
                    sessionDatas: [ failedSession ],
                    startRecordingIntent: {
                        recording: true,
                        recordingFailed: true,
                        recordingStarted: true,
                        remote: true,
                        transcription: true
                    }
                } as unknown as IReduxState['features/recording']
            }, true);

            store.dispatch({ type: 'INIT' });
            updateState({ 'features/base/conference': metadata(false) });
            updateState({ 'features/base/conference': metadata(true) });
            vi.mocked(isRecorderTranscriptionsRunning).mockReturnValue(true);
            maybeNotifyRecordingStart(store.dispatch, store.getState);

            expect(playSound).not.toHaveBeenCalled();

            const initiator = { getId: () => 'p1' };
            const retry = { id: 's2', initiator, mode: 'file', status: 'on' };

            updateState({
                'features/recording': {
                    ...store.getState()['features/recording'],
                    sessionDatas: [ failedSession, retry ]
                } as unknown as IReduxState['features/recording']
            });
            vi.mocked(getSessionById)
                .mockReturnValueOnce({ id: 's2', mode: 'file', status: 'pending' })
                .mockReturnValueOnce(retry);
            store.dispatch({ sessionData: retry, type: RECORDING_SESSION_UPDATED });

            expect(playSound).toHaveBeenCalledExactlyOnceWith(RECORDING_AND_TRANSCRIPTION_ON_SOUND_ID);
            expect(showStartedRecordingNotification).toHaveBeenCalledExactlyOnceWith('file', initiator, 's2', true, undefined);
        });

        it('does not announce a stop when the request is withdrawn after the recording failed to start', () => {
            const failedSession = { error: 'unknown', id: 's1', mode: 'file', status: 'on' };

            vi.mocked(getActiveSession).mockReturnValue({ id: 's1', mode: 'file', status: 'on' });
            const { store, updateState } = createTestStore(
                {
                    'features/base/conference': {
                        metadata: { recording: { isRecordingRequested: true, isTranscribingEnabled: true } }
                    } as unknown as IReduxState['features/base/conference'],
                    'features/recording': {
                        sessionDatas: [ failedSession ],
                        startRecordingIntent: { recording: true, recordingStarted: true, remote: true, transcription: true },
                        stopRecordingIntent: null
                    } as unknown as IReduxState['features/recording']
                },
                true
            );

            store.dispatch({ type: 'INIT' });
            vi.mocked(isTranscribing).mockReturnValue(true);
            updateState({
                'features/base/conference': {
                    metadata: { recording: { isRecordingRequested: false, isTranscribingEnabled: true } }
                } as unknown as IReduxState['features/base/conference']
            });

            expect(setStartRecordingIntent).toHaveBeenCalledWith(null);
            expect(playSound).toHaveBeenCalledExactlyOnceWith(TRANSCRIPTION_ON_SOUND_ID);
            expect(setStopRecordingIntent).not.toHaveBeenCalled();
        });

        it('announces transcription when metadata withdraws the recording request before it started', () => {
            const { store, updateState } = createTestStore(
                {
                    'features/base/conference': {
                        metadata: {
                            recording: {
                                isRecordingRequested: true,
                                isTranscribingEnabled: true
                            }
                        }
                    } as unknown as IReduxState['features/base/conference'],
                    'features/recording': {
                        sessionDatas: [],
                        startRecordingIntent: { recording: true, recordingStarted: false, remote: true, transcription: true },
                        stopRecordingIntent: null
                    } as unknown as IReduxState['features/recording']
                },
                true
            );

            store.dispatch({ type: 'INIT' });
            vi.mocked(isTranscribing).mockReturnValue(true);
            updateState({
                'features/base/conference': {
                    metadata: {
                        recording: {
                            isRecordingRequested: false,
                            isTranscribingEnabled: true
                        }
                    }
                } as unknown as IReduxState['features/base/conference']
            });

            expect(setStartRecordingIntent).toHaveBeenLastCalledWith(null);
            expect(playSound).toHaveBeenCalledWith(TRANSCRIPTION_ON_SOUND_ID);
            expect(setStopRecordingIntent).not.toHaveBeenCalled();
        });

        it('clears transcription from startRecordingIntent when transcription fails to start', () => {
            const { store, updateState } = createTestStore(
                {
                    'features/base/conference': {
                        metadata: {
                            recording: {
                                isRecordingRequested: true,
                                isTranscribingEnabled: true
                            }
                        }
                    } as unknown as IReduxState['features/base/conference'],
                    'features/recording': {
                        sessionDatas: [],
                        startRecordingIntent: { recording: true, transcription: true },
                        stopRecordingIntent: null
                    } as unknown as IReduxState['features/recording']
                },
                true
            );

            store.dispatch({ type: 'INIT' });
            updateState({
                'features/base/conference': {
                    metadata: {
                        recording: {
                            isRecordingRequested: true,
                            isTranscribingEnabled: false
                        }
                    }
                } as unknown as IReduxState['features/base/conference']
            });

            expect(setStartRecordingIntent).toHaveBeenCalledWith({
                recording: true,
                transcription: false
            });
        });

        it('seeds stopRecordingIntent on remote metadata true->false transition with no pending start intent', () => {
            const { store, updateState } = createTestStore(
                {
                    'features/base/conference': {
                        metadata: {
                            recording: {
                                isRecordingRequested: true,
                                isTranscribingEnabled: false
                            }
                        }
                    } as unknown as IReduxState['features/base/conference']
                },
                true
            );

            store.dispatch({ type: 'INIT' });
            store.dispatch(setStartRecordingIntent(null));
            updateState({
                'features/base/conference': {
                    metadata: {
                        recording: {
                            isRecordingRequested: false,
                            isTranscribingEnabled: false
                        }
                    }
                } as unknown as IReduxState['features/base/conference']
            });

            expect(setStopRecordingIntent).toHaveBeenCalledWith({
                recording: true,
                transcription: false
            });
        });
    });
});
