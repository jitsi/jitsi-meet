// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
    getAudioTestDevices,
    processExternalDeviceRequest,
    shouldShowAudioTestOnPrejoin
} from './functions.web';

const mocks = vi.hoisted(() => {
    return {
        addPendingDeviceRequest: vi.fn((request: any) => ({ request, type: 'ADD_PENDING_DEVICE_REQUEST' })),
        getAudioOutputDeviceId: vi.fn(() => 'default'),
        getAvailableDevices: vi.fn(() => ({ type: 'GET_AVAILABLE_DEVICES' })),
        getUserSelectedCameraDeviceId: vi.fn((_state?: any) => undefined),
        getUserSelectedMicDeviceId: vi.fn((_state?: any) => undefined),
        iAmVisitor: vi.fn(),
        isMobileBrowser: vi.fn()
    };
});

// Keep the import graph away from i18n, which needs a browser.
vi.mock('../base/devices/actions.web', () => {
    return {
        addPendingDeviceRequest: mocks.addPendingDeviceRequest,
        getAvailableDevices: mocks.getAvailableDevices
    };
});
vi.mock('../base/devices/functions.web', async importOriginal => {
    const actual = await importOriginal<typeof import('../base/devices/functions.web')>();

    return {
        ...actual,
        getAudioOutputDeviceId: mocks.getAudioOutputDeviceId
    };
});
vi.mock('../base/environment/utils', () => {
    return {
        isIosMobileBrowser: () => false,
        isMobileBrowser: mocks.isMobileBrowser
    };
});
vi.mock('../base/lib-jitsi-meet', () => {
    return {
        default: {
            isCollectingLocalStats: () => true,
            mediaDevices: {
                isDeviceChangeAvailable: () => true,
                isMultipleAudioInputSupported: () => true
            }
        }
    };
});
vi.mock('../base/settings/functions.web', () => {
    return {
        getUserSelectedCameraDeviceId: mocks.getUserSelectedCameraDeviceId,
        getUserSelectedMicDeviceId: mocks.getUserSelectedMicDeviceId
    };
});
vi.mock('../base/tracks/functions.any', () => ({}));
vi.mock('../noise-suppression/functions', () => ({ isNoiseSuppressionEnabled: () => false }));
vi.mock('../prejoin/functions', () => ({ isPrejoinPageVisible: () => true }));
vi.mock('../visitors/functions', () => ({ iAmVisitor: mocks.iAmVisitor }));

// The group id identifies the physical device that an input or output is part of.
const device = (kind: MediaDeviceKind, deviceId: string, groupId: string) => {
    return {
        deviceId,
        groupId,
        kind,
        label: deviceId
    } as MediaDeviceInfo;
};

const builtInMic = device('audioinput', 'built-in-mic', 'built-in');
const builtInSpeakers = device('audiooutput', 'built-in-speakers', 'built-in');
const headsetMic = device('audioinput', 'headset-mic', 'headset');
const headsetSpeakers = device('audiooutput', 'headset-speakers', 'headset');
const monitorSpeakers = device('audiooutput', 'monitor-speakers', 'monitor');
const webcamMic = device('audioinput', 'webcam-mic', 'webcam');

