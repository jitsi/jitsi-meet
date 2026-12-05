// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';
import { ILocalParticipant } from '../participants/types';

// Mock participants/functions because its transitive imports fail in happy-dom with 'interfaceConfig is not defined'.
vi.mock('../participants/functions', () => ({
    getLocalParticipant: (state: Partial<IReduxState>) => state?.['features/base/participants']?.local
}));

import { JWT_VALIDATION_ERRORS } from './constants';
import {
    getJwtExpirationDate,
    getJwtName,
    isJwtFeatureEnabled,
    isJwtFeatureEnabledStateless,
    parseJWTFromURLParams,
    stripJwtSignatures,
    validateJwt
} from './functions';

/**
 * Helper to construct a base64url-encoded mock JWT string.
 *
 * @param {Record<string, unknown>|null} header - The JWT header object.
 * @param {Record<string, unknown>|null} payload - The JWT payload object.
 * @param {string} [signature] - The signature string.
 * @returns {string} The mock JWT string.
 */
function createMockJwt(
        header: Record<string, unknown> | null,
        payload: Record<string, unknown> | null,
        signature = 'mockSignature'
) {
    const b64 = (obj: unknown) => {
        if (obj === null) {
            return Buffer.from('null').toString('base64url');
        }

        return Buffer.from(JSON.stringify(obj)).toString('base64url');
    };

    return `${b64(header)}.${b64(payload)}.${signature}`;
}

/**
 * Helper to construct a minimal mock redux state for JWT selector tests.
 *
 * @param {Partial<IReduxState>} partial - Partial redux state slices.
 * @returns {IReduxState} The cast redux state.
 */
function createMockState(partial: Partial<IReduxState>): IReduxState {
    return partial as IReduxState;
}

