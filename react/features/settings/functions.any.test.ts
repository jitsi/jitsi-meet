import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    mockGetFeatureFlag,
    mockI18next
} = vi.hoisted(() => ({
    mockGetFeatureFlag: vi.fn((_s: any, _f: any, def: boolean) => def),
    mockI18next: { language: 'en' }
}));

vi.mock('../av-moderation/functions', () => ({ isEnabledFromState: vi.fn(() => false) }));
vi.mock('../base/config/functions.any', () => ({ isNameReadOnly: vi.fn(() => false) }));
vi.mock('../base/connection/functions', () => ({ isServerFeatureSupported: vi.fn(() => false) }));
vi.mock('../base/flags/functions', () => ({ getFeatureFlag: mockGetFeatureFlag }));
vi.mock('../base/i18n/i18next', () => ({
    DEFAULT_LANGUAGE: 'en',
    LANGUAGES: [ 'en', 'fr', 'zhCN' ],
    default: mockI18next
}));
vi.mock('../base/participants/functions', () => ({ getLocalParticipant: vi.fn(() => ({ id: 'local' })) }));
vi.mock('../base/settings/functions.any', () => ({ getHideSelfView: vi.fn(() => false) }));
vi.mock('../breakout-rooms/functions', () => ({
    getBreakoutRoomsConfig: vi.fn(() => ({})),
    isInBreakoutRoom: vi.fn(() => false)
}));
vi.mock('../filmstrip/functions', () => ({ isStageFilmstripEnabled: vi.fn(() => true) }));
vi.mock('../follow-me/functions', () => ({
    isFollowMeActive: vi.fn(() => false),
    isFollowMeRecorderActive: vi.fn(() => false)
}));
vi.mock('../reactions/functions.any', () => ({ isReactionsEnabled: vi.fn(() => true) }));
vi.mock('../shared-video/functions', () => ({ isSharedVideoEnabled: vi.fn(() => false) }));
vi.mock('../subtitles/functions.any', () => ({ areClosedCaptionsEnabled: vi.fn(() => false) }));
vi.mock('../visitors/functions', () => ({ iAmVisitor: vi.fn(() => false) }));
vi.mock('./functions', () => ({ shouldShowModeratorSettings: vi.fn(() => false) }));

import type { IReduxState } from '../app/types';

import {
    getAudioSettingsVisibility,
    getMoreTabProps,
    getNotificationsMap,
    getNotificationsTabProps,
    getVideoSettingsVisibility,
    isServerURLChangeEnabled,
    normalizeUserInputURL
} from './functions.any';

const createState = (overrides: {
    conference?: Record<string, any>;
    config?: Record<string, any>;
    settings?: Record<string, any>;
    uiSettings?: Record<string, any>;
} = {}) => ({
    'features/base/conference': overrides.conference ?? {},
    'features/base/config': overrides.config ?? {},
    'features/base/settings': overrides.settings ?? {},
    'features/settings': overrides.uiSettings ?? {}
}) as unknown as IReduxState;

describe('settings functions.any', () => {
    beforeEach(() => {
        (globalThis as any).interfaceConfig = {
            SETTINGS_SECTIONS: [ 'language', 'moderator' ]
        };
        mockI18next.language = 'en';
        mockGetFeatureFlag.mockImplementation((_s: any, _f: any, def: boolean) => def);
    });

    afterEach(() => {
        delete (globalThis as any).interfaceConfig;
        vi.clearAllMocks();
    });

    it('isServerURLChangeEnabled delegates to SERVER_URL_CHANGE_ENABLED feature flag', () => {
        expect(isServerURLChangeEnabled(createState())).toBe(true);
        mockGetFeatureFlag.mockReturnValue(false);
        expect(isServerURLChangeEnabled(() => createState())).toBe(false);
    });

    describe('normalizeUserInputURL', () => {
        it('normalizes whitespace, case, and missing https:// scheme', () => {
            expect(normalizeUserInputURL('  Meet.Example.COM/room  ')).toBe('https://meet.example.com/room');
            expect(normalizeUserInputURL('http://meet.example.com')).toBe('http://meet.example.com/');
            expect(normalizeUserInputURL('ftp://meet.example.com')).toBe('https://meet.example.com/');
            expect(normalizeUserInputURL('')).toBe('');
            expect(normalizeUserInputURL('http:///no-host')).toBeNull();
        });
    });

    describe('getNotificationsMap', () => {
        it('filters userSelectedNotifications by config.notifications allowlist', () => {
            expect(getNotificationsMap(createState())).toEqual({});

            const state = createState({
                config: { notifications: [ 'notify.raisedHand' ] },
                settings: {
                    userSelectedNotifications: {
                        'notify.chat': true,
                        'notify.raisedHand': false
                    }
                }
            });

            expect(getNotificationsMap(state)).toEqual({
                'notify.raisedHand': false
            });
        });
    });

    describe('getMoreTabProps and getNotificationsTabProps', () => {
        it('normalizes language codes and computes More tab props', () => {
            mockI18next.language = 'zh-CN';
            const propsZh = getMoreTabProps(createState());

            expect(propsZh.currentLanguage).toBe('zhCN');

            mockI18next.language = 'fr-CA';
            const propsFr = getMoreTabProps(createState());

            expect(propsFr.currentLanguage).toBe('fr');

            mockI18next.language = 'xx-YY';
            const propsDefault = getMoreTabProps(createState());

            expect(propsDefault.currentLanguage).toBe('en');
        });

        it('computes Notifications tab props from settings and conference state', () => {
            const state = createState({
                conference: { startReactionsMuted: true },
                config: { disabledSounds: [ 'ASKED_TO_UNMUTE_SOUND' ] },
                settings: {
                    soundsReactions: false,
                    userSelectedNotifications: { 'notify.raisedHand': true }
                }
            });

            const props = getNotificationsTabProps(state, true);

            expect(props.disabledSounds).toEqual([ 'ASKED_TO_UNMUTE_SOUND' ]);
            expect(props.showNotificationsSettings).toBe(true);
            expect(props.moderatorMutedSoundsReactions).toBe(true);
            expect(props.soundsReactions).toBe(false);
            expect(props.showSoundsSettings).toBe(true);
        });
    });

    it('getAudioSettingsVisibility and getVideoSettingsVisibility read visibility flags', () => {
        const state = createState({
            uiSettings: { audioSettingsVisible: true, videoSettingsVisible: false }
        });

        expect(getAudioSettingsVisibility(state)).toBe(true);
        expect(getVideoSettingsVisibility(state)).toBe(false);
    });
});
