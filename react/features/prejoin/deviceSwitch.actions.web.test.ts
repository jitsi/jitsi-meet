// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import { SET_AUDIO_MUTED } from '../base/media/actionTypes';
import { CAMERA_FACING_MODE, VIDEO_MUTISM_AUTHORITY, VIDEO_TYPE } from '../base/media/constants';
import { SETTINGS_UPDATED } from '../base/settings/actionTypes';
import { TRACK_ADDED, TRACK_REMOVED } from '../base/tracks/actionTypes';
import { replaceLocalPreviewTrack } from '../base/tracks/actions.any';
import { ITrack } from '../base/tracks/types';

import { PREJOIN_JOINING_IN_PROGRESS, SET_DEVICE_STATUS } from './actionTypes';
import { replaceAudioTrackById, replaceVideoTrackById, setJoiningInProgress } from './actions.web';

const { createLocalTracks } = vi.hoisted(() => ({ createLocalTracks: vi.fn() }));

vi.mock('../analytics/AnalyticsEvents', () => ({ createTrackMutedEvent: vi.fn() }));
vi.mock('../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: IReduxState) => state['features/base/conference'].conference
}));
vi.mock('../base/config/actions', () => ({}));
vi.mock('../base/config/functions', () => ({}));
vi.mock('../base/config/functions.any', () => ({ isAdvancedAudioSettingsEnabled: () => false }));
vi.mock('../base/connection/actions', () => ({}));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiTrackErrors: {},
    JitsiTrackEvents: {},
    default: { createLocalTracks }
}));
vi.mock('../base/media/actions', () => ({
    setAudioMuted: (muted: boolean) => ({ muted, type: SET_AUDIO_MUTED })
}));
vi.mock('../base/participants/functions', () => ({ getLocalParticipant: () => undefined }));
vi.mock('../base/settings/functions.web', () => ({
    getUserSelectedCameraDeviceId: () => undefined,
    getUserSelectedMicDeviceId: () => undefined
}));
vi.mock('../base/tracks/actions', () => ({
    replaceLocalPreviewTrack: (...args: Parameters<typeof replaceLocalPreviewTrack>) => replaceLocalPreviewTrack(...args)
}));
vi.mock('../base/tracks/logger', () => ({ default: { debug: vi.fn(), log: vi.fn(), warn: vi.fn() } }));
vi.mock('../base/util/openURLInBrowser', () => ({}));
vi.mock('../invite/functions', () => ({}));
vi.mock('../notifications/actions', () => ({}));
vi.mock('../stream-effects/noise-suppression/NoiseSuppressionEffect', () => ({
    NoiseSuppressionEffect: class {
        kind = 'noise-suppression';
    }
}));
vi.mock('../stream-effects/virtual-background', () => ({}));
vi.mock('../virtual-background/actions', () => ({}));
vi.mock('./functions.any', () => ({
    isPrejoinPageVisible: (state: IReduxState) => state['features/prejoin'].showPrejoin
}));
vi.mock('./logger', () => ({ default: { info: vi.fn(), log: vi.fn(), warn: vi.fn() } }));

const createInputTrack = (deviceId: string, muteGate = Promise.resolve(), mediaType: 'audio' | 'video' = 'audio') => {
    const videoType = mediaType === 'video' ? VIDEO_TYPE.CAMERA : undefined;
    let muted = false;

    return {
        addCancellableListener: () => vi.fn(),
        dispose: vi.fn(() => Promise.resolve()),
        getCameraFacingMode: () => CAMERA_FACING_MODE.USER,
        getDeviceId: () => deviceId,
        getOriginalStream: vi.fn(),
        getType: () => mediaType,
        getVideoType: () => videoType,
        isLocal: () => true,
        isMuted: () => muted,
        isReceivingData: () => true,
        isVideoTrack: () => mediaType === 'video',
        mute: vi.fn(async () => {
            await muteGate;
            muted = true;
        }),
        unmute: vi.fn(async () => {
            muted = false;
        }),
        videoType
    };
};

