import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    mockGetFeatureFlag,
    mockGetNumberOfPartipantsForTileView,
    mockGetParticipantCount,
    mockGetPinnedParticipant,
    mockGetThumbnailMinHeight,
    mockGetTileDefaultAspectRatio,
    mockIsFollowMeActive,
    mockIsStageFilmstripAvailable,
    mockIsTileViewModeDisabled,
    mockIsTopPanelEnabled,
    mockIsVideoPlaying
} = vi.hoisted(() => ({
    mockGetFeatureFlag: vi.fn((_s: any, _f: any, def: boolean) => def),
    mockGetNumberOfPartipantsForTileView: vi.fn(() => 4),
    mockGetParticipantCount: vi.fn(() => 3),
    mockGetPinnedParticipant: vi.fn(() => undefined),
    mockGetThumbnailMinHeight: vi.fn(() => 100),
    mockGetTileDefaultAspectRatio: vi.fn(() => 16 / 9),
    mockIsFollowMeActive: vi.fn(() => false),
    mockIsStageFilmstripAvailable: vi.fn(() => false),
    mockIsTileViewModeDisabled: vi.fn(() => false),
    mockIsTopPanelEnabled: vi.fn(() => false),
    mockIsVideoPlaying: vi.fn(() => false)
}));

vi.mock('../base/flags/functions', () => ({
    getFeatureFlag: mockGetFeatureFlag
}));

vi.mock('../base/participants/actions', () => ({
    pinParticipant: vi.fn()
}));

vi.mock('../base/participants/functions', () => ({
    getParticipantCount: mockGetParticipantCount,
    getPinnedParticipant: mockGetPinnedParticipant
}));

vi.mock('../filmstrip/functions', () => ({
    isStageFilmstripAvailable: mockIsStageFilmstripAvailable,
    isTileViewModeDisabled: mockIsTileViewModeDisabled,
    isTopPanelEnabled: mockIsTopPanelEnabled
}));

vi.mock('../filmstrip/functions.web', () => ({
    getNumberOfPartipantsForTileView: mockGetNumberOfPartipantsForTileView,
    getThumbnailMinHeight: mockGetThumbnailMinHeight,
    getTileDefaultAspectRatio: mockGetTileDefaultAspectRatio,
    isStageFilmstripAvailable: mockIsStageFilmstripAvailable,
    isTileViewModeDisabled: mockIsTileViewModeDisabled,
    isTopPanelEnabled: mockIsTopPanelEnabled
}));

vi.mock('../follow-me/functions', () => ({
    isFollowMeActive: mockIsFollowMeActive
}));

vi.mock('../shared-video/functions', () => ({
    isVideoPlaying: mockIsVideoPlaying
}));

vi.mock('../video-quality/functions', () => ({
    getReceiverVideoQualityLevel: vi.fn()
}));

vi.mock('../video-quality/selector', () => ({
    getMinHeightForQualityLvlMap: vi.fn()
}));

import type { IReduxState } from '../app/types';

import { LAYOUTS } from './constants';
import {
    getAutoPinSetting,
    getCurrentLayout,
    getMaxColumnCount,
    getNotResponsiveTileViewGridDimensions,
    shouldDisplayTileView
} from './functions.web';

const createState = (overrides: {
    config?: Record<string, any>;
    etherpad?: Record<string, any>;
    filmstrip?: Record<string, any>;
    responsiveUi?: Record<string, any>;
    videoLayout?: Record<string, any>;
} = {}) => ({
    'features/base/config': overrides.config ?? {},
    'features/base/responsive-ui': overrides.responsiveUi ?? { videoSpaceWidth: 1200 },
    'features/etherpad': overrides.etherpad ?? { editing: false },
    'features/filmstrip': overrides.filmstrip ?? { activeParticipants: [] },
    'features/video-layout': overrides.videoLayout ?? {}
}) as unknown as IReduxState;

