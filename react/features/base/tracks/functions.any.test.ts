import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../../app/types';
import { CAMERA_FACING_MODE, MEDIA_TYPE, MediaType, VIDEO_TYPE } from '../media/constants';
import { IGUMPendingState } from '../media/types';
import { FakeParticipant, IParticipant } from '../participants/types';

import {
    getAudioSettingsOverrides,
    getCameraFacingMode,
    getLocalAudioTrack,
    getLocalDesktopTrack,
    getLocalJitsiAudioTrack,
    getLocalJitsiAudioTrackSettings,
    getLocalJitsiDesktopTrack,
    getLocalJitsiVideoTrack,
    getLocalMicrophoneTrack,
    getLocalTrack,
    getLocalTracks,
    getLocalVideoTrack,
    getScreenShareTrack,
    getTrackByJitsiTrack,
    getTrackByMediaTypeAndParticipant,
    getTrackByParticipantId,
    getTrackState,
    getTracksByMediaType,
    getVirtualScreenshareParticipantTrack,
    isLocalTrackMuted,
    isLocalVideoTrackDesktop,
    isParticipantAudioMuted,
    isParticipantMediaMuted,
    isParticipantScreenShareMuted,
    isParticipantVideoMuted,
    isRemoteTrackMuted,
    setTrackMuted
} from './functions.any';
import { ITrack } from './types';

const { getMutedStateByParticipantSpy, loggerErrorSpy } = vi.hoisted(() => ({
    getMutedStateByParticipantSpy: vi.fn(() => true),
    loggerErrorSpy: vi.fn()
}));

// Keep the import graph away from i18n, which needs a browser.
vi.mock('../config/functions.any', () => ({
    getSsrcRewritingFeatureFlag: (state: IReduxState) =>
        state['features/base/config']?.flags?.ssrcRewritingEnabled ?? true
}));
vi.mock('../lib-jitsi-meet', () => ({
    JitsiTrackErrors: {
        TRACK_IS_DISPOSED: 'track.track_is_disposed'
    },
    browser: {}
}));
vi.mock('../media/actions', () => ({
    gumPending: (mediaTypes: Array<MediaType>, status: IGUMPendingState) => ({
        mediaTypes,
        status,
        type: 'GUM_PENDING'
    })
}));
vi.mock('../participants/functions', () => ({
    getMutedStateByParticipantAndMediaType: getMutedStateByParticipantSpy,
    getVirtualScreenshareParticipantOwnerId: (id: string) => id.split('-')[0],
    isVoiceAgentParticipant: (participant?: IParticipant) => participant?.fakeParticipant === FakeParticipant.Agent
}));
vi.mock('./logger', () => ({
    default: {
        debug: vi.fn(),
        error: loggerErrorSpy
    }
}));

const createState = (config = {}, userSelectedAudioSettings?: object) => {
    return {
        'features/base/config': config,
        'features/base/settings': { userSelectedAudioSettings },
        'features/base/tracks': []
    } as unknown as IReduxState;
};

const createMockTrack = (partial: Partial<ITrack>): ITrack => partial as ITrack;

const createReduxState = (partial: {
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/base/tracks'?: ITrack[];
}): IReduxState => partial as unknown as IReduxState;

describe('getLocalJitsiAudioTrackSettings', () => {
    it('follows the config before there is a microphone', () => {
        expect(getLocalJitsiAudioTrackSettings(createState({ audioQuality: { stereo: true } }))).toEqual({
            autoGainControl: false,
            channelCount: 2,
            echoCancellation: false,
            noiseSuppression: false
        });
    });

    it('applies what the user chose over the config', () => {
        expect(getLocalJitsiAudioTrackSettings(createState({ disableAGC: true }, { echoCancellation: false })))
            .toEqual({
                autoGainControl: false,
                channelCount: 1,
                echoCancellation: false,
                noiseSuppression: true
            });
    });
});

