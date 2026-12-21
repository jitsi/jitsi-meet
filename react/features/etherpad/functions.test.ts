import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';

import { getSharedDocumentUrl } from './functions';

/**
 * Builds a minimal Redux state for testing etherpad functions.
 *
 * @param {string} documentUrl - Shared document URL.
 * @param {string} displayName - Local user display name.
 * @returns {IReduxState}
 */
function makeState(documentUrl?: string, displayName?: string): IReduxState {
    return {
        'features/base/settings': {
            displayName
        },
        'features/etherpad': {
            documentUrl,
            editing: false
        }
    } as unknown as IReduxState;
}

describe('Etherpad Functions Unit Tests', () => {
    describe('getSharedDocumentUrl', () => {
        it('returns undefined when documentUrl is missing', () => {
            expect(getSharedDocumentUrl(makeState(undefined, 'Alice'))).toBeUndefined();
        });

        it.each([
            [
                'merges the default options with the query string of documentUrl',
                'https://pad.example.com/p/room1?lang=de&showChat=true',
                {
                    lang: 'de',
                    showChat: 'true',
                    showControls: 'true',
                    showLineNumbers: 'true',
                    useMonospaceFont: 'false'
                }
            ],
            [
                'appends default etherpad query options without userName when displayName is unset',
                'https://pad.example.com/p/room1',
                {
                    showChat: 'false',
                    showControls: 'true',
                    showLineNumbers: 'true',
                    useMonospaceFont: 'false'
                }
            ]
        ])('%s', (_, inputUrl, expectedParams) => {
            const url = new URL(getSharedDocumentUrl(makeState(inputUrl)) ?? '');

            expect(Object.fromEntries(url.searchParams)).toEqual(expectedParams);
        });

        it('appends encoded userName when displayName is set and supports state getter functions', () => {
            const url = getSharedDocumentUrl(() => makeState('https://pad.example.com/p/room1', 'Alice Smith'));

            expect(url).toBe(
                'https://pad.example.com/p/room1?showControls=true&showChat=false&showLineNumbers=true&useMonospaceFont=false&userName=Alice+Smith'
            );
        });
    });
});
