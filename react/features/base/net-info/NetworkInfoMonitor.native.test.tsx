// @vitest-environment happy-dom

import { useNetInfoInstance } from '@react-native-community/netinfo';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { useSelector } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import NetworkInfoMonitor from './NetworkInfoMonitor.native';

vi.mock('@react-native-community/netinfo', () => ({
    useNetInfoInstance: vi.fn(() => ({ netInfo: { isConnected: null } }))
}));

vi.mock('react-redux', () => ({
    useDispatch: () => vi.fn(),
    useSelector: vi.fn()
}));

describe('native reachability probes', () => {
    let root: ReturnType<typeof createRoot>;

    beforeEach(() => {
        root = createRoot(document.createElement('div'));
        vi.clearAllMocks();
    });

    afterEach(() => {
        act(() => root.unmount());
    });

    const renderMonitor = (loadingURL?: URL, connectedURL?: URL) => {
        vi.mocked(useSelector).mockImplementation(selector => selector({
            'features/base/config': { locationURL: loadingURL },
            'features/base/connection': { locationURL: connectedURL }
        }));

        act(() => root.render(<NetworkInfoMonitor />));
    };

    it('waits for a deployment URL before starting a reachability check', () => {
        renderMonitor();

        expect(useNetInfoInstance).toHaveBeenLastCalledWith(true, undefined);
    });

    it('uses the active deployment and keeps the same probe when changing rooms there', async () => {
        renderMonitor(undefined, new URL('https://example.org/tenant/room?jwt=secret'));

        const configuration = vi.mocked(useNetInfoInstance).mock.lastCall?.[1];

        expect(useNetInfoInstance).toHaveBeenLastCalledWith(false, expect.objectContaining({
            reachabilityMethod: 'HEAD',
            reachabilityUrl: 'https://example.org/tenant/config.js'
        }));
        await expect(configuration?.reachabilityTest?.(new Response(null, { status: 200 }))).resolves.toBe(true);

        renderMonitor(new URL('https://example.org/tenant/second-room'));

        expect(vi.mocked(useNetInfoInstance).mock.lastCall?.[1]).toBe(configuration);
    });

    it('switches to the new deployment when loading its configuration', () => {
        renderMonitor(undefined, new URL('https://example.org/first-room'));
        renderMonitor(new URL('https://meet.example.net/next-room'), new URL('https://example.org/first-room'));

        expect(useNetInfoInstance).toHaveBeenLastCalledWith(false, expect.objectContaining({
            reachabilityUrl: 'https://meet.example.net/config.js'
        }));
    });
});
