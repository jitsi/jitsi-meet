import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import { getRecordingSharingUrl } from '../base/config/functions';
import { isJwtFeatureEnabled } from '../base/jwt/functions';
import { getLocalParticipant, getParticipantDisplayName } from '../base/participants/functions';
import { IParticipant } from '../base/participants/types';
import { isVpaasMeeting } from '../jaas/functions';
import {
    hideNotification,
    showErrorNotification,
    showNotification,
    showWarningNotification
} from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';
import { isRecorderTranscriptionsRunning } from '../transcribing/functions';

import {
    CLEAR_RECORDING_SESSIONS,
    MARK_CONSENT_REQUESTED,
    RECORDING_SESSION_UPDATED,
    SET_LOCAL_RECORDING_RUNNING,
    SET_MEETING_HIGHLIGHT_BUTTON_STATE,
    SET_PENDING_RECORDING_NOTIFICATION_UID,
    SET_SELECTED_RECORDING_SERVICE,
    SET_START_RECORDING_INTENT,
    SET_START_RECORDING_NOTIFICATION_SHOWN,
    SET_STOP_RECORDING_INTENT,
    SET_STREAM_KEY,
    START_LOCAL_RECORDING,
    STOP_LOCAL_RECORDING
} from './actionTypes';
import {
    clearRecordingSessions,
    hidePendingRecordingNotification,
    highlightMeetingMoment,
    markConsentRequested,
    setHighlightMomentButtonState,
    setLiveStreamKey,
    setLocalRecordingRunning,
    setSelectedRecordingService,
    setStartRecordingIntent,
    setStartRecordingNotificationShown,
    setStopRecordingIntent,
    showPendingRecordingNotification,
    showRecordingError,
    showRecordingWarning,
    showStartRecordingNotificationWithCallback,
    showStartedRecordingNotification,
    showStoppedRecordingNotification,
    startLocalVideoRecording,
    stopLocalVideoRecording,
    updateRecordingMetadata,
    updateRecordingSessionData
} from './actions.any';
import {
    getRecordButtonProps,
    getRecordingLink,
    getResourceId,
    isRecordingRunning,
    isRecordingSharingEnabled,
    sendMeetingHighlight
} from './functions';

vi.mock('../base/conference/functions', () => ({}));
vi.mock('../base/config/functions', () => ({
    getMeetingRegion: vi.fn(() => 'us-east'),
    getRecordingSharingUrl: vi.fn(() => 'https://rec.example.com')
}));
vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: vi.fn(() => false)
}));
vi.mock('../base/lib-jitsi-meet', () => ({
    default: {
        constants: {
            recording: {
                mode: {
                    FILE: 'file',
                    STREAM: 'stream'
                }
            }
        }
    },
    JitsiRecordingConstants: {
        mode: {
            FILE: 'file',
            STREAM: 'stream'
        },
        status: {
            OFF: 'off',
            ON: 'on',
            PENDING: 'pending'
        }
    }
}));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: vi.fn(),
    getParticipantDisplayName: vi.fn(() => 'Alice')
}));
vi.mock('../base/util/copyText', () => ({
    copyText: vi.fn()
}));
vi.mock('../jaas/functions', () => ({
    getVpaasTenant: vi.fn(() => 'tenant-1'),
    isVpaasMeeting: vi.fn(() => false)
}));
vi.mock('../notifications/actions', () => ({
    hideNotification: vi.fn(),
    showErrorNotification: vi.fn(),
    showNotification: vi.fn(),
    showWarningNotification: vi.fn()
}));
vi.mock('../subtitles/actions.any', () => ({
    setRequestingSubtitles: vi.fn()
}));
vi.mock('../transcribing/functions', () => ({
    isRecorderTranscriptionsRunning: vi.fn(() => false)
}));
vi.mock('./functions', () => ({
    getRecordButtonProps: vi.fn(),
    getRecordingLink: vi.fn(),
    getResourceId: vi.fn(),
    isRecordingRunning: vi.fn(() => false),
    isRecordingSharingEnabled: vi.fn(() => false),
    isSavingRecordingOnDropbox: vi.fn(() => false),
    sendMeetingHighlight: vi.fn(async () => true),
    shouldAutoTranscribeOnRecord: vi.fn(() => false)
}));
vi.mock('./logger', () => ({
    default: {
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn()
    }
}));

