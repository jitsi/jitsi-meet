// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MIN_FILMSTRIP_RESIZE_WIDTH } from '../../filmstrip/constants';

import { isTouchDevice, shouldEnableResize } from './utils.web';

describe('base/environment/utils.web', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('isTouchDevice', () => {
        it.each([
            [ 0, false ],
            [ 1, true ],
            [ 5, true ]
        ])('handles %d touch points', (maxTouchPoints, expected) => {
            vi.stubGlobal('navigator', { maxTouchPoints });

            expect(isTouchDevice()).toBe(expected);
        });

        it('returns false when the browser does not expose touch points', () => {
            vi.stubGlobal('navigator', {});

            expect(isTouchDevice()).toBe(false);
        });
    });

    describe('shouldEnableResize', () => {
        it('ignores the window width on devices without touch', () => {
            vi.stubGlobal('navigator', { maxTouchPoints: 0 });
            vi.stubGlobal('innerWidth', 1);

            expect(shouldEnableResize()).toBe(true);
        });

        it.each([
            [ MIN_FILMSTRIP_RESIZE_WIDTH - 1, false ],
            [ MIN_FILMSTRIP_RESIZE_WIDTH, true ]
        ])('checks the window width of %d on touch devices', (innerWidth, expected) => {
            vi.stubGlobal('navigator', { maxTouchPoints: 5 });
            vi.stubGlobal('innerWidth', innerWidth);

            expect(shouldEnableResize()).toBe(expected);
        });
    });
});
