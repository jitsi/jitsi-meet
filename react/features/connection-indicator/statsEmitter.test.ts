import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IJitsiConference } from '../base/conference/reducer';

import statsEmitter from './statsEmitter';

vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConnectionQualityEvents: {
        LOCAL_STATS_UPDATED: 'local-stats',
        REMOTE_STATS_UPDATED: 'remote-stats'
    }
}));
vi.mock('../base/tracks/actions.any', () => ({
    trackCodecChanged: (jitsiTrack: object, codec: string) => {
        return {
            codec,
            jitsiTrack,
            type: 'TRACK_CODEC_CHANGED'
        };
    }
}));
vi.mock('../base/tracks/functions.any', () => ({
    getLocalTracks: (tracks: any[]) => tracks.filter(({ jitsiTrack, local }) => local && jitsiTrack)
}));

describe('connection-indicator/statsEmitter', () => {
    const subscriptions: Array<[ string, Function ]> = [];
    let emitLocal: Function;
    let emitRemote: Function;

    const subscribe = (id: string, callback: Function = vi.fn()) => {
        statsEmitter.subscribeToClientStats(id, callback);
        subscriptions.push([ id, callback ]);

        return callback;
    };

    beforeEach(() => {
        const handlers: Record<string, Function> = {};

        statsEmitter.startListeningForStats({
            myUserId: () => 'local',
            on: (event: string, handler: Function) => {
                handlers[event] = handler;
            }
        } as unknown as IJitsiConference);
        emitLocal = handlers['local-stats'];
        emitRemote = handlers['remote-stats'];
    });

    afterEach(() => {
        subscriptions.splice(0).forEach(([ id, callback ]) => statsEmitter.unsubscribeToClientStats(id, callback));
        vi.unstubAllGlobals();
    });

    describe('subscriptions', () => {
        it('notifies only the subscribers of the user', () => {
            const stats = { bandwidth: 1 };
            const first = subscribe('alice');
            const second = subscribe('alice');
            const other = subscribe('bob');

            emitRemote('alice', stats);

            expect(first).toHaveBeenCalledExactlyOnceWith(stats);
            expect(second).toHaveBeenCalledExactlyOnceWith(stats);
            expect(other).not.toHaveBeenCalled();
        });

        it('defaults missing stats to an empty object', () => {
            const callback = subscribe('alice');

            emitRemote('alice');

            expect(callback).toHaveBeenCalledExactlyOnceWith({});
        });

        it('keeps the remaining subscribers after one unsubscribes', () => {
            const removed = subscribe('alice');
            const kept = subscribe('alice');

            statsEmitter.unsubscribeToClientStats('alice', removed);
            emitRemote('alice', {});

            expect(removed).not.toHaveBeenCalled();
            expect(kept).toHaveBeenCalledTimes(1);
        });

        it('notifies everyone when a subscriber unsubscribes from within its callback', () => {
            const once: Function = vi.fn(() => statsEmitter.unsubscribeToClientStats('alice', once));

            subscribe('alice', once);
            const other = subscribe('alice');

            emitRemote('alice', {});
            emitRemote('alice', {});

            expect(once).toHaveBeenCalledTimes(1);
            expect(other).toHaveBeenCalledTimes(2);
        });

        it('ignores a missing id and unknown users', () => {
            const callback = vi.fn();

            statsEmitter.subscribeToClientStats(undefined, callback);
            statsEmitter.unsubscribeToClientStats('unknown', callback);

            expect(() => emitRemote('unknown', {})).not.toThrow();
            expect(callback).not.toHaveBeenCalled();
        });
    });

    describe('local stats', () => {
        it('replaces the maps with the values of the local user without mutating the stats', () => {
            const stats = Object.freeze({
                bandwidth: 1,
                codec: Object.freeze({ local: {} }),
                framerate: Object.freeze({
                    alice: { 1: 15 },
                    local: { 2: 30 }
                }),
                resolution: Object.freeze({ local: { 2: { height: 720 } } })
            });
            const callback = subscribe('local');

            emitLocal(stats);

            expect(callback).toHaveBeenCalledExactlyOnceWith({
                bandwidth: 1,
                codec: {},
                framerate: { 2: 30 },
                resolution: { 2: { height: 720 } }
            });
        });

        it('forwards only the available stats to every remote user once', () => {
            const alice = subscribe('alice');
            const bob = subscribe('bob');
            const carol = subscribe('carol');

            emitLocal({
                bandwidth: 1,
                codec: { alice: { 1: { video: 'VP9' } } },
                framerate: {
                    alice: { 1: 15 },
                    local: { 2: 30 }
                },
                resolution: { bob: { 3: { height: 180 } } }
            });

            expect(alice).toHaveBeenCalledExactlyOnceWith({
                codec: { 1: { video: 'VP9' } },
                framerate: { 1: 15 }
            });
            expect(bob).toHaveBeenCalledExactlyOnceWith({ resolution: { 3: { height: 180 } } });
            expect(carol).not.toHaveBeenCalled();
        });

        it('supports stats without any of the maps', () => {
            const callback = subscribe('local');

            emitLocal({ bandwidth: 1 });

            expect(callback).toHaveBeenCalledExactlyOnceWith({
                bandwidth: 1,
                codec: undefined,
                framerate: undefined,
                resolution: undefined
            });
        });
    });

    describe('local codecs', () => {
        const createTrack = (ssrc: number | undefined, codec?: string, local = true) => {
            return {
                codec,
                jitsiTrack: { getSsrc: () => ssrc },
                local
            };
        };
        const updateCodecs = (tracks: object[], codecs: object) => {
            const dispatch = vi.fn();

            vi.stubGlobal('APP', {
                store: {
                    dispatch,
                    getState: () => {
                        return { 'features/base/tracks': tracks };
                    }
                }
            });
            emitLocal({ codec: { local: codecs } });

            return dispatch;
        };

        it('updates the tracks whose codec changed', () => {
            const audio = createTrack(1);
            const video = createTrack(2, 'VP8');
            const unchanged = createTrack(3, 'AV1');

            expect(updateCodecs([ audio, video, unchanged ], {
                1: { audio: 'opus' },
                2: { video: 'VP9' },
                3: { video: 'AV1' }
            }).mock.calls).toStrictEqual([
                [ {
                    codec: 'opus',
                    jitsiTrack: audio.jitsiTrack,
                    type: 'TRACK_CODEC_CHANGED'
                } ],
                [ {
                    codec: 'VP9',
                    jitsiTrack: video.jitsiTrack,
                    type: 'TRACK_CODEC_CHANGED'
                } ]
            ]);
        });

        it.each([
            [ 'are remote', createTrack(1, undefined, false) ],
            [ 'have no SSRC yet', createTrack(undefined) ],
            [ 'are not part of the stats', createTrack(9) ]
        ])('ignores tracks which %s', (_, track) => {
            expect(updateCodecs([ track ], { 1: { audio: 'opus' } })).not.toHaveBeenCalled();
        });
    });
});