describe('getAudioTestDevices', () => {
    it('uses the OS defaults when they are the same device', () => {
        expect(getAudioTestDevices({
            audioInput: [ device('audioinput', 'default', 'headset'), builtInMic, headsetMic ],
            audioOutput: [ device('audiooutput', 'default', 'headset'), builtInSpeakers, headsetSpeakers ]
        })).toEqual({
            micId: 'default',
            speakerId: 'default'
        });
    });

    it('uses the speakers of the default microphone\'s device', () => {
        expect(getAudioTestDevices({
            audioInput: [ device('audioinput', 'default', 'headset'), builtInMic, headsetMic ],
            audioOutput: [ device('audiooutput', 'default', 'built-in'), builtInSpeakers, headsetSpeakers ]
        })).toEqual({
            micId: 'default',
            speakerId: 'headset-speakers'
        });
    });

    it('uses the default speakers when the microphone\'s device has none', () => {
        expect(getAudioTestDevices({
            audioInput: [ device('audioinput', 'default', 'webcam'), builtInMic, webcamMic ],
            audioOutput: [ device('audiooutput', 'default', 'monitor'), builtInSpeakers, monitorSpeakers ]
        })).toEqual({
            micId: 'default',
            speakerId: 'default'
        });
    });

    it('skips the communications device when pairing', () => {
        expect(getAudioTestDevices({
            audioInput: [ device('audioinput', 'default', 'headset'), headsetMic ],
            audioOutput: [
                device('audiooutput', 'default', 'built-in'),
                device('audiooutput', 'communications', 'headset'),
                builtInSpeakers,
                headsetSpeakers
            ]
        })).toEqual({
            micId: 'default',
            speakerId: 'headset-speakers'
        });
    });

    it('uses the first devices listed where the browser has no default entries', () => {
        expect(getAudioTestDevices({
            audioInput: [ builtInMic, headsetMic ],
            audioOutput: [ monitorSpeakers, builtInSpeakers, headsetSpeakers ]
        })).toEqual({
            micId: 'built-in-mic',
            speakerId: 'built-in-speakers'
        });
    });

    it('doesn\'t pair devices without a group id', () => {
        expect(getAudioTestDevices({
            audioInput: [ device('audioinput', 'mic', '') ],
            audioOutput: [ device('audiooutput', 'speakers', ''), device('audiooutput', 'other', '') ]
        })).toEqual({
            micId: 'mic',
            speakerId: 'speakers'
        });
    });

    it('uses the devices the user chose when they are listed', () => {
        expect(getAudioTestDevices({
            audioInput: [ device('audioinput', 'default', 'headset'), builtInMic, headsetMic ],
            audioOutput: [ device('audiooutput', 'default', 'headset'), builtInSpeakers, headsetSpeakers ]
        }, {
            micId: 'built-in-mic',
            speakerId: 'built-in-speakers'
        })).toEqual({
            micId: 'built-in-mic',
            speakerId: 'built-in-speakers'
        });
    });

    it('pairs the speakers with the chosen microphone when no speakers were chosen', () => {
        expect(getAudioTestDevices({
            audioInput: [ device('audioinput', 'default', 'built-in'), builtInMic, headsetMic ],
            audioOutput: [ device('audiooutput', 'default', 'built-in'), builtInSpeakers, headsetSpeakers ]
        }, {
            micId: 'headset-mic'
        })).toEqual({
            micId: 'headset-mic',
            speakerId: 'headset-speakers'
        });
    });

    it('falls back to the OS defaults when the chosen devices are gone', () => {
        expect(getAudioTestDevices({
            audioInput: [ device('audioinput', 'default', 'built-in'), builtInMic ],
            audioOutput: [ device('audiooutput', 'default', 'built-in'), builtInSpeakers ]
        }, {
            micId: 'headset-mic',
            speakerId: 'headset-speakers'
        })).toEqual({
            micId: 'default',
            speakerId: 'default'
        });
    });

    it('has no speakers where the browser lists none', () => {
        expect(getAudioTestDevices({
            audioInput: [ builtInMic ]
        })).toEqual({
            micId: 'built-in-mic',
            speakerId: undefined
        });
    });
});

describe('shouldShowAudioTestOnPrejoin', () => {
    let state: any;

    beforeEach(() => {
        mocks.iAmVisitor.mockReturnValue(false);
        mocks.isMobileBrowser.mockReturnValue(false);
        vi.stubGlobal('MediaRecorder', class {});
        state = {
            'features/base/config': {},
            'features/base/devices': { permissions: { audio: true } },
            'features/base/settings': {},
            'features/settings': { audioSettings: {} }
        };
    });

    it('offers the test by default when the user hasn\'t gone through it', () => {
        expect(shouldShowAudioTestOnPrejoin(state)).toBe(true);
    });

    it.each([
        [ 'it is turned off', () => {
            state['features/base/config'].prejoinConfig = { showAudioTest: false };
        } ],
        [ 'the user went through it or skipped it', () => {
            state['features/base/settings'].audioTestDone = true;
        } ],
        [ 'there is no access to the microphone', () => {
            state['features/base/devices'].permissions.audio = false;
        } ],
        [ 'the user is a visitor', () => mocks.iAmVisitor.mockReturnValue(true) ],
        [ 'it is a mobile browser', () => mocks.isMobileBrowser.mockReturnValue(true) ],
        [ 'the browser can\'t record', () => vi.stubGlobal('MediaRecorder', undefined) ]
    ])('doesn\'t offer the test when %s', (_, setUp) => {
        setUp();

        expect(shouldShowAudioTestOnPrejoin(state)).toBe(false);
    });
});

