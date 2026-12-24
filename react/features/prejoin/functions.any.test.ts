import { describe, expect, it, vi } from 'vitest';

const {
    mockGetDialOutStatusUrl,
    mockGetDialOutUrl,
    mockGetFeatureFlag,
    mockGetLobbyConfig,
    mockGetRoomName
} = vi.hoisted(() => ({
    mockGetDialOutStatusUrl: vi.fn(),
    mockGetDialOutUrl: vi.fn(),
    mockGetFeatureFlag: vi.fn((_state: any, _flag: any, defaultVal: boolean) => defaultVal),
    mockGetLobbyConfig: vi.fn(() => ({ autoKnock: false })),
    mockGetRoomName: vi.fn(() => 'my-room')
}));

vi.mock('../base/conference/functions', () => ({
    getRoomName: mockGetRoomName
}));

vi.mock('../base/config/functions.any', () => ({
    getDialOutStatusUrl: mockGetDialOutStatusUrl,
    getDialOutUrl: mockGetDialOutUrl
}));

vi.mock('../base/flags/functions', () => ({
    getFeatureFlag: mockGetFeatureFlag
}));

vi.mock('../lobby/functions', () => ({
    getLobbyConfig: mockGetLobbyConfig
}));

import type { IReduxState } from '../app/types';

import { PHONE_AUDIO_OFFER_ID, PrejoinAudio } from './constants';
import {
    getDialOutConferenceUrl,
    getFullDialOutNumber,
    getPrejoinAudioChoice,
    isDisplayNameRequired,
    isJoinByPhoneButtonVisible,
    isPhoneAudioActive,
    isPhoneAudioOffered,
    isPrejoinAudioChoiceEnabled,
    isPrejoinComputerAudioOff,
    isPrejoinDisplayNameVisible,
    isPrejoinEnabledInConfig,
    isPrejoinPageVisible,
    isRoomNameEnabled,
    isUnsafeRoomWarningEnabled,
    shouldAutoKnock
} from './functions.any';

const createState = (overrides: {
    config?: Record<string, any>;
    lobby?: Record<string, any>;
    notifications?: Array<any>;
    prejoin?: Record<string, any>;
} = {}) => ({
    'features/base/config': overrides.config ?? {},
    'features/lobby': overrides.lobby ?? { knocking: false },
    'features/notifications': {
        notifications: overrides.notifications ?? []
    },
    'features/prejoin': {
        audioChoice: PrejoinAudio.COMPUTER,
        dialOutCountry: { dialCode: '1' },
        dialOutNumber: '5551234',
        showPrejoin: true,
        ...overrides.prejoin
    }
}) as unknown as IReduxState;

