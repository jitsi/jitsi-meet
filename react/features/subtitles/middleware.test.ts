import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
    middlewareRef,
    mockShowErrorNotification,
    mockSetRequestingSubtitles,
    mockSetSubtitlesError,
    mockIsJwtFeatureEnabled
} = vi.hoisted(() => {
    vi.stubGlobal('navigator', {
        maxTouchPoints: 0,
        platform: 'Linux',
        product: 'Gecko',
        userAgent: 'vitest'
    });
    vi.stubGlobal('window', {
        addEventListener: vi.fn(),
        location: {
            origin: 'https://localhost',
            search: ''
        },
        opener: null,
        parent: null,
        setInterval: vi.fn()
    });
    vi.stubGlobal('interfaceConfig', {});

    return {
        middlewareRef: { fn: null as any },
        mockShowErrorNotification: vi.fn((arg: any) => ({ type: 'SHOW_ERROR_NOTIFICATION', arg })),
        mockSetRequestingSubtitles: vi.fn((enabled: boolean, displaySubtitles: boolean, language: string | null) => ({
            type: 'SET_REQUESTING_SUBTITLES',
            enabled,
            displaySubtitles,
            language
        })),
        mockSetSubtitlesError: vi.fn((hasError: boolean) => ({ type: 'SET_SUBTITLES_ERROR', hasError })),
        mockIsJwtFeatureEnabled: vi.fn(() => true)
    };
});

vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({
    default: vi.fn()
}));

vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({
    default: vi.fn()
}));

vi.mock('dropbox', () => ({
    Dropbox: vi.fn(),
    DropboxAuth: vi.fn()
}));

vi.mock('../base/logging/functions', () => ({
    getLogger: vi.fn(() => ({
        debug: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
        log: vi.fn(),
        warn: vi.fn()
    }))
}));

vi.mock('../base/conference/functions', () => ({
    getConferenceOptions: vi.fn(() => ({}))
}));

vi.mock('../base/i18n/i18next', () => ({
    default: {
        t: (k: string) => k
    }
}));

vi.mock('../base/i18n/functions', () => ({
    getLanguage: vi.fn(() => 'en'),
    translate: (c: any) => c
}));

vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: mockIsJwtFeatureEnabled
}));

vi.mock('../base/environment/environment', () => ({
    isMobileBrowser: () => false
}));

vi.mock('../base/lib-jitsi-meet/_.web', () => ({
    default: {
        events: {
            track: {}
        }
    }
}));

vi.mock('../base/lib-jitsi-meet/functions.any', () => ({}));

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
    },
    JitsiTrackErrors: {
        CONSTRAINT_FAILED: 'constraintFailed',
        NOT_FOUND: 'notFound',
        PERMISSION_DENIED: 'permissionDenied'
    },
    default: {
        constants: {
            transcriptionStatus: {
                OFF: 'off',
                ON: 'on'
            }
        },
        errors: {
            conference: {},
            connection: {}
        },
        events: {
            conference: {
                TRANSCRIPTION_STATUS_CHANGED: 'TRANSCRIPTION_STATUS_CHANGED'
            }
        },
        util: {
            browser: {
                isSupported: () => true
            }
        }
    }
}));

vi.mock('../base/participants/functions', () => ({
    getParticipantCount: vi.fn(() => 0),
    isLocalParticipantModerator: vi.fn(() => true)
}));

vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: vi.fn((fn: any) => {
            middlewareRef.fn = fn;
        })
    }
}));

vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: vi.fn()
    }
}));

vi.mock('../notifications/actions', () => ({
    showErrorNotification: mockShowErrorNotification
}));

vi.mock('../recording/actions.any', () => ({
    maybeNotifyRecordingStart: vi.fn()
}));

vi.mock('../recording/components/Recording/constants', () => ({
    RECORDING_METADATA_ID: 'recording'
}));

vi.mock('./actions.any', () => ({
    setRequestingSubtitles: mockSetRequestingSubtitles,
    setSubtitlesError: mockSetSubtitlesError,
    setTranscriptionStartPending: vi.fn(),
    updateTranscriptMessage: vi.fn()
}));

vi.mock('./logger', () => ({
    default: {
        error: vi.fn(),
        warn: vi.fn()
    }
}));

import { SET_REQUESTING_SUBTITLES } from './actionTypes';
import './middleware';

describe('subtitles middleware', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockIsJwtFeatureEnabled.mockReturnValue(true);
    });

    const createStore = (dialPromise: Promise<any>) => {
        const setMetadata = vi.fn();
        const conference = {
            dial: vi.fn(() => dialPromise),
            getMetadataHandler: () => ({
                getMetadata: () => ({}),
                setMetadata
            }),
            getTranscriptionStatus: () => 'off',
            setLocalParticipantProperty: vi.fn()
        };

        const state = {
            'features/base/conference': { conference },
            'features/base/participants': { numberOfParticipantsDisabledE2EE: 0 },
            'features/recording': {
                sessionDatas: [],
                startRecordingIntent: null
            },
            'features/subtitles': { _language: 'en' }
        };

        const dispatch = vi.fn();
        const getState = () => state;
        const next = vi.fn((action: any) => action);

        return {
            conference,
            dispatch,
            getState,
            next,
            setMetadata
        };
    };

    it('does not clear isTranscribingEnabled or show error when dial rejects with conflict', async () => {
        const conflictError = {
            getElementsByTagName: (tag: string) => (tag === 'conflict' ? [ {} ] : [])
        };
        const { dispatch, getState, next, setMetadata } = createStore(Promise.reject(conflictError));

        middlewareRef.fn({ dispatch, getState })(next)({
            type: SET_REQUESTING_SUBTITLES,
            enabled: true,
            forceBackendRecordingOn: true,
            language: 'en'
        });

        await Promise.resolve();
        await Promise.resolve();

        expect(setMetadata).toHaveBeenCalledTimes(1);
        expect(setMetadata).toHaveBeenCalledWith('recording', { isTranscribingEnabled: true });
        expect(mockShowErrorNotification).not.toHaveBeenCalled();
        expect(mockSetSubtitlesError).not.toHaveBeenCalled();
    });

    it('clears isTranscribingEnabled and shows error when dial rejects with non-conflict error', async () => {
        const genericError = new Error('dial failed');
        const { dispatch, getState, next, setMetadata } = createStore(Promise.reject(genericError));

        middlewareRef.fn({ dispatch, getState })(next)({
            type: SET_REQUESTING_SUBTITLES,
            enabled: true,
            forceBackendRecordingOn: true,
            language: 'en'
        });

        await Promise.resolve();
        await Promise.resolve();

        expect(setMetadata).toHaveBeenNthCalledWith(1, 'recording', { isTranscribingEnabled: true });
        expect(setMetadata).toHaveBeenNthCalledWith(2, 'recording', {
            isRecordingRequested: false,
            isTranscribingEnabled: false
        });
        expect(mockShowErrorNotification).toHaveBeenCalledWith({ titleKey: 'transcribing.failed' });
        expect(mockSetSubtitlesError).toHaveBeenCalledWith(true);
    });
});
