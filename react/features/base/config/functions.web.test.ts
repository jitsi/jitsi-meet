// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

const { mockIsCollectingLocalStats, mockJitsiMeetJS } = vi.hoisted(() => {
    (globalThis as any).interfaceConfig = {};
    const fn = vi.fn(() => true);

    return {
        mockIsCollectingLocalStats: fn,
        mockJitsiMeetJS: {
            errors: { conference: {}, connection: {} },
            events: { conference: {}, connection: {}, track: {} },
            isCollectingLocalStats: fn,
            util: { browser: {} }
        }
    };
});

vi.mock('../../prejoin/functions', () => ({}));
vi.mock('../../prejoin/functions.web', () => ({}));
vi.mock('../../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../../modules/UI/videolayout/VideoContainer', () => ({}));

vi.mock('../environment/environment', () => ({}));

vi.mock('../i18n/i18next', () => ({
    default: {
        t: (k: string) => k,
        on: vi.fn(),
        changeLanguage: vi.fn()
    }
}));

vi.mock('../lib-jitsi-meet', () => ({
    default: mockJitsiMeetJS,
    JitsiRecordingConstants: {
        mode: { FILE: 'file', STREAM: 'stream' },
        status: { OFF: 'off', PENDING: 'pending', ON: 'on' }
    },
    JitsiTrackErrors: {
        CONSTRAINT_FAILED: 'gum.constraint_failed',
        NOT_FOUND: 'gum.not_found',
        PERMISSION_DENIED: 'gum.permission_denied'
    }
}));

vi.mock('../lib-jitsi-meet/_', () => ({ default: mockJitsiMeetJS }));
vi.mock('../lib-jitsi-meet/_.web', () => ({ default: mockJitsiMeetJS }));

import type { IReduxState } from '../../app/types';

import type { IDeeplinkingConfig } from './configType';
import { _setDeeplinkingDefaults, areAudioLevelsEnabled, getReplaceParticipant } from './functions.web';

const createState = (config: Record<string, any> = {}) => ({
    'features/base/config': config
}) as unknown as IReduxState;

describe('base/config functions.web', () => {
    describe('getReplaceParticipant', () => {
        it('returns replaceParticipant from config state', () => {
            expect(getReplaceParticipant(createState({ replaceParticipant: 'p-123' }))).toBe('p-123');
            expect(getReplaceParticipant(createState({}))).toBeUndefined();
        });
    });

    describe('areAudioLevelsEnabled', () => {
        it('returns true only when disableAudioLevels is falsy and JitsiMeetJS.isCollectingLocalStats is true', () => {
            mockIsCollectingLocalStats.mockReturnValue(true);
            expect(areAudioLevelsEnabled(createState({ disableAudioLevels: false }))).toBe(true);
            expect(areAudioLevelsEnabled(createState({ disableAudioLevels: true }))).toBe(false);

            mockIsCollectingLocalStats.mockReturnValue(false);
            expect(areAudioLevelsEnabled(createState({ disableAudioLevels: false }))).toBe(false);
        });
    });

    describe('_setDeeplinkingDefaults', () => {
        it('populates default desktop, android, and ios fields without overwriting custom values', () => {
            const deeplinking: IDeeplinkingConfig = {
                desktop: {
                    appName: 'Custom Desktop',
                    appScheme: '',
                    download: {
                        windows: 'https://custom.example.com/app.exe'
                    }
                },
                android: {
                    appName: 'Custom Android'
                } as any
            };

            _setDeeplinkingDefaults(deeplinking);

            expect(deeplinking.desktop?.appName).toBe('Custom Desktop');
            expect(deeplinking.desktop?.appScheme).toBe('jitsi-meet');
            expect(deeplinking.desktop?.download?.windows).toBe('https://custom.example.com/app.exe');
            expect(deeplinking.desktop?.download?.macos).toContain('jitsi-meet.dmg');
            expect(deeplinking.desktop?.download?.linux).toContain('AppImage');

            expect(deeplinking.android?.appName).toBe('Custom Android');
            expect(deeplinking.android?.appScheme).toBe('org.jitsi.meet');
            expect(deeplinking.android?.appPackage).toBe('org.jitsi.meet');
            expect(deeplinking.android?.fDroidUrl).toContain('f-droid.org');

            expect(deeplinking.ios?.appName).toBe('Jitsi Meet');
            expect(deeplinking.ios?.appScheme).toBe('org.jitsi.meet');
            expect(deeplinking.ios?.downloadLink).toContain('itunes.apple.com');
        });
    });
});
