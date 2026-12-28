import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';

import { VPAAS_TENANT_PREFIX } from './constants';
import { getVpaasTenant, isFeatureDisabled, isVpaasMeeting } from './functions';

describe('jaas functions', () => {
    it('extracts vpaas tenant when present in locationURL pathname', () => {
        const tenant = `${VPAAS_TENANT_PREFIX}abc123`;
        const state = {
            'features/base/connection': {
                locationURL: new URL(`https://8x8.vc/${tenant}/myroom`)
            }
        } as unknown as IReduxState;

        expect(getVpaasTenant(state)).toBe(tenant);
        expect(isVpaasMeeting(state)).toBe(true);
    });

    it('returns empty tenant and false for non-vpaas meetings or missing locationURL', () => {
        const nonVpaas = {
            'features/base/connection': {
                locationURL: new URL('https://meet.jit.si/myroom')
            }
        } as unknown as IReduxState;
        const missingUrl = {
            'features/base/connection': {}
        } as unknown as IReduxState;

        expect(getVpaasTenant(nonVpaas)).toBe('');
        expect(isVpaasMeeting(nonVpaas)).toBe(false);
        expect(getVpaasTenant(missingUrl)).toBe('');
        expect(isVpaasMeeting(missingUrl)).toBe(false);
    });

    it.each([
        [ 'only in the room name', `/other-tenant/${VPAAS_TENANT_PREFIX}room` ],
        [ 'not at the start of the tenant', `/my-${VPAAS_TENANT_PREFIX}abc123/myroom` ],
        [ 'incomplete', '/vpaas-abc123/myroom' ]
    ])('is not a vpaas meeting when the prefix is %s', (_, path) => {
        const state = {
            'features/base/connection': {
                locationURL: new URL(path, 'https://8x8.vc')
            }
        } as unknown as IReduxState;

        expect(getVpaasTenant(state)).toBe('');
        expect(isVpaasMeeting(state)).toBe(false);
    });

    it('checks whether a feature is disabled in jaas state', () => {
        const state = {
            'features/jaas': {
                disabledFeatures: [ 'recording' ]
            }
        } as unknown as IReduxState;

        expect(isFeatureDisabled(state, 'recording')).toBe(true);
        expect(isFeatureDisabled(state, 'livestreaming')).toBe(false);
    });

    it('treats a feature as enabled when disabledFeatures is missing', () => {
        const state = {
            'features/jaas': {}
        } as unknown as IReduxState;

        expect(isFeatureDisabled(state, 'recording')).toBe(false);
    });
});
