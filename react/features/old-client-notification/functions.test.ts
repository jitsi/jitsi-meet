import { afterEach, describe, expect, it, vi } from 'vitest';

import { browser } from '../base/lib-jitsi-meet';

import { isOldJitsiMeetElectronApp } from './functions';

vi.mock('../base/lib-jitsi-meet', () => ({
    browser: {
        isElectron: vi.fn()
    }
}));

const mockedIsElectron = vi.mocked(browser.isElectron);

describe('old-client-notification functions', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.clearAllMocks();
    });

    it('returns false when not running in Electron', () => {
        mockedIsElectron.mockReturnValue(false);
        vi.stubGlobal('navigator', { userAgent: 'JitsiMeet/2020.1.0' });

        expect(isOldJitsiMeetElectronApp()).toBe(false);
    });

    it('returns true for Electron JitsiMeet major version below 2022', () => {
        mockedIsElectron.mockReturnValue(true);
        vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 JitsiMeet/2021.12.0' });

        expect(isOldJitsiMeetElectronApp()).toBe(true);
    });

    it('returns false for Electron JitsiMeet major version 2022 or newer', () => {
        mockedIsElectron.mockReturnValue(true);
        vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 JitsiMeet/2022.1.0' });

        expect(isOldJitsiMeetElectronApp()).toBe(false);
    });

    it('returns false when userAgent does not contain JitsiMeet version', () => {
        mockedIsElectron.mockReturnValue(true);
        vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 Electron/25.0.0' });

        expect(isOldJitsiMeetElectronApp()).toBe(false);
    });
});