describe('switching input devices on prejoin', () => {
    let audioMuted: boolean;
    let conference: { replaceTrack: ReturnType<typeof vi.fn>; } | undefined;
    let joiningInProgress: boolean;
    let noiseSuppressionEnabled: boolean;
    let tracks: ITrack[];
    let videoMuted: number;

    const getState = () => ({
        'features/base/conference': { conference },
        'features/base/config': {},
        'features/base/media': {
            audio: { muted: audioMuted },
            video: { muted: videoMuted }
        },
        'features/base/tracks': tracks,
        'features/noise-suppression': { enabled: noiseSuppressionEnabled },
        'features/prejoin': {
            joiningInProgress,
            showPrejoin: true
        },
        'features/virtual-background': { backgroundEffectEnabled: false }
    }) as unknown as IReduxState;
    const dispatch = vi.fn((action: any) => {
        if (typeof action === 'function') {
            return action(dispatch, getState);
        }

        switch (action.type) {
        case PREJOIN_JOINING_IN_PROGRESS:
            joiningInProgress = action.value;
            break;
        case SET_AUDIO_MUTED:
            audioMuted = action.muted;
            break;
        case TRACK_ADDED:
            tracks = [ ...tracks, action.track ];
            break;
        case TRACK_REMOVED:
            tracks = tracks.filter(track => track.jitsiTrack !== action.track.jitsiTrack);
            break;
        }

        return action;
    }) as IStore['dispatch'];

    beforeEach(() => {
        vi.clearAllMocks();
        createLocalTracks.mockReset();
        audioMuted = false;
        conference = undefined;
        joiningInProgress = false;
        noiseSuppressionEnabled = false;
        tracks = [];
        videoMuted = 0;
    });

    it.each([
        { device: 'microphone', mediaType: 'audio', replaceInput: replaceAudioTrackById },
        { device: 'camera', mediaType: 'video', replaceInput: replaceVideoTrackById }
    ] as const)('awaits mute before switching the $device', async ({ device, mediaType, replaceInput }) => {
        const muteGate = Promise.withResolvers<void>();
        const previous = createInputTrack(`old-${device}`, Promise.resolve(), mediaType);
        const replacement = createInputTrack(`new-${device}`, muteGate.promise, mediaType);

        await previous.mute();
        if (mediaType === 'audio') {
            audioMuted = true;
        } else {
            videoMuted = VIDEO_MUTISM_AUTHORITY.USER;
        }
        tracks = [ { jitsiTrack: previous, local: true, mediaType, muted: true } as ITrack ];
        createLocalTracks.mockResolvedValueOnce([ replacement ]);

        const change = dispatch(replaceInput(`new-${device}`));

        await vi.waitFor(() => expect(replacement.mute).toHaveBeenCalledOnce());
        expect(previous.dispose).not.toHaveBeenCalled();
        expect(tracks).toMatchObject([ { jitsiTrack: previous, muted: true } ]);

        muteGate.resolve();
        await change;

        expect(mediaType === 'audio' ? audioMuted : Boolean(videoMuted)).toBe(true);
        expect(tracks).toMatchObject([ { jitsiTrack: replacement, muted: true } ]);
    });

    it('requests enabled noise suppression for the replacement microphone', async () => {
        noiseSuppressionEnabled = true;
        createLocalTracks.mockResolvedValueOnce([ createInputTrack('new-mic') ]);

        await dispatch(replaceAudioTrackById('new-mic'));

        expect(createLocalTracks).toHaveBeenCalledWith(expect.objectContaining({
            devices: [ 'audio' ],
            effects: [ expect.objectContaining({ kind: 'noise-suppression' }) ],
            micDeviceId: 'new-mic'
        }));
    });

    it('keeps the last selected microphone after two quick changes', async () => {
        const first = createInputTrack('first-mic');
        const last = createInputTrack('last-mic');
        const firstCapture = Promise.withResolvers<Array<typeof first>>();

        createLocalTracks.mockReturnValueOnce(firstCapture.promise).mockResolvedValueOnce([ last ]);

        const firstChange = dispatch(replaceAudioTrackById('first-mic'));
        const lastChange = dispatch(replaceAudioTrackById('last-mic'));

        await vi.waitFor(() => expect(createLocalTracks).toHaveBeenCalledOnce());
        firstCapture.resolve([ first ]);
        await Promise.all([ firstChange, lastChange ]);

        expect(first.dispose).toHaveBeenCalledOnce();
        expect(tracks).toMatchObject([ { jitsiTrack: last, muted: false } ]);
        expect(dispatch).toHaveBeenLastCalledWith({ settings: { micDeviceId: 'last-mic' }, type: SETTINGS_UPDATED });
    });

    it('discards a replacement if joining starts before the switch is ready', async () => {
        const muteGate = Promise.withResolvers<void>();
        const previous = createInputTrack('old-mic');
        const replacement = createInputTrack('new-mic', muteGate.promise);

        await previous.mute();
        audioMuted = true;
        tracks = [ { jitsiTrack: previous, local: true, mediaType: 'audio', muted: true } as ITrack ];
        createLocalTracks.mockResolvedValueOnce([ replacement ]);

        const change = dispatch(replaceAudioTrackById('new-mic'));

        await vi.waitFor(() => expect(replacement.mute).toHaveBeenCalledOnce());
        dispatch(setJoiningInProgress(true));
        conference = { replaceTrack: vi.fn().mockResolvedValue(undefined) };
        muteGate.resolve();
        await change;

        expect(conference.replaceTrack).not.toHaveBeenCalled();
        expect(previous.dispose).not.toHaveBeenCalled();
        expect(replacement.dispose).toHaveBeenCalledOnce();
        expect(tracks).toMatchObject([ { jitsiTrack: previous } ]);
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SETTINGS_UPDATED }));
    });

    it('keeps the current microphone if the replacement fails to apply a new mute choice', async () => {
        const muteGate = Promise.withResolvers<void>();
        const previous = createInputTrack('old-mic');
        const replacement = createInputTrack('new-mic', muteGate.promise);

        await previous.mute();
        audioMuted = true;
        tracks = [ { jitsiTrack: previous, local: true, mediaType: 'audio', muted: true } as ITrack ];
        createLocalTracks.mockResolvedValueOnce([ replacement ]);
        replacement.unmute.mockRejectedValueOnce(new Error('Unable to unmute'));

        const change = dispatch(replaceAudioTrackById('new-mic'));

        await vi.waitFor(() => expect(replacement.mute).toHaveBeenCalledOnce());
        audioMuted = false;
        await previous.unmute();
        muteGate.resolve();
        await change;

        expect(replacement.unmute).toHaveBeenCalledOnce();
        expect(previous.dispose).not.toHaveBeenCalled();
        expect(replacement.dispose).toHaveBeenCalledOnce();
        expect(tracks).toMatchObject([ { jitsiTrack: previous } ]);
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SETTINGS_UPDATED }));
        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
            type: SET_DEVICE_STATUS,
            value: expect.objectContaining({ deviceStatusText: 'prejoin.audioTrackError' })
        }));
    });

    it('makes the replacement current while the previous microphone is being disposed', async () => {
        const disposal = Promise.withResolvers<void>();
        const previous = createInputTrack('old-mic');
        const replacement = createInputTrack('new-mic');

        previous.dispose.mockReturnValueOnce(disposal.promise);
        tracks = [ { jitsiTrack: previous, local: true, mediaType: 'audio', muted: false } as ITrack ];
        createLocalTracks.mockResolvedValueOnce([ replacement ]);

        const change = dispatch(replaceAudioTrackById('new-mic'));

        await vi.waitFor(() => expect(previous.dispose).toHaveBeenCalledOnce());
        const tracksDuringDisposal = tracks;

        disposal.resolve();
        await change;

        expect(tracksDuringDisposal).toMatchObject([ { jitsiTrack: replacement } ]);
        expect(tracks).toMatchObject([ { jitsiTrack: replacement } ]);
    });
});
