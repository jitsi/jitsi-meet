// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import { CONFERENCE_JOINED, CONFERENCE_JOIN_IN_PROGRESS } from '../base/conference/actionTypes';
import '../base/conference/middleware.web';
import { CONNECTION_ESTABLISHED } from '../base/connection/actionTypes';
import { SET_AUDIO_INPUT_DEVICE, SET_VIDEO_INPUT_DEVICE } from '../base/devices/actionTypes';
import '../base/devices/middleware.web';
import { SET_AUDIO_MUTED, SET_VIDEO_MUTED } from '../base/media/actionTypes';
import { CAMERA_FACING_MODE, VIDEO_MUTISM_AUTHORITY, VIDEO_TYPE } from '../base/media/constants';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { SETTINGS_UPDATED } from '../base/settings/actionTypes';
import { TRACK_ADDED, TRACK_REMOVED } from '../base/tracks/actionTypes';
import { replaceLocalPreviewTrack, replaceLocalTrack, trackRemoved } from '../base/tracks/actions.any';
import { ITrack } from '../base/tracks/types';

import { PREJOIN_JOINING_IN_PROGRESS, SET_DEVICE_STATUS, SET_PREJOIN_PAGE_VISIBILITY } from './actionTypes';
import {
    joinConference,
    joinConferenceWithoutAudio,
    replaceAudioTrackById,
    replaceVideoTrackById,
    setJoiningInProgress,
    shouldUsePreviewDeviceSwitch
} from './actions.web';

const { connect, createLocalTracks, stopLocalCameraOnMobile } = vi.hoisted(() => ({
    connect: vi.fn(),
    createLocalTracks: vi.fn(),
    stopLocalCameraOnMobile: vi.fn()
}));

vi.mock('../analytics/AnalyticsEvents', () => ({ createTrackMutedEvent: vi.fn() }));
vi.mock('../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: IReduxState) => {
        const { conference, joining, membersOnly } = state['features/base/conference'];

        return conference ?? joining ?? membersOnly;
    }
}));
vi.mock('../base/conference/logger', () => ({ default: { debug: vi.fn(), error: vi.fn() } }));
vi.mock('../base/conference/middleware.any', () => ({}));
vi.mock('../base/config/actions', () => ({ updateConfig: (config: object) => ({ config, type: 'UPDATE_CONFIG' }) }));
vi.mock('../base/config/functions', () => ({}));
vi.mock('../base/config/functions.any', () => ({ isAdvancedAudioSettingsEnabled: () => false }));
vi.mock('../base/connection/actions', () => ({ connect }));
vi.mock('../base/devices/actions', () => ({}));
vi.mock('../base/devices/functions', () => ({}));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiTrackErrors: {},
    JitsiTrackEvents: {},
    default: { createLocalTracks }
}));
vi.mock('../base/media/actions', () => ({
    setAudioMuted: (muted: boolean) => ({ muted, type: SET_AUDIO_MUTED }),
    setVideoMuted: (muted: boolean) => ({ muted, type: SET_VIDEO_MUTED })
}));
vi.mock('../base/participants/functions', () => ({ getLocalParticipant: () => undefined }));
vi.mock('../base/redux/MiddlewareRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('../base/settings/functions.web', () => ({
    getUserSelectedCameraDeviceId: () => undefined,
    getUserSelectedMicDeviceId: () => undefined
}));
vi.mock('../base/tracks/actions', () => ({
    replaceLocalPreviewTrack: (...args: Parameters<typeof replaceLocalPreviewTrack>) => replaceLocalPreviewTrack(...args),
    replaceLocalTrack: (...args: Parameters<typeof replaceLocalTrack>) => replaceLocalTrack(...args),
    trackRemoved: (track: any) => trackRemoved(track)
}));
vi.mock('../base/tracks/logger', () => ({ default: { debug: vi.fn(), log: vi.fn(), warn: vi.fn() } }));
vi.mock('../base/util/openURLInBrowser', () => ({}));
vi.mock('../device-permissions/actions.web', () => ({ stopLocalCameraOnMobile }));
vi.mock('../device-permissions/functions', () => ({}));
vi.mock('../device-selection/functions', () => ({}));
vi.mock('../invite/functions', () => ({}));
vi.mock('../lobby/functions', () => ({ getIsLobbyVisible: (state: IReduxState) => state['features/lobby'].lobbyVisible }));
vi.mock('../notifications/actions', () => ({
    showWarningNotification: (props: object) => ({ props, type: 'WARNING_NOTIFICATION' })
}));
vi.mock('../stream-effects/noise-suppression/NoiseSuppressionEffect', () => ({
    NoiseSuppressionEffect: class {
        kind = 'noise-suppression';
    }
}));
vi.mock('../stream-effects/virtual-background', () => ({}));
vi.mock('../virtual-background/actions', () => ({}));
vi.mock('../visitors/functions', () => ({ iAmVisitor: () => false }));
vi.mock('./functions.any', () => ({
    isPrejoinPageVisible: (state: IReduxState) => state['features/prejoin'].showPrejoin
}));
vi.mock('./functions.web', () => import('./functions.any'));
vi.mock('./logger', () => ({ default: { info: vi.fn(), log: vi.fn(), warn: vi.fn() } }));

