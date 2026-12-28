import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IReduxState } from '../app/types';
import type { IJitsiConference } from '../base/conference/reducer';

import {
    getJaasJWT,
    getVpaasTenant,
    isFeatureDisabled,
    isVpaasMeeting,
    sendGetCustomerIdRequest,
    sendGetDetailsRequest,
    sendGetJWTRequest
} from './functions';

const createState = (overrides: {
    config?: Record<string, any>;
    jaas?: Record<string, any>;
    pathname?: string;
} = {}) => ({
    'features/base/config': overrides.config ?? {},
    'features/base/connection': overrides.pathname !== undefined
        ? { locationURL: new URL(`https://8x8.vc${overrides.pathname}`) }
        : {},
    'features/jaas': overrides.jaas ?? {}
}) as unknown as IReduxState;

describe('jaas functions', () => {
    const originalFetch = globalThis.fetch;

    beforeEach(() => {
        globalThis.fetch = vi.fn();
    });

    afterEach(() => {
        globalThis.fetch = originalFetch;
        vi.restoreAllMocks();
    });

    describe('getVpaasTenant and isVpaasMeeting', () => {
        it('extracts vpaas tenant and identifies vpaas meetings', () => {
            const vpaasState = createState({ pathname: '/vpaas-magic-cookie-abc123/my-room' });

            expect(getVpaasTenant(vpaasState)).toBe('vpaas-magic-cookie-abc123');
            expect(isVpaasMeeting(vpaasState)).toBe(true);
        });

        it('returns empty string for non-vpaas path and false when locationURL is missing', () => {
            const regularState = createState({ pathname: '/regular-tenant/my-room' });

            expect(getVpaasTenant(regularState)).toBe('');
            expect(isVpaasMeeting(regularState)).toBe(false);

            const rootState = createState({ pathname: '/' });

            expect(getVpaasTenant(rootState)).toBe('');
            expect(isVpaasMeeting(rootState)).toBe(false);

            const emptyState = createState();

            expect(isVpaasMeeting(emptyState)).toBe(false);
        });
    });

    describe('isFeatureDisabled', () => {
        it('checks whether the feature is listed in disabledFeatures', () => {
            const state = createState({
                jaas: {
                    disabledFeatures: [ 'recording', 'livestreaming' ]
                }
            });

            expect(isFeatureDisabled(state, 'recording' as any)).toBe(true);
            expect(isFeatureDisabled(state, 'transcription' as any)).toBe(false);
            expect(isFeatureDisabled(createState(), 'recording' as any)).toBe(false);
        });
    });

    describe('sendGetCustomerIdRequest', () => {
        const conference = {
            room: { roomjid: 'room@muc.example.com' }
        } as unknown as IJitsiConference;

        it('fetches customer id with encoded roomJid and returns response body on ok', async () => {
            vi.mocked(globalThis.fetch).mockResolvedValue({
                ok: true,
                json: async () => ({ customerId: 'cust-42' })
            } as Response);

            const state = createState({
                config: { jaasConferenceCreatorUrl: 'https://api.example.com/creator' }
            });

            const res = await sendGetCustomerIdRequest(conference, state);

            expect(globalThis.fetch).toHaveBeenCalledWith(
                'https://api.example.com/creator?conference=room%40muc.example.com'
            );
            expect(res).toEqual({ customerId: 'cust-42' });
        });

        it('returns undefined when url or roomJid is missing or response is not ok', async () => {
            expect(await sendGetCustomerIdRequest(conference, createState())).toBeUndefined();
            expect(globalThis.fetch).not.toHaveBeenCalled();

            vi.mocked(globalThis.fetch).mockResolvedValue({
                ok: false,
                json: async () => ({ error: 'not found' })
            } as Response);

            const state = createState({
                config: { jaasConferenceCreatorUrl: 'https://api.example.com/creator' }
            });

            expect(await sendGetCustomerIdRequest(conference, state)).toBeUndefined();
        });
    });

    describe('sendGetDetailsRequest', () => {
        it('fetches tenant details and throws on non-ok response', async () => {
            vi.mocked(globalThis.fetch).mockResolvedValueOnce({
                ok: true,
                json: async () => ({ status: 'ACTIVE' })
            } as Response);

            const res = await sendGetDetailsRequest({
                appId: 'vpaas-magic-cookie-1/2',
                baseUrl: 'https://jaas.example.com'
            });

            expect(globalThis.fetch).toHaveBeenCalledWith(
                'https://jaas.example.com/v1/public/tenants/vpaas-magic-cookie-1%2F2'
            );
            expect(res).toEqual({ status: 'ACTIVE' });

            vi.mocked(globalThis.fetch).mockResolvedValueOnce({ ok: false } as Response);
            await expect(sendGetDetailsRequest({
                appId: 'app1',
                baseUrl: 'https://jaas.example.com'
            })).rejects.toThrow();
        });
    });

    describe('sendGetJWTRequest and getJaasJWT', () => {
        it('fetches JWT when jaasTokenUrl and vpaas tenant are present', async () => {
            vi.mocked(globalThis.fetch).mockResolvedValue({
                ok: true,
                json: async () => ({ token: 'jwt-token-xyz' })
            } as Response);

            const state = createState({
                config: { jaasTokenUrl: 'https://token.example.com' },
                pathname: '/vpaas-magic-cookie-abc/room1'
            });

            const token = await getJaasJWT(state);

            expect(globalThis.fetch).toHaveBeenCalledWith(
                'https://token.example.com/v1/public/token/vpaas-magic-cookie-abc',
                { method: 'GET' }
            );
            expect(token).toBe('jwt-token-xyz');
        });

        it('returns undefined without fetching when jaasTokenUrl or vpaas tenant is missing', async () => {
            expect(await getJaasJWT(createState({ pathname: '/regular/room1' }))).toBeUndefined();
            expect(globalThis.fetch).not.toHaveBeenCalled();
        });

        it('handles fetch errors gracefully in getJaasJWT and throws in sendGetJWTRequest', async () => {
            vi.mocked(globalThis.fetch).mockResolvedValue({ ok: false } as Response);

            await expect(sendGetJWTRequest({
                appId: 'app1',
                baseUrl: 'https://token.example.com'
            })).rejects.toThrow();

            const state = createState({
                config: { jaasTokenUrl: 'https://token.example.com' },
                pathname: '/vpaas-magic-cookie-abc/room1'
            });

            expect(await getJaasJWT(state)).toBeUndefined();
        });
    });
});
