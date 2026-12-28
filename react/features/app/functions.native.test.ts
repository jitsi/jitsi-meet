import { describe, expect, it, vi } from 'vitest';

import { parseURIString } from '../base/util/uri';

import { getDefaultURL } from './functions.native';
import { IReduxState } from './types';

vi.mock('react-native', () => ({ NativeModules: { AppInfo: {} } }));
vi.mock('../base/settings/functions.native', () => ({
    getServerURL: (state: IReduxState) => state['features/base/settings'].serverURL
}));
vi.mock('./functions.any', () => ({}));

const getDefaultURLFor = (serverURL: string) => getDefaultURL({
    'features/base/settings': { serverURL }
} as IReduxState);

describe('getDefaultURL on native', () => {
    it.each([
        [ 'https://example.com/meet', 'https://example.com/meet/' ],
        [ 'https://example.com:8443/a/b', 'https://example.com:8443/a/b/' ],
        [ 'https://example.com/meet?a=1#config.b=2', 'https://example.com/meet/?a=1#config.b=2' ]
    ])('ends the path of %s with a slash', (serverURL, expected) => {
        expect(getDefaultURLFor(serverURL)).toBe(expected);
    });

    it.each([
        'https://example.com',
        'https://example.com/',
        'https://example.com/meet/',
        'example.com'
    ])('returns %s unchanged', serverURL => {
        expect(getDefaultURLFor(serverURL)).toBe(serverURL);
    });

    it('does not identify a room when the server is deployed under a path', () => {
        const { contextRoot, room } = parseURIString(getDefaultURLFor('https://example.com/meet'));

        expect(contextRoot).toBe('/meet/');
        expect(room).toBeUndefined();
    });
});