describe('getLocalMicrophoneTrack', () => {
    const microphone = { label: 'microphone' };
    const output = { label: 'effect output' };
    const getTrack = (streamEffect?: object) => getLocalMicrophoneTrack({
        'features/base/tracks': [ {
            jitsiTrack: {
                _streamEffect: streamEffect,
                getTrack: () => streamEffect ? output : microphone
            },
            local: true,
            mediaType: MEDIA_TYPE.AUDIO
        } ]
    } as unknown as IReduxState);

    it('returns the track of the microphone', () => {
        expect(getTrack()).toBe(microphone);
    });

    it('returns the output of an effect on the microphone', () => {
        expect(getTrack({})).toBe(output);
    });

    it('returns the microphone alone while the desktop audio is mixed into it', () => {
        expect(getTrack({
            _originalTrack: microphone,
            setMuted: vi.fn()
        })).toBe(microphone);
    });

    it('returns undefined without a microphone', () => {
        expect(getLocalMicrophoneTrack({ 'features/base/tracks': [] } as unknown as IReduxState)).toBeUndefined();
    });
});

describe('getAudioSettingsOverrides', () => {
    const allOn = { autoGainControl: true, channelCount: 1 as const, echoCancellation: true, noiseSuppression: true };

    it('keeps what the user changed', () => {
        expect(getAudioSettingsOverrides(createState(), allOn, { ...allOn, echoCancellation: false }))
            .toEqual({ echoCancellation: false });
    });

    it('keeps the earlier choices that this meeting\'s config happens to match', () => {
        const previous = { ...allOn, echoCancellation: false };

        expect(getAudioSettingsOverrides(createState({ disableAEC: true }, { echoCancellation: false }), previous,
            { ...previous, noiseSuppression: false }))
            .toEqual({ echoCancellation: false, noiseSuppression: false });
    });

    it('drops a choice set back to the config, so that the config applies again', () => {
        const previous = { ...allOn, echoCancellation: false };

        expect(getAudioSettingsOverrides(createState({}, { echoCancellation: false }), previous, allOn))
            .toBeUndefined();
    });

    it('doesn\'t keep what the microphone reports but the user didn\'t change', () => {
        const previous = { ...allOn, noiseSuppression: false };

        expect(getAudioSettingsOverrides(createState(), previous, { ...previous, autoGainControl: false }))
            .toEqual({ autoGainControl: false });
    });

    it('compares with the config of the meeting', () => {
        const stereo = { autoGainControl: false, channelCount: 2 as const, echoCancellation: false,
            noiseSuppression: false };

        expect(getAudioSettingsOverrides(createState({ audioQuality: { stereo: true } }), stereo,
            { ...stereo, channelCount: 1, echoCancellation: true }))
            .toEqual({ channelCount: 1, echoCancellation: true });
    });

    it('ignores what the microphone doesn\'t report', () => {
        expect(getAudioSettingsOverrides(createState(), allOn, { ...allOn, channelCount: undefined }))
            .toBeUndefined();
    });
});

describe('getTrackState', () => {
    it('returns tracks state from global redux state', () => {
        const mockTracks = [ createMockTrack({ jitsiTrack: {}, local: true }) ];
        const state = createReduxState({
            'features/base/tracks': mockTracks
        });

        expect(getTrackState(state)).toBe(mockTracks);
    });
});

