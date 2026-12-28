import { describe, expect, it, vi } from 'vitest';

import { SET_START_MUTED_POLICY } from './actionTypes';
import { createConference } from './actions.any';

const setAudioMutedSpy = vi.fn((muted: boolean, ensureTrack?: boolean) => ({
    ensureTrack,
    muted,
    type: 'SET_AUDIO_MUTED'
}));
const setVideoMutedSpy = vi.fn((muted: boolean, authority?: number, ensureTrack?: boolean) => ({
    authority,
    ensureTrack,
    muted,
    type: 'SET_VIDEO_MUTED'
}));

vi.mock('../../app/actions.any', () => ({ maybeRedirectToTokenAuthUrl: vi.fn() }));
vi.mock('../../app/functions', () => ({ getName: () => 'Jitsi Meet' }));
vi.mock('../../authentication/functions.any', () => ({ isTokenAuthInline: () => false }));
vi.mock('../../mobile/external-api/actions', () => ({ readyToClose: vi.fn() }));
vi.mock('../../notifications/actions', () => ({ showNotification: vi.fn(() => ({ type: 'SHOW_NOTIFICATION' })) }));
vi.mock('../../notifications/constants', () => ({ NOTIFICATION_TIMEOUT_TYPE: { SHORT: 'short' } }));
vi.mock('../../transcribing/actions', () => ({ transcriberJoined: vi.fn(), transcriberLeft: vi.fn() }));
vi.mock('../../transcribing/functions', () => ({ determineTranscriptionLanguage: vi.fn() }));
vi.mock('../../visitors/actions', () => ({ setIAmVisitor: vi.fn() }));
vi.mock('../../visitors/functions', () => ({ iAmVisitor: () => false }));
vi.mock('../config/actions', () => ({ overwriteConfig: vi.fn() }));
vi.mock('../config/functions', () => ({ getReplaceParticipant: () => false }));
vi.mock('../connection/actions', () => ({ connect: vi.fn(), disconnect: vi.fn(), hangup: vi.fn() }));
vi.mock('../connection/actions.any', () => ({ disconnect: vi.fn() }));
vi.mock('../devices/functions.any', () => ({ hasAvailableDevices: vi.fn() }));
vi.mock('../environment/environment', () => ({}));
vi.mock('../i18n/functions', () => ({}));
vi.mock('./actions', () => ({ conferenceWillInit: vi.fn(), setObfuscatedRoom: vi.fn() }));
vi.mock('../media/actions', () => ({
    setAudioMuted: (muted: boolean, ensureTrack?: boolean) => setAudioMutedSpy(muted, ensureTrack),
    setAudioUnmutePermissions: vi.fn(),
    setVideoMuted: (muted: boolean, authority?: number, ensureTrack?: boolean) =>
        setVideoMutedSpy(muted, authority, ensureTrack),
    setVideoUnmutePermissions: vi.fn()
}));
vi.mock('../participants/actions', () => ({
    dominantSpeakerChanged: vi.fn(),
    participantJoined: vi.fn(),
    participantKicked: vi.fn(),
    participantLeft: vi.fn(),
    participantMutedUs: vi.fn(),
    participantPresenceChanged: vi.fn(),
    participantRoleChanged: vi.fn(),
    participantSourcesUpdated: vi.fn(),
    participantUpdated: vi.fn()
}));
vi.mock('../participants/functions', () => ({
    getLocalParticipant: vi.fn(() => ({ id: 'local' })),
    getNormalizedDisplayName: vi.fn(),
    getParticipantByIdOrUndefined: vi.fn()
}));
vi.mock('../tracks/actions.any', () => ({
    destroyLocalTracks: vi.fn(),
    trackAdded: vi.fn(),
    trackRemoved: vi.fn()
}));
vi.mock('../tracks/functions', () => ({ getLocalTracks: () => [] }));
vi.mock('./logger', () => ({ default: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), log: vi.fn() } }));

