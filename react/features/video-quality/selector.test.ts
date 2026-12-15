import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { VIDEO_QUALITY_LEVELS } from './constants';
import { getMinHeightForQualityLvlMap, shouldDisplayVideoQualityLabel } from './selector';

const mocks = vi.hoisted(() => ({
    isNarrowScreenWithChatOpen: vi.fn(),
    shouldDisplayTileView: vi.fn()
}));

vi.mock('../base/responsive-ui/functions', () => ({
    isNarrowScreenWithChatOpen: mocks.isNarrowScreenWithChatOpen
}));
vi.mock('../video-layout/functions.any', () => ({
    shouldDisplayTileView: mocks.shouldDisplayTileView
}));

describe('Video Quality Selectors Unit Tests', () => {
    const mockState = {
        'features/video-quality': {
            minHeightForQualityLvl: new Map<number, number>([
                [ 180, VIDEO_QUALITY_LEVELS.LOW ],
                [ 720, VIDEO_QUALITY_LEVELS.HIGH ]
            ])
        }
    } as unknown as IReduxState;

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.shouldDisplayTileView.mockReturnValue(false);
        mocks.isNarrowScreenWithChatOpen.mockReturnValue(false);
        vi.stubGlobal('interfaceConfig', { VIDEO_QUALITY_LABEL_DISABLED: false });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('getMinHeightForQualityLvlMap returns the configured map from state', () => {
        expect(getMinHeightForQualityLvlMap(mockState)).toBe(mockState['features/video-quality'].minHeightForQualityLvl);
    });

    describe('shouldDisplayVideoQualityLabel', () => {
        it('returns true when tile view is off, label is enabled, and screen is not narrow with chat open', () => {
            expect(shouldDisplayVideoQualityLabel(mockState)).toBe(true);
        });

        it.each([
            [ 'tile view is active', true, false, false ],
            [ 'VIDEO_QUALITY_LABEL_DISABLED is true in interfaceConfig', false, true, false ],
            [ 'screen is narrow with chat open', false, false, true ]
        ])('returns false when %s', (_, tileView, labelDisabled, narrowChatOpen) => {
            mocks.shouldDisplayTileView.mockReturnValue(tileView);
            mocks.isNarrowScreenWithChatOpen.mockReturnValue(narrowChatOpen);
            vi.stubGlobal('interfaceConfig', { VIDEO_QUALITY_LABEL_DISABLED: labelDisabled });

            expect(shouldDisplayVideoQualityLabel(mockState)).toBe(false);
        });
    });
});
