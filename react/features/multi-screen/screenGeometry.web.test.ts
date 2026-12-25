import { describe, expect, it, vi } from 'vitest';

import { UI_SECOND_SCREEN_ID_PREFIX } from './constants';
import {
    computeFeatures,
    getExternalScreenIndices,
    getGalleryGridDimensions,
    getTargetScreen,
    mintSecondScreenId,
    placeSecondScreenWindow
} from './screenGeometry.web';

const makeScreen = (left: number, top: number, width = 1920, height = 1080) =>
    ({ height, left, top, width }) as ScreenDetailed;

describe('multi-screen screenGeometry.web', () => {
    it('getGalleryGridDimensions returns square-ish dimensions capped by maxColumns', () => {
        expect(getGalleryGridDimensions(0, 4)).toEqual({ columns: 1, rows: 1 });
        expect(getGalleryGridDimensions(1, 4)).toEqual({ columns: 1, rows: 1 });
        expect(getGalleryGridDimensions(6, 4)).toEqual({ columns: 3, rows: 2 });
        expect(getGalleryGridDimensions(10, 2)).toEqual({ columns: 2, rows: 5 });
    });

    it('getExternalScreenIndices excludes screens sharing origin with currentScreen', () => {
        const s0 = makeScreen(0, 0);
        const s1 = makeScreen(1920, 0);
        const s2 = makeScreen(0, 1080);

        expect(getExternalScreenIndices({
            currentScreen: s0,
            screens: [ s0, s1, s2 ]
        } as unknown as ScreenDetails)).toEqual([ 1, 2 ]);
    });

    it('mintSecondScreenId picks the lowest unused numeric suffix', () => {
        expect(mintSecondScreenId({})).toBe(`${UI_SECOND_SCREEN_ID_PREFIX}0`);
        expect(mintSecondScreenId({
            [`${UI_SECOND_SCREEN_ID_PREFIX}0`]: {} as any,
            [`${UI_SECOND_SCREEN_ID_PREFIX}2`]: {} as any
        })).toBe(`${UI_SECOND_SCREEN_ID_PREFIX}1`);
    });

    it('getTargetScreen, computeFeatures, and placeSecondScreenWindow select and apply target bounds', () => {
        const primary = makeScreen(0, 0, 1440, 900);
        const external = makeScreen(1440, 0, 1920, 1080);
        const details = {
            currentScreen: primary,
            screens: [ primary, external ]
        } as unknown as ScreenDetails;

        expect(getTargetScreen(details, 0)).toBe(primary);
        expect(getTargetScreen(details)).toBe(external);
        expect(computeFeatures(details)).toBe('popup,left=1440,top=0,width=1920,height=1080');

        const win = { moveTo: vi.fn(), resizeTo: vi.fn() } as unknown as Window;

        placeSecondScreenWindow(win, details, 1);
        expect(win.moveTo).toHaveBeenCalledWith(1440, 0);
        expect(win.resizeTo).toHaveBeenCalledWith(1920, 1080);
    });
});
