import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MEDIA_TYPE } from '../base/media/constants';

import { getDuckedVolumeForParticipant, shouldDuckOriginalAudio } from './functions';

const listeners = vi.hoisted(() => [] as Array<(value: unknown, store: unknown) => void>);

vi.mock('../base/redux/StateListenerRegistry', () => {
    return {
        default: {
            register: (_selector: unknown, listener: (value: unknown, store: unknown) => void) => {
                listeners.push(listener);
            }
        }
    };
});

vi.mock('./middleware.any', () => {
    return {};
});

vi.mock('./functions', () => {
    return {
        getDuckedVolumeForParticipant: vi.fn(() => 0.15),
        shouldDuckOriginalAudio: vi.fn(() => false)
    };
});

import './middleware.native';

const createTrack = (id: string, participantId: string, options: { local?: boolean; mediaType?: string; } = {}) => {
    const setVolume = vi.fn();

    return {
        setVolume,
        track: {
            jitsiTrack: {
                getSourceName: () => `${participantId}-a0`,
                getTrack: () => {
                    return { id,
                        _setVolume: setVolume };
                }
            },
            local: options.local ?? false,
            mediaType: options.mediaType ?? MEDIA_TYPE.AUDIO,
            participantId
        }
    };
};

const run = (tracks: unknown[], participantsVolume: Record<string, number>) => {
    const store = {
        getState: () => {
            return {
                'features/base/tracks': tracks,
                'features/filmstrip': { participantsVolume }
            };
        }
    };

    listeners[0](undefined, store);
};

describe('native participant volume', () => {
    beforeEach(() => {
        vi.mocked(shouldDuckOriginalAudio).mockReturnValue(false);
    });

    it('applies the stored volume to a remote audio track that was never touched', () => {
        const { setVolume, track } = createTrack('t1', 'p1');

        run([ track ], { p1: 0 });

        expect(setVolume).toHaveBeenCalledWith(0);
    });

    it('applies the stored volume again when the track is replaced', () => {
        const first = createTrack('t2', 'p2');
        const second = createTrack('t3', 'p2');

        run([ first.track ], { p2: 3 });
        run([ second.track ], { p2: 3 });

        expect(first.setVolume).toHaveBeenCalledTimes(1);
        expect(second.setVolume).toHaveBeenCalledWith(3);
    });

    it('leaves tracks without a stored volume alone', () => {
        const { setVolume, track } = createTrack('t4', 'p3');

        run([ track ], {});

        expect(setVolume).not.toHaveBeenCalled();
    });

    it('skips local and video tracks', () => {
        const local = createTrack('t5', 'p4', { local: true });
        const video = createTrack('t6', 'p4', { mediaType: MEDIA_TYPE.VIDEO });

        run([ local.track, video.track ], { p4: 0.5 });

        expect(local.setVolume).not.toHaveBeenCalled();
        expect(video.setVolume).not.toHaveBeenCalled();
    });

    it('lets ducking win over the stored volume while ducked', () => {
        vi.mocked(shouldDuckOriginalAudio).mockReturnValue(true);
        vi.mocked(getDuckedVolumeForParticipant).mockReturnValue(0.15);
        const { setVolume, track } = createTrack('t8', 'p5');

        run([ track ], { p5: 4 });

        expect(setVolume).toHaveBeenCalledWith(0.15);
        expect(setVolume).not.toHaveBeenCalledWith(4);
    });
});
