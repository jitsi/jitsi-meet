// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LOCAL_ID = 'local';
const REMOTE_ID = 'remote';

const youtube = vi.hoisted(() => ({ props: undefined as any }));

vi.mock('react-youtube', () => {
    const YouTube = (props: any) => {
        youtube.props = props;

        return null;
    };

    YouTube.PlayerState = {
        PAUSED: 2,
        PLAYING: 1
    };

    return { default: YouTube };
});
vi.mock('../../../analytics/AnalyticsEvents', () => ({ createSharedVideoEvent: vi.fn() }));
vi.mock('../../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../../base/conference/functions', () => ({ getCurrentConference: vi.fn() }));
vi.mock('../../../base/media/constants', () => ({ MEDIA_TYPE: { AUDIO: 'audio' } }));
vi.mock('../../../base/participants/functions', () => ({ getLocalParticipant: () => ({ id: LOCAL_ID }) }));
vi.mock('../../../base/tracks/functions', () => ({ isLocalTrackMuted: () => false }));
vi.mock('../../../notifications/actions', () => ({ showWarningNotification: vi.fn() }));
vi.mock('../../../notifications/constants', () => ({ NOTIFICATION_TIMEOUT_TYPE: {} }));
vi.mock('../../../toolbox/actions', () => ({ dockToolbox: () => ({ type: 'DOCK_TOOLBOX' }) }));
vi.mock('../../../video-menu/actions.any', () => ({ muteLocal: vi.fn(() => ({ type: 'MUTE_LOCAL' })) }));
vi.mock('../../actions', () => ({
    setSharedVideoStatus: () => ({ type: 'SET_SHARED_VIDEO_STATUS' }),
    stopSharedVideo: vi.fn()
}));

import { muteLocal } from '../../../video-menu/actions.any';

import VideoManager from './VideoManager';
import YoutubeVideoManager from './YoutubeVideoManager';

const UPDATE = 'UPDATE';

/**
 * Creates a store with a shared video.
 *
 * @param {Object} sharedVideo - The state of the shared video.
 * @returns {Store}
 */
function createTestStore(sharedVideo: Object) {
    return createStore((state: any, action: AnyAction) => {
        const current = state ?? {
            'features/base/tracks': [],
            'features/shared-video': {
                muted: false,
                ownerId: REMOTE_ID,
                videoUrl: 'video',
                ...sharedVideo
            }
        };

        return action.type === UPDATE
            ? {
                ...current,
                'features/shared-video': {
                    ...current['features/shared-video'],
                    ...action.sharedVideo
                }
            }
            : current;
    });
}

/**
 * Creates a YouTube player which is ready but has not started, like the one the iframe API provides. It starts
 * asynchronously: {@code load} stands for the moment the video has loaded.
 *
 * @returns {Object}
 */
function createYouTubePlayer() {
    const CUED = 5;
    const UNSTARTED = -1;
    let muted = false;
    let starting = false;
    let state = CUED;
    let time = 0;

    const setState = (newState: number) => {
        state = newState;
        youtube.props.onStateChange({ data: newState });
    };
    const start = () => {
        if (state === CUED) {
            state = UNSTARTED;
            starting = true;
        }
    };

    return {
        addEventListener: vi.fn(),
        destroy: vi.fn(),
        getCurrentTime: () => time,
        getPlayerState: () => state,
        getVolume: () => 100,
        isMuted: () => muted,
        load: () => {
            if (starting) {
                starting = false;
                setState(1);
            }
        },
        mute: () => {
            muted = true;
        },
        pauseVideo: () => {
            // Pausing before the video has loaded cancels the start and leaves the player black.
            starting = false;
            state === 1 && setState(2);
        },
        playVideo: () => {
            start();
            state === 2 && setState(1);
        },

        // Seeking in a video which has not started starts it, see the documentation of the iframe API.
        seekTo: (newTime: number) => {
            time = newTime;
            start();
        },
        unMute: () => {
            muted = false;
        }
    };
}

describe('the player of a shared video', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
        vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue(undefined);
    });

    afterEach(() => {
        flushSync(() => root.unmount());
        container.remove();
        vi.restoreAllMocks();
        vi.mocked(muteLocal).mockClear();
    });

    const render = (Manager: any, sharedVideo: Object) => {
        const store = createTestStore(sharedVideo);

        flushSync(() => root.render(
            <Provider store = { store }>
                <Manager videoId = 'video' />
            </Provider>
        ));

        return store;
    };

    describe('YouTube', () => {
        const renderReady = (sharedVideo: Object) => {
            const store = render(YoutubeVideoManager, sharedVideo);
            const player = createYouTubePlayer();

            youtube.props.onReady({ target: player });
            flushSync(() => player.load());

            return { player,
                store };
        };

        it('stays paused at the shared position when the owner has paused the video', () => {
            const { player, store } = renderReady({ status: 'pause',
                time: 60 });

            expect(player.getPlayerState()).toBe(2);
            expect(player.getCurrentTime()).toBe(60);
            expect(muteLocal).not.toHaveBeenCalled();

            // The owner resumes it.
            flushSync(() => {
                store.dispatch({ type: UPDATE,
                    sharedVideo: { status: 'playing' } });
            });

            expect(player.getPlayerState()).toBe(1);
        });

        it('shows the thumbnail when the owner has paused the video at its beginning', () => {
            const { player } = renderReady({ status: 'pause',
                time: 0 });

            expect(player.getPlayerState()).toBe(5);
        });

        it('pauses when the owner pauses the video while the player is still loading', () => {
            const store = render(YoutubeVideoManager, { status: 'playing',
                time: 60 });
            const player = createYouTubePlayer();

            youtube.props.onReady({ target: player });
            flushSync(() => {
                store.dispatch({ type: UPDATE,
                    sharedVideo: { status: 'pause' } });
            });
            flushSync(() => player.load());

            expect(player.getPlayerState()).toBe(2);
        });

        it.each([ 'start', 'playing' ])('plays when the shared video is in the "%s" state', status => {
            const { player } = renderReady({ status,
                time: 0 });

            expect(player.getPlayerState()).toBe(1);
        });

        it('follows the shared muted state', () => {
            expect(renderReady({ muted: true,
                status: 'playing',
                time: 0 }).player.isMuted()).toBe(true);
        });

        it('plays for the owner', () => {
            const { player } = renderReady({ ownerId: LOCAL_ID,
                status: 'start',
                time: 0 });

            expect(player.getPlayerState()).toBe(1);
        });
    });

    describe('video file', () => {
        const getVideo = () => container.querySelector('video') as HTMLVideoElement;

        it('does not autoplay when the owner has paused the video', () => {
            const store = render(VideoManager, { status: 'pause',
                time: 60 });

            expect(getVideo().autoplay).toBe(false);
            expect(getVideo().currentTime).toBe(60);
            expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

            // The owner resumes it.
            flushSync(() => {
                store.dispatch({ type: UPDATE,
                    sharedVideo: { status: 'playing' } });
            });

            expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
        });

        it.each([
            [ 'a participant', REMOTE_ID, 'start' ],
            [ 'a participant', REMOTE_ID, 'playing' ],
            [ 'the owner', LOCAL_ID, 'start' ]
        ])('autoplays for %s (%s) in the "%s" state', (_who, ownerId, status) => {
            render(VideoManager, { ownerId,
                status,
                time: 0 });

            expect(getVideo().autoplay).toBe(true);
        });
    });
});
