// @vitest-environment happy-dom
import React from 'react';
import { Root, createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { createLocalAudioTracksMock } = vi.hoisted(() => ({
    createLocalAudioTracksMock: vi.fn()
}));

vi.mock('../../../../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../../../../modules/UI/videolayout/VideoContainer', () => ({}));
vi.mock('../../../../base/environment/environment', () => ({}));

vi.mock('../../../../base/i18n/languageDetector.web', () => ({
    default: {}
}));

vi.mock('../../../../base/i18n/i18next', () => ({
    default: {
        t: (key: string) => key
    }
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key
    }),
    withTranslation: () => (component: unknown) => component
}));

vi.mock('react-redux', () => ({
    connect: () => (component: unknown) => component,
    useDispatch: () => vi.fn(),
    useSelector: () => false
}));

vi.mock('../../../../base/lib-jitsi-meet/_', () => ({
    default: {
        errors: {
            conference: {},
            connection: {}
        },
        events: {
            track: {}
        }
    }
}));

vi.mock('../../../../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            ON: 'on',
            PENDING: 'pending'
        }
    },
    JitsiTrackErrors: {},
    browser: {
        isWebKitBased: () => false
    },
    default: {
        util: {
            browser: {
                isWebKitBased: () => false
            }
        }
    }
}));

vi.mock('../../../../base/ui/components/web/ContextMenu', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <div>{children}</div>
}));

vi.mock('../../../../base/ui/components/web/ContextMenuItemGroup', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <div>{children}</div>
}));

vi.mock('../../../functions.web', () => ({
    createLocalAudioTracks: createLocalAudioTracksMock
}));

vi.mock('./MicrophoneEntry', () => ({
    default: () => null
}));

vi.mock('./SpeakerEntry', () => ({
    default: () => null
}));

import AudioSettingsContent from './AudioSettingsContent';

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(res => {
        resolve = res;
    });

    return {
        promise,
        resolve
    };
}

function createMockTrackData(deviceId: string) {
    return {
        deviceId,
        hasError: false,
        jitsiTrack: {
            dispose: vi.fn()
        },
        label: `Mic ${deviceId}`
    };
}

describe('AudioSettingsContent', () => {
    let container: HTMLDivElement;
    let root: Root | null;

    const baseProps = {
        currentMicDeviceId: 'mic-1',
        currentOutputDeviceId: 'speaker-1',
        measureAudioLevels: true,
        outputDevices: [] as MediaDeviceInfo[],
        setAudioInputDevice: vi.fn(),
        setAudioOutputDevice: vi.fn()
    };

    beforeEach(() => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean; }).IS_REACT_ACT_ENVIRONMENT = true;
        createLocalAudioTracksMock.mockReset();
        container = document.createElement('div');
        root = createRoot(container);
    });

    afterEach(() => {
        if (root) {
            act(() => {
                root?.unmount();
            });
            root = null;
        }
    });

    it('disposes stale audio tracks when microphoneDevices changes while creation is pending', async () => {
        const firstBatch = createDeferred<Array<ReturnType<typeof createMockTrackData>>>();
        const secondBatch = createDeferred<Array<ReturnType<typeof createMockTrackData>>>();

        createLocalAudioTracksMock
            .mockReturnValueOnce(firstBatch.promise)
            .mockReturnValueOnce(secondBatch.promise);

        const mic1 = [ { deviceId: 'mic-1', label: 'Mic 1' } as MediaDeviceInfo ];
        const mic2 = [ { deviceId: 'mic-2', label: 'Mic 2' } as MediaDeviceInfo ];

        await act(async () => {
            root?.render(
                <AudioSettingsContent
                    { ...baseProps }
                    microphoneDevices = { mic1 } />
            );
        });

        await act(async () => {
            root?.render(
                <AudioSettingsContent
                    { ...baseProps }
                    microphoneDevices = { mic2 } />
            );
        });

        const track1 = createMockTrackData('mic-1');
        const track2 = createMockTrackData('mic-2');

        await act(async () => {
            secondBatch.resolve([ track2 ]);
            await Promise.resolve();
        });

        await act(async () => {
            firstBatch.resolve([ track1 ]);
            await Promise.resolve();
        });

        expect(track1.jitsiTrack.dispose).toHaveBeenCalledTimes(1);
        expect(track2.jitsiTrack.dispose).not.toHaveBeenCalled();
    });

    it('disposes stale audio tracks when microphoneDevices changes while creation is pending and first batch resolves first', async () => {
        const firstBatch = createDeferred<Array<ReturnType<typeof createMockTrackData>>>();
        const secondBatch = createDeferred<Array<ReturnType<typeof createMockTrackData>>>();

        createLocalAudioTracksMock
            .mockReturnValueOnce(firstBatch.promise)
            .mockReturnValueOnce(secondBatch.promise);

        const mic1 = [ { deviceId: 'mic-1', label: 'Mic 1' } as MediaDeviceInfo ];
        const mic2 = [ { deviceId: 'mic-2', label: 'Mic 2' } as MediaDeviceInfo ];

        await act(async () => {
            root?.render(
                <AudioSettingsContent
                    { ...baseProps }
                    microphoneDevices = { mic1 } />
            );
        });

        await act(async () => {
            root?.render(
                <AudioSettingsContent
                    { ...baseProps }
                    microphoneDevices = { mic2 } />
            );
        });

        const track1 = createMockTrackData('mic-1');
        const track2 = createMockTrackData('mic-2');

        await act(async () => {
            firstBatch.resolve([ track1 ]);
            await Promise.resolve();
        });

        await act(async () => {
            secondBatch.resolve([ track2 ]);
            await Promise.resolve();
        });

        expect(track1.jitsiTrack.dispose).toHaveBeenCalledTimes(1);
        expect(track2.jitsiTrack.dispose).not.toHaveBeenCalled();
    });

    it('disposes audio tracks when unmounted while creation is pending', async () => {
        const batch = createDeferred<Array<ReturnType<typeof createMockTrackData>>>();

        createLocalAudioTracksMock.mockReturnValueOnce(batch.promise);

        const mic1 = [ { deviceId: 'mic-1', label: 'Mic 1' } as MediaDeviceInfo ];

        await act(async () => {
            root?.render(
                <AudioSettingsContent
                    { ...baseProps }
                    microphoneDevices = { mic1 } />
            );
        });

        await act(async () => {
            root?.unmount();
            root = null;
        });

        const track1 = createMockTrackData('mic-1');

        await act(async () => {
            batch.resolve([ track1 ]);
            await Promise.resolve();
        });

        expect(track1.jitsiTrack.dispose).toHaveBeenCalledTimes(1);
    });
});
