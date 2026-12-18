import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import { pinParticipant } from '../base/participants/actions';
import { FakeParticipant } from '../base/participants/types';
import { VIDEO_QUALITY_LEVELS } from '../video-quality/constants';

import { LAYOUTS } from './constants';
import {
    getAutoPinSetting,
    getCurrentLayout,
    getVideoQualityForLargeVideo,
    getVideoQualityForResizableFilmstripThumbnails,
    getVideoQualityForScreenSharingFilmstrip,
    getVideoQualityForStageThumbnails,
    isLayoutTileView,
    shouldDisplayTileView,
    updateAutoPinnedParticipant
} from './functions.any';

const mocks = vi.hoisted(() => ({
    getFeatureFlag: vi.fn(),
    getMinHeightForQualityLvlMap: vi.fn(),
    getParticipantCount: vi.fn(),
    getPinnedParticipant: vi.fn(),
    getReceiverVideoQualityLevel: vi.fn(),
    isFollowMeActive: vi.fn(),
    isStageFilmstripAvailable: vi.fn(),
    isTileViewModeDisabled: vi.fn(),
    isTopPanelEnabled: vi.fn(),
    isVideoPlaying: vi.fn()
}));

vi.mock('../base/flags/functions', () => ({
    getFeatureFlag: mocks.getFeatureFlag
}));

vi.mock('../base/participants/functions', () => ({
    getParticipantCount: mocks.getParticipantCount,
    getPinnedParticipant: mocks.getPinnedParticipant
}));

vi.mock('../filmstrip/functions', () => ({
    isStageFilmstripAvailable: mocks.isStageFilmstripAvailable,
    isTileViewModeDisabled: mocks.isTileViewModeDisabled,
    isTopPanelEnabled: mocks.isTopPanelEnabled
}));

vi.mock('../follow-me/functions', () => ({
    isFollowMeActive: mocks.isFollowMeActive
}));

vi.mock('../shared-video/functions', () => ({
    isVideoPlaying: mocks.isVideoPlaying
}));

vi.mock('../video-quality/functions', () => ({
    getReceiverVideoQualityLevel: mocks.getReceiverVideoQualityLevel
}));

vi.mock('../video-quality/selector', () => ({
    getMinHeightForQualityLvlMap: mocks.getMinHeightForQualityLvlMap
}));

vi.mock('./logger', () => ({
    default: {
        debug: vi.fn()
    }
}));

interface IStateOverrides {
    disableTileView?: boolean;
    etherpadEditing?: boolean;
    iAmRecorder?: boolean;
    remoteScreenShares?: string[];
    tileViewEnabled?: boolean;
}

