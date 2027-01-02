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

import { showNotification } from '../../notifications/actions';

import { CHECK_AND_NOTIFY_FOR_NEW_DEVICE, UPDATE_DEVICE_LIST } from './actionTypes';
import './middleware.web';

describe('base/devices middleware CHECK_AND_NOTIFY_FOR_NEW_DEVICE', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        // The USB ids that the browser adds at the end are removed.
        [ 'HD Pro Webcam C920 (046d:082d)', 'HD Pro Webcam C920' ],
        [ 'Microphone (Yeti Stereo Microphone) (046D:0AB7)', 'Microphone (Yeti Stereo Microphone)' ],
        [ 'Microsoft® LifeCam HD-3000 (045e:0779:31dg:d1231)', 'Microsoft® LifeCam HD-3000' ],

        // Other text in brackets is part of the name.
        [ 'Speakers (Realtek(R) Audio)', 'Speakers (Realtek(R) Audio)' ],
        [ 'Headset (Rockerz 413)', 'Headset (Rockerz 413)' ],
        [ 'Built-in Microphone', 'Built-in Microphone' ]
    ])('announces "%s" as "%s"', (label, description) => {
        const newDevice = {
            deviceId: 'new',
            groupId: 'new',
            kind: 'audioinput',
            label
        };

        mocks.registeredMiddleware({ dispatch: vi.fn(), getState: vi.fn() })(vi.fn())({
            newDevices: [ newDevice ],
            oldDevices: [],
            type: CHECK_AND_NOTIFY_FOR_NEW_DEVICE
        });

        expect(showNotification).toHaveBeenCalledTimes(1);
        expect(showNotification).toHaveBeenCalledWith(expect.objectContaining({ description }), undefined);
    });
});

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

    it('clears pending requests before processing so a re-queued camera request is preserved when mic is allowed first', () => {
        const unlabeledCam = {
            deviceId: '',
            groupId: '',
            kind: 'videoinput',
            label: ''
        } as MediaDeviceInfo;
        const labeledCam = {
            deviceId: 'webcam-1',
            groupId: 'webcam',
            kind: 'videoinput',
            label: 'Webcam'
        } as MediaDeviceInfo;
        const responseCallback = vi.fn();
        const cameraRequest = {
            device: { kind: 'videoinput', label: 'Webcam' },
            name: 'setDevice',
            responseCallback,
            type: 'devices'
        };
        let state: any = {
            'features/base/devices': {
                availableDevices: {
                    audioInput: [ unlabeledMic ],
                    audioOutput: [],
                    videoInput: [ unlabeledCam ]
                },
                pendingRequests: [ cameraRequest ]
            }
        };
        const getState = vi.fn(() => state);
        const dispatch = vi.fn((action: any) => {
            if (action.type === 'REMOVE_PENDING_DEVICE_REQUESTS') {
                state = {
                    'features/base/devices': {
                        ...state['features/base/devices'],
                        pendingRequests: []
                    }
                };
            } else if (action.type === 'ADD_PENDING_DEVICE_REQUEST') {
                state = {
                    'features/base/devices': {
                        ...state['features/base/devices'],
                        pendingRequests: [ ...state['features/base/devices'].pendingRequests, action.request ]
                    }
                };
            }

            return action;
        });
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

        // When only mic has a label, simulate setDevice re-queueing the camera request.
        mocks.processExternalDeviceRequest.mockImplementation((d: any, gs: any, req: any, cb: any) => {
            const cams = gs()['features/base/devices'].availableDevices.videoInput;

            if (cams.every((c: MediaDeviceInfo) => !c.label)) {
                d({ request: req, type: 'ADD_PENDING_DEVICE_REQUEST' });
            } else {
                cb(true);
            }
        });

        // 1. Microphone allowed first: camera still has no label, so camera request must remain queued.
        mocks.registeredMiddleware({ dispatch, getState })(next)({
            devices: {
                audioInput: [ labeledMic ],
                audioOutput: [],
                videoInput: [ unlabeledCam ]
            },
            type: UPDATE_DEVICE_LIST
        });

        expect(responseCallback).not.toHaveBeenCalled();
        expect(state['features/base/devices'].pendingRequests).toEqual([ cameraRequest ]);

        // 2. Camera allowed later: the preserved camera request is now processed and succeeds.
        mocks.registeredMiddleware({ dispatch, getState })(next)({
            devices: {
                audioInput: [ labeledMic ],
                audioOutput: [],
                videoInput: [ labeledCam ]
            },
            type: UPDATE_DEVICE_LIST
        });

        expect(responseCallback).toHaveBeenCalledWith(true);
        expect(state['features/base/devices'].pendingRequests).toEqual([]);
    });
});
