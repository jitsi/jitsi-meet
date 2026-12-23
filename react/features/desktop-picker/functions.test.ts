import { afterEach, describe, expect, it, vi } from 'vitest';

import { _separateSourcesByType, obtainDesktopSources } from './functions';
import logger from './logger';

vi.mock('./logger', () => ({
    default: {
        error: vi.fn()
    }
}));

describe('desktop-picker functions', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('separates sources into screen and window arrays and ignores unknown types', () => {
        const screen1 = { id: 'screen:0:0' };
        const window1 = { id: 'window:123:0' };
        const unknown = { id: 'tab:99:0' };

        expect(_separateSourcesByType([ screen1, window1, unknown ])).toStrictEqual({
            screen: [ screen1 ],
            window: [ window1 ]
        });
    });

    it('returns empty arrays when called with no arguments or an empty list', () => {
        expect(_separateSourcesByType()).toStrictEqual({
            screen: [],
            window: []
        });
        expect(_separateSourcesByType([])).toStrictEqual({
            screen: [],
            window: []
        });
    });

    it('obtains and separates desktop sources from APP.API.requestDesktopSources', async () => {
        const screen = { id: 'screen:1:0' };
        const requestDesktopSources = vi.fn().mockResolvedValue({ sources: [ screen ] });

        vi.stubGlobal('APP', { API: { requestDesktopSources } });

        const result = await obtainDesktopSources({ types: [ 'screen', 'window' ] });

        expect(requestDesktopSources).toHaveBeenCalledWith({ types: [ 'screen', 'window' ] });
        expect(result).toStrictEqual({
            screen: [ screen ],
            window: []
        });
    });

    it('returns null when APP.API.requestDesktopSources resolves with an error', async () => {
        const requestDesktopSources = vi.fn().mockResolvedValue({ error: new Error('denied') });

        vi.stubGlobal('APP', { API: { requestDesktopSources } });

        expect(await obtainDesktopSources({ types: [ 'screen' ] })).toBeNull();
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('denied'));
    });
});
