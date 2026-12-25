import { describe, expect, it } from 'vitest';

import { isSecurityDialogButtonVisible } from './functions';

describe('isSecurityDialogButtonVisible', () => {
    const createConference = (lobbySupported: boolean) => ({
        isLobbySupported: () => lobbySupported
    });

    it('returns true when security options and meeting password are enabled even without lobby', () => {
        expect(isSecurityDialogButtonVisible({
            conference: createConference(false),
            enabledLobbyModeFlag: false,
            enabledMeetingPassFlag: true,
            enabledSecurityOptionsFlag: true,
            isModerator: false,
            securityUIConfig: { hideLobbyButton: true }
        })).toBe(true);
    });

    it('returns true when lobby mode is supported, user is moderator, and lobby button is visible', () => {
        expect(isSecurityDialogButtonVisible({
            conference: createConference(true),
            enabledLobbyModeFlag: true,
            enabledMeetingPassFlag: false,
            enabledSecurityOptionsFlag: true,
            isModerator: true,
            securityUIConfig: {}
        })).toBe(true);
    });

    it.each([
        [ 'security options flag is disabled', {
            conference: createConference(true),
            enabledLobbyModeFlag: true,
            enabledMeetingPassFlag: true,
            enabledSecurityOptionsFlag: false,
            isModerator: true,
            securityUIConfig: {}
        } ],
        [ 'lobby is not supported and meeting password is disabled', {
            conference: createConference(false),
            enabledLobbyModeFlag: true,
            enabledMeetingPassFlag: false,
            enabledSecurityOptionsFlag: true,
            isModerator: true,
            securityUIConfig: {}
        } ],
        [ 'user is not a moderator and meeting password is disabled', {
            conference: createConference(true),
            enabledLobbyModeFlag: true,
            enabledMeetingPassFlag: false,
            enabledSecurityOptionsFlag: true,
            isModerator: false,
            securityUIConfig: {}
        } ],
        [ 'hideLobbyButton is true and meeting password is disabled', {
            conference: createConference(true),
            enabledLobbyModeFlag: true,
            enabledMeetingPassFlag: false,
            enabledSecurityOptionsFlag: true,
            isModerator: true,
            securityUIConfig: { hideLobbyButton: true }
        } ],
        [ 'lobby mode flag is disabled and meeting password is disabled', {
            conference: createConference(true),
            enabledLobbyModeFlag: false,
            enabledMeetingPassFlag: false,
            enabledSecurityOptionsFlag: true,
            isModerator: true,
            securityUIConfig: {}
        } ],
        [ 'conference is undefined and meeting password is disabled', {
            conference: undefined,
            enabledLobbyModeFlag: true,
            enabledMeetingPassFlag: false,
            enabledSecurityOptionsFlag: true,
            isModerator: true,
            securityUIConfig: {}
        } ]
    ])('returns false when %s', (_, options) => {
        expect(isSecurityDialogButtonVisible(options)).toBe(false);
    });
});
