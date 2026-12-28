// @vitest-environment happy-dom

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import VirtualBackgroundPreview from './VirtualBackgroundPreview';

vi.mock('tss-react/mui', () => ({
    withStyles: Object.assign((Component: any) => Component, { getClasses: () => ({}) })
}));
vi.mock('../../base/i18n/functions', () => ({ translate: (Component: any) => Component }));
vi.mock('../../base/media/components/index', () => ({
    Video: ({ className }: any) => <video className = { className } />
}));
vi.mock('../../base/tracks/functions', () => ({
    createLocalTracksF: () => Promise.resolve([ { dispose: () => undefined } ])
}));
vi.mock('../../base/ui/components/web/Spinner', () => ({ default: () => null }));
vi.mock('../actions', () => ({}));

describe('VirtualBackgroundPreview', () => {
    const container = document.createElement('div');
    let root: ReturnType<typeof createRoot>;

    afterEach(() => act(() => root.unmount()));

    it.each([ true, false ])('follows the mirror setting (localFlipX=%s)', async localFlipX => {
        root = createRoot(container);
        await act(async () => root.render(
            <Provider store = { createStore(() => ({})) }>
                <VirtualBackgroundPreview
                    loadedPreview = { vi.fn() }
                    localFlipX = { localFlipX }
                    options = {{}}
                    selectedVideoInputId = 'camera' />
            </Provider>
        ));

        expect(container.querySelector('video')?.classList.contains('flipVideoX')).toBe(localFlipX);
    });
});