describe('JWT Functions Unit Tests', () => {
    describe('parseJWTFromURLParams', () => {
        const hashJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJoYXNoIn0.hashSig';
        const searchJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzZWFyY2gifQ.searchSig';

        it('extracts jwt from the URL hash parameter', () => {
            const url = new URL(`https://meet.jit.si/room#jwt="${hashJwt}"`);

            expect(parseJWTFromURLParams(url)).toBe(hashJwt);
        });

        it('falls back to the search parameter when jwt is not in the hash', () => {
            const url = new URL(`https://meet.jit.si/room?jwt=${searchJwt}#config.startWithAudioMuted=true`);

            expect(parseJWTFromURLParams(url)).toBe(searchJwt);
        });

        it('prefers hash parameter over search parameter when both are present', () => {
            const url = new URL(`https://meet.jit.si/room?jwt=${searchJwt}#jwt="${hashJwt}"`);

            expect(parseJWTFromURLParams(url)).toBe(hashJwt);
        });

        it('returns undefined when jwt is absent from both hash and search', () => {
            const url = new URL('https://meet.jit.si/room#config.startWithAudioMuted=true');

            expect(parseJWTFromURLParams(url)).toBeUndefined();
        });
    });

    describe('stripJwtSignatures', () => {
        it('strips signature from a standard JWT string', () => {
            const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123';
            const stripped = stripJwtSignatures(token);

            expect(stripped).toBe('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0');
        });

        it('strips signature from a URL with jwt query parameter', () => {
            const url = 'https://meet.jit.si/room?jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.secretSignature#toolbar';
            const stripped = stripJwtSignatures(url);

            expect(stripped).toBe(
                'https://meet.jit.si/room?jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0#toolbar'
            );
        });

        it('strips signature from a #jwt= hash parameter', () => {
            const url = 'https://meet.jit.si/room#jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.secretSignature';

            expect(stripJwtSignatures(url)).toBe(
                'https://meet.jit.si/room#jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0'
            );
        });

        it('strips signatures from multiple JWTs in a single string', () => {
            const input = 'first=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig1 '
                + 'second=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIyIn0.sig2';

            expect(stripJwtSignatures(input)).toBe(
                'first=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0 second=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIyIn0'
            );
        });

        it('supports URL objects', () => {
            const urlObj = new URL('https://meet.jit.si/room?jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.secretSignature');
            const stripped = stripJwtSignatures(urlObj);

            expect(stripped).toBe(
                'https://meet.jit.si/room?jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0'
            );
        });

        it('leaves non-JWT strings untouched', () => {
            const regularUrl = 'https://meet.jit.si/my-regular-meeting#config.startWithAudioMuted=true';

            expect(stripJwtSignatures(regularUrl)).toBe(regularUrl);
        });

        it('handles undefined input safely', () => {
            expect(stripJwtSignatures(undefined)).toBe('undefined');
        });
    });

    describe('getJwtExpirationDate', () => {
        it('returns undefined when jwt is undefined or empty', () => {
            expect(getJwtExpirationDate(undefined)).toBeUndefined();
            expect(getJwtExpirationDate('')).toBeUndefined();
        });

        it('extracts expiration timestamp and converts to Date object', () => {
            const expSeconds = 1750000000;
            const token = createMockJwt({ alg: 'HS256' }, { exp: expSeconds });
            const expDate = getJwtExpirationDate(token);

            expect(expDate).toBeInstanceOf(Date);
            expect(expDate?.getTime()).toBe(expSeconds * 1000);
        });
    });

    describe('isJwtFeatureEnabledStateless', () => {
        it('returns default fallback when feature is undefined in features object', () => {
            const resTrue = isJwtFeatureEnabledStateless({
                feature: 'recording',
                ifNotInFeatures: true,
                localParticipantFeatures: {}
            });

            expect(resTrue).toBe(true);

            const resFalse = isJwtFeatureEnabledStateless({
                feature: 'recording',
                ifNotInFeatures: false,
                localParticipantFeatures: undefined
            });

            expect(resFalse).toBe(false);
        });

        it('evaluates boolean true and string "true" as true', () => {
            const booleanRes = isJwtFeatureEnabledStateless({
                feature: 'recording',
                ifNotInFeatures: false,
                localParticipantFeatures: { recording: true }
            });

            expect(booleanRes).toBe(true);

            const stringRes = isJwtFeatureEnabledStateless({
                feature: 'recording',
                ifNotInFeatures: false,
                localParticipantFeatures: { recording: 'true' }
            });

            expect(stringRes).toBe(true);
        });

        it('evaluates boolean false and string "false" as false', () => {
            const booleanRes = isJwtFeatureEnabledStateless({
                feature: 'recording',
                ifNotInFeatures: true,
                localParticipantFeatures: { recording: false }
            });

            expect(booleanRes).toBe(false);

            const stringRes = isJwtFeatureEnabledStateless({
                feature: 'recording',
                ifNotInFeatures: true,
                localParticipantFeatures: { recording: 'false' }
            });

            expect(stringRes).toBe(false);
        });
    });

    describe('isJwtFeatureEnabled', () => {
        it('checks feature from redux state participant features', () => {
            const state = createMockState({
                'features/base/participants': {
                    local: {
                        features: {
                            recording: true
                        }
                    } as ILocalParticipant
                } as IReduxState['features/base/participants']
            });

            expect(isJwtFeatureEnabled(state, 'recording', false)).toBe(true);
            expect(isJwtFeatureEnabled(state, 'livestreaming', false)).toBe(false);
        });

        it('falls back to default when participant has no features', () => {
            const state = createMockState({
                'features/base/participants': {
                    local: {} as ILocalParticipant
                } as IReduxState['features/base/participants']
            });

            expect(isJwtFeatureEnabled(state, 'recording', true)).toBe(true);
            expect(isJwtFeatureEnabled(state, 'recording', false)).toBe(false);
        });
    });

    describe('getJwtName', () => {
        it('retrieves user name from redux jwt state', () => {
            const state = createMockState({
                'features/base/jwt': {
                    user: {
                        id: '1',
                        name: 'Alice Smith'
                    }
                }
            });

            expect(getJwtName(state)).toBe('Alice Smith');
        });

        it('returns undefined if user object or name is not present', () => {
            const stateWithoutUser = createMockState({
                'features/base/jwt': {}
            });

            expect(getJwtName(stateWithoutUser)).toBeUndefined();

            const stateWithEmptyUser = createMockState({
                'features/base/jwt': {
                    user: {} as NonNullable<IReduxState['features/base/jwt']['user']>
                }
            });

            expect(getJwtName(stateWithEmptyUser)).toBeUndefined();
        });
    });

    describe('validateJwt', () => {
        const now = Math.floor(Date.now() / 1000);

        it('validates a correct standard JWT without errors', () => {
            const token = createMockJwt(
                { alg: 'HS256', typ: 'JWT' },
                {
                    context: {
                        features: {
                            livestreaming: 'true',
                            recording: true
                        }
                    },
                    exp: now + 3600,
                    nbf: now - 60
                }
            );

            expect(validateJwt(token)).toEqual([]);
        });

        it('detects missing header or payload', () => {
            const noHeaderToken = createMockJwt(null, { exp: now + 3600 });

            expect(validateJwt(noHeaderToken)).toEqual([
                { key: JWT_VALIDATION_ERRORS.HEADER_NOT_FOUND }
            ]);

            const noPayloadToken = createMockJwt({ alg: 'HS256' }, null);

            expect(validateJwt(noPayloadToken)).toEqual([
                { key: JWT_VALIDATION_ERRORS.PAYLOAD_NOT_FOUND }
            ]);
        });

        it('detects missing kid for JaaS tokens', () => {
            const jaasTokenWithoutKid = createMockJwt(
                { alg: 'HS256' },
                {
                    exp: now + 3600,
                    sub: 'vpaas-magic-cookie-123'
                }
            );

            expect(validateJwt(jaasTokenWithoutKid)).toEqual([
                { key: JWT_VALIDATION_ERRORS.KID_NOT_FOUND }
            ]);
        });

        it('validates JaaS token properties (kid mismatch, aud, iss, features)', () => {
            const invalidJaasToken = createMockJwt(
                {
                    alg: 'HS256',
                    kid: 'wrong-cookie/my-key'
                },
                {
                    aud: 'wrong-aud',
                    context: {},
                    exp: now + 3600,
                    iss: 'wrong-iss',
                    sub: 'vpaas-magic-cookie-123'
                }
            );

            expect(validateJwt(invalidJaasToken)).toEqual([
                { key: JWT_VALIDATION_ERRORS.KID_MISMATCH },
                { key: JWT_VALIDATION_ERRORS.AUD_INVALID },
                { key: JWT_VALIDATION_ERRORS.ISS_INVALID },
                { key: JWT_VALIDATION_ERRORS.FEATURES_NOT_FOUND }
            ]);
        });

        it('validates nbf in the future or invalid format', () => {
            const futureNbfToken = createMockJwt(
                { alg: 'HS256' },
                {
                    context: {},
                    exp: now + 10000,
                    nbf: now + 7200
                }
            );

            expect(validateJwt(futureNbfToken)).toEqual([
                { key: JWT_VALIDATION_ERRORS.NBF_FUTURE }
            ]);

            const invalidNbfToken = createMockJwt(
                { alg: 'HS256' },
                {
                    context: {},
                    exp: now + 3600,
                    nbf: 'not-a-number'
                }
            );

            expect(validateJwt(invalidNbfToken)).toEqual([
                { key: JWT_VALIDATION_ERRORS.NBF_INVALID }
            ]);
        });

        it('validates token expiration (expired token or invalid exp)', () => {
            const expiredToken = createMockJwt(
                { alg: 'HS256' },
                {
                    context: {},
                    exp: now - 3600
                }
            );

            expect(validateJwt(expiredToken)).toEqual([
                { key: JWT_VALIDATION_ERRORS.TOKEN_EXPIRED }
            ]);

            const invalidExpToken = createMockJwt(
                { alg: 'HS256' },
                {
                    context: {},
                    exp: 'invalid-exp'
                }
            );

            expect(validateJwt(invalidExpToken)).toEqual([
                { key: JWT_VALIDATION_ERRORS.EXP_INVALID }
            ]);
        });

        it('validates context features against MEET_FEATURES and value types', () => {
            const tokenWithInvalidFeatures = createMockJwt(
                { alg: 'HS256' },
                {
                    context: {
                        features: {
                            recording: 12345,
                            'unknown-custom-feature': true
                        }
                    },
                    exp: now + 3600
                }
            );

            expect(validateJwt(tokenWithInvalidFeatures)).toEqual([
                {
                    key: JWT_VALIDATION_ERRORS.FEATURE_VALUE_INVALID,
                    args: { feature: 'recording' }
                },
                {
                    key: JWT_VALIDATION_ERRORS.FEATURE_INVALID,
                    args: { feature: 'unknown-custom-feature' }
                }
            ]);
        });

        it('reports CONTEXT_NOT_FOUND when context is missing', () => {
            const noContextToken = createMockJwt(
                { alg: 'HS256' },
                {
                    exp: now + 3600
                }
            );

            expect(validateJwt(noContextToken)).toEqual([
                { key: JWT_VALIDATION_ERRORS.CONTEXT_NOT_FOUND }
            ]);
        });
    });
});
