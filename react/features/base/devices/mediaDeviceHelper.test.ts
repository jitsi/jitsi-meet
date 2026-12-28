import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    dispatch: vi.fn(),
    getState: vi.fn()
}));

vi.mock('./actions.web', () => ({
    notifyCameraError: vi.fn(),
    notifyMicError: vi.fn()
}));
vi.mock('./functions.web', () => ({
    flattenAvailableDevices: (devices: Record<string, MediaDeviceInfo[]> = {}) => [
        ...(devices.audioInput ?? []),
        ...(devices.audioOutput ?? []),
        ...(devices.videoInput ?? [])
    ],
    getAudioOutputDeviceId: () => 'default'
}));
vi.mock('../settings/actions', () => ({
    updateSettings: (settings: object) => ({
        settings,
        type: 'UPDATE_SETTINGS'
    })
}));
vi.mock('../settings/functions', () => ({
    getUserSelectedCameraDeviceId: (state: { selectedCameraId: string; }) => state.selectedCameraId,
    getUserSelectedMicDeviceId: (state: { selectedMicId: string; }) => state.selectedMicId,
    getUserSelectedOutputDeviceId: () => undefined
}));

vi.stubGlobal('APP', {
    store: {
        dispatch: mocks.dispatch,
        getState: mocks.getState
    }
});
vi.stubGlobal('JitsiMeetJS', {
    mediaDevices: {
        isDeviceChangeAvailable: () => false
    }
});

// @ts-expect-error - mediaDeviceHelper is an untyped JS module.
import mediaDeviceHelper from '../../../../modules/devices/mediaDeviceHelper';

/**
 * Helper to create a minimal {@link MediaDeviceInfo} stub.
 *
 * @param {string} deviceId - The device identifier.
 * @param {MediaDeviceKind} kind - The device kind.
 * @param {string} label - The device label.
 * @returns {MediaDeviceInfo}
 */
function makeDevice(deviceId: string, kind: MediaDeviceKind, label: string): MediaDeviceInfo {
    return {
        deviceId,
        groupId: 'group-1',
        kind,
        label,
        toJSON: () => ({})
    };
}