describe('Local track getters', () => {
    const localAudioTrack = createMockTrack({
        jitsiTrack: { id: 'audio-1' },
        local: true,
        mediaType: MEDIA_TYPE.AUDIO
    });
    const localVideoTrack = createMockTrack({
        jitsiTrack: { id: 'video-1' },
        local: true,
        mediaType: MEDIA_TYPE.VIDEO
    });
    const localDesktopTrack = createMockTrack({
        jitsiTrack: { id: 'desktop-1' },
        local: true,
        mediaType: MEDIA_TYPE.SCREENSHARE,
        videoType: VIDEO_TYPE.DESKTOP
    });
    const pendingLocalTrack = createMockTrack({
        jitsiTrack: undefined,
        local: true,
        mediaType: MEDIA_TYPE.AUDIO
    });
    const remoteTrack = createMockTrack({
        jitsiTrack: { id: 'remote-1' },
        local: false,
        mediaType: MEDIA_TYPE.VIDEO
    });

    const allTracks: ITrack[] = [
        localAudioTrack,
        localVideoTrack,
        localDesktopTrack,
        pendingLocalTrack,
        remoteTrack
    ];

    it('getLocalTracks filters local tracks and handles pending tracks', () => {
        const readyLocalTracks = getLocalTracks(allTracks);

        expect(readyLocalTracks).toHaveLength(3);
        expect(readyLocalTracks).not.toContain(pendingLocalTrack);
        expect(readyLocalTracks).not.toContain(remoteTrack);

        const localTracksWithPending = getLocalTracks(allTracks, true);

        expect(localTracksWithPending).toHaveLength(4);
        expect(localTracksWithPending).toContain(pendingLocalTrack);
    });

    it('getLocalTrack retrieves track by media type and supports includePending', () => {
        expect(getLocalTrack(allTracks, MEDIA_TYPE.AUDIO)).toBe(localAudioTrack);
        expect(getLocalTrack(allTracks, MEDIA_TYPE.VIDEO)).toBe(localVideoTrack);
        expect(getLocalTrack(allTracks, MEDIA_TYPE.SCREENSHARE)).toBe(localDesktopTrack);

        const pendingOnlyTracks = [ pendingLocalTrack ];

        expect(getLocalTrack(pendingOnlyTracks, MEDIA_TYPE.AUDIO)).toBeUndefined();
        expect(getLocalTrack(pendingOnlyTracks, MEDIA_TYPE.AUDIO, true)).toBe(pendingLocalTrack);
    });

    it('getLocalAudioTrack, getLocalVideoTrack, and getLocalDesktopTrack return correct tracks', () => {
        expect(getLocalAudioTrack(allTracks)).toBe(localAudioTrack);
        expect(getLocalVideoTrack(allTracks)).toBe(localVideoTrack);
        expect(getLocalDesktopTrack(allTracks)).toBe(localDesktopTrack);

        const videoTypedDesktopTrack = createMockTrack({
            jitsiTrack: { id: 'desktop-fallback' },
            local: true,
            mediaType: MEDIA_TYPE.VIDEO,
            videoType: VIDEO_TYPE.DESKTOP
        });

        expect(getLocalDesktopTrack([ videoTypedDesktopTrack ])).toBe(videoTypedDesktopTrack);
    });
});

describe('Redux JitsiTrack getters', () => {
    it('retrieves underlying jitsiTrack instances from state', () => {
        const jitsiAudio = { id: 'jitsi-audio' };
        const jitsiVideo = { id: 'jitsi-video' };
        const jitsiDesktop = { id: 'jitsi-desktop' };

        const state = createReduxState({
            'features/base/tracks': [
                createMockTrack({ jitsiTrack: jitsiAudio, local: true, mediaType: MEDIA_TYPE.AUDIO }),
                createMockTrack({ jitsiTrack: jitsiVideo, local: true, mediaType: MEDIA_TYPE.VIDEO }),
                createMockTrack({ jitsiTrack: jitsiDesktop, local: true, mediaType: MEDIA_TYPE.SCREENSHARE })
            ]
        });

        expect(getLocalJitsiAudioTrack(state)).toBe(jitsiAudio);
        expect(getLocalJitsiVideoTrack(state)).toBe(jitsiVideo);
        expect(getLocalJitsiDesktopTrack(state)).toBe(jitsiDesktop);
    });

    it('returns undefined when track is missing from state', () => {
        const emptyState = createReduxState({ 'features/base/tracks': [] });

        expect(getLocalJitsiAudioTrack(emptyState)).toBeUndefined();
        expect(getLocalJitsiVideoTrack(emptyState)).toBeUndefined();
        expect(getLocalJitsiDesktopTrack(emptyState)).toBeUndefined();
    });
});