describe('prejoin functions.any', () => {
    describe('isPrejoinPageVisible and isPrejoinEnabledInConfig', () => {
        it('defaults prejoin enabled to true and requires showPrejoin', () => {
            expect(isPrejoinEnabledInConfig(createState())).toBe(true);
            expect(isPrejoinEnabledInConfig(createState({ config: { prejoinConfig: { enabled: false } } }))).toBe(false);

            expect(isPrejoinPageVisible(createState())).toBe(true);
            expect(isPrejoinPageVisible(createState({ prejoin: { showPrejoin: false } }))).toBe(false);
            expect(isPrejoinPageVisible(createState({ config: { prejoinConfig: { enabled: false } } }))).toBe(false);
        });

        it('hides prejoin only when both enableForcedReload and skipPrejoinOnReload are true', () => {
            expect(isPrejoinPageVisible(createState({
                config: { enableForcedReload: true },
                prejoin: { showPrejoin: true, skipPrejoinOnReload: false }
            }))).toBe(true);

            expect(isPrejoinPageVisible(createState({
                config: { enableForcedReload: false },
                prejoin: { showPrejoin: true, skipPrejoinOnReload: true }
            }))).toBe(true);

            expect(isPrejoinPageVisible(createState({
                config: { enableForcedReload: true },
                prejoin: { showPrejoin: true, skipPrejoinOnReload: true }
            }))).toBe(false);
        });
    });

    describe('isPrejoinDisplayNameVisible and isDisplayNameRequired', () => {
        it('checks hideDisplayName, requireDisplayName, and lobby error', () => {
            expect(isPrejoinDisplayNameVisible(createState())).toBe(true);
            expect(isPrejoinDisplayNameVisible(createState({
                config: { prejoinConfig: { hideDisplayName: true } }
            }))).toBe(false);

            expect(isDisplayNameRequired(createState())).toBe(false);
            expect(isDisplayNameRequired(createState({ config: { requireDisplayName: true } }))).toBe(true);
            expect(isDisplayNameRequired(createState({ lobby: { isDisplayNameRequiredError: true } }))).toBe(true);
        });
    });

    describe('dial-out helpers', () => {
        it('checks isJoinByPhoneButtonVisible only when both dial-out URLs are present', () => {
            mockGetDialOutUrl.mockReturnValue('https://dial.example.com');
            mockGetDialOutStatusUrl.mockReturnValue('https://status.example.com');
            expect(isJoinByPhoneButtonVisible(createState())).toBe(true);

            mockGetDialOutStatusUrl.mockReturnValue(undefined);
            expect(isJoinByPhoneButtonVisible(createState())).toBe(false);
        });

        it('builds getDialOutConferenceUrl and getFullDialOutNumber', () => {
            const state = createState({
                config: { hosts: { muc: 'conference.example.com' } },
                prejoin: { dialOutCountry: { dialCode: '91' }, dialOutNumber: '9876543210' }
            });

            expect(getDialOutConferenceUrl(state)).toBe('my-room@conference.example.com');
            expect(getFullDialOutNumber(state)).toBe('+919876543210');
        });
    });

    describe('audio choice and phone audio helpers', () => {
        it('returns stored audioChoice when enabled, or COMPUTER when disabled', () => {
            const phoneState = createState({
                prejoin: { audioChoice: PrejoinAudio.PHONE, showPrejoin: true }
            });

            expect(isPrejoinAudioChoiceEnabled(phoneState)).toBe(true);
            expect(getPrejoinAudioChoice(phoneState)).toBe(PrejoinAudio.PHONE);
            expect(isPrejoinComputerAudioOff(phoneState)).toBe(true);

            const disabledState = createState({
                config: { prejoinConfig: { disableAudioChoice: true } },
                prejoin: { audioChoice: PrejoinAudio.PHONE, showPrejoin: true }
            });

            expect(isPrejoinAudioChoiceEnabled(disabledState)).toBe(false);
            expect(getPrejoinAudioChoice(disabledState)).toBe(PrejoinAudio.COMPUTER);
            expect(isPrejoinComputerAudioOff(disabledState)).toBe(false);
        });

        it('detects isPhoneAudioActive and isPhoneAudioOffered', () => {
            expect(isPhoneAudioActive(createState({ prejoin: { phoneAudioActive: true } }))).toBe(true);
            expect(isPhoneAudioActive(createState())).toBe(false);

            expect(isPhoneAudioOffered(createState({ notifications: [ { uid: PHONE_AUDIO_OFFER_ID } ] }))).toBe(true);
            expect(isPhoneAudioOffered(createState())).toBe(false);
        });
    });

    describe('shouldAutoKnock', () => {
        it('returns false when already knocking and true when prejoin, autoKnock, or recorder+sip is active', () => {
            mockGetLobbyConfig.mockReturnValue({ autoKnock: false });

            expect(shouldAutoKnock(createState({ lobby: { knocking: true } }))).toBe(false);
            expect(shouldAutoKnock(createState({ lobby: { knocking: false } }))).toBe(true);

            const noPrejoin = createState({ config: { prejoinConfig: { enabled: false } } });

            expect(shouldAutoKnock(noPrejoin)).toBe(false);

            mockGetLobbyConfig.mockReturnValue({ autoKnock: true });
            expect(shouldAutoKnock(noPrejoin)).toBe(true);

            mockGetLobbyConfig.mockReturnValue({ autoKnock: false });
            expect(shouldAutoKnock(createState({
                config: { iAmRecorder: true, iAmSipGateway: true, prejoinConfig: { enabled: false } }
            }))).toBe(true);
        });
    });

    describe('isUnsafeRoomWarningEnabled and isRoomNameEnabled', () => {
        it('delegates to feature flags and config', () => {
            mockGetFeatureFlag.mockImplementation((_s: any, _f: any, def: boolean) => def);

            expect(isUnsafeRoomWarningEnabled(createState())).toBe(false);
            expect(isUnsafeRoomWarningEnabled(createState({
                config: { enableInsecureRoomNameWarning: true }
            }))).toBe(true);

            expect(isRoomNameEnabled(createState())).toBe(true);
            expect(isRoomNameEnabled(createState({ config: { hideConferenceSubject: true } }))).toBe(false);
        });
    });
});