describe('mediaDeviceHelper', () => {
    beforeEach(() => {
        mocks.dispatch.mockClear();
        mocks.getState.mockReturnValue({
            selectedCameraId: 'cam-pref',
            selectedMicId: 'mic-pref'
        });
    });

    afterAll(() => {
        vi.unstubAllGlobals();
    });

    describe('newDeviceListAddedLabelsOnly', () => {
        it('returns true when only empty labels were populated', () => {
            const oldDevices = {
                audioInput: [ makeDevice('mic-1', 'audioinput', '') ],
                audioOutput: [],
                videoInput: [ makeDevice('cam-1', 'videoinput', '') ]
            };
            const newDevices = [
                makeDevice('mic-1', 'audioinput', 'Built-in Mic'),
                makeDevice('cam-1', 'videoinput', 'Built-in Camera')
            ];

            expect(mediaDeviceHelper.newDeviceListAddedLabelsOnly(oldDevices, newDevices)).toBe(true);
        });

        it('returns false when both device lists are empty', () => {
            expect(mediaDeviceHelper.newDeviceListAddedLabelsOnly({}, [])).toBe(false);
        });

        it('returns false when old devices already had labels', () => {
            const oldDevices = {
                audioInput: [ makeDevice('mic-1', 'audioinput', 'Built-in Mic') ],
                audioOutput: [],
                videoInput: []
            };
            const newDevices = [
                makeDevice('mic-1', 'audioinput', 'Built-in Mic')
            ];

            expect(mediaDeviceHelper.newDeviceListAddedLabelsOnly(oldDevices, newDevices)).toBe(false);
        });

        it('returns false when a device was replaced with a different deviceId', () => {
            const oldDevices = {
                audioInput: [ makeDevice('mic-1', 'audioinput', '') ],
                audioOutput: [],
                videoInput: []
            };
            const newDevices = [
                makeDevice('mic-2', 'audioinput', 'USB Mic')
            ];

            expect(mediaDeviceHelper.newDeviceListAddedLabelsOnly(oldDevices, newDevices)).toBe(false);
        });

        it('returns false when same deviceId exists across different kinds and one is missing', () => {
            const oldDevices = {
                audioInput: [ makeDevice('default', 'audioinput', '') ],
                audioOutput: [ makeDevice('default', 'audiooutput', '') ],
                videoInput: []
            };
            const newDevices = [
                makeDevice('default', 'audioinput', 'Default Mic'),
                makeDevice('speaker-1', 'audiooutput', 'Built-in Speaker')
            ];

            expect(mediaDeviceHelper.newDeviceListAddedLabelsOnly(oldDevices, newDevices)).toBe(false);
        });

        it('returns false when new device still has an empty label', () => {
            const oldDevices = {
                audioInput: [ makeDevice('mic-1', 'audioinput', '') ],
                audioOutput: [],
                videoInput: []
            };
            const newDevices = [
                makeDevice('mic-1', 'audioinput', '')
            ];

            expect(mediaDeviceHelper.newDeviceListAddedLabelsOnly(oldDevices, newDevices)).toBe(false);
        });

        it('returns false when device counts differ', () => {
            const oldDevices = {
                audioInput: [ makeDevice('mic-1', 'audioinput', '') ],
                audioOutput: [],
                videoInput: []
            };
            const newDevices = [
                makeDevice('mic-1', 'audioinput', 'Built-in Mic'),
                makeDevice('mic-2', 'audioinput', 'TWS Mic')
            ];

            expect(mediaDeviceHelper.newDeviceListAddedLabelsOnly(oldDevices, newDevices)).toBe(false);
        });
    });

    describe('getNewMediaDevicesAfterDeviceListChanged', () => {
        it('does not throw when active mic or camera was unplugged even if newLabels is true', () => {
            const newDevices = [
                makeDevice('mic-pref', 'audioinput', 'Preferred Mic'),
                makeDevice('cam-pref', 'videoinput', 'Preferred Cam')
            ];
            const localAudio = {
                disposed: false,
                getDeviceId: () => 'mic-unplugged',
                isEnded: () => false
            };
            const localVideo = {
                disposed: false,
                getDeviceId: () => 'cam-unplugged',
                isEnded: () => false
            };

            const result = mediaDeviceHelper.getNewMediaDevicesAfterDeviceListChanged(
                newDevices,
                localVideo,
                localAudio,
                true
            );

            expect(result.audioinput).toBe('mic-pref');
            expect(result.videoinput).toBe('cam-pref');
            expect(mocks.dispatch).not.toHaveBeenCalled();
        });

        it('updates preferred settings when newLabels is true and active devices are present', () => {
            const newDevices = [
                makeDevice('mic-pref', 'audioinput', 'Preferred Mic'),
                makeDevice('mic-active', 'audioinput', 'Active Mic'),
                makeDevice('cam-pref', 'videoinput', 'Preferred Cam'),
                makeDevice('cam-active', 'videoinput', 'Active Cam')
            ];
            const localAudio = {
                disposed: false,
                getDeviceId: () => 'mic-active',
                isEnded: () => false
            };
            const localVideo = {
                disposed: false,
                getDeviceId: () => 'cam-active',
                isEnded: () => false
            };

            const result = mediaDeviceHelper.getNewMediaDevicesAfterDeviceListChanged(
                newDevices,
                localVideo,
                localAudio,
                true
            );

            expect(result.audioinput).toBeUndefined();
            expect(result.videoinput).toBeUndefined();
            expect(mocks.dispatch).toHaveBeenCalledTimes(2);
            expect(mocks.dispatch).toHaveBeenCalledWith({
                settings: {
                    userSelectedMicDeviceId: 'mic-active',
                    userSelectedMicDeviceLabel: 'Active Mic'
                },
                type: 'UPDATE_SETTINGS'
            });
            expect(mocks.dispatch).toHaveBeenCalledWith({
                settings: {
                    userSelectedCameraDeviceId: 'cam-active',
                    userSelectedCameraDeviceLabel: 'Active Cam'
                },
                type: 'UPDATE_SETTINGS'
            });
        });

        it('returns preferred devices when newLabels is false and active devices differ', () => {
            const newDevices = [
                makeDevice('mic-pref', 'audioinput', 'Preferred Mic'),
                makeDevice('mic-active', 'audioinput', 'Active Mic'),
                makeDevice('cam-pref', 'videoinput', 'Preferred Cam'),
                makeDevice('cam-active', 'videoinput', 'Active Cam')
            ];
            const localAudio = {
                disposed: false,
                getDeviceId: () => 'mic-active',
                isEnded: () => false
            };
            const localVideo = {
                disposed: false,
                getDeviceId: () => 'cam-active',
                isEnded: () => false
            };

            const result = mediaDeviceHelper.getNewMediaDevicesAfterDeviceListChanged(
                newDevices,
                localVideo,
                localAudio,
                false
            );

            expect(result.audioinput).toBe('mic-pref');
            expect(result.videoinput).toBe('cam-pref');
            expect(mocks.dispatch).not.toHaveBeenCalled();
        });
    });
});