/**
 * Builds a minimal Redux state for testing video-layout functions.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    return {
        'features/base/config': {
            disableTileView: overrides.disableTileView ?? false,
            iAmRecorder: overrides.iAmRecorder ?? false
        },
        'features/etherpad': {
            editing: overrides.etherpadEditing ?? false
        },
        'features/video-layout': {
            carMode: false,
            remoteScreenShares: overrides.remoteScreenShares ?? [],
            tileViewEnabled: overrides.tileViewEnabled
        }
    } as unknown as IReduxState;
}

describe('Video Layout Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('interfaceConfig', {
            AUTO_PIN_LATEST_SCREEN_SHARE: 'remote-only',
            VERTICAL_FILMSTRIP: true
        });
        vi.stubGlobal('navigator', { product: 'Gecko' });
        mocks.getFeatureFlag.mockReturnValue(true);
        mocks.getMinHeightForQualityLvlMap.mockReturnValue(new Map());
        mocks.getParticipantCount.mockReturnValue(3);
        mocks.getPinnedParticipant.mockReturnValue(undefined);
        mocks.getReceiverVideoQualityLevel.mockReturnValue(VIDEO_QUALITY_LEVELS.STANDARD);
        mocks.isFollowMeActive.mockReturnValue(false);
        mocks.isStageFilmstripAvailable.mockReturnValue(false);
        mocks.isTileViewModeDisabled.mockReturnValue(false);
        mocks.isTopPanelEnabled.mockReturnValue(false);
        mocks.isVideoPlaying.mockReturnValue(false);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('getAutoPinSetting', () => {
        it('returns interfaceConfig.AUTO_PIN_LATEST_SCREEN_SHARE when defined', () => {
            vi.stubGlobal('interfaceConfig', { AUTO_PIN_LATEST_SCREEN_SHARE: false });
            expect(getAutoPinSetting()).toBe(false);
        });

        it('falls back to remote-only when interfaceConfig is not an object', () => {
            vi.stubGlobal('interfaceConfig', undefined);
            expect(getAutoPinSetting()).toBe('remote-only');
        });
    });

    describe('shouldDisplayTileView', () => {
        it('returns false when tile view mode is disabled', () => {
            mocks.isTileViewModeDisabled.mockReturnValueOnce(true);
            expect(shouldDisplayTileView(makeState({ tileViewEnabled: true }))).toBe(false);
        });

        it('honors explicit tileViewEnabled state when defined', () => {
            expect(shouldDisplayTileView(makeState({ tileViewEnabled: true }))).toBe(true);
            expect(shouldDisplayTileView(makeState({ tileViewEnabled: false }))).toBe(false);
        });

        it('returns false when disableTileView config or TILE_VIEW_ENABLED flag is off', () => {
            expect(shouldDisplayTileView(makeState({ disableTileView: true }))).toBe(false);

            mocks.getFeatureFlag.mockReturnValueOnce(false);
            expect(shouldDisplayTileView(makeState())).toBe(false);
        });

        it('returns true in a multi-participant call with no normal-mode blockers', () => {
            expect(shouldDisplayTileView(makeState())).toBe(true);
        });

        it('returns false for 1-on-1 calls', () => {
            mocks.getParticipantCount.mockReturnValueOnce(2);
            expect(shouldDisplayTileView(makeState())).toBe(false);
        });

        it('returns false when etherpad is being edited', () => {
            expect(shouldDisplayTileView(makeState({ etherpadEditing: true }))).toBe(false);
        });

        it('returns false for recorder', () => {
            expect(shouldDisplayTileView(makeState({ iAmRecorder: true }))).toBe(false);
        });

        it('returns false when a participant is pinned', () => {
            mocks.getPinnedParticipant.mockReturnValueOnce({ id: 'p2' });
            expect(shouldDisplayTileView(makeState())).toBe(false);
        });

        it('returns false when shared video is playing', () => {
            mocks.isVideoPlaying.mockReturnValueOnce(true);
            expect(shouldDisplayTileView(makeState())).toBe(false);
        });

        it('exits tile view for remote screenshare in large calls unless Follow Me is active', () => {
            mocks.isTopPanelEnabled.mockReturnValue(true);

            expect(shouldDisplayTileView(makeState({ remoteScreenShares: [ 'ss-1' ] }))).toBe(false);

            mocks.isFollowMeActive.mockReturnValueOnce(true);
            expect(shouldDisplayTileView(makeState({ remoteScreenShares: [ 'ss-1' ] }))).toBe(true);
        });

        it('keeps tile view for remote screenshare when top panel is disabled', () => {
            mocks.isTopPanelEnabled.mockReturnValue(false);

            expect(shouldDisplayTileView(makeState({ remoteScreenShares: [ 'ss-1' ] }))).toBe(true);
        });

        it('keeps tile view for remote screenshare when AUTO_PIN_LATEST_SCREEN_SHARE is false', () => {
            mocks.isTopPanelEnabled.mockReturnValue(true);
            vi.stubGlobal('interfaceConfig', {
                AUTO_PIN_LATEST_SCREEN_SHARE: false,
                VERTICAL_FILMSTRIP: true
            });

            expect(shouldDisplayTileView(makeState({ remoteScreenShares: [ 'ss-1' ] }))).toBe(true);
        });
    });

    describe('getCurrentLayout and isLayoutTileView', () => {
        it('returns undefined on ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });
            expect(getCurrentLayout(makeState())).toBeUndefined();
        });

        it('returns TILE_VIEW and isLayoutTileView true when tile view is active', () => {
            const state = makeState({ tileViewEnabled: true });

            expect(getCurrentLayout(state)).toBe(LAYOUTS.TILE_VIEW);
            expect(isLayoutTileView(state)).toBe(true);
        });

        it('returns STAGE_FILMSTRIP_VIEW or VERTICAL_FILMSTRIP_VIEW when VERTICAL_FILMSTRIP is true', () => {
            const state = makeState({ tileViewEnabled: false });

            mocks.isStageFilmstripAvailable.mockReturnValueOnce(true);
            expect(getCurrentLayout(state)).toBe(LAYOUTS.STAGE_FILMSTRIP_VIEW);
            expect(mocks.isStageFilmstripAvailable).toHaveBeenCalledWith(state, 2);

            mocks.isStageFilmstripAvailable.mockReturnValueOnce(false);
            expect(getCurrentLayout(state)).toBe(LAYOUTS.VERTICAL_FILMSTRIP_VIEW);
            expect(mocks.isStageFilmstripAvailable).toHaveBeenCalledWith(state, 2);
        });

        it('returns HORIZONTAL_FILMSTRIP_VIEW when VERTICAL_FILMSTRIP is false', () => {
            vi.stubGlobal('interfaceConfig', { VERTICAL_FILMSTRIP: false });
            const state = makeState({ tileViewEnabled: false });

            expect(getCurrentLayout(state)).toBe(LAYOUTS.HORIZONTAL_FILMSTRIP_VIEW);
            expect(isLayoutTileView(state)).toBe(false);
        });
    });

    describe('updateAutoPinnedParticipant', () => {
        it('skips auto-pinning when pinned participant is a non-screenshare virtual participant', () => {
            const dispatch = vi.fn();

            mocks.getPinnedParticipant.mockReturnValueOnce({
                fakeParticipant: FakeParticipant.SharedVideo,
                id: 'shared-video'
            });

            updateAutoPinnedParticipant([], [ 'ss-1' ], {
                dispatch,
                getState: makeState as unknown as IStore['getState']
            });

            expect(dispatch).not.toHaveBeenCalled();
        });

        it('unpins when currentScreenShares is empty and pinned participant was a screenshare', () => {
            const dispatch = vi.fn();

            mocks.getPinnedParticipant.mockReturnValueOnce({
                fakeParticipant: FakeParticipant.RemoteScreenShare,
                id: 'ss-1'
            });

            updateAutoPinnedParticipant([ 'ss-1' ], [], {
                dispatch,
                getState: makeState as unknown as IStore['getState']
            });

            expect(dispatch).toHaveBeenCalledWith(pinParticipant(null));
            expect(dispatch).toHaveBeenCalledTimes(1);
        });

        it('restores previous non-screenshare pinned participant when screenshare ends', () => {
            const dispatch = vi.fn();

            mocks.getPinnedParticipant.mockReturnValueOnce({ id: 'user-1' });

            updateAutoPinnedParticipant([ 'ss-1' ], [], {
                dispatch,
                getState: makeState as unknown as IStore['getState']
            });

            expect(dispatch).toHaveBeenCalledWith(pinParticipant('user-1'));
            expect(dispatch).toHaveBeenCalledTimes(1);
        });

        it('pins latest screen share participant when not already pinned', () => {
            const dispatch = vi.fn();

            mocks.getPinnedParticipant.mockReturnValueOnce({ id: 'ss-1' });

            updateAutoPinnedParticipant([ 'ss-1' ], [ 'ss-1', 'ss-2' ], {
                dispatch,
                getState: makeState as unknown as IStore['getState']
            });

            expect(dispatch).toHaveBeenCalledWith(pinParticipant('ss-2'));
            expect(dispatch).toHaveBeenCalledTimes(1);
        });

        it('does not re-pin when latest screen share is already pinned', () => {
            const dispatch = vi.fn();

            mocks.getPinnedParticipant.mockReturnValueOnce({ id: 'ss-2' });

            updateAutoPinnedParticipant([ 'ss-1' ], [ 'ss-1', 'ss-2' ], {
                dispatch,
                getState: makeState as unknown as IStore['getState']
            });

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('video quality helpers', () => {
        it('getVideoQualityForLargeVideo maps height to quality levels and clamps to ULTRA', () => {
            expect(getVideoQualityForLargeVideo(0)).toBe(VIDEO_QUALITY_LEVELS.LOW);
            expect(getVideoQualityForLargeVideo(180)).toBe(VIDEO_QUALITY_LEVELS.LOW);
            expect(getVideoQualityForLargeVideo(360)).toBe(VIDEO_QUALITY_LEVELS.STANDARD);
            expect(getVideoQualityForLargeVideo(720)).toBe(VIDEO_QUALITY_LEVELS.HIGH);
            expect(getVideoQualityForLargeVideo(4000)).toBe(VIDEO_QUALITY_LEVELS.ULTRA);
        });

        it('thumbnail quality helpers return LOW when height is 0 and delegate otherwise', () => {
            const state = makeState();
            const map = new Map([ [ 180, VIDEO_QUALITY_LEVELS.LOW ] ]);

            mocks.getMinHeightForQualityLvlMap.mockReturnValue(map);
            mocks.getReceiverVideoQualityLevel.mockReturnValue(VIDEO_QUALITY_LEVELS.HIGH);

            expect(getVideoQualityForResizableFilmstripThumbnails(0, state)).toBe(VIDEO_QUALITY_LEVELS.LOW);
            expect(getVideoQualityForScreenSharingFilmstrip(0, state)).toBe(VIDEO_QUALITY_LEVELS.LOW);
            expect(getVideoQualityForStageThumbnails(0, state)).toBe(VIDEO_QUALITY_LEVELS.LOW);

            expect(getVideoQualityForResizableFilmstripThumbnails(240, state)).toBe(VIDEO_QUALITY_LEVELS.HIGH);
            expect(getVideoQualityForScreenSharingFilmstrip(300, state)).toBe(VIDEO_QUALITY_LEVELS.HIGH);
            expect(getVideoQualityForStageThumbnails(400, state)).toBe(VIDEO_QUALITY_LEVELS.HIGH);

            expect(mocks.getReceiverVideoQualityLevel).toHaveBeenCalledWith(240, map);
            expect(mocks.getReceiverVideoQualityLevel).toHaveBeenCalledWith(300, map);
            expect(mocks.getReceiverVideoQualityLevel).toHaveBeenCalledWith(400, map);
        });
    });
});
