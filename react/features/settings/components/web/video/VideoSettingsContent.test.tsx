// @vitest-environment happy-dom

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import VideoSettingsContent from './VideoSettingsContent';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('tss-react/mui', () => ({
    makeStyles: () => () => () => ({
        classes: {},
        cx: (...names: any[]) => names.filter(Boolean).join(' '),
        theme: { palette: {} }
    })
}));
vi.mock('../../../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../../../base/icons/svg', () => ({ IconImage: '', IconVideo: '' }));
vi.mock('../../../../base/lib-jitsi-meet', () => ({ browser: { isFirefox: () => false } }));
vi.mock('../../../../base/media/components/index', () => ({
    Video: ({ className, id }: any) => (<video
        className = { className }
        id = { id } />)
}));
vi.mock('../../../../base/settings/actions', () => ({
    updateSettings: (settings: Object) => ({ type: 'SETTINGS_UPDATED', settings })
}));
vi.mock('../../../../base/ui/components/web/Checkbox', () => ({
    default: ({ checked, onChange }: any) => (<input
        checked = { checked }
        onChange = { onChange }
        type = 'checkbox' />)
}));
vi.mock('../../../../base/ui/components/web/ContextMenu', () => ({ default: ({ children }: any) => children }));
vi.mock('../../../../base/ui/components/web/ContextMenuItem', () => ({ default: () => null }));
vi.mock('../../../../base/ui/components/web/ContextMenuItemGroup', () => ({
    default: ({ children }: any) => children
}));
vi.mock('../../../../virtual-background/functions', () => ({
    checkVirtualBackgroundEnabled: () => false,
    isVirtualBackgroundSupported: () => false
}));
vi.mock('../../../actions', () => ({}));
vi.mock('../../../constants', () => ({ SETTINGS_TABS: {} }));
vi.mock('../../../functions.web', () => ({
    createLocalVideoTracks: (ids: string[]) => Promise.resolve(ids.map(deviceId => ({
        deviceId,
        jitsiTrack: { dispose: () => undefined, getTrackLabel: () => deviceId }
    })))
}));

describe('VideoSettingsContent', () => {
    const container = document.createElement('div');
    let root: ReturnType<typeof createRoot>;

    afterEach(() => act(() => root.unmount()));

    it('mirrors the previews only while "Mirror my video" is on', async () => {
        const store = createStore((state: any = {
            'features/base/config': {},
            'features/base/devices': { availableDevices: {} },
            'features/base/settings': { localFlipX: true }
        }, action: any) => action.type === 'SETTINGS_UPDATED'
            ? { ...state, 'features/base/settings': action.settings }
            : state);
        const isMirrored = () => container.querySelector('video')?.classList.contains('flipVideoX');

        root = createRoot(container);
        await act(async () => root.render(
            <Provider store = { store }>
                <VideoSettingsContent
                    currentCameraDeviceId = 'camera'
                    setVideoInputDevice = { vi.fn() }
                    toggleVideoSettings = { vi.fn() }
                    videoDeviceIds = { [ 'camera' ] } />
            </Provider>
        ));
        expect(isMirrored()).toBe(true);

        act(() => container.querySelector('input')?.click());
        expect(isMirrored()).toBe(false);
    });
});
