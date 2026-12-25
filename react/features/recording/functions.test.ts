import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { getCurrentConference } from '../base/conference/functions';
import { MEET_FEATURES } from '../base/jwt/constants';
import { isJwtFeatureEnabled } from '../base/jwt/functions';
import { JitsiRecordingConstants } from '../base/lib-jitsi-meet';
import { getRemoteParticipants } from '../base/participants/functions';
import { IParticipant } from '../base/participants/types';
import { isEmbedded, isEmbeddedFromSameDomain } from '../base/util/embedUtils';
import { isInBreakoutRoom } from '../breakout-rooms/functions';
import { isEnabled as isDropboxEnabled } from '../dropbox/functions';
import { isE2EEOnInMeeting } from '../e2ee/functions';
import { isVpaasMeeting } from '../jaas/functions';
import { canAddTranscriber, isRecorderTranscriptionsRunning, isTranscribing } from '../transcribing/functions';
import { iAmVisitor } from '../visitors/functions';

import LocalRecordingManager from './components/Recording/LocalRecordingManager';
import { RECORDING_TYPES } from './constants';
import {
    canStopRecording,
    getActiveSession,
    getConsentToAskAgain,
    getRecordButtonProps,
    getRecordingDialogModel,
    getRecordingDurationEstimation,
    getRecordingServiceOptions,
    getResourceId,
    getSessionById,
    getSessionStatusToShow,
    hasRecordingOrTranscriptionFeature,
    isCloudRecordingRunning,
    isFileRecordingRequested,
    isHighlightMeetingMomentDisabled,
    isLiveStreamingButtonVisible,
    isLiveStreamingRunning,
    isRecordingRunning,
    isRecordingSharingEnabled,
    isRemoteParticipantRecordingLocally,
    isSavingRecordingOnDropbox,
    shouldAutoTranscribeOnRecord,
    supportsLocalRecording
} from './functions';

vi.mock('i18next', () => ({
    default: {
        language: 'en'
    }
}));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: vi.fn()
}));
vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: vi.fn(() => false)
}));
vi.mock('../base/lib-jitsi-meet', () => ({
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
vi.mock('../base/media/functions', () => ({
    getSoundFileSrc: vi.fn((file: string) => file)
}));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: vi.fn(),
    getRemoteParticipants: vi.fn(() => new Map())
}));
vi.mock('../base/sounds/actions', () => ({
    registerSound: vi.fn(),
    unregisterSound: vi.fn()
}));
vi.mock('../base/util/embedUtils', () => ({
    isEmbedded: vi.fn(() => false),
    isEmbeddedFromSameDomain: vi.fn(() => false)
}));
vi.mock('../base/util/spot', () => ({
    isSpotTV: vi.fn(() => false)
}));
vi.mock('../breakout-rooms/functions', () => ({
    isInBreakoutRoom: vi.fn(() => false)
}));
vi.mock('../dropbox/functions', () => ({
    isEnabled: vi.fn(() => false)
}));
vi.mock('../dynamic-branding/functions.any', () => ({
    extractFqnFromPath: vi.fn(() => '')
}));
vi.mock('../e2ee/functions', () => ({
    isE2EEOnInMeeting: vi.fn(() => false)
}));
vi.mock('../jaas/functions', () => ({
    isVpaasMeeting: vi.fn(() => false)
}));
vi.mock('../transcribing/functions', () => ({
    canAddTranscriber: vi.fn(() => false),
    isRecorderTranscriptionsRunning: vi.fn(() => false),
    isTranscribing: vi.fn(() => false)
}));
vi.mock('../visitors/functions', () => ({
    iAmVisitor: vi.fn(() => false)
}));
vi.mock('./components/Recording/LocalRecordingManager', () => ({
    default: {
        isSupported: vi.fn(() => false)
    }
}));

const defaultConfig: Partial<IReduxState['features/base/config']> = {};
const defaultRecording: Partial<IReduxState['features/recording']> = {
    consentRequested: new Set(),
    disableHighlightMeetingMoment: false,
    localRecordingRunning: false,
    pendingNotificationUids: {},
    selectedRecordingService: '',
    sessionDatas: [],
    startRecordingIntent: null,
    stopRecordingIntent: null
};

