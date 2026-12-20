// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { redirectWithStoredParams } from './actions.any';
import { IReduxState } from './types';

vi.mock('../authentication/actions', () => ({ openTokenAuthUrl: vi.fn() }));
vi.mock('../authentication/functions', () => ({
    getTokenAuthUrl: vi.fn(),
    isTokenAuthEnabled: vi.fn()
}));
vi.mock('../base/jwt/functions', () => ({ getJwtExpirationDate: vi.fn() }));
vi.mock('../base/tracks/functions.any', () => ({ isLocalTrackMuted: vi.fn() }));
vi.mock('./functions.any', () => ({ addTrackStateToURL: vi.fn() }));

describe('redirectWithStoredParams', () => {
    const assign = vi.fn();

    const redirect = (href: string) => {
        redirectWithStoredParams('/')(vi.fn(), () => ({
            'features/base/connection': { locationURL: new URL(href) }
        } as IReduxState));

        return assign.mock.calls[0][0];
    };

    beforeEach(() => {
        assign.mockClear();
        vi.spyOn(window.location, 'assign').mockImplementation(assign);
    });

    afterEach(() => vi.restoreAllMocks());

    it.each([
        [ 'no params', '', '' ],
        [ 'a jwt in the search', '?jwt=a.b.c', '' ],
        [ 'a jwt in the hash', '#jwt=a.b.c', '' ],
        [ 'a jwt in both', '?jwt=a.b.c#jwt=a.b.c', '' ],
        [ 'a jwt next to other search params', '?lang=de&jwt=a.b.c&x=1', '?lang=de&x=1' ],
        [ 'a jwt next to config params', '#jwt=a.b.c&config.a=%22b%20c%22', '#config.a=%22b%20c%22' ],
        [ 'other params only', '?lang=de#config.a=true&jwtFoo=1', '?lang=de#config.a=true&jwtFoo=1' ]
    ])('redirects to the given path with %s', (_, params, expected) => {
        expect(redirect(`https://meet.example.com/room${params}`)).toBe(`https://meet.example.com/${expected}`);
    });
});
