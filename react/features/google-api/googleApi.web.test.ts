// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger', () => ({ default: { error: vi.fn() } }));

describe('Google Identity script retries', () => {
    const scripts: HTMLScriptElement[] = [];
    const googleApiClient = {
        client: {},
        load: (_library: string, options: { callback: () => void; }) => options.callback()
    };

    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
        scripts.length = 0;
        vi.stubGlobal('gapi', googleApiClient);
        vi.spyOn(document.head, 'appendChild').mockImplementation(node => {
            if (node instanceof HTMLScriptElement) {
                scripts.push(node);
            }

            return node;
        });
    });

    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('keeps a failed retry cached for the full delay after its own failure', async () => {
        // @ts-expect-error The Google web API is implemented in JavaScript.
        const { default: googleApi } = await import('./googleApi.web.js');
        const initial = googleApi.get();

        expect(scripts).toHaveLength(1);
        scripts[0].dispatchEvent(new Event('error'));
        await expect(initial).rejects.toThrow('Failed to load');

        await vi.advanceTimersByTimeAsync(1000);
        const retry = googleApi.get(true);

        expect(scripts).toHaveLength(2);
        scripts[1].dispatchEvent(new Event('error'));
        await expect(retry).rejects.toThrow('Failed to load');

        await vi.advanceTimersByTimeAsync(4000);
        const cached = googleApi.get();

        // Settle an unexpected request so a regression fails without live network or retries.
        scripts[2]?.dispatchEvent(new Event('error'));
        await expect(cached).rejects.toThrow('Failed to load');
        expect(scripts).toHaveLength(2);

        await vi.advanceTimersByTimeAsync(1000);
        const recovered = googleApi.get();

        expect(scripts).toHaveLength(3);
        vi.stubGlobal('google', { accounts: {} });
        scripts[2].dispatchEvent(new Event('load'));
        await expect(recovered).resolves.toBe(googleApiClient);
    });
});