const createState = (overrides: {
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/recording'?: Partial<IReduxState['features/recording']>;
} = {}): IReduxState => ({
    'features/base/config': {
        ...defaultConfig,
        ...overrides['features/base/config']
    },
    'features/recording': {
        ...defaultRecording,
        ...overrides['features/recording']
    }
}) as unknown as IReduxState;

describe('Recording Functions Unit Tests', () => {
    beforeEach(() => {
        vi.mocked(canAddTranscriber).mockReset().mockReturnValue(false);
        vi.mocked(isDropboxEnabled).mockReset().mockReturnValue(false);
        vi.mocked(isE2EEOnInMeeting).mockReset().mockReturnValue(false);
        vi.mocked(isEmbedded).mockReset().mockReturnValue(false);
        vi.mocked(isEmbeddedFromSameDomain).mockReset().mockReturnValue(false);
        vi.mocked(isInBreakoutRoom).mockReset().mockReturnValue(false);
        vi.mocked(isJwtFeatureEnabled).mockReset().mockReturnValue(false);
        vi.mocked(isRecorderTranscriptionsRunning).mockReset().mockReturnValue(false);
        vi.mocked(isTranscribing).mockReset().mockReturnValue(false);
        vi.mocked(isVpaasMeeting).mockReset().mockReturnValue(false);
        vi.mocked(getRemoteParticipants).mockReset().mockReturnValue(new Map());
        vi.mocked(LocalRecordingManager.isSupported).mockReset().mockReturnValue(false);
    });

    describe('getActiveSession', () => {
        it('finds an ON or PENDING session matching the mode', () => {
            const state = createState({
                'features/recording': {
                    sessionDatas: [
                        { id: 's1', mode: 'file', status: 'off' },
                        { id: 's2', mode: 'file', status: 'pending' },
                        { id: 's3', mode: 'stream', status: 'on' }
                    ]
                }
            });

            expect(getActiveSession(state, 'file')?.id).toBe('s2');
            expect(getActiveSession(state, 'stream')?.id).toBe('s3');
        });

        it('returns undefined when no active session matches', () => {
            const state = createState({
                'features/recording': {
                    sessionDatas: [ { id: 's1', mode: 'file', status: 'off' } ]
                }
            });

            expect(getActiveSession(state, 'file')).toBeUndefined();
        });
    });

    describe('getRecordingDurationEstimation', () => {
        it('estimates 1 minute per 10MB floored', () => {
            expect(getRecordingDurationEstimation(25)).toBe(2);
            expect(getRecordingDurationEstimation(9)).toBe(0);
            expect(getRecordingDurationEstimation(null)).toBe(0);
        });
    });

    describe('getSessionById', () => {
        it('returns matching session by id or undefined', () => {
            const state = createState({
                'features/recording': {
                    sessionDatas: [ { id: 's1', mode: 'file', status: 'on' } ]
                }
            });

            expect(getSessionById(state, 's1')).toEqual({ id: 's1', mode: 'file', status: 'on' });
            expect(getSessionById(state, 'missing')).toBeUndefined();
        });
    });

    describe('isSavingRecordingOnDropbox', () => {
        it('returns true only when dropbox is enabled and selected', () => {
            vi.mocked(isDropboxEnabled).mockReturnValue(true);

            expect(isSavingRecordingOnDropbox(createState({
                'features/recording': { selectedRecordingService: RECORDING_TYPES.DROPBOX }
            }))).toBe(true);

            expect(isSavingRecordingOnDropbox(createState({
                'features/recording': { selectedRecordingService: RECORDING_TYPES.JITSI_REC_SERVICE }
            }))).toBe(false);

            vi.mocked(isDropboxEnabled).mockReturnValue(false);
            expect(isSavingRecordingOnDropbox(createState({
                'features/recording': { selectedRecordingService: RECORDING_TYPES.DROPBOX }
            }))).toBe(false);
        });
    });

    describe('isHighlightMeetingMomentDisabled', () => {
        it('returns disableHighlightMeetingMoment flag', () => {
            expect(isHighlightMeetingMomentDisabled(createState())).toBe(false);
            expect(isHighlightMeetingMomentDisabled(createState({
                'features/recording': { disableHighlightMeetingMoment: true }
            }))).toBe(true);
        });
    });

    describe('getSessionStatusToShow', () => {
        it('returns highest-priority status for mode', () => {
            const state = createState({
                'features/recording': {
                    sessionDatas: [
                        { id: 's1', mode: 'file', status: 'off' },
                        { id: 's2', mode: 'file', status: 'pending' }
                    ]
                }
            });

            expect(getSessionStatusToShow(state, JitsiRecordingConstants.mode.FILE)).toBe('pending');
        });

        it('returns ON for FILE mode when local recording is running', () => {
            const state = createState({
                'features/recording': { localRecordingRunning: true }
            });

            expect(getSessionStatusToShow(state, JitsiRecordingConstants.mode.FILE)).toBe('on');
        });
    });

    describe('supportsLocalRecording', () => {
        it('returns true when supported and not embedded in a cross-origin frame', () => {
            vi.mocked(LocalRecordingManager.isSupported).mockReturnValue(true);
            vi.mocked(isEmbedded).mockReturnValue(false);

            expect(supportsLocalRecording()).toBe(true);
        });

        it('returns true when embedded from the same domain', () => {
            vi.mocked(LocalRecordingManager.isSupported).mockReturnValue(true);
            vi.mocked(isEmbedded).mockReturnValue(true);
            vi.mocked(isEmbeddedFromSameDomain).mockReturnValue(true);

            expect(supportsLocalRecording()).toBe(true);
        });

        it('returns false when embedded in a cross-origin frame', () => {
            vi.mocked(LocalRecordingManager.isSupported).mockReturnValue(true);
            vi.mocked(isEmbedded).mockReturnValue(true);
            vi.mocked(isEmbeddedFromSameDomain).mockReturnValue(false);

            expect(supportsLocalRecording()).toBe(false);
        });
    });

    describe('getRecordingServiceOptions', () => {
        it('returns cloud, dropbox, and local services when all are enabled and no live stream runs', () => {
            expect(getRecordingServiceOptions({
                fileRecordingsServiceEnabled: true,
                integrationsEnabled: true,
                liveStreamRunning: false,
                localRecordingAvailable: true,
                recordingFeatureEnabled: true
            })).toEqual([
                RECORDING_TYPES.JITSI_REC_SERVICE,
                RECORDING_TYPES.DROPBOX,
                RECORDING_TYPES.LOCAL
            ]);
        });

        it('excludes cloud services when live stream is running or recording JWT feature is off', () => {
            expect(getRecordingServiceOptions({
                fileRecordingsServiceEnabled: true,
                integrationsEnabled: true,
                liveStreamRunning: true,
                localRecordingAvailable: true,
                recordingFeatureEnabled: true
            })).toEqual([ RECORDING_TYPES.LOCAL ]);

            expect(getRecordingServiceOptions({
                fileRecordingsServiceEnabled: true,
                integrationsEnabled: true,
                liveStreamRunning: false,
                localRecordingAvailable: false,
                recordingFeatureEnabled: false
            })).toEqual([]);
        });
    });

    describe('isFileRecordingRequested', () => {
        it('returns false when stopRecordingIntent.recording is set', () => {
            const state = createState({
                'features/recording': {
                    sessionDatas: [ { id: 's1', mode: 'file', status: 'on' } ],
                    stopRecordingIntent: { recording: true, transcription: false }
                }
            });

            expect(isFileRecordingRequested(state)).toBe(false);
        });

        it('returns true when startRecordingIntent.recording is pending or cloud recording is running', () => {
            expect(isFileRecordingRequested(createState({
                'features/recording': {
                    startRecordingIntent: { recording: true, recordingStarted: false, transcription: false }
                }
            }))).toBe(true);

            expect(isFileRecordingRequested(createState({
                'features/recording': {
                    sessionDatas: [ { id: 's1', mode: 'file', status: 'on' } ]
                }
            }))).toBe(true);
        });

        it('returns false when recording was requested, started, and the session has ended', () => {
            expect(isFileRecordingRequested(createState({
                'features/recording': {
                    sessionDatas: [ { id: 's1', mode: 'file', status: 'off' } ],
                    startRecordingIntent: { recording: true, recordingStarted: true, transcription: false }
                }
            }))).toBe(false);
        });
    });

    describe('isCloudRecordingRunning, isLiveStreamingRunning, isRecordingRunning', () => {
        it('detects active cloud recording, live streaming, and local recording', () => {
            const cloudState = createState({
                'features/recording': { sessionDatas: [ { id: 's1', mode: 'file', status: 'on' } ] }
            });
            const streamState = createState({
                'features/recording': { sessionDatas: [ { id: 's2', mode: 'stream', status: 'on' } ] }
            });
            const localState = createState({
                'features/recording': { localRecordingRunning: true }
            });

            expect(isCloudRecordingRunning(cloudState)).toBe(true);
            expect(isRecordingRunning(cloudState)).toBe(true);
            expect(isLiveStreamingRunning(streamState)).toBe(true);
            expect(isCloudRecordingRunning(streamState)).toBe(false);
            expect(isRecordingRunning(localState)).toBe(true);
        });
    });

    describe('hasRecordingOrTranscriptionFeature', () => {
        it('returns true when either recording or transcription JWT feature is enabled', () => {
            vi.mocked(isJwtFeatureEnabled).mockImplementation(
                (_state, feature) => feature === MEET_FEATURES.RECORDING
            );
            expect(hasRecordingOrTranscriptionFeature(createState())).toBe(true);

            vi.mocked(isJwtFeatureEnabled).mockReturnValue(false);
            expect(hasRecordingOrTranscriptionFeature(createState())).toBe(false);
        });
    });

    describe('canStopRecording', () => {
        it('returns true when local recording is running', () => {
            expect(canStopRecording(createState({
                'features/recording': { localRecordingRunning: true }
            }))).toBe(true);
        });

        it('checks JWT feature when cloud recording or transcriptions are running', () => {
            const cloudState = createState({
                'features/recording': { sessionDatas: [ { id: 's1', mode: 'file', status: 'on' } ] }
            });

            expect(canStopRecording(cloudState)).toBe(false);

            vi.mocked(isJwtFeatureEnabled).mockReturnValue(true);
            expect(canStopRecording(cloudState)).toBe(true);
        });
    });

    describe('shouldAutoTranscribeOnRecord', () => {
        const enabledConfig = {
            'features/base/config': {
                transcription: { autoTranscribeOnRecord: true }
            }
        };

        it('returns true when autoTranscribeOnRecord is enabled, transcriber can be added, and no E2EE or active transcription', () => {
            vi.mocked(canAddTranscriber).mockReturnValue(true);

            expect(shouldAutoTranscribeOnRecord(createState(enabledConfig))).toBe(true);
        });

        it('returns false when autoTranscribeOnRecord is not set', () => {
            vi.mocked(canAddTranscriber).mockReturnValue(true);

            expect(shouldAutoTranscribeOnRecord(createState())).toBe(false);
        });

        it('returns false when autoTranscribeOnRecord is disabled in config', () => {
            vi.mocked(canAddTranscriber).mockReturnValue(true);

            expect(shouldAutoTranscribeOnRecord(createState({
                'features/base/config': {
                    transcription: { autoTranscribeOnRecord: false }
                }
            }))).toBe(false);
        });

        it('returns false when E2EE is on or transcription is already running', () => {
            vi.mocked(canAddTranscriber).mockReturnValue(true);
            vi.mocked(isE2EEOnInMeeting).mockReturnValue(true);
            expect(shouldAutoTranscribeOnRecord(createState(enabledConfig))).toBe(false);

            vi.mocked(isE2EEOnInMeeting).mockReturnValue(false);
            vi.mocked(isTranscribing).mockReturnValue(true);
            expect(shouldAutoTranscribeOnRecord(createState(enabledConfig))).toBe(false);
        });
    });

    describe('isRecordingSharingEnabled', () => {
        it('returns recordingService.sharingEnabled or false', () => {
            expect(isRecordingSharingEnabled(createState())).toBe(false);
            expect(isRecordingSharingEnabled(createState({
                'features/base/config': { recordingService: { sharingEnabled: true } }
            }))).toBe(true);
        });
    });

    describe('getRecordButtonProps', () => {
        it('returns stopRecording tooltip when recording is running and hides in breakout rooms', () => {
            const state = createState({
                'features/base/config': { recordingService: { enabled: true } },
                'features/recording': { localRecordingRunning: true }
            });

            expect(getRecordButtonProps(state)).toEqual({
                disabled: false,
                tooltip: 'dialog.stopRecording',
                visible: true
            });

            vi.mocked(isInBreakoutRoom).mockReturnValue(true);
            expect(getRecordButtonProps(state)).toEqual({
                disabled: true,
                tooltip: 'dialog.stopRecording',
                visible: false
            });
        });

        it('evaluates JWT recording, JWT transcription, and vpaas branches', () => {
            vi.mocked(isJwtFeatureEnabled).mockImplementation(
                (_state, feature) => feature === MEET_FEATURES.RECORDING
            );
            expect(getRecordButtonProps(createState({
                'features/base/config': { recordingService: { enabled: true } }
            })).visible).toBe(true);

            vi.mocked(isJwtFeatureEnabled).mockImplementation(
                (_state, feature) => feature === MEET_FEATURES.TRANSCRIPTION
            );
            expect(getRecordButtonProps(createState({
                'features/base/config': { transcription: { enabled: true } }
            })).visible).toBe(true);

            vi.mocked(isJwtFeatureEnabled).mockReturnValue(false);
            vi.mocked(isVpaasMeeting).mockReturnValue(true);
            expect(getRecordButtonProps(createState({
                'features/base/config': { recordingService: { enabled: true } }
            })).visible).toBeUndefined();
        });
    });

    describe('getResourceId', () => {
        it('returns string directly or calls getId() on object', () => {
            expect(getResourceId('recorder-1')).toBe('recorder-1');
            expect(getResourceId({ getId: () => 'recorder-2' })).toBe('recorder-2');
        });
    });

    describe('isRemoteParticipantRecordingLocally', () => {
        it('returns true when any remote participant has localRecording', () => {
            vi.mocked(getRemoteParticipants).mockReturnValue(new Map([
                [ 'p1', { id: 'p1', localRecording: true } as unknown as IParticipant ]
            ]));

            expect(isRemoteParticipantRecordingLocally(createState())).toBe(true);
        });
    });

    describe('isLiveStreamingButtonVisible', () => {
        it('returns true only when enabled, allowed, and not in a breakout room', () => {
            expect(isLiveStreamingButtonVisible({
                isInBreakoutRoom: false,
                liveStreamingAllowed: true,
                liveStreamingEnabled: true
            })).toBe(true);

            expect(isLiveStreamingButtonVisible({
                isInBreakoutRoom: true,
                liveStreamingAllowed: true,
                liveStreamingEnabled: true
            })).toBe(false);
        });
    });

    describe('getRecordingDialogModel', () => {
        const baseFacts = {
            canTranscribe: true,
            dropboxEnabled: true,
            e2eeOn: false,
            fileRecordingsServiceEnabled: true,
            fileRecordingsServiceSharingEnabled: true,
            followMeActive: false,
            followMeRecorderActive: false,
            followMeRecorderEnabled: true,
            liveStreamRunning: false,
            localRecordingAvailable: false,
            moderator: true,
            recordingFeatureEnabled: true,
            recordingRunning: false,
            transcriberBusy: false,
            transcriptionRunning: false,
            vpaas: false
        };

        const baseLocal = {
            isTokenValid: true,
            isValidating: false,
            selectedRecordingService: RECORDING_TYPES.JITSI_REC_SERVICE
        };

        it('builds recording, transcription, and footer model with default service selection', () => {
            const model = getRecordingDialogModel(baseFacts, baseLocal);

            expect(model.recording.selectedService).toBe(RECORDING_TYPES.JITSI_REC_SERVICE);
            expect(model.recording.showFileSharing).toBe(true);
            expect(model.recording.showFollowMeRecorder).toBe(true);
            expect(model.recording.startBlocker).toBeUndefined();
            expect(model.transcription.startBlocker).toBeUndefined();
            expect(model.transcription.visible).toBe(true);
            expect(model.footer.showStartBoth).toBe(true);
            expect(model.footer.showStopBoth).toBe(false);
            expect(model.footer.startBothBlocker).toBeUndefined();
            expect(model.footer.visible).toBe(true);
        });

        it('keeps selectedService while recording runs and falls back to defaultService when idle', () => {
            const runningModel = getRecordingDialogModel(
                { ...baseFacts, fileRecordingsServiceEnabled: false, recordingRunning: true },
                { ...baseLocal, selectedRecordingService: RECORDING_TYPES.JITSI_REC_SERVICE }
            );

            expect(runningModel.recording.selectedService).toBe(RECORDING_TYPES.JITSI_REC_SERVICE);
            expect(runningModel.recording.optionsLocked).toBe(true);

            const idleModel = getRecordingDialogModel(
                { ...baseFacts, dropboxEnabled: false },
                { ...baseLocal, selectedRecordingService: RECORDING_TYPES.DROPBOX }
            );

            expect(idleModel.recording.selectedService).toBe(RECORDING_TYPES.JITSI_REC_SERVICE);
        });

        it('returns dropboxNotSignedIn, validating, and noService recording blockers', () => {
            const invalidToken = getRecordingDialogModel(baseFacts, {
                ...baseLocal,
                isTokenValid: false,
                selectedRecordingService: RECORDING_TYPES.DROPBOX
            });

            expect(invalidToken.recording.startBlocker).toBe('dropboxNotSignedIn');
            expect(invalidToken.footer.startBothBlocker).toBe('dropboxNotSignedIn');

            const validating = getRecordingDialogModel(baseFacts, {
                ...baseLocal,
                isTokenValid: false,
                isValidating: true,
                selectedRecordingService: RECORDING_TYPES.DROPBOX
            });

            expect(validating.recording.startBlocker).toBe('validating');
            expect(validating.recording.optionsLocked).toBe(true);

            const noService = getRecordingDialogModel(
                { ...baseFacts, dropboxEnabled: false, fileRecordingsServiceEnabled: false },
                { ...baseLocal, selectedRecordingService: '' }
            );

            expect(noService.recording.startBlocker).toBe('noService');
        });

        it('sets transcription.startBlocker for e2ee and transcriberBusy and propagates to footer.startBothBlocker', () => {
            const e2eeModel = getRecordingDialogModel({ ...baseFacts, e2eeOn: true }, baseLocal);

            expect(e2eeModel.transcription.startBlocker).toBe('e2ee');
            expect(e2eeModel.footer.startBothBlocker).toBe('e2ee');

            const busyModel = getRecordingDialogModel({ ...baseFacts, transcriberBusy: true }, baseLocal);

            expect(busyModel.transcription.startBlocker).toBe('transcriberBusy');
            expect(busyModel.footer.startBothBlocker).toBe('transcriberBusy');
        });

        it('sets footer showStartBoth false and showStopBoth true when both services run', () => {
            const bothRunning = getRecordingDialogModel(
                { ...baseFacts, recordingRunning: true, transcriptionRunning: true },
                baseLocal
            );

            expect(bothRunning.footer.showStartBoth).toBe(false);
            expect(bothRunning.footer.showStopBoth).toBe(true);
        });
    });

    describe('getConsentToAskAgain', () => {
        const pendingConsent = { audioWasMuted: false, videoWasMuted: true };
        const createConsentState = (component?: unknown) => ({
            ...createState({ 'features/recording': { pendingConsent } }),
            'features/base/dialog': { component }
        }) as unknown as IReduxState;

        beforeEach(() => {
            vi.mocked(getCurrentConference).mockReset().mockReturnValue({} as never);
            vi.mocked(iAmVisitor).mockReset().mockReturnValue(false);
        });

        it('returns the unanswered request when no dialog is open', () => {
            expect(getConsentToAskAgain(createConsentState())).toBe(pendingConsent);
        });

        it('waits while any dialog is open', () => {
            expect(getConsentToAskAgain(createConsentState('SpeakerStats'))).toBeUndefined();
        });

        it('returns nothing without an unanswered request', () => {
            expect(getConsentToAskAgain({
                ...createState(),
                'features/base/dialog': {}
            } as unknown as IReduxState)).toBeUndefined();
        });

        it('returns nothing without a conference or for a visitor', () => {
            vi.mocked(iAmVisitor).mockReturnValue(true);
            expect(getConsentToAskAgain(createConsentState())).toBeUndefined();

            vi.mocked(iAmVisitor).mockReturnValue(false);
            vi.mocked(getCurrentConference).mockReturnValue(undefined);
            expect(getConsentToAskAgain(createConsentState())).toBeUndefined();
        });
    });
});