const createState = (overrides: Partial<IReduxState> = {}): IReduxState => ({
    'features/base/config': {
        recordings: {}
    },
    'features/recording': {
        consentRequested: new Set(),
        disableHighlightMeetingMoment: false,
        pendingNotificationUids: {},
        selectedRecordingService: '',
        sessionDatas: [],
        wasStartRecordingSuggested: false
    },
    ...overrides
}) as unknown as IReduxState;

describe('Recording Actions Unit Tests', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(hideNotification).mockImplementation((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid }) as never);
        vi.mocked(showErrorNotification).mockImplementation((props: Object) => ({ props, type: 'SHOW_ERROR_NOTIFICATION' }) as never);
        vi.mocked(showNotification).mockImplementation(
            (props?: Object, timeout?: string) => ({ props, timeout, type: 'SHOW_NOTIFICATION', uid: 'notif-1' }) as never
        );
        vi.mocked(showWarningNotification).mockImplementation((props: Object) => ({ props, type: 'SHOW_WARNING_NOTIFICATION' }) as never);
        vi.mocked(getParticipantDisplayName).mockReturnValue('Alice');
        vi.mocked(getRecordingSharingUrl).mockReturnValue('https://rec.example.com');
        vi.mocked(getLocalParticipant).mockReturnValue(undefined);
        vi.mocked(getRecordButtonProps).mockReturnValue({ disabled: false, tooltip: '', visible: true });
        vi.mocked(getResourceId).mockImplementation((r: string | { getId: Function; }) =>
            typeof r === 'string' ? r : r?.getId());
        vi.mocked(isJwtFeatureEnabled).mockReturnValue(false);
        vi.mocked(isRecorderTranscriptionsRunning).mockReturnValue(false);
        vi.mocked(isRecordingRunning).mockReturnValue(false);
        vi.mocked(isRecordingSharingEnabled).mockReturnValue(false);
        vi.mocked(isVpaasMeeting).mockReturnValue(false);
        vi.mocked(sendMeetingHighlight).mockResolvedValue(true);
    });

    describe('synchronous action creators', () => {
        it('creates session, intent, key, and state actions', () => {
            expect(clearRecordingSessions()).toEqual({ type: CLEAR_RECORDING_SESSIONS });
            expect(setStartRecordingNotificationShown()).toEqual({ type: SET_START_RECORDING_NOTIFICATION_SHOWN });
            expect(setHighlightMomentButtonState(true)).toEqual({
                disabled: true,
                type: SET_MEETING_HIGHLIGHT_BUTTON_STATE
            });
            expect(setLiveStreamKey('key-1')).toEqual({ streamKey: 'key-1', type: SET_STREAM_KEY });
            expect(setSelectedRecordingService('dropbox')).toEqual({
                selectedRecordingService: 'dropbox',
                type: SET_SELECTED_RECORDING_SERVICE
            });
            expect(startLocalVideoRecording(true)).toEqual({ onlySelf: true, type: START_LOCAL_RECORDING });
            expect(stopLocalVideoRecording()).toEqual({ type: STOP_LOCAL_RECORDING });
            expect(markConsentRequested('s-1')).toEqual({ sessionId: 's-1', type: MARK_CONSENT_REQUESTED });
            expect(setStartRecordingIntent({ recording: true, transcription: false })).toEqual({
                intent: { recording: true, transcription: false },
                type: SET_START_RECORDING_INTENT
            });
            expect(setStopRecordingIntent({ recording: true, transcription: true })).toEqual({
                intent: { recording: true, transcription: true },
                type: SET_STOP_RECORDING_INTENT
            });
            expect(setLocalRecordingRunning(true)).toEqual({ running: true, type: SET_LOCAL_RECORDING_RUNNING });
        });

        it('delegates showRecordingError and showRecordingWarning to notifications', () => {
            showRecordingError({ descriptionKey: 'err' });
            expect(showErrorNotification).toHaveBeenCalledWith({ descriptionKey: 'err' });

            showRecordingWarning({ descriptionKey: 'warn' });
            expect(showWarningNotification).toHaveBeenCalledWith({ descriptionKey: 'warn' });
        });

        it('maps recorderSession getters into RECORDING_SESSION_UPDATED', () => {
            const session = {
                getError: () => undefined,
                getID: () => 's-1',
                getInitiator: () => ({ getId: () => 'p-1' }),
                getLiveStreamViewURL: () => 'https://stream',
                getMode: () => 'file',
                getStatus: () => 'on',
                getTerminator: () => undefined
            };

            expect(updateRecordingSessionData(session)).toMatchObject({
                sessionData: {
                    id: 's-1',
                    liveStreamViewURL: 'https://stream',
                    mode: 'file',
                    status: 'on',
                    timestamp: expect.any(Number)
                },
                type: RECORDING_SESSION_UPDATED
            });
        });
    });

    describe('hidePendingRecordingNotification', () => {
        it('hides notification and clears uid when a pending uid exists', () => {
            const dispatch = vi.fn();
            const state = createState({
                'features/recording': {
                    pendingNotificationUids: { file: 'uid-1' }
                } as unknown as IReduxState['features/recording']
            });

            hidePendingRecordingNotification('file')(
                dispatch as unknown as IStore['dispatch'],
                () => state
            );

            expect(hideNotification).toHaveBeenCalledWith('uid-1');
            expect(dispatch).toHaveBeenCalledWith({
                streamType: 'file',
                type: SET_PENDING_RECORDING_NOTIFICATION_UID,
                uid: undefined
            });
        });

        it('does nothing when no pending uid exists for streamType', () => {
            const dispatch = vi.fn();

            hidePendingRecordingNotification('stream')(
                dispatch as unknown as IStore['dispatch'],
                () => createState()
            );

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('showPendingRecordingNotification', () => {
        it('shows pending notification and stores returned uid', () => {
            const dispatch = vi.fn((action: unknown) => action);

            showPendingRecordingNotification('stream')(dispatch as unknown as IStore['dispatch']);

            expect(showNotification).toHaveBeenCalledWith(
                { descriptionKey: 'liveStreaming.pending', titleKey: 'dialog.liveStreaming' },
                NOTIFICATION_TIMEOUT_TYPE.MEDIUM
            );
            expect(dispatch).toHaveBeenCalledWith({
                streamType: 'stream',
                type: SET_PENDING_RECORDING_NOTIFICATION_UID,
                uid: 'notif-1'
            });
        });
    });

    describe('highlightMeetingMoment', () => {
        it('toggles button disabled state and shows success notification when sendMeetingHighlight succeeds', async () => {
            const dispatch = vi.fn();
            const state = createState();

            await highlightMeetingMoment()(
                dispatch as unknown as IStore['dispatch'],
                () => state
            );

            expect(dispatch).toHaveBeenNthCalledWith(1, {
                disabled: true,
                type: SET_MEETING_HIGHLIGHT_BUTTON_STATE
            });
            expect(showNotification).toHaveBeenCalledWith(
                {
                    descriptionKey: 'recording.highlightMomentSucessDescription',
                    titleKey: 'recording.highlightMomentSuccess'
                },
                NOTIFICATION_TIMEOUT_TYPE.SHORT
            );
            expect(dispatch).toHaveBeenLastCalledWith({
                disabled: false,
                type: SET_MEETING_HIGHLIGHT_BUTTON_STATE
            });
        });
    });

    describe('showStoppedRecordingNotification', () => {
        it('uses stream, transcription, and recording-only keys depending on arguments', () => {
            showStoppedRecordingNotification('stream', 'Alice');
            expect(showNotification).toHaveBeenLastCalledWith(
                {
                    descriptionArguments: { name: 'Alice' },
                    descriptionKey: 'liveStreaming.offBy',
                    titleKey: 'dialog.liveStreaming'
                },
                NOTIFICATION_TIMEOUT_TYPE.SHORT
            );

            showStoppedRecordingNotification('file', undefined, true);
            expect(showNotification).toHaveBeenLastCalledWith(
                {
                    descriptionArguments: { name: undefined },
                    descriptionKey: 'recording.offWithTranscription',
                    titleKey: 'dialog.recording'
                },
                NOTIFICATION_TIMEOUT_TYPE.SHORT
            );

            showStoppedRecordingNotification('file', 'Bob', false);
            expect(showNotification).toHaveBeenLastCalledWith(
                {
                    descriptionArguments: { name: 'Bob' },
                    descriptionKey: 'recording.offBy',
                    titleKey: 'dialog.recording'
                },
                NOTIFICATION_TIMEOUT_TYPE.SHORT
            );
        });
    });

    describe('showStartedRecordingNotification', () => {
        it('shows transcription-only notification when willTranscribe is true and recording is not running', async () => {
            const dispatch = vi.fn();

            await showStartedRecordingNotification('file', 'p-1', 's-1', true)(
                dispatch as unknown as IStore['dispatch'],
                () => createState()
            );

            expect(showNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    descriptionKey: 'transcribing.onBy',
                    titleKey: 'dialog.recording'
                }),
                NOTIFICATION_TIMEOUT_TYPE.SHORT
            );
        });

        it('shows recording+transcription notification when both are active', async () => {
            vi.mocked(isRecordingRunning).mockReturnValue(true);
            const dispatch = vi.fn();

            await showStartedRecordingNotification('file', 'p-1', 's-1', true)(
                dispatch as unknown as IStore['dispatch'],
                () => createState()
            );

            expect(showNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    descriptionKey: 'recording.onByWithTranscription',
                    titleKey: 'dialog.recording'
                }),
                NOTIFICATION_TIMEOUT_TYPE.SHORT
            );
        });

        it('shows recording-only notification when recording is running without transcription', async () => {
            vi.mocked(isRecordingRunning).mockReturnValue(true);
            const dispatch = vi.fn();

            await showStartedRecordingNotification('file', 'p-1', 's-1', false)(
                dispatch as unknown as IStore['dispatch'],
                () => createState()
            );

            expect(showNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    descriptionKey: 'recording.onBy',
                    titleKey: 'dialog.recording'
                }),
                NOTIFICATION_TIMEOUT_TYPE.SHORT
            );
        });

        it('shows live streaming notification in stream mode', async () => {
            const dispatch = vi.fn();

            await showStartedRecordingNotification('stream', 'p-1', 's-1')(
                dispatch as unknown as IStore['dispatch'],
                () => createState()
            );

            expect(showNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    descriptionKey: 'liveStreaming.onBy',
                    titleKey: 'dialog.liveStreaming'
                }),
                NOTIFICATION_TIMEOUT_TYPE.SHORT
            );
        });

        it('merges nudge action and uses LONG timeout when nudge is provided', async () => {
            vi.mocked(isRecordingRunning).mockReturnValue(true);
            const dispatch = vi.fn();
            const handler = vi.fn();

            await showStartedRecordingNotification('file', 'p-1', 's-1', false, {
                actionNameKey: 'recording.nudgeAction',
                descriptionText: 'Nudge description',
                handler
            })(
                dispatch as unknown as IStore['dispatch'],
                () => createState()
            );

            expect(showNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    customActionHandler: [ handler ],
                    customActionNameKey: [ 'recording.nudgeAction' ],
                    description: 'Nudge description',
                    descriptionKey: 'recording.onBy'
                }),
                NOTIFICATION_TIMEOUT_TYPE.LONG
            );
        });

        it('shows STICKY JaaS recording link notification when getRecordingLink succeeds', async () => {
            vi.mocked(isVpaasMeeting).mockReturnValue(true);
            vi.mocked(getLocalParticipant).mockReturnValue({ id: 'p-1' } as IParticipant);
            vi.mocked(getRecordingLink).mockResolvedValue({ url: 'https://jaas.example.com/rec' });
            const dispatch = vi.fn();
            const state = createState({
                'features/base/config': {
                    recordings: { showRecordingLink: true }
                } as IReduxState['features/base/config']
            });

            await showStartedRecordingNotification('file', 'p-1', 's-1', false)(
                dispatch as unknown as IStore['dispatch'],
                () => state
            );

            expect(showNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    descriptionKey: 'recording.linkGenerated',
                    titleKey: 'recording.on'
                }),
                NOTIFICATION_TIMEOUT_TYPE.STICKY
            );
        });

        it('shows errorFetchingLink notification when JaaS getRecordingLink fails', async () => {
            vi.mocked(isVpaasMeeting).mockReturnValue(true);
            vi.mocked(getLocalParticipant).mockReturnValue({ id: 'p-1' } as IParticipant);
            vi.mocked(getRecordingLink).mockRejectedValue(new Error('network'));
            const dispatch = vi.fn();
            const state = createState({
                'features/base/config': {
                    recordings: { showRecordingLink: true }
                } as IReduxState['features/base/config']
            });

            await showStartedRecordingNotification('file', 'p-1', 's-1', false)(
                dispatch as unknown as IStore['dispatch'],
                () => state
            );

            expect(showErrorNotification).toHaveBeenCalledWith({
                titleKey: 'recording.errorFetchingLink'
            });
        });
    });

    describe('showStartRecordingNotificationWithCallback', () => {
        it('shows suggestRecording notification and marks shown when suggestRecording is true and visible', () => {
            const dispatch = vi.fn();
            const state = createState({
                'features/base/config': {
                    recordings: { suggestRecording: true }
                } as IReduxState['features/base/config']
            });

            showStartRecordingNotificationWithCallback(vi.fn())(
                dispatch as unknown as IStore['dispatch'],
                () => state
            );

            expect(showNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    titleKey: 'notify.suggestRecordingTitle'
                }),
                NOTIFICATION_TIMEOUT_TYPE.EXTRA_LONG
            );
            expect(dispatch).toHaveBeenCalledWith({ type: SET_START_RECORDING_NOTIFICATION_SHOWN });
        });

        it('does nothing when recording button is not visible or already suggested', () => {
            const dispatch = vi.fn();
            const suggestConfig = {
                'features/base/config': {
                    recordings: { suggestRecording: true }
                } as IReduxState['features/base/config']
            };

            vi.mocked(getRecordButtonProps).mockReturnValue({ disabled: false, tooltip: '', visible: false });
            showStartRecordingNotificationWithCallback(vi.fn())(
                dispatch as unknown as IStore['dispatch'],
                () => createState(suggestConfig)
            );
            expect(showNotification).not.toHaveBeenCalled();

            vi.mocked(getRecordButtonProps).mockReturnValue({ disabled: false, tooltip: '', visible: true });
            showStartRecordingNotificationWithCallback(vi.fn())(
                dispatch as unknown as IStore['dispatch'],
                () => createState({
                    ...suggestConfig,
                    'features/recording': { wasStartRecordingSuggested: true } as IReduxState['features/recording']
                })
            );
            expect(showNotification).not.toHaveBeenCalled();
        });
    });
});

