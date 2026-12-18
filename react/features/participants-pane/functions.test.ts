// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { participantMatchesSearch } from './functions';

vi.hoisted(() => {
    vi.stubGlobal('config', {});
    vi.stubGlobal('interfaceConfig', {});
});

vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({}));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/i18n/i18next', () => {
    return { default: { t: (key: string) => key } };
});
vi.mock('../base/i18n/languageDetector.web', () => {
    return { default: {} };
});
vi.mock('../base/lib-jitsi-meet/_', () => {
    return {
        default: {
            analytics: {},
            constants: {},
            errors: {
                conference: {},
                connection: {},
                track: {}
            },
            events: { track: {} },
            util: { browser: {} }
        }
    };
});
vi.mock('../base/lib-jitsi-meet/_.web', () => {
    return {
        default: {
            analytics: {},
            constants: {},
            errors: {
                conference: {},
                connection: {},
                track: {}
            },
            events: { track: {} },
            util: { browser: {} }
        }
    };
});
vi.mock('../base/lib-jitsi-meet', () => {
    return {
        default: {
            errors: {
                conference: {},
                connection: {}
            },
            util: { browser: {} }
        },
        JitsiConferenceErrors: {},
        JitsiConferenceEvents: {},
        JitsiConnectionErrors: {},
        JitsiE2ePingEvents: {},
        JitsiParticipantConnectionStatus: {},
        JitsiRecordingConstants: {
            mode: {},
            status: {
                OFF: 'off',
                ON: 'on',
                PENDING: 'pending'
            }
        },
        JitsiTrackErrors: {},
        JitsiTrackEvents: {},
        JitsiTrackStreamingStatus: {},
        browser: {}
    };
});

describe('participantMatchesSearch', () => {
    const jose = { name: 'José Álvarez' };

    it('matches every participant when the search is empty', () => {
        expect(participantMatchesSearch(jose, '')).toBe(true);
        expect(participantMatchesSearch(undefined, '')).toBe(true);
    });

    it.each([
        [ 'jose' ],
        [ 'José' ],
        [ 'JOSÉ' ],
        [ 'álv' ],
        [ 'é' ],
        [ 'josé álvarez' ]
    ])('matches "José Álvarez" when searching for "%s"', query => {
        expect(participantMatchesSearch(jose, query)).toBe(true);
    });

    it('matches an unaccented name when the search has accents', () => {
        expect(participantMatchesSearch({ name: 'Jose Alvarez' }, 'José')).toBe(true);
    });

    it('ignores spaces around the search', () => {
        expect(participantMatchesSearch(jose, '  José  ')).toBe(true);
    });

    it('uses the display name when there is no name', () => {
        expect(participantMatchesSearch({ displayName: 'Zoë' }, 'zoë')).toBe(true);
    });

    it('does not match other names', () => {
        expect(participantMatchesSearch(jose, 'maria')).toBe(false);
        expect(participantMatchesSearch(undefined, 'josé')).toBe(false);
    });
});
