import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { MEET_FEATURES } from '../base/jwt/constants';
import { StatusCode } from '../base/util/uri';

import { INVITE_TYPES, UPGRADE_OPTIONS_TEXT } from './constants';
import {
    _decodeRoomURI,
    _getDefaultPhoneNumber,
    getConferenceId,
    getDefaultDialInNumber,
    getDialInfoPageURL,
    getDialInfoPageURLForURIString,
    getDigitsOnly,
    getInviteTypeCounts,
    getShareInfoText,
    hasMultipleNumbers,
    invitePeopleAndChatRooms,
    inviteSipEndpoints,
    isAddPeopleEnabled,
    isDialInEnabled,
    isDialOutEnabled,
    isSharingEnabled,
    isSipInviteEnabled,
    sharingFeatures,
    shouldDisplayDialIn
} from './functions';
import { IInvitee } from './types';

const mocks = vi.hoisted(() => ({
    getDialInConferenceID: vi.fn(),
    getDialInNumbers: vi.fn(),
    getRoomName: vi.fn(),
    isJwtFeatureEnabled: vi.fn(),
    isVpaasMeeting: vi.fn(),
    jitsiLocalStorageGetItem: vi.fn(),
    t: vi.fn((key: string, opts?: Record<string, unknown>) => `${key}:${JSON.stringify(opts ?? {})}`)
}));

vi.mock('@jitsi/js-utils', () => ({
    jitsiLocalStorage: {
        getItem: mocks.jitsiLocalStorageGetItem
    }
}));

vi.mock('../base/conference/functions', () => ({
    getRoomName: mocks.getRoomName
}));

vi.mock('../base/connection/functions', () => ({
    getInviteURL: vi.fn()
}));

vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: vi.fn()
}));

vi.mock('../base/i18n/i18next', () => ({
    default: {
        t: mocks.t
    }
}));

vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: mocks.isJwtFeatureEnabled
}));

vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: {
        mode: {
            FILE: 'file',
            STREAM: 'stream'
        }
    }
}));

vi.mock('../jaas/functions', () => ({
    isVpaasMeeting: mocks.isVpaasMeeting
}));

vi.mock('../recording/functions', () => ({
    getActiveSession: vi.fn()
}));

vi.mock('./_utils', () => ({
    getDialInConferenceID: mocks.getDialInConferenceID,
    getDialInNumbers: mocks.getDialInNumbers
}));

