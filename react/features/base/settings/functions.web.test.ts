import { describe, expect, it, vi } from 'vitest';

const { mockIAmVisitor } = vi.hoisted(() => ({
    mockIAmVisitor: vi.fn(() => false)
}));

vi.mock('../../visitors/functions', () => ({
    iAmVisitor: mockIAmVisitor
}));

import type { IReduxState } from '../../app/types';

import { DEFAULT_SERVER_URL } from './constants';
import {
    getCurrentCameraDeviceId,
    getCurrentMicDeviceId,
    getCurrentOutputDeviceId,
    getDisplayName,
    getHideSelfView,
    getPropertyValue,
    getServerURL,
    getUserSelectedCameraDeviceId,
    getUserSelectedConfigValue,
    getUserSelectedMicDeviceId,
    getUserSelectedOutputDeviceId,
    shouldHideShareAudioHelper
} from './functions.web';

const createState = (overrides: {
    config?: Record<string, any>;
    connection?: Record<string, any>;
    devices?: Record<string, any>;
    jwt?: Record<string, any>;
    settings?: Record<string, any>;
    tracks?: Array<any>;
} = {}) => ({
    'features/base/config': overrides.config ?? {},
    'features/base/connection': overrides.connection ?? {},
    'features/base/devices': overrides.devices ?? {
        availableDevices: {
            audioInput: [],
            audioOutput: [],
            videoInput: []
        }
    },
    'features/base/jwt': overrides.jwt ?? {},
    'features/base/settings': overrides.settings ?? {},
    'features/base/tracks': overrides.tracks ?? []
}) as unknown as IReduxState;