describe('video-layout functions', () => {
    beforeEach(() => {
        (globalThis as any).interfaceConfig = {
            AUTO_PIN_LATEST_SCREEN_SHARE: 'remote-only',
            VERTICAL_FILMSTRIP: true
        };
        mockIsTileViewModeDisabled.mockReturnValue(false);
        mockIsStageFilmstripAvailable.mockReturnValue(false);
        mockGetFeatureFlag.mockImplementation((_s: any, _f: any, def: boolean) => def);
        mockGetParticipantCount.mockReturnValue(3);
        mockGetPinnedParticipant.mockReturnValue(undefined);
        mockIsVideoPlaying.mockReturnValue(false);
        mockIsTopPanelEnabled.mockReturnValue(false);
        mockIsFollowMeActive.mockReturnValue(false);
        mockGetNumberOfPartipantsForTileView.mockReturnValue(4);
        mockGetThumbnailMinHeight.mockReturnValue(100);
        mockGetTileDefaultAspectRatio.mockReturnValue(16 / 9);
    });

    afterEach(() => {
        delete (globalThis as any).interfaceConfig;
        vi.clearAllMocks();
    });

    it('getAutoPinSetting reads AUTO_PIN_LATEST_SCREEN_SHARE from interfaceConfig', () => {
        expect(getAutoPinSetting()).toBe('remote-only');
        (globalThis as any).interfaceConfig.AUTO_PIN_LATEST_SCREEN_SHARE = false;
        expect(getAutoPinSetting()).toBe(false);
    });

    describe('shouldDisplayTileView', () => {
        it('returns false when tile view is disabled or 1-on-1 or normal-mode triggers are active', () => {
            expect(shouldDisplayTileView(createState())).toBe(true);

            mockIsTileViewModeDisabled.mockReturnValue(true);
            expect(shouldDisplayTileView(createState({ videoLayout: { tileViewEnabled: true } }))).toBe(false);
            mockIsTileViewModeDisabled.mockReturnValue(false);

            expect(shouldDisplayTileView(createState({ videoLayout: { tileViewEnabled: false } }))).toBe(false);
            expect(shouldDisplayTileView(createState({ config: { disableTileView: true } }))).toBe(false);

            mockGetParticipantCount.mockReturnValue(2);
            expect(shouldDisplayTileView(createState())).toBe(false);
            mockGetParticipantCount.mockReturnValue(3);

            expect(shouldDisplayTileView(createState({ etherpad: { editing: true } }))).toBe(false);
            expect(shouldDisplayTileView(createState({ config: { iAmRecorder: true } }))).toBe(false);

            mockGetPinnedParticipant.mockReturnValue({ id: 'p2' });
            expect(shouldDisplayTileView(createState())).toBe(false);
            mockGetPinnedParticipant.mockReturnValue(undefined);

            mockIsVideoPlaying.mockReturnValue(true);
            expect(shouldDisplayTileView(createState())).toBe(false);
            mockIsVideoPlaying.mockReturnValue(false);
        });

        it('exits tile view for remote screenshare in top-panel calls unless follow-me is active', () => {
            mockIsTopPanelEnabled.mockReturnValue(true);
            const state = createState({ videoLayout: { remoteScreenShares: [ 'p2' ] } });

            expect(shouldDisplayTileView(state)).toBe(false);

            mockIsFollowMeActive.mockReturnValue(true);
            expect(shouldDisplayTileView(state)).toBe(true);
        });
    });

    describe('getCurrentLayout', () => {
        it('returns TILE_VIEW, STAGE_FILMSTRIP_VIEW, VERTICAL_FILMSTRIP_VIEW, or HORIZONTAL_FILMSTRIP_VIEW', () => {
            expect(getCurrentLayout(createState())).toBe(LAYOUTS.TILE_VIEW);

            const nonTileState = createState({ videoLayout: { tileViewEnabled: false } });

            mockIsStageFilmstripAvailable.mockReturnValue(true);
            expect(getCurrentLayout(nonTileState)).toBe(LAYOUTS.STAGE_FILMSTRIP_VIEW);

            mockIsStageFilmstripAvailable.mockReturnValue(false);
            expect(getCurrentLayout(nonTileState)).toBe(LAYOUTS.VERTICAL_FILMSTRIP_VIEW);

            (globalThis as any).interfaceConfig.VERTICAL_FILMSTRIP = false;
            expect(getCurrentLayout(nonTileState)).toBe(LAYOUTS.HORIZONTAL_FILMSTRIP_VIEW);
        });
    });

    describe('getMaxColumnCount and getNotResponsiveTileViewGridDimensions', () => {
        it('clamps TILE_VIEW_MAX_COLUMNS when disableResponsiveTiles is true', () => {
            (globalThis as any).interfaceConfig.TILE_VIEW_MAX_COLUMNS = 99;
            expect(getMaxColumnCount(createState(), { disableResponsiveTiles: true })).toBe(7);

            (globalThis as any).interfaceConfig.TILE_VIEW_MAX_COLUMNS = 3;
            expect(getMaxColumnCount(createState(), { disableResponsiveTiles: false })).toBe(3);
        });

        it('computes responsive column count from width and thumbnail dimensions', () => {
            mockGetThumbnailMinHeight.mockReturnValue(100);
            // TILE_PORTRAIT_ASPECT_RATIO is 1 / 1.3 => 550 / (100 / 1.3) = 7.15 => 7 columns.
            expect(getMaxColumnCount(createState(), { width: 550 })).toBe(7);
            expect(getMaxColumnCount(createState(), { width: 350 })).toBe(4);
        });

        it('computes square-ish grid dimensions for regular tile view and stage filmstrip', () => {
            (globalThis as any).interfaceConfig.TILE_VIEW_MAX_COLUMNS = 5;
            mockGetNumberOfPartipantsForTileView.mockReturnValue(6);

            expect(getNotResponsiveTileViewGridDimensions(createState())).toEqual({
                columns: 3,
                minVisibleRows: 2,
                rows: 2
            });

            expect(getNotResponsiveTileViewGridDimensions(createState({
                filmstrip: { activeParticipants: [ { participantID: '1' }, { participantID: '2' } ] }
            }), true)).toEqual({
                columns: 2,
                minVisibleRows: 1,
                rows: 1
            });
        });
    });
});