const [ [ conferenceMiddleware ], [ devicesMiddleware ] ] = vi.mocked(MiddlewareRegistry.register).mock.calls;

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
        stopStream: vi.fn(),
        unmute: vi.fn(async () => {
            muted = false;
        }),
        videoType
    };
};

describe('switching input devices on prejoin', () => {
    let audioMuted: boolean;
    let conferenceState: Partial<Record<'conference' | 'joining' | 'membersOnly', {
        getLocalTracks: ReturnType<typeof vi.fn>;
        replaceTrack: ReturnType<typeof vi.fn>;
    }>>;
    let joiningInProgress: boolean;
    let lobbyVisible: boolean;
    let noiseSuppressionEnabled: boolean;
    let showPrejoin: boolean;
    let startSilent: boolean;
    let tracks: ITrack[];
    let videoMuted: number;

    const getState = () => ({
        'features/base/conference': conferenceState,
        'features/base/config': { startSilent },
        'features/base/media': {
            audio: { muted: audioMuted },
            video: { muted: videoMuted }
        },
        'features/base/tracks': tracks,
        'features/lobby': { lobbyVisible },
        'features/noise-suppression': { enabled: noiseSuppressionEnabled },
        'features/prejoin': {
            joiningInProgress,
            showPrejoin
        },
        'features/virtual-background': { backgroundEffectEnabled: false }
    }) as unknown as IReduxState;
    const dispatch = vi.fn((action: any) => {
        if (typeof action === 'function') {
            return action(dispatch, getState);
        }

        switch (action.type) {
        case CONFERENCE_JOIN_IN_PROGRESS:
        case CONNECTION_ESTABLISHED:
            return conferenceMiddleware({ dispatch, getState })(nextAction => nextAction)(action);
        case SET_AUDIO_INPUT_DEVICE:
        case SET_VIDEO_INPUT_DEVICE:
            return devicesMiddleware({ dispatch, getState })(nextAction => nextAction)(action);
        case PREJOIN_JOINING_IN_PROGRESS:
            joiningInProgress = action.value;
            break;
        case 'UPDATE_CONFIG':
            startSilent = Boolean(action.config.startSilent);
            break;
        case SET_PREJOIN_PAGE_VISIBILITY:
            showPrejoin = action.value;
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

    const setUpMobileCamera = () => {
        const camera = createInputTrack('old-camera', Promise.resolve(), 'video');
        const track = { jitsiTrack: camera, local: true, mediaType: 'video', muted: false } as ITrack;

        tracks = [ track ];
        stopLocalCameraOnMobile.mockImplementationOnce(() => {
            camera.stopStream();

            return track;
        });

        return camera;
    };

    beforeEach(() => {
        vi.clearAllMocks();
        createLocalTracks.mockReset();
        stopLocalCameraOnMobile.mockReset();
        audioMuted = false;
        conferenceState = {};
        joiningInProgress = false;
        lobbyVisible = false;
        noiseSuppressionEnabled = false;
        showPrejoin = true;
        startSilent = false;
        tracks = [];
        videoMuted = 0;
    });

    afterEach(() => vi.unstubAllGlobals());

    it.each([
        { label: 'microphone', mediaType: 'audio', replaceInput: replaceAudioTrackById, videoMuteAuthority: 0 },
        {
            label: 'camera muted by the user',
            mediaType: 'video',
            replaceInput: replaceVideoTrackById,
            videoMuteAuthority: VIDEO_MUTISM_AUTHORITY.USER
        },
        {
            label: 'camera muted by audio-only mode',
            mediaType: 'video',
            replaceInput: replaceVideoTrackById,
            videoMuteAuthority: VIDEO_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE
        }
    ] as const)('awaits mute before switching the $label', async ({ mediaType, replaceInput, videoMuteAuthority }) => {
        const muteGate = Promise.withResolvers<void>();
        const previous = createInputTrack('old-input', Promise.resolve(), mediaType);
        const replacement = createInputTrack('new-input', muteGate.promise, mediaType);

        await previous.mute();
        const isAudio = mediaType === 'audio';

        audioMuted = isAudio;
        videoMuted = videoMuteAuthority;
        tracks = [ { jitsiTrack: previous, local: true, mediaType, muted: true } as ITrack ];
        createLocalTracks.mockResolvedValueOnce([ replacement ]);

        const change = dispatch(replaceInput('new-input'));

        try {
            await vi.waitFor(() => expect(replacement.mute).toHaveBeenCalledOnce());
            expect(previous.dispose).not.toHaveBeenCalled();
            expect(tracks).toMatchObject([ { jitsiTrack: previous, muted: true } ]);
        } finally {
            muteGate.resolve();
            await change;
        }

        expect(audioMuted).toBe(isAudio);
        expect(videoMuted).toBe(videoMuteAuthority);
        expect(replacement.isMuted()).toBe(true);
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

    it('opens only the last selected microphone after two quick changes', async () => {
        const last = createInputTrack('last-mic');

        createLocalTracks.mockResolvedValue([ last ]);

        const firstChange = dispatch(replaceAudioTrackById('first-mic'));
        const lastChange = dispatch(replaceAudioTrackById('last-mic'));

        await Promise.all([ firstChange, lastChange ]);

        expect(createLocalTracks).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            devices: [ 'audio' ],
            micDeviceId: 'last-mic'
        }));
        expect(tracks).toMatchObject([ { jitsiTrack: last, muted: false } ]);
        expect(dispatch).toHaveBeenLastCalledWith({ settings: { micDeviceId: 'last-mic' }, type: SETTINGS_UPDATED });
    });

    it('skips superseded selections while an earlier capture is in progress', async () => {
        const first = createInputTrack('first-mic');
        const last = createInputTrack('last-mic');
        const firstCapture = Promise.withResolvers<Array<typeof first>>();

        createLocalTracks.mockReturnValueOnce(firstCapture.promise).mockResolvedValueOnce([ last ]);

        const firstChange = dispatch(replaceAudioTrackById('first-mic'));

        await vi.waitFor(() => expect(createLocalTracks).toHaveBeenCalledOnce());
        const skippedChange = dispatch(replaceAudioTrackById('skipped-mic'));
        const lastChange = dispatch(replaceAudioTrackById('last-mic'));

        firstCapture.resolve([ first ]);
        await Promise.all([ firstChange, skippedChange, lastChange ]);

        expect(createLocalTracks).toHaveBeenCalledTimes(2);
        expect(createLocalTracks).toHaveBeenLastCalledWith(expect.objectContaining({ micDeviceId: 'last-mic' }));
        expect(first.dispose).toHaveBeenCalledOnce();
        expect(tracks).toMatchObject([ { jitsiTrack: last, muted: false } ]);
        expect(dispatch).toHaveBeenLastCalledWith({ settings: { micDeviceId: 'last-mic' }, type: SETTINGS_UPDATED });
    });

    it('replaces the track in the joining conference before the MUC join starts', async () => {
        const muteGate = Promise.withResolvers<void>();
        const previous = createInputTrack('old-mic');
        const replacement = createInputTrack('new-mic', muteGate.promise);

        await previous.mute();
        audioMuted = true;
        tracks = [ { jitsiTrack: previous, local: true, mediaType: 'audio', muted: true } as ITrack ];
        createLocalTracks.mockResolvedValueOnce([ replacement ]);

        const change = dispatch(replaceAudioTrackById('new-mic'));

        await vi.waitFor(() => expect(replacement.mute).toHaveBeenCalledOnce());
        const joining = {
            getLocalTracks: vi.fn(() => [ previous ]),
            replaceTrack: vi.fn().mockResolvedValue(undefined)
        };

        dispatch(setJoiningInProgress(true));
        conferenceState = { joining };
        muteGate.resolve();
        await change;

        expect(joining.replaceTrack).toHaveBeenCalledWith(previous, replacement);
        expect(previous.dispose).toHaveBeenCalledOnce();
        expect(replacement.dispose).not.toHaveBeenCalled();
        expect(tracks).toMatchObject([ { jitsiTrack: replacement, muted: true } ]);
        expect(dispatch).toHaveBeenLastCalledWith({ settings: { micDeviceId: 'new-mic' }, type: SETTINGS_UPDATED });
    });

    it('discards a replacement if the MUC join starts while the switch is preparing', async () => {
        const capture = Promise.withResolvers<Array<ReturnType<typeof createInputTrack>>>();
        const previous = createInputTrack('old-mic');
        const replacement = createInputTrack('new-mic');
        const joining = {
            getLocalTracks: vi.fn(() => [ previous ]),
            replaceTrack: vi.fn().mockResolvedValue(undefined)
        };

        tracks = [ { jitsiTrack: previous, local: true, mediaType: 'audio', muted: false } as ITrack ];
        createLocalTracks.mockReturnValueOnce(capture.promise);

        const change = dispatch(replaceAudioTrackById('new-mic'));

        await vi.waitFor(() => expect(createLocalTracks).toHaveBeenCalledOnce());
        dispatch(setJoiningInProgress(true));
        conferenceState = { joining };
        dispatch({ type: CONFERENCE_JOIN_IN_PROGRESS });
        capture.resolve([ replacement ]);
        await change;

        expect(joining.replaceTrack).not.toHaveBeenCalled();
        expect(previous.dispose).not.toHaveBeenCalled();
        expect(replacement.dispose).toHaveBeenCalledOnce();
        expect(tracks).toMatchObject([ { jitsiTrack: previous } ]);
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SETTINGS_UPDATED }));
    });

    it.each([
        { device: 'microphone', mediaType: 'audio', setting: 'micDeviceId', type: SET_AUDIO_INPUT_DEVICE },
        { device: 'camera', mediaType: 'video', setting: 'cameraDeviceId', type: SET_VIDEO_INPUT_DEVICE }
    ] as const)('switches the muted $device while knocking with prejoin still visible', async ({
        device, mediaType, setting, type
    }) => {
        const previous = createInputTrack(`old-${device}`, Promise.resolve(), mediaType);
        const deviceId = `new-${device}`;
        const replacement = createInputTrack(deviceId, Promise.resolve(), mediaType);
        const membersOnly = {
            getLocalTracks: vi.fn(() => [ previous ]),
            replaceTrack: vi.fn(async () => {
                expect(replacement.isMuted()).toBe(true);
            })
        };

        await previous.mute();
        audioMuted = mediaType === 'audio';
        videoMuted = mediaType === 'video' ? VIDEO_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE : 0;
        lobbyVisible = true;
        conferenceState = { membersOnly };
        tracks = [ { jitsiTrack: previous, local: true, mediaType, muted: true } as ITrack ];
        createLocalTracks.mockResolvedValueOnce([ replacement ]);

        dispatch({ deviceId, type });

        await vi.waitFor(() => expect(dispatch).toHaveBeenCalledWith({
            settings: { [setting]: deviceId },
            type: SETTINGS_UPDATED
        }));
        expect(membersOnly.replaceTrack).toHaveBeenCalledExactlyOnceWith(previous, replacement);
        expect(previous.dispose).toHaveBeenCalledOnce();
        expect(tracks).toMatchObject([ { jitsiTrack: replacement, muted: true } ]);
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SET_AUDIO_MUTED }));
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SET_VIDEO_MUTED }));
    });

    it('switches the lobby camera and only releases it for the selection that opens a device', async () => {
        const previous = setUpMobileCamera();
        const replacement = createInputTrack('new-camera', Promise.resolve(), 'video');
        const membersOnly = {
            getLocalTracks: vi.fn(() => [ previous ]),
            replaceTrack: vi.fn().mockResolvedValue(undefined)
        };

        showPrejoin = false;
        lobbyVisible = true;
        conferenceState = { membersOnly };
        createLocalTracks.mockResolvedValueOnce([ replacement ]);
        expect(shouldUsePreviewDeviceSwitch(getState())).toBe(true);

        const skipped = dispatch(replaceVideoTrackById('skipped-camera'));
        const change = dispatch(replaceVideoTrackById('new-camera'));

        await Promise.all([ skipped, change ]);

        expect(stopLocalCameraOnMobile).toHaveBeenCalledOnce();
        expect(stopLocalCameraOnMobile.mock.invocationCallOrder[0]).toBeLessThan(createLocalTracks.mock.invocationCallOrder[0]);
        expect(previous.stopStream).toHaveBeenCalledOnce();
        expect(createLocalTracks).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            cameraDeviceId: 'new-camera'
        }));
        expect(membersOnly.replaceTrack).toHaveBeenCalledWith(previous, replacement);
        expect(tracks).toMatchObject([ { jitsiTrack: replacement, muted: false } ]);
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SET_DEVICE_STATUS }));
    });

    it('keeps the mobile camera running if joining already blocks the switch', async () => {
        const previous = setUpMobileCamera();

        dispatch(setJoiningInProgress(true));
        await dispatch(replaceVideoTrackById('new-camera'));

        expect(previous.stopStream).not.toHaveBeenCalled();
        expect(createLocalTracks).not.toHaveBeenCalled();
        expect(tracks).toMatchObject([ { jitsiTrack: previous } ]);
    });

    it('reopens the previous mobile camera if opening the selected camera fails', async () => {
        const previous = setUpMobileCamera();
        const restored = createInputTrack('old-camera', Promise.resolve(), 'video');

        createLocalTracks.mockRejectedValueOnce(new Error('Unable to open camera')).mockResolvedValueOnce([ restored ]);
        await dispatch(replaceVideoTrackById('new-camera'));

        expect(previous.stopStream).toHaveBeenCalledOnce();
        expect(createLocalTracks).toHaveBeenNthCalledWith(2, expect.objectContaining({ cameraDeviceId: 'old-camera' }));
        expect(tracks).toMatchObject([ { jitsiTrack: restored, muted: false } ]);
        expect(previous.dispose).toHaveBeenCalledOnce();
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SETTINGS_UPDATED }));
        expect(dispatch).toHaveBeenCalledWith({
            type: SET_DEVICE_STATUS,
            value: { deviceStatusText: 'prejoin.videoTrackError', deviceStatusType: 'warning' }
        });
    });

    it('finishes switching a stopped mobile camera while the room is joining', async () => {
        const previous = setUpMobileCamera();
        const muteGate = Promise.withResolvers<void>();
        const replacement = createInputTrack('new-camera', muteGate.promise, 'video');
        const joining = {
            getLocalTracks: vi.fn(() => [ previous ]),
            replaceTrack: vi.fn(async () => {
                expect(replacement.isMuted()).toBe(true);
            })
        };

        videoMuted = VIDEO_MUTISM_AUTHORITY.LOW_BANDWIDTH_MODE;
        createLocalTracks.mockResolvedValueOnce([ replacement ]);

        dispatch({ deviceId: 'new-camera', type: SET_VIDEO_INPUT_DEVICE });
        await vi.waitFor(() => expect(replacement.mute).toHaveBeenCalledOnce());
        const queued = dispatch(replaceVideoTrackById('queued-camera'));

        conferenceState = { joining };
        dispatch(setJoiningInProgress(true));
        dispatch({ type: CONFERENCE_JOIN_IN_PROGRESS });
        muteGate.resolve();
        await queued;

        expect(previous.stopStream).toHaveBeenCalledOnce();
        expect(createLocalTracks).toHaveBeenCalledOnce();
        expect(joining.replaceTrack).toHaveBeenCalledExactlyOnceWith(previous, replacement);
        expect(previous.dispose).toHaveBeenCalledOnce();
        expect(replacement.dispose).not.toHaveBeenCalled();
        expect(tracks).toMatchObject([ { jitsiTrack: replacement, muted: true } ]);
        expect(dispatch).toHaveBeenCalledWith({ settings: { cameraDeviceId: 'new-camera' }, type: SETTINGS_UPDATED });
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'WARNING_NOTIFICATION' }));
    });

    it('restores the previous mobile camera in the joining conference if the selected camera fails', async () => {
        const previous = setUpMobileCamera();
        const restored = createInputTrack('old-camera', Promise.resolve(), 'video');
        const capture = Promise.withResolvers<Array<typeof restored>>();
        const joining = {
            getLocalTracks: vi.fn(() => [ previous ]),
            replaceTrack: vi.fn().mockResolvedValue(undefined)
        };

        createLocalTracks.mockReturnValueOnce(capture.promise).mockResolvedValueOnce([ restored ]);
        const change = dispatch(replaceVideoTrackById('new-camera'));

        await vi.waitFor(() => expect(createLocalTracks).toHaveBeenCalledOnce());
        conferenceState = { joining };
        dispatch(setJoiningInProgress(true));
        dispatch({ type: CONFERENCE_JOIN_IN_PROGRESS });
        capture.reject(new Error('Unable to open camera'));
        await change;

        expect(createLocalTracks).toHaveBeenNthCalledWith(2, expect.objectContaining({ cameraDeviceId: 'old-camera' }));
        expect(joining.replaceTrack).toHaveBeenCalledExactlyOnceWith(previous, restored);
        expect(previous.dispose).toHaveBeenCalledOnce();
        expect(tracks).toMatchObject([ { jitsiTrack: restored, muted: false } ]);
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SETTINGS_UPDATED }));
        expect(dispatch).toHaveBeenCalledWith({
            props: { descriptionKey: 'prejoin.videoTrackError', titleKey: 'deviceError.cameraError' },
            type: 'WARNING_NOTIFICATION'
        });
    });

    it('removes the stopped mobile camera if neither camera can be opened', async () => {
        const previous = setUpMobileCamera();

        createLocalTracks.mockRejectedValue(new Error('Unable to open camera'));
        await dispatch(replaceVideoTrackById('new-camera'));

        expect(createLocalTracks).toHaveBeenCalledTimes(2);
        expect(previous.dispose).toHaveBeenCalledOnce();
        expect(tracks).toEqual([]);
        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: SET_DEVICE_STATUS }));
    });

    it('clears the stopped mobile camera from state if the conference cannot detach it', async () => {
        const previous = setUpMobileCamera();
        const joining = {
            getLocalTracks: vi.fn(() => [ previous ]),
            replaceTrack: vi.fn().mockRejectedValue(new Error('Unable to remove camera'))
        };

        conferenceState = { joining };
        createLocalTracks.mockRejectedValue(new Error('Unable to open camera'));
        await dispatch(replaceVideoTrackById('new-camera'));

        expect(joining.replaceTrack).toHaveBeenCalledExactlyOnceWith(previous, null);
        expect(tracks).toEqual([]);
    });

    it('warns when a camera switch queued during failed recovery is dropped while joining', async () => {
        const previous = setUpMobileCamera();
        const detach = Promise.withResolvers<void>();
        const joining = {
            getLocalTracks: vi.fn(() => [ previous ]),
            replaceTrack: vi.fn(() => detach.promise)
        };

        conferenceState = { joining };
        createLocalTracks.mockRejectedValue(new Error('Unable to open camera'));

        const change = dispatch(replaceVideoTrackById('unavailable-camera'));

        await vi.waitFor(() => expect(joining.replaceTrack).toHaveBeenCalledExactlyOnceWith(previous, null));
        const queued = dispatch(replaceVideoTrackById('queued-camera'));

        dispatch(setJoiningInProgress(true));
        dispatch({ type: SET_PREJOIN_PAGE_VISIBILITY, value: false });
        detach.resolve();
        await Promise.all([ change, queued ]);

        expect(previous.stopStream).toHaveBeenCalledOnce();
        expect(createLocalTracks).toHaveBeenCalledTimes(2);
        expect(tracks).toEqual([]);
        expect(dispatch).toHaveBeenCalledWith({
            props: { descriptionKey: 'prejoin.videoTrackError', titleKey: 'deviceError.cameraError' },
            type: 'WARNING_NOTIFICATION'
        });
    });

    it('lets a queued switch replace the stopped mobile camera during the room join', async () => {
        const previous = setUpMobileCamera();
        const replacement = createInputTrack('queued-camera', Promise.resolve(), 'video');
        const capture = Promise.withResolvers<Array<typeof replacement>>();
        const joining = {
            getLocalTracks: vi.fn(() => [ previous ]),
            replaceTrack: vi.fn().mockResolvedValue(undefined)
        };

        createLocalTracks.mockReturnValueOnce(capture.promise).mockResolvedValueOnce([ replacement ]);

        const change = dispatch(replaceVideoTrackById('unavailable-camera'));

        await vi.waitFor(() => expect(createLocalTracks).toHaveBeenCalledOnce());
        const queued = dispatch(replaceVideoTrackById('queued-camera'));

        conferenceState = { joining };
        dispatch(setJoiningInProgress(true));
        dispatch({ type: CONFERENCE_JOIN_IN_PROGRESS });
        capture.reject(new Error('Unable to open camera'));
        await Promise.all([ change, queued ]);

        expect(previous.stopStream).toHaveBeenCalledOnce();
        expect(createLocalTracks).toHaveBeenNthCalledWith(2, expect.objectContaining({ cameraDeviceId: 'queued-camera' }));
        expect(joining.replaceTrack).toHaveBeenCalledExactlyOnceWith(previous, replacement);
        expect(tracks).toMatchObject([ { jitsiTrack: replacement } ]);
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'WARNING_NOTIFICATION' }));
    });

    it('disposes a recovered mobile camera if the old track was removed during recovery', async () => {
        const previous = setUpMobileCamera();
        const restored = createInputTrack('old-camera', Promise.resolve(), 'video');
        const recovery = Promise.withResolvers<Array<typeof restored>>();

        createLocalTracks.mockRejectedValueOnce(new Error('Unable to open camera')).mockReturnValueOnce(recovery.promise);
        const change = dispatch(replaceVideoTrackById('new-camera'));

        await vi.waitFor(() => expect(createLocalTracks).toHaveBeenCalledTimes(2));
        dispatch({ track: { jitsiTrack: previous }, type: TRACK_REMOVED });
        recovery.resolve([ restored ]);
        await change;

        expect(restored.dispose).toHaveBeenCalledOnce();
        expect(tracks).toEqual([]);
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SET_DEVICE_STATUS }));
    });

    it('applies a mute change made while the conference replaces the microphone', async () => {
        const negotiation = Promise.withResolvers<void>();
        const disposal = Promise.withResolvers<void>();
        const previous = createInputTrack('old-mic');
        const replacement = createInputTrack('new-mic');
        const joining = {
            getLocalTracks: vi.fn(() => [ previous ]),
            replaceTrack: vi.fn(() => negotiation.promise)
        };

        conferenceState = { joining };
        tracks = [ { jitsiTrack: previous, local: true, mediaType: 'audio', muted: false } as ITrack ];
        previous.dispose.mockReturnValueOnce(disposal.promise);
        createLocalTracks.mockResolvedValueOnce([ replacement ]);

        const change = dispatch(replaceAudioTrackById('new-mic'));

        try {
            await vi.waitFor(() => expect(joining.replaceTrack).toHaveBeenCalledOnce());
            dispatch({ muted: true, type: SET_AUDIO_MUTED });
            negotiation.resolve();
            await vi.waitFor(() => expect(replacement.isMuted()).toBe(true));
        } finally {
            negotiation.resolve();
            disposal.resolve();
            await change;
        }
    });

    it('runs the next microphone switch after the previous switch rejects', async () => {
        const muteGate = Promise.withResolvers<void>();
        const failed = createInputTrack('failed-mic', muteGate.promise);
        const replacement = createInputTrack('new-mic');
        const error = new Error('Disposal failed');

        audioMuted = true;
        createLocalTracks.mockResolvedValueOnce([ failed ]).mockResolvedValueOnce([ replacement ]);
        failed.dispose.mockImplementationOnce(() => {
            throw error;
        });

        const firstChange = dispatch(replaceAudioTrackById('failed-mic'));
        const rejection = expect(firstChange).rejects.toThrow(error);

        await vi.waitFor(() => expect(failed.mute).toHaveBeenCalledOnce());
        const lastChange = dispatch(replaceAudioTrackById('new-mic'));

        muteGate.reject(new Error('Mute failed'));
        await Promise.all([ rejection, lastChange ]);

        expect(tracks).toMatchObject([ { jitsiTrack: replacement, muted: true } ]);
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

    it('starts the conference with the replacement while the previous microphone is being disposed', async () => {
        const disposal = Promise.withResolvers<void>();
        const previous = createInputTrack('old-mic');
        const replacement = createInputTrack('new-mic');
        const startConference = vi.fn().mockResolvedValue(undefined);

        vi.stubGlobal('APP', { conference: { startConference } });
        connect.mockReturnValueOnce(async () => dispatch({ type: CONNECTION_ESTABLISHED }));
        previous.dispose.mockReturnValueOnce(disposal.promise);
        tracks = [ { jitsiTrack: previous, local: true, mediaType: 'audio', muted: false } as ITrack ];
        createLocalTracks.mockResolvedValueOnce([ replacement ]);

        const change = dispatch(replaceAudioTrackById('new-mic'));

        try {
            await vi.waitFor(() => expect(previous.dispose).toHaveBeenCalledOnce());
            expect(tracks).toMatchObject([ { jitsiTrack: replacement } ]);

            dispatch(joinConference());
            expect(joiningInProgress).toBe(true);
            await vi.waitFor(() => expect(startConference).toHaveBeenCalledExactlyOnceWith([ replacement ]));
        } finally {
            disposal.resolve();
            await change;
        }

        expect(tracks).toMatchObject([ { jitsiTrack: replacement } ]);
        expect(replacement.dispose).not.toHaveBeenCalled();
    });

    describe('joining without audio', () => {
        beforeEach(() => connect.mockReturnValue(() => Promise.resolve()));

        it('drops a pending microphone switch without changing the saved mute choice', async () => {
            const capture = Promise.withResolvers<Array<ReturnType<typeof createInputTrack>>>();
            const previous = createInputTrack('old-mic');
            const replacement = createInputTrack('new-mic');
            const joining = {
                getLocalTracks: vi.fn(() => []),
                replaceTrack: vi.fn().mockResolvedValue(undefined)
            };

            tracks = [ { jitsiTrack: previous, local: true, mediaType: 'audio', muted: false } as ITrack ];
            createLocalTracks.mockReturnValueOnce(capture.promise);

            const change = dispatch(replaceAudioTrackById('new-mic'));

            await vi.waitFor(() => expect(createLocalTracks).toHaveBeenCalledOnce());
            await dispatch(joinConferenceWithoutAudio());
            expect(startSilent).toBe(true);
            expect(tracks).toEqual([]);

            conferenceState = { joining };
            capture.resolve([ replacement ]);
            await change;

            expect(joining.replaceTrack).not.toHaveBeenCalled();
            expect(replacement.dispose).toHaveBeenCalledOnce();
            expect(tracks).toEqual([]);
            expect(audioMuted).toBe(false);
            expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SET_AUDIO_MUTED }));
            expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SETTINGS_UPDATED }));
        });

        it('removes a microphone that was already being swapped in', async () => {
            const disposal = Promise.withResolvers<void>();
            const previous = createInputTrack('old-mic');
            const replacement = createInputTrack('new-mic');

            tracks = [ { jitsiTrack: previous, local: true, mediaType: 'audio', muted: false } as ITrack ];
            previous.dispose.mockReturnValueOnce(disposal.promise);
            createLocalTracks.mockResolvedValueOnce([ replacement ]);

            const change = dispatch(replaceAudioTrackById('new-mic'));

            await vi.waitFor(() => expect(previous.dispose).toHaveBeenCalledOnce());
            const join = dispatch(joinConferenceWithoutAudio());

            await Promise.resolve();
            expect(connect).not.toHaveBeenCalled();

            disposal.resolve();
            await Promise.all([ change, join ]);

            expect(connect).toHaveBeenCalledOnce();
            expect(replacement.dispose).toHaveBeenCalledOnce();
            expect(tracks).toEqual([]);
            expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SET_AUDIO_MUTED }));
        });

        it('ignores a microphone selected while the room is joining without audio', async () => {
            const joining = {
                getLocalTracks: vi.fn(() => []),
                replaceTrack: vi.fn().mockResolvedValue(undefined)
            };

            await dispatch(joinConferenceWithoutAudio());
            conferenceState = { joining };
            await dispatch(replaceAudioTrackById('new-mic'));

            expect(createLocalTracks).not.toHaveBeenCalled();
            expect(joining.replaceTrack).not.toHaveBeenCalled();
        });
    });

    describe('after the conference is joined', () => {
        let conference: { getLocalTracks: ReturnType<typeof vi.fn>; replaceTrack: ReturnType<typeof vi.fn>; };
        let meeting: Record<string, ReturnType<typeof vi.fn>>;

        const joinConferenceNow = () => {
            conferenceState = { conference };
            showPrejoin = false;
            dispatch({ conference, type: CONFERENCE_JOINED });
        };

        beforeEach(() => {
            conference = {
                getLocalTracks: vi.fn(() => []),
                replaceTrack: vi.fn().mockResolvedValue(undefined)
            };
            meeting = {
                onAudioDeviceChanged: vi.fn(),
                onVideoDeviceChanged: vi.fn(),
                useVideoStream: vi.fn(async newTrack => {
                    tracks = [ { jitsiTrack: newTrack, local: true, mediaType: 'video', muted: false } as ITrack ];
                })
            };
            vi.stubGlobal('APP', { conference: meeting });
        });

        it.each([
            { device: 'microphone', handler: 'onAudioDeviceChanged', replaceInput: replaceAudioTrackById, type: SET_AUDIO_INPUT_DEVICE },
            { device: 'camera', handler: 'onVideoDeviceChanged', replaceInput: replaceVideoTrackById, type: SET_VIDEO_INPUT_DEVICE }
        ] as const)('sends a $device selection to the meeting and drops pending prejoin switches', async ({
            device, handler, replaceInput, type
        }) => {
            const mediaType = device === 'microphone' ? 'audio' : 'video';
            const capture = Promise.withResolvers<Array<ReturnType<typeof createInputTrack>>>();
            const previous = createInputTrack(`old-${device}`, Promise.resolve(), mediaType);
            const replacement = createInputTrack(`new-${device}`, Promise.resolve(), mediaType);

            tracks = [ { jitsiTrack: previous, local: true, mediaType, muted: false } as ITrack ];
            createLocalTracks.mockReturnValueOnce(capture.promise);

            const change = dispatch(replaceInput(`new-${device}`));

            await vi.waitFor(() => expect(createLocalTracks).toHaveBeenCalledOnce());
            const queued = dispatch(replaceInput(`queued-${device}`));

            joinConferenceNow();
            dispatch({ deviceId: `meeting-${device}`, type });
            expect(meeting[handler]).toHaveBeenCalledExactlyOnceWith(`meeting-${device}`);

            capture.resolve([ replacement ]);
            await Promise.all([ change, queued ]);

            expect(createLocalTracks).toHaveBeenCalledOnce();
            expect(conference.replaceTrack).not.toHaveBeenCalled();
            expect(meeting.useVideoStream).not.toHaveBeenCalled();
            expect(replacement.dispose).toHaveBeenCalledOnce();
            expect(previous.dispose).not.toHaveBeenCalled();
            expect(tracks).toMatchObject([ { jitsiTrack: previous } ]);
            expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: SETTINGS_UPDATED }));
        });

        it('hands a stopped mobile camera\'s replacement to the meeting', async () => {
            const previous = setUpMobileCamera();
            const replacement = createInputTrack('new-camera', Promise.resolve(), 'video');
            const capture = Promise.withResolvers<Array<typeof replacement>>();

            createLocalTracks.mockReturnValueOnce(capture.promise);

            const change = dispatch(replaceVideoTrackById('new-camera'));

            await vi.waitFor(() => expect(createLocalTracks).toHaveBeenCalledOnce());
            joinConferenceNow();
            capture.resolve([ replacement ]);
            await change;

            expect(previous.stopStream).toHaveBeenCalledOnce();
            expect(meeting.useVideoStream).toHaveBeenCalledExactlyOnceWith(replacement);
            expect(conference.replaceTrack).not.toHaveBeenCalled();
            expect(replacement.dispose).not.toHaveBeenCalled();
            expect(tracks).toMatchObject([ { jitsiTrack: replacement } ]);
            expect(dispatch).toHaveBeenCalledWith({ settings: { cameraDeviceId: 'new-camera' }, type: SETTINGS_UPDATED });
        });
    });
});