describe('processExternalDeviceRequest', () => {
    const unlabeledMic = {
        deviceId: '',
        groupId: '',
        kind: 'audioinput',
        label: ''
    } as MediaDeviceInfo;
    const devices: MediaDeviceInfo[] = [ builtInMic, builtInSpeakers, webcamMic ];

    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('APP', { conference: { _localTracksInitialized: false } });
        mocks.getAudioOutputDeviceId.mockReturnValue('built-in-speakers');
        mocks.getUserSelectedCameraDeviceId.mockReturnValue(undefined);
        mocks.getUserSelectedMicDeviceId.mockReturnValue(undefined);
    });

    it('uses fresh state for getAvailableDevices after getAvailableDevices resolves', async () => {
        let currentState: any = {
            'features/base/devices': {
                availableDevices: {
                    audioInput: [ unlabeledMic ],
                    audioOutput: [],
                    videoInput: []
                }
            },
            'features/base/settings': {}
        };
        const getState = vi.fn(() => currentState);
        const dispatch = vi.fn((action: any) => {
            if (action.type === 'GET_AVAILABLE_DEVICES') {
                currentState = {
                    ...currentState,
                    'features/base/devices': {
                        availableDevices: {
                            audioInput: [ builtInMic, webcamMic ],
                            audioOutput: [ builtInSpeakers ],
                            videoInput: []
                        }
                    }
                };

                return Promise.resolve(devices);
            }

            return action;
        });
        const responseCallback = vi.fn();

        processExternalDeviceRequest(
            dispatch as any,
            getState as any,
            { type: 'devices', name: 'getAvailableDevices' },
            responseCallback
        );
        await Promise.resolve();

        expect(responseCallback).toHaveBeenCalledWith({
            audioInput: [ builtInMic, webcamMic ],
            audioOutput: [ builtInSpeakers ],
            videoInput: []
        });
        expect(mocks.addPendingDeviceRequest).not.toHaveBeenCalled();
    });

    it('queues getAvailableDevices when device labels remain uninitialized', async () => {
        const currentState: any = {
            'features/base/devices': {
                availableDevices: {
                    audioInput: [ unlabeledMic ],
                    audioOutput: [],
                    videoInput: []
                }
            },
            'features/base/settings': {}
        };
        const getState = vi.fn(() => currentState);
        const dispatch = vi.fn((action: any) => {
            if (action.type === 'GET_AVAILABLE_DEVICES') {
                return Promise.resolve([ unlabeledMic ]);
            }

            return action;
        });
        const responseCallback = vi.fn();

        processExternalDeviceRequest(
            dispatch as any,
            getState as any,
            { type: 'devices', name: 'getAvailableDevices' },
            responseCallback
        );
        await Promise.resolve();

        expect(responseCallback).not.toHaveBeenCalled();
        expect(mocks.addPendingDeviceRequest).toHaveBeenCalledWith({
            name: 'getAvailableDevices',
            responseCallback,
            type: 'devices'
        });
    });

    it('uses fresh state and settings for getCurrentDevices after getAvailableDevices resolves', async () => {
        const webcam = device('videoinput', 'webcam-cam', 'webcam');
        const allDevices: MediaDeviceInfo[] = [ builtInMic, builtInSpeakers, webcam ];
        let currentState: any = {
            'features/base/devices': {
                availableDevices: {
                    audioInput: [ unlabeledMic ],
                    audioOutput: [],
                    videoInput: []
                }
            },
            'features/base/settings': {}
        };
        const getState = vi.fn(() => currentState);
        const dispatch = vi.fn((action: any) => {
            if (action.type === 'GET_AVAILABLE_DEVICES') {
                currentState = {
                    'features/base/devices': {
                        availableDevices: {
                            audioInput: [ builtInMic ],
                            audioOutput: [ builtInSpeakers ],
                            videoInput: [ webcam ]
                        }
                    },
                    'features/base/settings': {
                        cameraDeviceId: 'webcam-cam',
                        micDeviceId: 'built-in-mic'
                    }
                };

                return Promise.resolve(allDevices);
            }

            return action;
        });
        const responseCallback = vi.fn();

        processExternalDeviceRequest(
            dispatch as any,
            getState as any,
            { type: 'devices', name: 'getCurrentDevices' },
            responseCallback
        );
        await Promise.resolve();

        expect(responseCallback).toHaveBeenCalledWith({
            audioInput: builtInMic,
            audioOutput: builtInSpeakers,
            videoInput: webcam
        });
        expect(mocks.addPendingDeviceRequest).not.toHaveBeenCalled();
    });

    it('passes fresh state to user-selected device selectors in getCurrentDevices', async () => {
        const webcam = device('videoinput', 'webcam-cam', 'webcam');
        const allDevices: MediaDeviceInfo[] = [ builtInMic, builtInSpeakers, webcam ];
        let currentState: any = {
            'features/base/devices': {
                availableDevices: {
                    audioInput: [ unlabeledMic ],
                    audioOutput: [],
                    videoInput: []
                }
            },
            'features/base/settings': {}
        };
        const updatedState: any = {
            'features/base/devices': {
                availableDevices: {
                    audioInput: [ builtInMic ],
                    audioOutput: [ builtInSpeakers ],
                    videoInput: [ webcam ]
                }
            },
            'features/base/settings': {
                userSelectedCameraDeviceId: 'webcam-cam',
                userSelectedMicDeviceId: 'built-in-mic'
            }
        };

        mocks.getUserSelectedMicDeviceId.mockImplementation(
            (s: any) => s['features/base/settings'].userSelectedMicDeviceId
        );
        mocks.getUserSelectedCameraDeviceId.mockImplementation(
            (s: any) => s['features/base/settings'].userSelectedCameraDeviceId
        );

        const getState = vi.fn(() => currentState);
        const dispatch = vi.fn((action: any) => {
            if (action.type === 'GET_AVAILABLE_DEVICES') {
                currentState = updatedState;

                return Promise.resolve(allDevices);
            }

            return action;
        });
        const responseCallback = vi.fn();

        processExternalDeviceRequest(
            dispatch as any,
            getState as any,
            { type: 'devices', name: 'getCurrentDevices' },
            responseCallback
        );
        await Promise.resolve();

        expect(mocks.getUserSelectedMicDeviceId).toHaveBeenCalledWith(updatedState);
        expect(mocks.getUserSelectedCameraDeviceId).toHaveBeenCalledWith(updatedState);
        expect(responseCallback).toHaveBeenCalledWith({
            audioInput: builtInMic,
            audioOutput: builtInSpeakers,
            videoInput: webcam
        });
        expect(mocks.addPendingDeviceRequest).not.toHaveBeenCalled();
    });

    it('queues getCurrentDevices when device labels remain uninitialized', async () => {
        const currentState: any = {
            'features/base/devices': {
                availableDevices: {
                    audioInput: [ unlabeledMic ],
                    audioOutput: [],
                    videoInput: []
                }
            },
            'features/base/settings': {}
        };
        const getState = vi.fn(() => currentState);
        const dispatch = vi.fn((action: any) => {
            if (action.type === 'GET_AVAILABLE_DEVICES') {
                return Promise.resolve([ unlabeledMic ]);
            }

            return action;
        });
        const responseCallback = vi.fn();

        processExternalDeviceRequest(
            dispatch as any,
            getState as any,
            { type: 'devices', name: 'getCurrentDevices' },
            responseCallback
        );
        await Promise.resolve();

        expect(responseCallback).not.toHaveBeenCalled();
        expect(mocks.addPendingDeviceRequest).toHaveBeenCalledWith({
            name: 'getCurrentDevices',
            responseCallback,
            type: 'devices'
        });
    });

    it('queues setDevice for a camera when only microphones have labels so far', () => {
        const unlabeledCamera = {
            deviceId: '',
            groupId: '',
            kind: 'videoinput',
            label: ''
        } as MediaDeviceInfo;
        const currentState: any = {
            'features/base/devices': {
                availableDevices: {
                    audioInput: [ builtInMic ],
                    audioOutput: [],
                    videoInput: [ unlabeledCamera ]
                }
            },
            'features/base/settings': {}
        };
        const getState = vi.fn(() => currentState);
        const dispatch = vi.fn(action => action);
        const responseCallback = vi.fn();
        const cameraDevice = {
            kind: 'videoinput',
            label: 'Webcam'
        };

        processExternalDeviceRequest(
            dispatch as any,
            getState as any,
            { device: cameraDevice, name: 'setDevice', type: 'devices' },
            responseCallback
        );

        expect(responseCallback).not.toHaveBeenCalled();
        expect(mocks.addPendingDeviceRequest).toHaveBeenCalledWith({
            device: cameraDevice,
            name: 'setDevice',
            responseCallback,
            type: 'devices'
        });
    });
});
