import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
    return {
        processExternalDeviceRequest: vi.fn(),
        registeredMiddleware: undefined as any,
        removePendingDeviceRequests: vi.fn(() => ({ type: 'REMOVE_PENDING_DEVICE_REQUESTS' }))
    };
});

vi.mock('../../analytics/AnalyticsEvents', () => ({ createDevicePermissionDeniedEvent: vi.fn() }));
vi.mock('../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../device-permissions/actions.web', () => ({ ignoreTrackEnd: vi.fn() }));
vi.mock('../../device-permissions/functions', () => ({ shouldShowGuidance: vi.fn() }));
vi.mock('../../device-selection/functions', () => ({
    processExternalDeviceRequest: mocks.processExternalDeviceRequest
}));
vi.mock('../../notifications/actions', () => ({
    showNotification: vi.fn(),
    showWarningNotification: vi.fn()
}));
vi.mock('../../notifications/constants', () => ({ NOTIFICATION_TIMEOUT_TYPE: {} }));
vi.mock('../../prejoin/actions', () => ({
    replaceAudioTrackById: vi.fn(),
    replaceVideoTrackById: vi.fn(),
    setDeviceStatusWarning: vi.fn()
}));
vi.mock('../../prejoin/functions', () => ({ isPrejoinPageVisible: vi.fn() }));
vi.mock('../environment/utils', () => ({ isMobileBrowser: vi.fn() }));
vi.mock('../lib-jitsi-meet', () => {
    return {
        JitsiMediaDevicesEvents: {},
        JitsiTrackErrors: {
            CONSTRAINT_FAILED: 'gum.constraint_failed',
            GENERAL: 'gum.general',
            NOT_FOUND: 'gum.not_found',
            PERMISSION_DENIED: 'gum.permission_denied',
            TIMEOUT: 'gum.timeout',
            UNSUPPORTED_RESOLUTION: 'gum.unsupported_resolution'
        },
        default: {
            mediaDevices: {
                addEventListener: vi.fn(),
                removeEventListener: vi.fn()
            }
        }
    };
});
vi.mock('../redux/MiddlewareRegistry', () => {
    return {
        default: {
            register: (middleware: any) => {
                mocks.registeredMiddleware = middleware;
            }
        }
    };
});
vi.mock('../settings/actions', () => ({ updateSettings: vi.fn() }));
vi.mock('../tracks/functions', () => ({ getLocalTrack: vi.fn() }));
vi.mock('./actions', () => ({
    devicePermissionStatusChanged: vi.fn(),
    devicePermissionsChanged: vi.fn(),
    removePendingDeviceRequests: mocks.removePendingDeviceRequests,
    setAudioInputDevice: vi.fn(),
    setAudioOutputDevice: vi.fn(),
    setVideoInputDevice: vi.fn()
}));
vi.mock('./functions', async importOriginal => {
    const actual = await importOriginal<typeof import('./functions.web')>();

    return {
        ...actual,
        logDevices: vi.fn()
    };
});

import { UPDATE_DEVICE_LIST } from './actionTypes';
import './middleware.web';

describe('base/devices middleware UPDATE_DEVICE_LIST', () => {
    const unlabeledMic = {
        deviceId: '',
        groupId: '',
        kind: 'audioinput',
        label: ''
    } as MediaDeviceInfo;
    const labeledMic = {
        deviceId: 'built-in-mic',
        groupId: 'built-in',
        kind: 'audioinput',
        label: 'Built-in Microphone'
    } as MediaDeviceInfo;

    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('APP', { conference: { _localTracksInitialized: false } });
    });

    it('processes pending requests when UPDATE_DEVICE_LIST first brings labeled devices', () => {
        const responseCallback = vi.fn();
        const pendingRequest = {
            name: 'getAvailableDevices',
            responseCallback,
            type: 'devices'
        };
        let state: any = {
            'features/base/devices': {
                availableDevices: {
                    audioInput: [ unlabeledMic ],
                    audioOutput: [],
                    videoInput: []
                },
                pendingRequests: [ pendingRequest ]
            }
        };
        const dispatch = vi.fn();
        const getState = vi.fn(() => state);
        const next = vi.fn((action: any) => {
            if (action.type === UPDATE_DEVICE_LIST) {
                state = {
                    'features/base/devices': {
                        ...state['features/base/devices'],
                        availableDevices: action.devices
                    }
                };
            }

            return action;
        });

        mocks.registeredMiddleware({ dispatch, getState })(next)({
            devices: {
                audioInput: [ labeledMic ],
                audioOutput: [],
                videoInput: []
            },
            type: UPDATE_DEVICE_LIST
        });

        expect(next).toHaveBeenCalledTimes(1);
        expect(mocks.processExternalDeviceRequest).toHaveBeenCalledTimes(1);
        expect(mocks.processExternalDeviceRequest).toHaveBeenCalledWith(
            dispatch,
            getState,
            pendingRequest,
            responseCallback
        );
        expect(mocks.removePendingDeviceRequests).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledWith({ type: 'REMOVE_PENDING_DEVICE_REQUESTS' });
    });

    it('keeps pending requests queued when UPDATE_DEVICE_LIST still has no device labels', () => {
        const responseCallback = vi.fn();
        const pendingRequest = {
            name: 'getAvailableDevices',
            responseCallback,
            type: 'devices'
        };
        let state: any = {
            'features/base/devices': {
                availableDevices: {
                    audioInput: [],
                    audioOutput: [],
                    videoInput: []
                },
                pendingRequests: [ pendingRequest ]
            }
        };
        const dispatch = vi.fn();
        const getState = vi.fn(() => state);
        const next = vi.fn((action: any) => {
            if (action.type === UPDATE_DEVICE_LIST) {
                state = {
                    'features/base/devices': {
                        ...state['features/base/devices'],
                        availableDevices: action.devices
                    }
                };
            }

            return action;
        });

        mocks.registeredMiddleware({ dispatch, getState })(next)({
            devices: {
                audioInput: [ unlabeledMic ],
                audioOutput: [],
                videoInput: []
            },
            type: UPDATE_DEVICE_LIST
        });

        expect(next).toHaveBeenCalledTimes(1);
        expect(mocks.processExternalDeviceRequest).not.toHaveBeenCalled();
        expect(mocks.removePendingDeviceRequests).not.toHaveBeenCalled();
    });
});