describe('Participant track queries', () => {
    const participantId1 = 'user1';
    const participantId2 = 'abcd1234';

    const track1 = createMockTrack({
        jitsiTrack: { id: 't1' },
        mediaType: MEDIA_TYPE.AUDIO,
        participantId: participantId1
    });
    const track2 = createMockTrack({
        jitsiTrack: { id: 't2' },
        mediaType: MEDIA_TYPE.VIDEO,
        participantId: participantId1
    });
    const track3 = createMockTrack({
        jitsiTrack: { id: 't3' },
        mediaType: MEDIA_TYPE.VIDEO,
        participantId: participantId2
    });
    const screenshareTrack = createMockTrack({
        jitsiTrack: { id: 't4' },
        mediaType: MEDIA_TYPE.SCREENSHARE,
        participantId: participantId2,
        videoType: VIDEO_TYPE.DESKTOP
    });
    const pendingRemoteTrack = createMockTrack({
        jitsiTrack: undefined,
        mediaType: MEDIA_TYPE.AUDIO,
        participantId: participantId2
    });
    const pendingRemoteScreenshareTrack = createMockTrack({
        jitsiTrack: undefined,
        mediaType: MEDIA_TYPE.SCREENSHARE,
        participantId: participantId1,
        videoType: VIDEO_TYPE.DESKTOP
    });

    const tracks: ITrack[] = [
        track1,
        track2,
        track3,
        screenshareTrack,
        pendingRemoteTrack,
        pendingRemoteScreenshareTrack
    ];

    it('getTrackByMediaTypeAndParticipant finds ready participant track by type and ignores pending tracks', () => {
        expect(getTrackByMediaTypeAndParticipant(tracks, MEDIA_TYPE.AUDIO, participantId1)).toBe(track1);
        expect(getTrackByMediaTypeAndParticipant(tracks, MEDIA_TYPE.AUDIO, participantId2)).toBeUndefined();
        expect(getTrackByMediaTypeAndParticipant(tracks, MEDIA_TYPE.AUDIO, undefined)).toBeUndefined();
    });

    it('getTrackByParticipantId returns all tracks for a participant', () => {
        const user1Tracks = getTrackByParticipantId(tracks, participantId1);

        expect(user1Tracks).toEqual([ track1, track2, pendingRemoteScreenshareTrack ]);
    });

    it('getScreenShareTrack and getVirtualScreenshareParticipantTrack ignore pending tracks and find screenshare', () => {
        expect(getScreenShareTrack(tracks, participantId2)).toBe(screenshareTrack);
        expect(getScreenShareTrack(tracks, participantId1)).toBeUndefined();
        expect(getVirtualScreenshareParticipantTrack(tracks, `${participantId2}-v1`)).toBe(screenshareTrack);
    });

    it('getTrackByJitsiTrack matches track by underlying instance', () => {
        expect(getTrackByJitsiTrack(tracks, track2.jitsiTrack)).toBe(track2);
        expect(getTrackByJitsiTrack(tracks, {})).toBeUndefined();
    });

    it('getTracksByMediaType filters all tracks by media type', () => {
        const videoTracks = getTracksByMediaType(tracks, MEDIA_TYPE.VIDEO);

        expect(videoTracks).toEqual([ track2, track3 ]);
    });
});

