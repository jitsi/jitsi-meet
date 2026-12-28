import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { manager } = vi.hoisted(() => {
    const containers: any = { camera: { stayOnStage: () => false } };
    const largeVideoManager = {
        addContainer: (type: string, container: any) => {
            containers[type] = container;
        },
        destroy: () => undefined,
        getCurrentContainer: () => containers[largeVideoManager.state],
        getCurrentContainerType: () => largeVideoManager.state,
        showContainer: (type: string) => {
            largeVideoManager.state = type;

            return Promise.resolve();
        },
        state: 'camera',
        updateContainerSize: () => undefined,
        updateLargeVideo: vi.fn((_id: string, _stream: any, videoType: string) => {
            largeVideoManager.state = videoType;

            return Promise.resolve();
        })
    };

    return { manager: largeVideoManager };
});

// Keeps only the container switching of the real manager, which needs the whole meeting UI.
vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => {
    return {
        default: function() {
            return manager;
        }
    };
});
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => {
    return { VIDEO_CONTAINER_TYPE: 'camera' };
});
vi.mock('../base/participants/functions', () => {
    return {
        getParticipantById: (state: any, id: string) => state['features/base/participants'].remote.get(id),
        getPinnedParticipant: () => undefined,
        isScreenShareParticipantById: () => false
    };
});
vi.mock('../base/tracks/functions.any', () => {
    return {
        getTrackByMediaTypeAndParticipant: (tracks: any[]) => tracks[0],
        getVideoTrackByParticipant: (state: any) => state['features/base/tracks'][0]
    };
});
vi.mock('../base/tracks/functions.web', () => import('../base/tracks/functions.any'));

// @ts-expect-error
import VideoLayout from '../../../modules/UI/videolayout/VideoLayout';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';

import './subscriber.web';

const jitsiTrack = { getId: () => 'camera-track' };

/**
 * Creates the state of a meeting with one remote participant on the large video.
 *
 * @param {boolean} editing - Whether the shared document is open.
 * @param {string} [streamingStatus] - The streaming status of the remote camera, omitted when there is no camera.
 * @returns {Object}
 */
function createState(editing: boolean, streamingStatus?: string): any {
    return {
        'features/base/participants': { remote: new Map([ [ 'remote', { id: 'remote' } ] ]) },
        'features/base/settings': {},
        'features/base/tracks': streamingStatus
            ? [ { jitsiTrack, streamingStatus, videoType: 'camera' } ]
            : [],
        'features/etherpad': { editing },
        'features/large-video': { participantId: 'remote' }
    };
}

describe('large video while the shared document is open', () => {
    let setState: (state: any) => void;

    beforeEach(() => {
        const store = createStore((state: any = createState(false), action: any) => action.state ?? state);

        setState = state => store.dispatch({ type: 'SET', state });
        vi.stubGlobal('APP', { store });
        StateListenerRegistry.subscribe(store);
        setState(createState(false));

        VideoLayout.initLargeVideo();
        VideoLayout.addLargeVideoContainer('etherpad', { stayOnStage: () => true });
        manager.state = 'camera';
        manager.updateLargeVideo.mockClear();
    });

    afterEach(() => {
        VideoLayout.reset();
        vi.unstubAllGlobals();
    });

    it('updates the video when the camera on stage is turned on', () => {
        setState(createState(false, 'active'));

        expect(manager.updateLargeVideo).toHaveBeenCalledWith('remote', jitsiTrack, 'camera');
    });

    it('keeps the document open when the camera on stage is turned on', () => {
        VideoLayout.showLargeVideoContainer('etherpad', true);
        setState(createState(true));
        setState(createState(true, 'active'));

        expect(VideoLayout.isLargeContainerTypeVisible('etherpad')).toBe(true);
    });

    it('shows the current video after the document is closed', () => {
        VideoLayout.showLargeVideoContainer('etherpad', true);
        setState(createState(true));
        setState(createState(true, 'active'));
        manager.updateLargeVideo.mockClear();
        VideoLayout.showLargeVideoContainer('etherpad', false);
        setState(createState(false, 'active'));

        expect(VideoLayout.isLargeContainerTypeVisible('etherpad')).toBe(false);
        expect(manager.updateLargeVideo).toHaveBeenCalledWith('remote', jitsiTrack, 'camera');
    });
});