describe('base/settings functions', () => {
    describe('getPropertyValue', () => {
        it('applies precedence jwt -> urlParams -> settings -> config', () => {
            // Note: startWithAudioMuted is in CONFIG_WHITELIST.
            const fullState = createState({
                jwt: { startWithAudioMuted: { startWithAudioMuted: true } },
                connection: {
                    locationURL: new URL('https://meet.example.com/room#config.startWithAudioMuted=false')
                },
                settings: { startWithAudioMuted: true },
                config: { startWithAudioMuted: false }
            });

            expect(getPropertyValue(fullState, 'startWithAudioMuted')).toBe(true);
            expect(getPropertyValue(fullState, 'startWithAudioMuted', { jwt: false })).toBe(false);
            expect(getPropertyValue(fullState, 'startWithAudioMuted', { jwt: false, urlParams: false })).toBe(true);
            expect(getPropertyValue(fullState, 'startWithAudioMuted', {
                jwt: false,
                settings: false,
                urlParams: false
            })).toBe(false);
            expect(getPropertyValue(fullState, 'startWithAudioMuted', {
                config: false,
                jwt: false,
                settings: false,
                urlParams: false
            })).toBeUndefined();
        });

        it('ignores urlParams for non-whitelisted properties', () => {
            const state = createState({
                connection: {
                    locationURL: new URL('https://meet.example.com/room#config.nonWhitelistedProp="evil"')
                },
                config: { nonWhitelistedProp: 'safe' }
            });

            expect(getPropertyValue(state, 'nonWhitelistedProp')).toBe('safe');
        });
    });

    describe('getServerURL', () => {
        it('returns configured serverURL or falls back to DEFAULT_SERVER_URL', () => {
            expect(getServerURL(createState({ settings: { serverURL: 'https://custom.jitsi.net' } })))
                .toBe('https://custom.jitsi.net');
            expect(getServerURL(createState())).toBe(DEFAULT_SERVER_URL);
        });
    });

    describe('getHideSelfView', () => {
        it('returns true if config, settings, or visitor state disables self view', () => {
            mockIAmVisitor.mockReturnValue(false);
            expect(getHideSelfView(createState())).toBeFalsy();
            expect(getHideSelfView(createState({ config: { disableSelfView: true } }))).toBe(true);
            expect(getHideSelfView(createState({ settings: { disableSelfView: true } }))).toBe(true);

            mockIAmVisitor.mockReturnValue(true);
            expect(getHideSelfView(createState())).toBe(true);
            mockIAmVisitor.mockReturnValue(false);
        });
    });

    describe('getUserSelectedConfigValue', () => {
        it('returns boolean value and ignores non-boolean values', () => {
            expect(getUserSelectedConfigValue(createState({
                settings: { userSelectedConfig: { browserPiP: true } }
            }), 'browserPiP')).toBe(true);
            expect(getUserSelectedConfigValue(createState({
                settings: { userSelectedConfig: { browserPiP: false } }
            }), 'browserPiP')).toBe(false);
            expect(getUserSelectedConfigValue(createState({
                settings: { userSelectedConfig: { browserPiP: 'yes' } }
            }), 'browserPiP')).toBeUndefined();
        });
    });

    describe('getCurrentCameraDeviceId, getCurrentMicDeviceId, getCurrentOutputDeviceId', () => {
        it('returns deviceId from local tracks or empty string when absent', () => {
            const state = createState({
                settings: { audioOutputDeviceId: 'spk-1' },
                tracks: [
                    {
                        jitsiTrack: {
                            getDeviceId: () => 'remote-cam',
                            isAudioTrack: () => false,
                            isLocal: () => false,
                            isVideoTrack: () => true
                        }
                    },
                    {
                        jitsiTrack: {
                            getDeviceId: () => 'local-cam',
                            isAudioTrack: () => false,
                            isLocal: () => true,
                            isVideoTrack: () => true
                        }
                    },
                    {
                        jitsiTrack: {
                            getDeviceId: () => 'local-mic',
                            isAudioTrack: () => true,
                            isLocal: () => true,
                            isVideoTrack: () => false
                        }
                    }
                ]
            });

            expect(getCurrentCameraDeviceId(state)).toBe('local-cam');
            expect(getCurrentMicDeviceId(state)).toBe('local-mic');
            expect(getCurrentOutputDeviceId(state)).toBe('spk-1');
            expect(getCurrentCameraDeviceId(createState())).toBe('');
            expect(getCurrentMicDeviceId(createState())).toBe('');
        });
    });

    describe('getDisplayName and shouldHideShareAudioHelper', () => {
        it('returns displayName or empty string and hideShareAudioHelper flag', () => {
            expect(getDisplayName(createState({ settings: { displayName: 'Alice' } }))).toBe('Alice');
            expect(getDisplayName(createState())).toBe('');
            expect(shouldHideShareAudioHelper(createState({ settings: { hideShareAudioHelper: true } }))).toBe(true);
        });
    });

    describe('user selected device resolution', () => {
        it('matches camera by exact deviceId, then fuzzy label stripping #number, then stored id', () => {
            const exact = createState({
                devices: {
                    availableDevices: {
                        audioInput: [],
                        audioOutput: [],
                        videoInput: [
                            { deviceId: 'cam-1', label: 'HD Webcam' },
                            { deviceId: 'cam-2', label: 'HD Webcam #2' }
                        ]
                    }
                },
                settings: {
                    userSelectedCameraDeviceId: 'cam-1',
                    userSelectedCameraDeviceLabel: 'HD Webcam'
                }
            });

            expect(getUserSelectedCameraDeviceId(exact)).toBe('cam-1');

            const fuzzy = createState({
                devices: {
                    availableDevices: {
                        audioInput: [],
                        audioOutput: [],
                        videoInput: [ { deviceId: 'cam-new', label: 'HD Webcam #3' } ]
                    }
                },
                settings: {
                    userSelectedCameraDeviceId: 'cam-old',
                    userSelectedCameraDeviceLabel: 'HD Webcam #1'
                }
            });

            expect(getUserSelectedCameraDeviceId(fuzzy)).toBe('cam-new');

            const fallback = createState({
                settings: {
                    userSelectedCameraDeviceId: 'cam-missing',
                    userSelectedCameraDeviceLabel: 'Missing Cam'
                }
            });

            expect(getUserSelectedCameraDeviceId(fallback)).toBeUndefined();
        });

        it('matches mic by fuzzy label stripping OS numbering and output by exact label', () => {
            const micState = createState({
                devices: {
                    availableDevices: {
                        audioInput: [ { deviceId: 'mic-new', label: 'USB Mic (3- Audio)' } ],
                        audioOutput: [ { deviceId: 'spk-2', label: 'Speakers' } ],
                        videoInput: []
                    }
                },
                settings: {
                    userSelectedAudioOutputDeviceId: 'spk-old',
                    userSelectedAudioOutputDeviceLabel: 'Speakers',
                    userSelectedMicDeviceId: 'mic-old',
                    userSelectedMicDeviceLabel: 'USB Mic (1- Audio)'
                }
            });

            expect(getUserSelectedMicDeviceId(micState)).toBe('mic-new');
            expect(getUserSelectedOutputDeviceId(micState)).toBe('spk-2');
        });
    });
});
