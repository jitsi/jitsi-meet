import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib-jitsi-meet', () => ({
    default: {
        mediaDevices: {
            getAudioOutputDevice: vi.fn(() => 'speaker-1')
        }
    }
}));

vi.mock('../sounds/functions.web', () => ({
    setNewAudioOutputDevice: vi.fn()
}));

import type { IReduxState } from '../../app/types';

import { DEVICE_LABEL_PREFIXES_TO_IGNORE } from './constants';
import {
    areDevicesDifferent,
    filterIgnoredDevices,
    flattenAvailableDevices,
    getAudioOutputDeviceId,
    getDefaultDeviceId,
    getDeviceIdByLabel,
    getDeviceLabelById,
    getDevicesFromURL,
    groupDevicesByKind,
    hasAvailableDevices
} from './functions.web';

const makeDevice = (
        deviceId: string,
        kind: MediaDeviceKind,
        label: string,
        groupId = 'g1'
) => ({ deviceId, groupId, kind, label } as MediaDeviceInfo);

const createState = (overrides: {
    availableDevices?: Record<string, MediaDeviceInfo[]>;
    locationURL?: URL;
} = {}) => ({
    'features/base/connection': {
        locationURL: overrides.locationURL
    },
    'features/base/devices': {
        availableDevices: overrides.availableDevices ?? {
            audioInput: [],
            audioOutput: [],
            videoInput: []
        }
    }
}) as unknown as IReduxState;

describe('base/devices functions.web', () => {
    describe('hasAvailableDevices', () => {
        it('returns true when devices feature is missing or has devices of the requested type', () => {
            expect(hasAvailableDevices({} as IReduxState, 'audioInput')).toBe(true);
            expect(hasAvailableDevices(createState({
                availableDevices: {
                    audioInput: [ makeDevice('m1', 'audioinput', 'Mic 1') ],
                    audioOutput: [],
                    videoInput: []
                }
            }), 'audioInput')).toBe(true);
            expect(hasAvailableDevices(createState(), 'audioInput')).toBe(false);
        });
    });

    describe('getDefaultDeviceId', () => {
        it('returns the real deviceId sharing groupId with the default device', () => {
            const state = createState({
                availableDevices: {
                    audioInput: [
                        makeDevice('default', 'audioinput', 'Default - USB Mic', 'usb-group'),
                        makeDevice('other-mic', 'audioinput', 'Built-in Mic', 'internal'),
                        makeDevice('real-usb', 'audioinput', 'USB Mic', 'usb-group')
                    ],
                    audioOutput: [],
                    videoInput: []
                }
            });

            expect(getDefaultDeviceId(state, 'audioInput')).toBe('real-usb');
            expect(getDefaultDeviceId(state, 'audioinput')).toBe('real-usb');
            expect(getDefaultDeviceId(state, 'videoInput')).toBeUndefined();
        });
    });

    describe('getDeviceIdByLabel and getDeviceLabelById', () => {
        const state = createState({
            availableDevices: {
                audioInput: [],
                audioOutput: [],
                videoInput: [ makeDevice('cam-1', 'videoinput', 'HD Webcam') ]
            }
        });

        it('resolves device id by label and label by id across kind casings', () => {
            expect(getDeviceIdByLabel(state, 'HD Webcam', 'videoInput')).toBe('cam-1');
            expect(getDeviceIdByLabel(state, 'HD Webcam', 'videoinput')).toBe('cam-1');
            expect(getDeviceIdByLabel(state, 'Missing', 'videoInput')).toBeUndefined();

            expect(getDeviceLabelById(state, 'cam-1', 'videoInput')).toBe('HD Webcam');
            expect(getDeviceLabelById(state, 'cam-1', 'videoinput')).toBe('HD Webcam');
            expect(getDeviceLabelById(state, 'missing-id', 'videoInput')).toBeUndefined();
        });
    });

    describe('getDevicesFromURL', () => {
        it('returns undefined when no device params are in URL and extracts configured devices otherwise', () => {
            expect(getDevicesFromURL(createState({
                locationURL: new URL('https://meet.example.com/room1')
            }))).toBeUndefined();

            expect(getDevicesFromURL(createState({
                locationURL: new URL(
                    'https://meet.example.com/room1#devices.audioInput=%22mic-1%22&devices.videoInput=%22cam-1%22'
                )
            }))).toEqual({
                audioInput: 'mic-1',
                videoInput: 'cam-1'
            });
        });
    });

    describe('groupDevicesByKind and flattenAvailableDevices', () => {
        it('groups devices by kind and flattens them back', () => {
            const mic = makeDevice('m1', 'audioinput', 'Mic');
            const spk = makeDevice('s1', 'audiooutput', 'Speaker');
            const cam = makeDevice('c1', 'videoinput', 'Cam');

            const grouped = groupDevicesByKind([ mic, spk, cam ]);

            expect(grouped).toEqual({
                audioInput: [ mic ],
                audioOutput: [ spk ],
                videoInput: [ cam ]
            });
            expect(flattenAvailableDevices(grouped)).toEqual([ mic, spk, cam ]);
        });
    });

    describe('filterIgnoredDevices', () => {
        it('filters devices matching ignored label prefixes while keeping unlabeled devices', () => {
            const ignoredPrefix = DEVICE_LABEL_PREFIXES_TO_IGNORE[0];
            const unlabeled = makeDevice('u1', 'audioinput', '');
            const valid = makeDevice('v1', 'audioinput', 'USB Mic');
            const ignored = makeDevice('i1', 'audioinput', `${ignoredPrefix} Virtual`);

            const result = filterIgnoredDevices([ unlabeled, valid, ignored ]);

            expect(result.filteredDevices).toEqual([ unlabeled, valid ]);
            expect(result.ignoredDevices).toEqual([ ignored ]);
        });
    });

    describe('areDevicesDifferent', () => {
        it('detects identical vs different device lists', () => {
            const d1 = makeDevice('m1', 'audioinput', 'Mic 1', 'g1');
            const d2 = makeDevice('m1', 'audioinput', 'Mic 1', 'g1');
            const d3 = makeDevice('m2', 'audioinput', 'Mic 2', 'g1');

            expect(areDevicesDifferent([ d1 ], [ d2 ])).toBe(false);
            expect(areDevicesDifferent([ d1 ], [ d3 ])).toBe(true);
            expect(areDevicesDifferent([ d1 ], [ d1, d3 ])).toBe(true);
        });
    });

    it('getAudioOutputDeviceId delegates to JitsiMeetJS.mediaDevices', () => {
        expect(getAudioOutputDeviceId()).toBe('speaker-1');
    });
});
