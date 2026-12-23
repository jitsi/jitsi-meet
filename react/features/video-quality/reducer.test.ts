import { Reducer } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { SET_CONFIG } from '../base/config/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_MAX_RECEIVER_VIDEO_QUALITY_FOR_LARGE_VIDEO,
    SET_MAX_RECEIVER_VIDEO_QUALITY_FOR_SCREEN_SHARING_FILMSTRIP,
    SET_MAX_RECEIVER_VIDEO_QUALITY_FOR_STAGE_FILMSTRIP,
    SET_MAX_RECEIVER_VIDEO_QUALITY_FOR_TILE_VIEW,
    SET_MAX_RECEIVER_VIDEO_QUALITY_FOR_VERTICAL_FILMSTRIP,
    SET_PREFERRED_VIDEO_QUALITY
} from './actionTypes';
import { VIDEO_QUALITY_LEVELS } from './constants';
import './reducer';

const mocks = vi.hoisted(() => ({
    loggerError: vi.fn()
}));

vi.mock('../base/redux/PersistenceRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('./logger', () => ({ default: { error: mocks.loggerError } }));

type IVideoQualityState = IReduxState['features/video-quality'];
type IVideoQualityPersistedState = IReduxState['features/video-quality-persistent-storage'];

describe('Video Quality Reducer Unit Tests', () => {
    const reducer: Reducer<IVideoQualityState> = ReducerRegistry._elements['features/video-quality'];
    const persistedReducer: Reducer<IVideoQualityPersistedState>
        = ReducerRegistry._elements['features/video-quality-persistent-storage'];

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('registers both video-quality and persistent-storage reducers', () => {
        expect(reducer).toBeDefined();
        expect(persistedReducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toMatchObject({
            maxReceiverVideoQualityForLargeVideo: VIDEO_QUALITY_LEVELS.ULTRA,
            maxReceiverVideoQualityForScreenSharingFilmstrip: VIDEO_QUALITY_LEVELS.HIGH,
            maxReceiverVideoQualityForStageFilmstrip: VIDEO_QUALITY_LEVELS.HIGH,
            maxReceiverVideoQualityForTileView: VIDEO_QUALITY_LEVELS.STANDARD,
            maxReceiverVideoQualityForVerticalFilmstrip: VIDEO_QUALITY_LEVELS.LOW,
            preferredVideoQuality: VIDEO_QUALITY_LEVELS.ULTRA
        });
        expect(initial.minHeightForQualityLvl).toBeInstanceOf(Map);
        expect(Array.from(initial.minHeightForQualityLvl.entries())).toEqual([
            [ VIDEO_QUALITY_LEVELS.LOW, VIDEO_QUALITY_LEVELS.LOW ],
            [ VIDEO_QUALITY_LEVELS.STANDARD, VIDEO_QUALITY_LEVELS.STANDARD ],
            [ VIDEO_QUALITY_LEVELS.HIGH, VIDEO_QUALITY_LEVELS.HIGH ],
            [ VIDEO_QUALITY_LEVELS.ULTRA, VIDEO_QUALITY_LEVELS.ULTRA ]
        ]);
        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);

        const initialPersisted = persistedReducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initialPersisted).toEqual({});
        expect(persistedReducer(initialPersisted, { type: 'UNKNOWN_ACTION' })).toBe(initialPersisted);
    });

    describe('SET_CONFIG', () => {
        it('updates minHeightForQualityLvl when config mapping is valid', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const nextState = reducer(initial, {
                type: SET_CONFIG,
                config: {
                    videoQuality: {
                        minHeightForQualityLvl: {
                            200: 'low',
                            400: 'standard'
                        }
                    }
                }
            });

            expect(nextState).not.toBe(initial);
            expect(nextState.minHeightForQualityLvl.get(200)).toBe(VIDEO_QUALITY_LEVELS.LOW);
            expect(nextState.minHeightForQualityLvl.get(400)).toBe(VIDEO_QUALITY_LEVELS.STANDARD);
            expect(mocks.loggerError).not.toHaveBeenCalled();
        });

        it('keeps existing state and logs error when minHeightForQualityLvl is invalid', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const nextState = reducer(initial, {
                type: SET_CONFIG,
                config: {
                    videoQuality: {
                        minHeightForQualityLvl: {
                            [-10]: 'low'
                        }
                    }
                }
            });

            expect(nextState).toBe(initial);
            expect(mocks.loggerError).toHaveBeenCalledTimes(1);
        });

        it('keeps existing state without logging when minHeightForQualityLvl is absent', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const nextState = reducer(initial, {
                type: SET_CONFIG,
                config: {}
            });

            expect(nextState).toBe(initial);
            expect(mocks.loggerError).not.toHaveBeenCalled();
        });
    });

    describe('receiver max quality actions', () => {
        it.each([
            [ SET_MAX_RECEIVER_VIDEO_QUALITY_FOR_LARGE_VIDEO, 'maxReceiverVideoQualityForLargeVideo',
                VIDEO_QUALITY_LEVELS.HIGH ],
            [ SET_MAX_RECEIVER_VIDEO_QUALITY_FOR_SCREEN_SHARING_FILMSTRIP,
                'maxReceiverVideoQualityForScreenSharingFilmstrip', VIDEO_QUALITY_LEVELS.ULTRA ],
            [ SET_MAX_RECEIVER_VIDEO_QUALITY_FOR_STAGE_FILMSTRIP, 'maxReceiverVideoQualityForStageFilmstrip',
                VIDEO_QUALITY_LEVELS.STANDARD ],
            [ SET_MAX_RECEIVER_VIDEO_QUALITY_FOR_TILE_VIEW, 'maxReceiverVideoQualityForTileView',
                VIDEO_QUALITY_LEVELS.HIGH ],
            [ SET_MAX_RECEIVER_VIDEO_QUALITY_FOR_VERTICAL_FILMSTRIP, 'maxReceiverVideoQualityForVerticalFilmstrip',
                VIDEO_QUALITY_LEVELS.STANDARD ]
        ])('%s sets %s', (type, field, maxReceiverVideoQuality) => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const nextState = reducer(initial, {
                type,
                maxReceiverVideoQuality
            });

            expect(nextState[field as keyof IVideoQualityState]).toBe(maxReceiverVideoQuality);
        });
    });

    describe('SET_PREFERRED_VIDEO_QUALITY', () => {
        it('updates both active and persisted preferred video quality', () => {
            const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });
            const nextState = reducer(initial, {
                type: SET_PREFERRED_VIDEO_QUALITY,
                preferredVideoQuality: VIDEO_QUALITY_LEVELS.STANDARD
            });

            expect(nextState.preferredVideoQuality).toBe(VIDEO_QUALITY_LEVELS.STANDARD);

            const nextPersisted = persistedReducer({}, {
                type: SET_PREFERRED_VIDEO_QUALITY,
                preferredVideoQuality: VIDEO_QUALITY_LEVELS.STANDARD
            });

            expect(nextPersisted).toEqual({
                persistedPrefferedVideoQuality: VIDEO_QUALITY_LEVELS.STANDARD
            });
        });
    });
});
