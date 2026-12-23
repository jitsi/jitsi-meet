import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { isInBreakoutRoom } from '../breakout-rooms/functions';

import {
    confirmPendingAccount,
    confirmPendingDeal,
    formatAmount,
    getSessionSalesforceData,
    isSalesforceEnabled,
    linkSession,
    rejectPendingAccounts,
    rejectPendingDeals,
    searchSalesforce,
    unlinkSession
} from './functions';
import { IAccountMatch } from './types';

vi.mock('../breakout-rooms/functions', () => ({
    isInBreakoutRoom: vi.fn()
}));

describe('features/salesforce functions', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.clearAllMocks();
    });

    describe('formatAmount', () => {
        it('formats numbers with thousand separators', () => {
            expect(formatAmount(0)).toBe('0');
            expect(formatAmount(999)).toBe('999');
            expect(formatAmount(1000)).toBe('1,000');
            expect(formatAmount(1234567)).toBe('1,234,567');
        });
    });

    describe('isSalesforceEnabled', () => {
        it('returns true when salesforceUrl is set and not in a breakout room', () => {
            vi.mocked(isInBreakoutRoom).mockReturnValue(false);
            const state = {
                'features/base/config': {
                    salesforceUrl: 'https://metrics.example.com'
                }
            } as unknown as IReduxState;

            expect(isSalesforceEnabled(state)).toBe(true);
        });

        it('returns false when salesforceUrl is missing', () => {
            vi.mocked(isInBreakoutRoom).mockReturnValue(false);
            const state = {
                'features/base/config': {}
            } as unknown as IReduxState;

            expect(isSalesforceEnabled(state)).toBe(false);
        });

        it('returns false when in a breakout room', () => {
            vi.mocked(isInBreakoutRoom).mockReturnValue(true);
            const state = {
                'features/base/config': {
                    salesforceUrl: 'https://metrics.example.com'
                }
            } as unknown as IReduxState;

            expect(isSalesforceEnabled(state)).toBe(false);
        });
    });

    describe('API helpers', () => {
        const baseUrl = 'https://metrics.example.com';
        const jwt = 'test-jwt';
        const sessionId = 'session-123';

        const mockFetchSuccess = (body: unknown) => {
            const fetchMock = vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve(body)
            } as Response);

            vi.stubGlobal('fetch', fetchMock);

            return fetchMock;
        };

        it('getSessionSalesforceData extracts session data', async () => {
            const sfData = { pendingAccounts: [], pendingDeals: [] };
            const fetchMock = mockFetchSuccess({
                crmDataBySession: {
                    [sessionId]: {
                        salesforce: sfData
                    }
                }
            });

            const result = await getSessionSalesforceData(baseUrl, jwt, sessionId);

            expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/api/sessions/crm`, {
                method: 'POST',
                body: JSON.stringify({ sessionIds: [ sessionId ] }),
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${jwt}`
                }
            });
            expect(result).toEqual(sfData);
        });

        it('getSessionSalesforceData returns null when session data is missing', async () => {
            mockFetchSuccess({ crmDataBySession: {} });
            const missingResult = await getSessionSalesforceData(baseUrl, jwt, sessionId);

            expect(missingResult).toBeNull();
        });

        it('searchSalesforce encodes the query', async () => {
            const searchResult = { accounts: [], contacts: [], leads: [], opportunities: [] };
            const fetchMock = mockFetchSuccess(searchResult);

            const res = await searchSalesforce(baseUrl, jwt, 'Acme & Co');

            expect(fetchMock).toHaveBeenCalledWith(
                `${baseUrl}/api/salesforce/search?q=Acme%20%26%20Co`,
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${jwt}`
                    }
                }
            );
            expect(res).toEqual(searchResult);
        });

        it('searchSalesforce rejects with JSON body on non-ok response', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
                ok: false,
                json: () => Promise.resolve({ error: 'Unauthorized' })
            } as Response));

            await expect(searchSalesforce(baseUrl, jwt, 'Acme')).rejects.toEqual({ error: 'Unauthorized' });
        });

        it('searchSalesforce rejects with parse error when non-ok response is not JSON', async () => {
            const parseError = new SyntaxError('Unexpected token < in JSON');

            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
                ok: false,
                json: () => Promise.reject(parseError)
            } as Response));

            await expect(searchSalesforce(baseUrl, jwt, 'Acme')).rejects.toBe(parseError);
        });

        it('linkSession sends POST to link endpoint', async () => {
            const account: IAccountMatch = {
                accountId: 'acc-1',
                accountName: 'Acme',
                matchConfidence: 0.9
            };
            const fetchMock = mockFetchSuccess({ success: true });

            await linkSession(baseUrl, jwt, sessionId, 'Account', account);

            expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/api/salesforce/sessions/${sessionId}/link`, {
                method: 'POST',
                body: JSON.stringify({ type: 'Account', data: account }),
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${jwt}`
                }
            });
        });

        it('confirmPendingAccount sends POST to confirm-account endpoint', async () => {
            const fetchMock = mockFetchSuccess({ success: true });

            await confirmPendingAccount(baseUrl, jwt, sessionId, 'acc-1');

            expect(fetchMock).toHaveBeenCalledWith(
                `${baseUrl}/api/salesforce/sessions/${sessionId}/confirm-account`,
                {
                    method: 'POST',
                    body: JSON.stringify({ accountId: 'acc-1' }),
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${jwt}`
                    }
                }
            );
        });

        it('rejectPendingAccounts sends DELETE to pending-accounts endpoint', async () => {
            const fetchMock = mockFetchSuccess({ success: true });

            await rejectPendingAccounts(baseUrl, jwt, sessionId);

            expect(fetchMock).toHaveBeenCalledWith(
                `${baseUrl}/api/salesforce/sessions/${sessionId}/pending-accounts`,
                {
                    method: 'DELETE',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${jwt}`
                    }
                }
            );
        });

        it('confirmPendingDeal sends POST to confirm-deal endpoint', async () => {
            const fetchMock = mockFetchSuccess({ success: true });

            await confirmPendingDeal(baseUrl, jwt, sessionId, 'opp-1');

            expect(fetchMock).toHaveBeenCalledWith(
                `${baseUrl}/api/salesforce/sessions/${sessionId}/confirm-deal`,
                {
                    method: 'POST',
                    body: JSON.stringify({ opportunityId: 'opp-1' }),
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${jwt}`
                    }
                }
            );
        });

        it('rejectPendingDeals sends DELETE to pending-deals endpoint', async () => {
            const fetchMock = mockFetchSuccess({ success: true });

            await rejectPendingDeals(baseUrl, jwt, sessionId);

            expect(fetchMock).toHaveBeenCalledWith(
                `${baseUrl}/api/salesforce/sessions/${sessionId}/pending-deals`,
                {
                    method: 'DELETE',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${jwt}`
                    }
                }
            );
        });

        it('unlinkSession sends DELETE to link endpoint', async () => {
            const fetchMock = mockFetchSuccess({ success: true });

            await unlinkSession(baseUrl, jwt, sessionId, 'Opportunity', 'opp-1');

            expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/api/salesforce/sessions/${sessionId}/link`, {
                method: 'DELETE',
                body: JSON.stringify({ type: 'Opportunity', id: 'opp-1' }),
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${jwt}`
                }
            });
        });
    });
});