describe('Mute state checks', () => {
    beforeEach(() => {
        getMutedStateByParticipantSpy.mockReset();
        getMutedStateByParticipantSpy.mockReturnValue(true);
    });

    it('isLocalTrackMuted returns true for muted or missing local track', () => {
        const unmutedAudio = [ createMockTrack({ jitsiTrack: {}, local: true, mediaType: MEDIA_TYPE.AUDIO, muted: false }) ];

        expect(isLocalTrackMuted(unmutedAudio, MEDIA_TYPE.AUDIO)).toBe(false);

        const mutedAudio = [ createMockTrack({ jitsiTrack: {}, local: true, mediaType: MEDIA_TYPE.AUDIO, muted: true }) ];

        expect(isLocalTrackMuted(mutedAudio, MEDIA_TYPE.AUDIO)).toBe(true);
        expect(isLocalTrackMuted([], MEDIA_TYPE.AUDIO)).toBe(true);
    });

    it('isRemoteTrackMuted returns true for muted or missing remote track', () => {
        const remoteTracks = [
            createMockTrack({ jitsiTrack: {}, mediaType: MEDIA_TYPE.AUDIO, muted: false, participantId: 'remote1' }),
            createMockTrack({ jitsiTrack: {}, mediaType: MEDIA_TYPE.AUDIO, muted: true, participantId: 'remote2' })
        ];

        expect(isRemoteTrackMuted(remoteTracks, MEDIA_TYPE.AUDIO, 'remote1')).toBe(false);
        expect(isRemoteTrackMuted(remoteTracks, MEDIA_TYPE.AUDIO, 'remote2')).toBe(true);
        expect(isRemoteTrackMuted(remoteTracks, MEDIA_TYPE.AUDIO, 'unknown')).toBe(true);
    });

    it('isLocalVideoTrackDesktop returns true when unmuted desktop track exists', () => {
        const stateWithActiveDesktop = createReduxState({
            'features/base/tracks': [
                createMockTrack({ jitsiTrack: {}, local: true, mediaType: MEDIA_TYPE.SCREENSHARE, muted: false })
            ]
        });

        expect(isLocalVideoTrackDesktop(stateWithActiveDesktop)).toBe(true);

        const stateWithMutedDesktop = createReduxState({
            'features/base/tracks': [
                createMockTrack({ jitsiTrack: {}, local: true, mediaType: MEDIA_TYPE.SCREENSHARE, muted: true })
            ]
        });

        expect(isLocalVideoTrackDesktop(stateWithMutedDesktop)).toBe(false);

        const stateWithoutDesktop = createReduxState({
            'features/base/tracks': []
        });

        expect(isLocalVideoTrackDesktop(stateWithoutDesktop)).toBe(false);
    });

    it('isParticipantMediaMuted exercises track-based branches when ssrcRewriting is false', () => {
        const state = createReduxState({
            'features/base/config': {
                flags: { ssrcRewritingEnabled: false }
            },
            'features/base/tracks': [
                createMockTrack({ jitsiTrack: {}, local: true, mediaType: MEDIA_TYPE.AUDIO, muted: false }),
                createMockTrack({ jitsiTrack: {}, mediaType: MEDIA_TYPE.AUDIO, muted: true, participantId: 'remote1' }),
                createMockTrack({ jitsiTrack: {}, mediaType: MEDIA_TYPE.AUDIO, muted: false, participantId: 'remote2' }),
                createMockTrack({ jitsiTrack: {}, mediaType: MEDIA_TYPE.AUDIO, muted: false, participantId: 'agent1' })
            ]
        });

        const localParticipant = { id: 'localId', local: true } as IParticipant;
        const mutedRemote = { id: 'remote1', local: false } as IParticipant;
        const unmutedRemote = { id: 'remote2', local: false } as IParticipant;
        const fakeNonAgent = { fakeParticipant: FakeParticipant.Whiteboard, id: 'wb1', local: false } as IParticipant;
        const voiceAgent = { fakeParticipant: FakeParticipant.Agent, id: 'agent1', local: false } as IParticipant;

        expect(isParticipantMediaMuted(undefined, MEDIA_TYPE.AUDIO, state)).toBe(false);
        expect(isParticipantMediaMuted(localParticipant, MEDIA_TYPE.AUDIO, state)).toBe(false);
        expect(isParticipantMediaMuted(mutedRemote, MEDIA_TYPE.AUDIO, state)).toBe(true);
        expect(isParticipantMediaMuted(unmutedRemote, MEDIA_TYPE.AUDIO, state)).toBe(false);
        expect(isParticipantMediaMuted(fakeNonAgent, MEDIA_TYPE.AUDIO, state)).toBe(true);
        expect(isParticipantMediaMuted(voiceAgent, MEDIA_TYPE.AUDIO, state)).toBe(false);
        expect(getMutedStateByParticipantSpy).not.toHaveBeenCalled();
    });

    it('isParticipantMediaMuted delegates to getMutedStateByParticipantAndMediaType when ssrcRewriting is enabled', () => {
        getMutedStateByParticipantSpy.mockReturnValue(false);

        const state = createReduxState({
            'features/base/config': {
                flags: { ssrcRewritingEnabled: true }
            },
            'features/base/tracks': []
        });
        const remoteParticipant = { id: 'remote1', local: false } as IParticipant;

        expect(isParticipantMediaMuted(remoteParticipant, MEDIA_TYPE.AUDIO, state)).toBe(false);
        expect(getMutedStateByParticipantSpy).toHaveBeenCalledTimes(1);
        expect(getMutedStateByParticipantSpy).toHaveBeenCalledWith(state, remoteParticipant, MEDIA_TYPE.AUDIO);
    });

    it('isParticipantAudioMuted, isParticipantVideoMuted, isParticipantScreenShareMuted verify media types', () => {
        const state = createReduxState({
            'features/base/config': {
                flags: { ssrcRewritingEnabled: false }
            },
            'features/base/tracks': [
                createMockTrack({ jitsiTrack: {}, local: true, mediaType: MEDIA_TYPE.AUDIO, muted: true }),
                createMockTrack({ jitsiTrack: {}, local: true, mediaType: MEDIA_TYPE.VIDEO, muted: false })
            ]
        });
        const localParticipant = { id: 'localId', local: true } as IParticipant;

        expect(isParticipantAudioMuted(localParticipant, state)).toBe(true);
        expect(isParticipantVideoMuted(localParticipant, state)).toBe(false);
        expect(isParticipantScreenShareMuted(localParticipant, state)).toBe(true);
    });
});

