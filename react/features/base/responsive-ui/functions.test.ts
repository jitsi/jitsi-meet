import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';
import { isMobileBrowser } from '../environment/utils';

import { SMALL_DESKTOP_WIDTH } from './constants';
import { isNarrowScreenWithChatOpen } from './functions';

vi.mock('../environment/utils', () => ({
    isMobileBrowser: vi.fn()
}));

const mockedIsMobileBrowser = vi.mocked(isMobileBrowser);

describe('responsive-ui functions', () => {
    it('returns true on desktop when chat is open and width + SMALL_DESKTOP_WIDTH exceeds clientWidth', () => {
        mockedIsMobileBrowser.mockReturnValue(false);
        const state = {
            'features/base/responsive-ui': { clientWidth: SMALL_DESKTOP_WIDTH + 200 },
            'features/chat': {
                isOpen: true,
                width: { current: 250 }
            }
        } as unknown as IReduxState;

        expect(isNarrowScreenWithChatOpen(state)).toBe(true);
    });

    it('returns false on desktop when clientWidth is large enough', () => {
        mockedIsMobileBrowser.mockReturnValue(false);
        const state = {
            'features/base/responsive-ui': { clientWidth: SMALL_DESKTOP_WIDTH + 300 },
            'features/chat': {
                isOpen: true,
                width: { current: 250 }
            }
        } as unknown as IReduxState;

        expect(isNarrowScreenWithChatOpen(state)).toBe(false);
    });

    it('returns false on desktop when width + SMALL_DESKTOP_WIDTH equals clientWidth', () => {
        mockedIsMobileBrowser.mockReturnValue(false);
        const state = {
            'features/base/responsive-ui': { clientWidth: SMALL_DESKTOP_WIDTH + 250 },
            'features/chat': {
                isOpen: true,
                width: { current: 250 }
            }
        } as unknown as IReduxState;

        expect(isNarrowScreenWithChatOpen(state)).toBe(false);
    });

    it('returns false when chat is closed', () => {
        mockedIsMobileBrowser.mockReturnValue(false);
        const state = {
            'features/base/responsive-ui': { clientWidth: 400 },
            'features/chat': {
                isOpen: false,
                width: { current: 300 }
            }
        } as unknown as IReduxState;

        expect(isNarrowScreenWithChatOpen(state)).toBe(false);
    });

    it('returns false on mobile browsers even when chat is open and screen is narrow', () => {
        mockedIsMobileBrowser.mockReturnValue(true);
        const state = {
            'features/base/responsive-ui': { clientWidth: 400 },
            'features/chat': {
                isOpen: true,
                width: { current: 300 }
            }
        } as unknown as IReduxState;

        expect(isNarrowScreenWithChatOpen(state)).toBe(false);
    });
});