vi.mock('../lib-jitsi-meet', () => ({
    default: {
        constants: { transcriptionStatus: { OFF: 'off', ON: 'on' } },
        events: {
            conference: {
                START_MUTED_POLICY_CHANGED: 'conference.start_muted_policy_changed'
            }
        },
        util: { browser: {} }
    },
    JitsiConferenceEvents: {
        AUDIO_UNMUTE_PERMISSIONS_CHANGED: 'conference.audio_unmute_permissions_changed',
        AUTH_STATUS_CHANGED: 'conference.auth_status_changed',
        BOT_TYPE_CHANGED: 'conference.bot_type_changed',
        CONFERENCE_CREATED_TIMESTAMP: 'conference.createdTimestamp',
        CONFERENCE_ERROR: 'conference.error',
        CONFERENCE_FAILED: 'conference.failed',
        CONFERENCE_JOINED: 'conference.joined',
        CONFERENCE_JOIN_IN_PROGRESS: 'conference.joinInProgress',
        CONFERENCE_LEFT: 'conference.left',
        CONFERENCE_UNIQUE_ID_SET: 'conference.unique_id_set',
        DISPLAY_NAME_CHANGED: 'conference.displayNameChanged',
        DOMINANT_SPEAKER_CHANGED: 'conference.dominantSpeaker',
        ENDPOINT_MESSAGE_RECEIVED: 'conference.endpoint_message_received',
        KICKED: 'conference.kicked',
        LOCK_STATE_CHANGED: 'conference.lock_state_changed',
        NON_PARTICIPANT_MESSAGE_RECEIVED: 'conference.non_participant_message_received',
        PARTICIPANT_KICKED: 'conference.participant_kicked',
        PARTICIPANT_SOURCE_UPDATED: 'conference.participant_source_updated',
        PROPERTIES_CHANGED: 'conference.propertiesChanged',
        SILENT_STATUS_CHANGED: 'conference.silentStatusChanged',
        START_MUTED_POLICY_CHANGED: 'conference.start_muted_policy_changed',
        SUBJECT_CHANGED: 'conference.subjectChanged',
        TRACK_ADDED: 'conference.trackAdded',
        TRACK_MUTE_CHANGED: 'conference.trackMuteChanged',
        TRACK_REMOVED: 'conference.trackRemoved',
        TRACK_UNMUTE_REJECTED: 'conference.trackUnmuteRejected',
        TRANSCRIPTION_STATUS_CHANGED: 'conference.transcriptionStatusChanged',
        USER_JOINED: 'conference.userJoined',
        USER_LEFT: 'conference.userLeft',
        USER_ROLE_CHANGED: 'conference.userRoleChanged',
        USER_STATUS_CHANGED: 'conference.userStatusChanged',
        VIDEO_UNMUTE_PERMISSIONS_CHANGED: 'conference.video_unmute_permissions_changed'
    },
    JitsiE2ePingEvents: {
        E2E_RTT_CHANGED: 'e2e_ping.rtt_changed'
    },
    JitsiTrackErrors: {}
}));

describe('createConference', () => {
    it('mutes audio when START_MUTED_POLICY_CHANGED fires after join', () => {
        setAudioMutedSpy.mockClear();
        setVideoMutedSpy.mockClear();

        const listeners = new Map<string, Function[]>();
        const mockConference: any = {
            addCommandListener: vi.fn(),
            join: vi.fn(),
            on: (event: string, listener: Function) => {
                const list = listeners.get(event) ?? [];

                list.push(listener);
                listeners.set(event, list);
            },
            setDisplayName: vi.fn(),
            setLocalParticipantProperty: vi.fn()
        };

        const state: any = {
            'features/base/conference': {
                room: 'test-room',
                startAudioMutedPolicy: false,
                startVideoMutedPolicy: false
            },
            'features/base/config': {},
            'features/base/connection': {
                connection: {
                    initJitsiConference: () => mockConference
                }
            },
            'features/base/jwt': {},
            'features/base/media': {
                audio: { muted: false },
                video: { muted: false }
            },
            'features/dynamic-branding': {}
        };

        const dispatch = (action: any): any => {
            if (typeof action === 'function') {
                return action(dispatch, () => state);
            }

            if (action?.type === SET_START_MUTED_POLICY) {
                state['features/base/conference'] = {
                    ...state['features/base/conference'],
                    startAudioMutedPolicy: action.startAudioMutedPolicy,
                    startVideoMutedPolicy: action.startVideoMutedPolicy
                };
            }

            return action;
        };

        createConference()(dispatch, () => state);

        const policyListeners = listeners.get('conference.start_muted_policy_changed') ?? [];

        expect(policyListeners.length).toBe(1);

        policyListeners[0]({ audio: true, video: false });

        expect(state['features/base/conference'].startAudioMutedPolicy).toBe(true);
        expect(setAudioMutedSpy).toHaveBeenCalledWith(true, true);
        expect(setVideoMutedSpy).not.toHaveBeenCalled();
    });
});
