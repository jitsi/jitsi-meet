import { describe, expect, it } from 'vitest';

import type { IReduxState } from '../app/types';

import { getInviteURL, isInviteURLReady, isServerFeatureSupported, toJid } from './functions';

const createState = (overrides: {
    config?: Record<string, any>;
    connection?: Record<string, any>;
    dynamicBranding?: Record<string, any>;
} = {}) => ({
    'features/base/config': overrides.config ?? {},
    'features/base/connection': overrides.connection ?? {},
    'features/dynamic-branding': overrides.dynamicBranding ?? {}
}) as unknown as IReduxState;

describe('base/connection functions', () => {
    describe('getInviteURL', () => {
        it('returns locationURL from features/base/connection stripped of query and hash', () => {
            const state = createState({
                connection: {
                    locationURL: new URL('https://meet.example.com/my-room?foo=bar#config.startWithAudioMuted=true')
                }
            });

            expect(getInviteURL(state)).toBe('https://meet.example.com/my-room');
        });

        it('falls back to features/base/config.locationURL when connection.locationURL is missing', () => {
            const state = createState({
                config: {
                    locationURL: new URL('https://meet.example.com/fallback-room#hash=1')
                }
            });

            expect(getInviteURL(state)).toBe('https://meet.example.com/fallback-room');
        });

        it('uses inviteDomain with pathname meetingId when brandingRoomAlias is not set', () => {
            const state = createState({
                connection: {
                    locationURL: new URL('https://meet.example.com/tenant/room-123?x=1')
                },
                dynamicBranding: {
                    inviteDomain: 'https://invite.example.org'
                }
            });

            expect(getInviteURL(state)).toBe('https://invite.example.org/tenant/room-123');
        });

        it('prefers brandingRoomAlias over pathname when inviteDomain is set', () => {
            const state = createState({
                config: {
                    brandingRoomAlias: 'custom-alias'
                },
                connection: {
                    locationURL: new URL('https://meet.example.com/original-room')
                },
                dynamicBranding: {
                    inviteDomain: 'https://invite.example.org'
                }
            });

            expect(getInviteURL(state)).toBe('https://invite.example.org/custom-alias');
        });

        it('throws when neither connection nor config has locationURL', () => {
            expect(() => getInviteURL(createState())).toThrow('Can not get invite URL - the app is not ready');
        });
    });

    describe('isInviteURLReady', () => {
        it('returns true when connection or config locationURL is present, false otherwise', () => {
            expect(isInviteURLReady(createState())).toBe(false);
            expect(isInviteURLReady(createState({
                connection: { locationURL: new URL('https://meet.example.com/r1') }
            }))).toBe(true);
            expect(isInviteURLReady(() => createState({
                config: { locationURL: new URL('https://meet.example.com/r2') }
            }))).toBe(true);
        });
    });

    describe('isServerFeatureSupported', () => {
        it('returns true only when serverFeatures includes the requested feature', () => {
            const state = createState({
                connection: {
                    serverFeatures: [ 'urn:xmpp:jingle:apps:dtls:0', 'http://jitsi.org/protocol/focus' ]
                }
            });

            expect(isServerFeatureSupported(state, 'http://jitsi.org/protocol/focus')).toBe(true);
            expect(isServerFeatureSupported(state, 'http://jitsi.org/protocol/other')).toBe(false);
            expect(isServerFeatureSupported(createState(), 'http://jitsi.org/protocol/focus')).toBe(false);
        });
    });

    describe('toJid', () => {
        it('returns id unchanged if it already contains @', () => {
            expect(toJid('user@auth.example.com', { authdomain: 'ignored.example.com', domain: 'example.com' }))
                .toBe('user@auth.example.com');
        });

        it('appends authdomain when present, otherwise falls back to domain', () => {
            expect(toJid('alice', { authdomain: 'auth.example.com', domain: 'example.com' }))
                .toBe('alice@auth.example.com');
            expect(toJid('bob', { domain: 'example.com' }))
                .toBe('bob@example.com');
        });
    });
});