describe('updateRecordingMetadata', () => {
    const run = (existing: object | undefined, changes: Parameters<typeof updateRecordingMetadata>[0]) => {
        const setMetadata = vi.fn();
        const state = {
            'features/base/conference': {
                conference: {
                    getMetadataHandler: () => ({
                        getMetadata: () => ({ recording: existing }),
                        setMetadata
                    })
                }
            }
        } as unknown as IReduxState;

        updateRecordingMetadata(changes)(vi.fn(), () => state);

        return setMetadata;
    };

    it('keeps a running transcription when a recording starts', () => {
        expect(run({ isTranscribingEnabled: true }, { isRecordingRequested: true })).toHaveBeenCalledWith(
            'recording', { isRecordingRequested: true, isTranscribingEnabled: true });
    });

    it('keeps a running recording when the transcription stops', () => {
        expect(run(
            { isRecordingRequested: true, isTranscribingEnabled: true },
            { isTranscribingEnabled: false }
        )).toHaveBeenCalledWith('recording', { isRecordingRequested: true, isTranscribingEnabled: false });
    });

    it('keeps a running transcription when the recording stops', () => {
        expect(run(
            { isRecordingRequested: true, isTranscribingEnabled: true },
            { isRecordingRequested: false }
        )).toHaveBeenCalledWith('recording', { isRecordingRequested: false, isTranscribingEnabled: true });
    });

    it('writes only the changes when there is no metadata yet', () => {
        expect(run(undefined, { isRecordingRequested: true })).toHaveBeenCalledWith(
            'recording', { isRecordingRequested: true });
    });

    it('does nothing without a conference', () => {
        const state = { 'features/base/conference': {} } as unknown as IReduxState;

        expect(() => updateRecordingMetadata({ isRecordingRequested: true })(vi.fn(), () => state)).not.toThrow();
    });
});
