// @vitest-environment happy-dom
import React from 'react';
import { Root, RootOptions, createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { pending, searchSalesforce, stableDispatch, stableT } = vi.hoisted(() => {
    const pendingMap: Record<string, { reject: (e: unknown) => void; resolve: (v: unknown) => void; }> = {};

    return {
        pending: pendingMap,
        searchSalesforce: vi.fn((_url: string, _jwt: string, query: string) => new Promise((resolve, reject) => {
            pendingMap[query] = { reject, resolve };
        })),
        stableDispatch: vi.fn(),
        stableT: (key: string) => key
    };
});

vi.mock('react-redux', () => ({
    useDispatch: () => stableDispatch,
    useSelector: (selector: (state: unknown) => unknown) => selector({
        'features/base/config': { salesforceUrl: 'https://sf' },
        'features/base/jwt': { jwt: 'token' }
    })
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: stableT }) }));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: () => ({ getMeetingUniqueId: () => 'session-1' })
}));
vi.mock('../notifications/actions', () => ({ hideNotification: vi.fn(), showNotification: vi.fn() }));
vi.mock('./functions', () => ({
    confirmPendingAccount: vi.fn(),
    confirmPendingDeal: vi.fn(),
    getSessionSalesforceData: vi.fn(() => Promise.resolve(null)),
    linkSession: vi.fn(),
    rejectPendingAccounts: vi.fn(),
    rejectPendingDeals: vi.fn(),
    searchSalesforce,
    unlinkSession: vi.fn()
}));

import { useSalesforceLinkDialog } from './useSalesforceLinkDialog';

/**
 * Builds search results that contain one account with the given name.
 *
 * @param {string} name - The account name.
 * @returns {Object}
 */
function results(name: string) {
    return {
        accounts: [ { accountId: name, name } ],
        contacts: [],
        leads: [],
        opportunities: []
    };
}

describe('useSalesforceLinkDialog search', () => {
    let container: HTMLDivElement;
    let root: Root;
    let hook: ReturnType<typeof useSalesforceLinkDialog>;

    /**
     * Calls the hook and keeps its latest result.
     *
     * @returns {null}
     */
    function Probe() {
        hook = useSalesforceLinkDialog();

        return null;
    }

    const type = async (text: string) => {
        await act(async () => hook.setSearchTerm(text));
    };
    const wait = async (ms: number) => {
        await act(async () => {
            await vi.advanceTimersByTimeAsync(ms);
        });
    };
    const answer = async (query: string, value: unknown) => {
        await act(async () => {
            pending[query].resolve(value);
            await vi.advanceTimersByTimeAsync(0);
        });
    };
    const fail = async (query: string) => {
        await act(async () => {
            pending[query].reject({ error: 'timeout' });
            await vi.advanceTimersByTimeAsync(0);
        });
    };

    beforeEach(async () => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean; }).IS_REACT_ACT_ENVIRONMENT = true;
        vi.useFakeTimers();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        searchSalesforce.mockClear();
        for (const key of Object.keys(pending)) {
            delete pending[key];
        }
        container = document.createElement('div');
        root = createRoot(container, {} as RootOptions);
        await act(async () => root.render(<Probe />));
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('ignores a search that answers after the input was cleared', async () => {
        await type('ac');
        await wait(500);
        expect(searchSalesforce).toHaveBeenCalledTimes(1);

        await type('');
        await answer('ac', results('ac'));

        expect(hook.searchResults).toBeNull();
        expect(hook.isSearching).toBe(false);
    });

    it('ignores an older search that answers after a newer one', async () => {
        await type('ac');
        await wait(500);
        await type('acme');
        await wait(500);
        expect(searchSalesforce).toHaveBeenCalledTimes(2);

        await answer('acme', results('acme'));
        await answer('ac', results('ac'));

        expect(hook.searchResults).toEqual(results('acme'));
    });

    it('ignores the failure of an older search that answers after a newer one', async () => {
        await type('ac');
        await wait(500);
        await type('acme');
        await wait(500);

        await answer('acme', results('acme'));
        await fail('ac');

        expect(hook.searchResults).toEqual(results('acme'));
        expect(hook.error).toBeNull();
    });

    it('keeps the loading state while the newer search is still running', async () => {
        await type('ac');
        await wait(500);
        await type('acme');
        await wait(500);

        await answer('ac', results('ac'));

        expect(hook.isSearching).toBe(true);
    });

    it('sends no search when the input is cleared before the debounce fires', async () => {
        await type('ac');
        await type('');
        await wait(600);

        expect(searchSalesforce).not.toHaveBeenCalled();
        expect(hook.searchResults).toBeNull();
    });

    it('ignores a search that answers while a newer term is still waiting for debounce', async () => {
        await type('ac');
        await wait(500);
        await type('zebra');
        await wait(100);
        await answer('ac', results('ac'));

        expect(hook.searchResults).toBeNull();
        expect(hook.isSearching).toBe(true);
    });

    it('ignores the failure of a search that answers while a newer term is still waiting for debounce', async () => {
        await type('ac');
        await wait(500);
        await type('zebra');
        await wait(100);
        await fail('ac');

        expect(hook.error).toBeNull();
        expect(hook.isSearching).toBe(true);

        await wait(400);
        await answer('zebra', results('zebra'));

        expect(hook.searchResults).toEqual(results('zebra'));
        expect(hook.isSearching).toBe(false);
    });
});
