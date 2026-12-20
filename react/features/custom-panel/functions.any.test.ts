import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';

import { buildCustomPanelUrl, getCustomPanelMeetingUrl } from './functions.any';

const MEETING_URL = 'https://meet.example.com/tenant/room';
const PANEL_URL = 'https://advisor.example.com/panel';

const stateWith = ({ inviteDomain, locationURL }: { inviteDomain?: string; locationURL?: URL; }) => {
    return {
        'features/base/config': {},
        'features/base/connection': { locationURL },
        'features/dynamic-branding': { inviteDomain }
    } as unknown as IReduxState;
};
const paramsOf = (url: string) => new URL(url).searchParams;

describe('getCustomPanelMeetingUrl', () => {
    it('returns the meeting URL without the query and the hash', () => {
        const locationURL = new URL(`${MEETING_URL}?jwt=secret#config.startWithAudioMuted=true`);

        expect(getCustomPanelMeetingUrl(stateWith({ locationURL }))).toBe(MEETING_URL);
    });

    it('keeps the domain of the page when the branding sets an invite domain', () => {
        // The invite link then has another domain, and the advisor backend can compare the domain.
        const state = stateWith({ inviteDomain: 'invite.example.com', locationURL: new URL(MEETING_URL) });

        expect(getCustomPanelMeetingUrl(state)).toBe(MEETING_URL);
    });

    it('falls back to the location of the config, which is set before the connection', () => {
        const state = {
            'features/base/config': { locationURL: new URL(MEETING_URL) },
            'features/base/connection': {}
        } as unknown as IReduxState;

        expect(getCustomPanelMeetingUrl(state)).toBe(MEETING_URL);
    });

    it('returns undefined before the location is known', () => {
        expect(getCustomPanelMeetingUrl(stateWith({}))).toBeUndefined();
    });
});

describe('buildCustomPanelUrl', () => {
    it('adds the meeting URL next to the JWT and the meeting id', () => {
        const params = paramsOf(buildCustomPanelUrl(PANEL_URL, 'jwt', 'meeting-id', MEETING_URL));

        expect(params.get('token')).toBe('jwt');
        expect(params.get('meeting')).toBe('meeting-id');
        expect(params.get('meetingUrl')).toBe(MEETING_URL);
    });

    it('leaves the meeting URL out when it is not known', () => {
        const params = paramsOf(buildCustomPanelUrl(PANEL_URL, 'jwt', 'meeting-id'));

        expect(params.has('meetingUrl')).toBe(false);
        expect(params.get('meeting')).toBe('meeting-id');
    });

    it('returns an empty string without a base URL or a JWT', () => {
        expect(buildCustomPanelUrl(undefined, 'jwt', 'meeting-id', MEETING_URL)).toBe('');
        expect(buildCustomPanelUrl(PANEL_URL, undefined, 'meeting-id', MEETING_URL)).toBe('');
    });
});