describe('getCameraFacingMode', () => {
    it('returns camera facing mode from config if specified', () => {
        const state = createReduxState({
            'features/base/config': {
                cameraFacingMode: CAMERA_FACING_MODE.ENVIRONMENT
            }
        });

        expect(getCameraFacingMode(state)).toBe(CAMERA_FACING_MODE.ENVIRONMENT);
    });

    it('defaults to USER when not specified in config', () => {
        const state = createReduxState({
            'features/base/config': {}
        });

        expect(getCameraFacingMode(state)).toBe(CAMERA_FACING_MODE.USER);
    });
});

describe('setTrackMuted', () => {
    beforeEach(() => {
        loggerErrorSpy.mockReset();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('resolves immediately when non-desktop track is already in requested mute state', async () => {
        const muteSpy = vi.fn(() => Promise.resolve());
        const mockTrack = {
            getVideoType: () => VIDEO_TYPE.CAMERA,
            isMuted: () => true,
            mute: muteSpy
        };

        await setTrackMuted(mockTrack, true, createReduxState({}));
        expect(muteSpy).not.toHaveBeenCalled();
    });

    it('still calls track.mute() for a VIDEO_TYPE.DESKTOP track even when already muted', async () => {
        const muteSpy = vi.fn(() => Promise.resolve());
        const mockTrack = {
            getType: () => MEDIA_TYPE.SCREENSHARE,
            getVideoType: () => VIDEO_TYPE.DESKTOP,
            isMuted: () => true,
            mute: muteSpy
        };

        await setTrackMuted(mockTrack, true, createReduxState({}));
        expect(muteSpy).toHaveBeenCalledTimes(1);
    });

    it('calls track.mute() when muting an unmuted track', async () => {
        const muteSpy = vi.fn(() => Promise.resolve('muted-ok'));
        const mockTrack = {
            getType: () => MEDIA_TYPE.AUDIO,
            getVideoType: () => VIDEO_TYPE.CAMERA,
            isMuted: () => false,
            mute: muteSpy
        };

        const result = await setTrackMuted(mockTrack, true, createReduxState({}));

        expect(muteSpy).toHaveBeenCalledTimes(1);
        expect(result).toBe('muted-ok');
    });

    it('calls track.unmute() and dispatches gumPending PENDING_UNMUTE then NONE when APP is defined', async () => {
        vi.stubGlobal('APP', {});

        const dispatch = vi.fn() as unknown as IStore['dispatch'];
        const unmuteSpy = vi.fn(() => Promise.resolve('unmuted-ok'));
        const mockTrack = {
            getType: () => MEDIA_TYPE.VIDEO,
            getVideoType: () => VIDEO_TYPE.CAMERA,
            isMuted: () => true,
            unmute: unmuteSpy
        };

        const result = await setTrackMuted(mockTrack, false, createReduxState({}), dispatch);

        expect(unmuteSpy).toHaveBeenCalledTimes(1);
        expect(result).toBe('unmuted-ok');
        expect(dispatch).toHaveBeenNthCalledWith(1, {
            mediaTypes: [ MEDIA_TYPE.VIDEO ],
            status: IGUMPendingState.PENDING_UNMUTE,
            type: 'GUM_PENDING'
        });
        expect(dispatch).toHaveBeenNthCalledWith(2, {
            mediaTypes: [ MEDIA_TYPE.VIDEO ],
            status: IGUMPendingState.NONE,
            type: 'GUM_PENDING'
        });
    });

    it('handles TRACK_IS_DISPOSED error gracefully without rejecting', async () => {
        const disposedError = new Error('Track disposed');

        disposedError.name = 'track.track_is_disposed';

        const mockTrack = {
            getType: () => MEDIA_TYPE.AUDIO,
            getVideoType: () => VIDEO_TYPE.CAMERA,
            isMuted: () => false,
            mute: () => Promise.reject(disposedError)
        };

        const result = await setTrackMuted(mockTrack, true, createReduxState({}));

        expect(result).toBeUndefined();
    });

    it('rethrows non-disposed errors when mute() rejects', async () => {
        const err = new Error('Hardware failure');

        const mockTrack = {
            getType: () => MEDIA_TYPE.AUDIO,
            getVideoType: () => VIDEO_TYPE.CAMERA,
            isMuted: () => false,
            mute: () => Promise.reject(err)
        };

        await expect(setTrackMuted(mockTrack, true, createReduxState({}))).rejects.toBe(err);
        expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    });
});