/**
 * Builds a minimal Redux state for testing invite functions.
 *
 * @param {Partial<IReduxState>} overrides - Optional state slice overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: Record<string, unknown> = {}): IReduxState {
    return {
        'features/base/config': {},
        'features/base/conference': {},
        'features/base/connection': {},
        'features/base/jwt': {},
        'features/dynamic-branding': {},
        'features/invite': {},
        ...overrides
    } as unknown as IReduxState;
}

describe('Invite Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getRoomName.mockReturnValue('test-room');
        mocks.isJwtFeatureEnabled.mockReturnValue(false);
        mocks.isVpaasMeeting.mockReturnValue(false);
        mocks.jitsiLocalStorageGetItem.mockReturnValue(null);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('getDigitsOnly', () => {
        it('strips all non-numeric characters', () => {
            expect(getDigitsOnly('+1 (555) 123-4567')).toBe('15551234567');
            expect(getDigitsOnly('abc-123-xyz')).toBe('123');
            expect(getDigitsOnly('')).toBe('');
            expect(getDigitsOnly()).toBe('');
        });
    });

    describe('getInviteTypeCounts', () => {
        it('counts invitees grouped by type', () => {
            const items = [
                { type: INVITE_TYPES.USER },
                { type: INVITE_TYPES.PHONE },
                { type: INVITE_TYPES.USER },
                { type: INVITE_TYPES.SIP }
            ] as IInvitee[];

            expect(getInviteTypeCounts(items)).toEqual({
                [INVITE_TYPES.USER]: 2,
                [INVITE_TYPES.PHONE]: 1,
                [INVITE_TYPES.SIP]: 1
            });
        });

        it('returns an empty object for empty or undefined input', () => {
            expect(getInviteTypeCounts([])).toEqual({});
            expect(getInviteTypeCounts()).toEqual({});
        });
    });

    describe('feature availability checks', () => {
        it('isAddPeopleEnabled requires token/tokenLocation, peopleSearchUrl, and non-VPaaS', () => {
            expect(isAddPeopleEnabled(makeState({
                'features/base/config': { peopleSearchUrl: 'https://search.example.com' },
                'features/base/jwt': { jwt: 'token' }
            }))).toBe(true);

            expect(isAddPeopleEnabled(makeState({
                'features/base/config': {
                    peopleSearchUrl: 'https://search.example.com',
                    peopleSearchTokenLocation: 'ls-key'
                }
            }))).toBe(true);

            expect(isAddPeopleEnabled(makeState({
                'features/base/config': { peopleSearchUrl: 'https://search.example.com' }
            }))).toBe(false);

            expect(isAddPeopleEnabled(makeState({
                'features/base/jwt': { jwt: 'token' }
            }))).toBe(false);

            mocks.isVpaasMeeting.mockReturnValue(true);
            expect(isAddPeopleEnabled(makeState({
                'features/base/config': { peopleSearchUrl: 'https://search.example.com' },
                'features/base/jwt': { jwt: 'token' }
            }))).toBe(false);
        });

        it('isDialOutEnabled requires OUTBOUND_CALL JWT feature and SIP calling support', () => {
            mocks.isJwtFeatureEnabled.mockImplementation(
                (_state, feature) => feature === MEET_FEATURES.OUTBOUND_CALL
            );

            const enabledState = makeState({
                'features/base/conference': {
                    conference: { isSIPCallingSupported: () => true }
                }
            });

            expect(isDialOutEnabled(enabledState)).toBe(true);
            expect(mocks.isJwtFeatureEnabled).toHaveBeenCalledWith(
                enabledState,
                MEET_FEATURES.OUTBOUND_CALL,
                false
            );

            expect(isDialOutEnabled(makeState({
                'features/base/conference': {
                    conference: { isSIPCallingSupported: () => false }
                }
            }))).toBe(false);

            mocks.isJwtFeatureEnabled.mockReturnValue(false);
            expect(isDialOutEnabled(makeState({
                'features/base/conference': {
                    conference: { isSIPCallingSupported: () => true }
                }
            }))).toBe(false);
        });

        it('isDialInEnabled checks metadata.dialinEnabled and required config URLs', () => {
            const validConfig = {
                dialInConfCodeUrl: 'https://dialin.example.com/conf',
                dialInNumbersUrl: 'https://dialin.example.com/numbers',
                hosts: { muc: 'conference.example.com' }
            };

            expect(isDialInEnabled(makeState({ 'features/base/config': validConfig }))).toBe(true);

            expect(isDialInEnabled(makeState({
                'features/base/config': validConfig,
                'features/base/conference': { metadata: { dialinEnabled: false } }
            }))).toBe(false);
        });

        it.each([
            [ 'dialInConfCodeUrl', { dialInConfCodeUrl: undefined } ],
            [ 'dialInNumbersUrl', { dialInNumbersUrl: undefined } ],
            [ 'hosts.muc', { hosts: {} } ]
        ])('isDialInEnabled returns false when %s is missing', (_label, override) => {
            const validConfig = {
                dialInConfCodeUrl: 'https://dialin.example.com/conf',
                dialInNumbersUrl: 'https://dialin.example.com/numbers',
                hosts: { muc: 'conference.example.com' },
                ...override
            };

            expect(isDialInEnabled(makeState({ 'features/base/config': validConfig }))).toBe(false);
        });

        it('isSipInviteEnabled requires SIP_OUTBOUND_CALL JWT feature and sipInviteUrl', () => {
            mocks.isJwtFeatureEnabled.mockImplementation(
                (_state, feature) => feature === MEET_FEATURES.SIP_OUTBOUND_CALL
            );

            const enabledState = makeState({
                'features/base/config': { sipInviteUrl: 'https://sip.example.com' }
            });

            expect(isSipInviteEnabled(enabledState)).toBe(true);
            expect(mocks.isJwtFeatureEnabled).toHaveBeenCalledWith(
                enabledState,
                MEET_FEATURES.SIP_OUTBOUND_CALL,
                false
            );

            expect(isSipInviteEnabled(makeState())).toBe(false);

            mocks.isJwtFeatureEnabled.mockReturnValue(false);
            expect(isSipInviteEnabled(enabledState)).toBe(false);
        });
    });

    describe('dial-in URL and number helpers', () => {
        it('getDialInfoPageURL uses locationURL by default and respects didPageUrl override', () => {
            const state = makeState({
                'features/base/connection': {
                    locationURL: { href: 'https://meet.example.com/my-room' }
                }
            });

            expect(getDialInfoPageURL(state)).toBe('https://meet.example.com/static/dialInInfo.html?room=test-room');

            const brandedState = makeState({
                'features/dynamic-branding': {
                    didPageUrl: 'https://brand.example.com/dialin'
                }
            });

            expect(getDialInfoPageURL(brandedState, 'CustomRoom')).toBe(
                'https://brand.example.com/dialin?room=customroom'
            );
        });

        it.each([ '?source=team/calendar', '#section/one' ])(
            'resolves the dial-in page within the meeting directory with suffix %s', suffix => {
                const state = makeState({
                    'features/base/connection': {
                        locationURL: new URL(`https://meet.example.com/tenant/Planning${suffix}`)
                    }
                });

                expect(getDialInfoPageURL(state, 'Planning')).toBe(
                    'https://meet.example.com/tenant/static/dialInInfo.html?room=planning'
                );
            });

        it('getDialInfoPageURLForURIString parses URI and preserves release param', () => {
            expect(getDialInfoPageURLForURIString(undefined)).toBeUndefined();
            expect(getDialInfoPageURLForURIString('https://meet.example.com/MyRoom?release=123')).toBe(
                'https://meet.example.com/static/dialInInfo.html?room=MyRoom&release=123'
            );
        });

        it('_getDefaultPhoneNumber handles array, deprecated object, and empty inputs', () => {
            expect(_getDefaultPhoneNumber(undefined)).toBeNull();
            expect(_getDefaultPhoneNumber([])).toBeNull();

            expect(_getDefaultPhoneNumber([
                { default: '', formattedNumber: '+44 20 7946 0958' },
                { default: 'true', formattedNumber: '+1 555 0100' }
            ])).toBe('+1 555 0100');

            expect(_getDefaultPhoneNumber([
                { default: '', formattedNumber: '+44 20 7946 0958' }
            ])).toBe('+44 20 7946 0958');

            expect(_getDefaultPhoneNumber({
                numbers: {
                    US: [ '+1 555 0100', '+1 555 0101' ]
                }
            })).toBe('+1 555 0100');
        });

        it('hasMultipleNumbers checks array and deprecated object formats', () => {
            expect(hasMultipleNumbers(undefined)).toBe(false);
            expect(hasMultipleNumbers([ '+1' ])).toBe(false);
            expect(hasMultipleNumbers([ '+1', '+44' ])).toBe(true);
            expect(hasMultipleNumbers({ numbers: {} })).toBe(false);
            expect(hasMultipleNumbers({ numbers: { US: [ '+1' ] } })).toBe(false);
            expect(hasMultipleNumbers({ numbers: { US: [ '+1' ], UK: [ '+44' ] } })).toBe(true);
        });

        it('shouldDisplayDialIn returns true only when all required fields and a phone number are present', () => {
            expect(shouldDisplayDialIn({
                conferenceID: '12345',
                numbers: [ { default: 'true', formattedNumber: '+1 555 0100' } ],
                numbersEnabled: true
            })).toBe(true);

            expect(shouldDisplayDialIn({
                conferenceID: '12345',
                numbers: [],
                numbersEnabled: true
            })).toBe(false);
        });

        it.each([
            [ 'conferenceID', { conferenceID: undefined } ],
            [ 'numbers', { numbers: undefined } ],
            [ 'numbersEnabled', { numbersEnabled: false } ]
        ])('shouldDisplayDialIn returns false when %s is missing or disabled', (_label, override) => {
            expect(shouldDisplayDialIn({
                conferenceID: '12345',
                numbers: [ { default: 'true', formattedNumber: '+1 555 0100' } ],
                numbersEnabled: true,
                ...override
            })).toBe(false);
        });

        it('getConferenceId and getDefaultDialInNumber read from state or state getter', () => {
            const state = makeState({
                'features/invite': {
                    conferenceID: '998877',
                    numbers: [ { default: 'true', formattedNumber: '+1 555 0199' } ]
                }
            });

            expect(getConferenceId(state)).toBe('998877');
            expect(getDefaultDialInNumber(() => state)).toBe('+1 555 0199');
        });
    });

    describe('_decodeRoomURI', () => {
        it('decodes encoded URIs unless %20 or invalid percent sequence is present', () => {
            expect(_decodeRoomURI('https://meet.example.com/caf%C3%A9')).toBe('https://meet.example.com/café');
            expect(_decodeRoomURI('https://meet.example.com/my%20room')).toBe('https://meet.example.com/my%20room');
            expect(_decodeRoomURI('https://meet.example.com/100%25abc')).toBe('https://meet.example.com/100%25abc');
            expect(_decodeRoomURI('https://meet.example.com/100%zz')).toBe('https://meet.example.com/100%zz');
        });
    });

    describe('isSharingEnabled', () => {
        it('returns true when interfaceConfig or SHARING_FEATURES is undefined', () => {
            vi.stubGlobal('interfaceConfig', undefined);
            expect(isSharingEnabled(sharingFeatures.email)).toBe(true);

            vi.stubGlobal('interfaceConfig', {});
            expect(isSharingEnabled(sharingFeatures.url)).toBe(true);
        });

        it('checks whether the requested feature is in SHARING_FEATURES', () => {
            vi.stubGlobal('interfaceConfig', {
                SHARING_FEATURES: [ sharingFeatures.email, sharingFeatures.url ]
            });
            expect(isSharingEnabled(sharingFeatures.email)).toBe(true);
            expect(isSharingEnabled(sharingFeatures.dialIn)).toBe(false);
        });
    });

    describe('getShareInfoText', () => {
        it('returns main text immediately when skipDialIn is true', async () => {
            const text = await getShareInfoText(makeState(), 'https://meet.example.com/Room1', true, true);

            expect(mocks.t).toHaveBeenCalledWith('share.mainText', {
                roomUrl: '<a href="https://meet.example.com/Room1">https://meet.example.com/Room1</a>'
            });
            expect(text).toContain('share.mainText');
            expect(mocks.getDialInNumbers).not.toHaveBeenCalled();
        });

        it('appends dial-in info when dial-in is enabled and succeeds', async () => {
            mocks.getDialInNumbers.mockResolvedValue([ { default: 'true', formattedNumber: '+1 555 0100' } ]);
            mocks.getDialInConferenceID.mockResolvedValue({ conference: 'room1@conference.example.com', id: '4242' });

            const locationURL = { href: 'https://meet.example.com/Room1' };
            const state = makeState({
                'features/base/config': {
                    dialInConfCodeUrl: 'https://dialin.example.com/conf',
                    dialInNumbersUrl: 'https://dialin.example.com/numbers',
                    hosts: { muc: 'conference.example.com' }
                },
                'features/base/connection': {
                    locationURL
                }
            });

            const text = await getShareInfoText(state, 'https://meet.example.com/Room1');

            expect(mocks.getDialInNumbers).toHaveBeenCalledWith(
                'https://dialin.example.com/numbers',
                'Room1',
                'conference.example.com'
            );
            expect(mocks.getDialInConferenceID).toHaveBeenCalledWith(
                'https://dialin.example.com/conf',
                'Room1',
                'conference.example.com',
                locationURL
            );
            expect(mocks.t).toHaveBeenCalledWith('share.dialInfoText', expect.objectContaining({
                dialInfoPageUrl: 'https://meet.example.com/static/dialInInfo.html?room=room1'
            }));
            expect(text).toContain('share.dialInfoText');
            expect(text).toContain('+1 555 0100');
            expect(text).toContain('4242#');
        });

        it('appends upgrade text when dial-in request fails with PaymentRequired', async () => {
            mocks.getDialInNumbers.mockRejectedValue({ status: StatusCode.PaymentRequired });
            mocks.getDialInConferenceID.mockResolvedValue({});

            const state = makeState({
                'features/base/config': {
                    dialInConfCodeUrl: 'https://dialin.example.com/conf',
                    dialInNumbersUrl: 'https://dialin.example.com/numbers',
                    hosts: { muc: 'conference.example.com' }
                }
            });

            const text = await getShareInfoText(state, 'https://meet.example.com/Room1');

            expect(text).toContain('info.reachedLimit');
            expect(text).toContain(UPGRADE_OPTIONS_TEXT);
        });

        it('returns dial-in page link without upgrade text on non-402 failure or missing conference/id', async () => {
            const state = makeState({
                'features/base/config': {
                    dialInConfCodeUrl: 'https://dialin.example.com/conf',
                    dialInNumbersUrl: 'https://dialin.example.com/numbers',
                    hosts: { muc: 'conference.example.com' }
                },
                'features/base/connection': {
                    locationURL: { href: 'https://meet.example.com/Room1' }
                }
            });

            mocks.getDialInNumbers.mockRejectedValue({ status: 500 });
            mocks.getDialInConferenceID.mockResolvedValue({ conference: 'room1@conference.example.com', id: '4242' });

            const errorText = await getShareInfoText(state, 'https://meet.example.com/Room1');

            expect(errorText).toContain('share.dialInfoText');
            expect(errorText).toContain('https://meet.example.com/static/dialInInfo.html?room=room1');
            expect(errorText).not.toContain('info.reachedLimit');
            expect(errorText).not.toContain(UPGRADE_OPTIONS_TEXT);

            mocks.getDialInNumbers.mockResolvedValue([ { default: 'true', formattedNumber: '+1 555 0100' } ]);
            mocks.getDialInConferenceID.mockResolvedValue({ conference: 'room1@conference.example.com' });

            const missingIdText = await getShareInfoText(state, 'https://meet.example.com/Room1');

            expect(missingIdText).toContain('share.dialInfoText');
            expect(missingIdText).toContain('https://meet.example.com/static/dialInInfo.html?room=room1');
            expect(missingIdText).not.toContain('+1 555 0100');
            expect(missingIdText).not.toContain('info.reachedLimit');
            expect(missingIdText).not.toContain(UPGRADE_OPTIONS_TEXT);

            mocks.getDialInConferenceID.mockResolvedValue({ id: '4242' });

            const missingConferenceText = await getShareInfoText(state, 'https://meet.example.com/Room1');

            expect(missingConferenceText).toContain('share.dialInfoText');
            expect(missingConferenceText).toContain('https://meet.example.com/static/dialInInfo.html?room=room1');
            expect(missingConferenceText).not.toContain('+1 555 0100');
            expect(missingConferenceText).not.toContain('4242#');
            expect(missingConferenceText).not.toContain('info.reachedLimit');
            expect(missingConferenceText).not.toContain(UPGRADE_OPTIONS_TEXT);
        });
    });

    describe('invitePeopleAndChatRooms', () => {
        it('resolves immediately without fetching when inviteItems is empty', async () => {
            const fetchSpy = vi.fn();

            vi.stubGlobal('fetch', fetchSpy);

            await invitePeopleAndChatRooms('https://invite.example.com', 'https://meet.example.com/r', [], makeState());

            expect(fetchSpy).not.toHaveBeenCalled();
        });

        it('posts invitees preferring JWT over peopleSearchTokenLocation fallback, or omits Authorization without token', async () => {
            const fetchSpy = vi.fn().mockResolvedValue({ ok: true });

            vi.stubGlobal('fetch', fetchSpy);
            mocks.jitsiLocalStorageGetItem.mockReturnValue('stored-token');

            const invitees = [ { id: 'u1', type: 'user' } ];

            await invitePeopleAndChatRooms(
                'https://invite.example.com',
                'https://meet.example.com/r',
                invitees,
                makeState({
                    'features/base/config': { peopleSearchTokenLocation: 'token-key' },
                    'features/base/jwt': { jwt: 'jwt-token' }
                })
            );

            expect(mocks.jitsiLocalStorageGetItem).not.toHaveBeenCalled();
            expect(fetchSpy).toHaveBeenCalledWith('https://invite.example.com', {
                body: JSON.stringify({ invited: invitees, url: 'https://meet.example.com/r' }),
                headers: {
                    Authorization: 'Bearer jwt-token',
                    'Content-Type': 'application/json'
                },
                method: 'POST'
            });

            fetchSpy.mockClear();

            await invitePeopleAndChatRooms(
                'https://invite.example.com',
                'https://meet.example.com/r',
                invitees,
                makeState({
                    'features/base/config': { peopleSearchTokenLocation: 'token-key' }
                })
            );

            expect(mocks.jitsiLocalStorageGetItem).toHaveBeenCalledWith('token-key');
            expect(fetchSpy).toHaveBeenCalledWith('https://invite.example.com', {
                body: JSON.stringify({ invited: invitees, url: 'https://meet.example.com/r' }),
                headers: {
                    Authorization: 'Bearer stored-token',
                    'Content-Type': 'application/json'
                },
                method: 'POST'
            });

            fetchSpy.mockClear();
            mocks.jitsiLocalStorageGetItem.mockClear();

            await invitePeopleAndChatRooms(
                'https://invite.example.com',
                'https://meet.example.com/r',
                invitees,
                makeState()
            );

            expect(fetchSpy).toHaveBeenCalledWith('https://invite.example.com', {
                body: JSON.stringify({ invited: invitees, url: 'https://meet.example.com/r' }),
                headers: {
                    'Content-Type': 'application/json'
                },
                method: 'POST'
            });
        });

        it('rejects with the status when the invite service answers with an error', async () => {
            for (const status of [ 403, 500 ]) {
                vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
                    ok: false,
                    status
                }));

                await expect(invitePeopleAndChatRooms(
                    'https://invite.example.com',
                    'https://meet.example.com/r',
                    [ { id: 'u1',
                        type: 'user' } ],
                    makeState()
                )).rejects.toThrow(String(status));
            }
        });

        it('rejects on a network error', async () => {
            vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

            await expect(invitePeopleAndChatRooms(
                'https://invite.example.com',
                'https://meet.example.com/r',
                [ { id: 'u1',
                    type: 'user' } ],
                makeState()
            )).rejects.toThrow('Failed to fetch');
        });
    });

    describe('inviteSipEndpoints', () => {
        const call = () => inviteSipEndpoints(
            [ { address: 'a@sip.example.com' } ],
            new URL('https://meet.example.com/room'),
            'https://sip.example.com/invite',
            'jwt',
            'room',
            'pass',
            'Me'
        );

        it('resolves when the service accepts the request', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));

            await expect(call()).resolves.toBeDefined();
        });

        it('rejects with the status when the service answers with an error', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
                ok: false,
                status: 401
            }));

            await expect(call()).rejects.toThrow('401');
        });
    });
});
