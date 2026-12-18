// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IGUMPendingState } from '../../../base/media/types';
import { SETTINGS_TABS } from '../../../settings/constants';

const { browser, openSettingsDialog, toggleVideoSettings, state } = vi.hoisted(() => ({
    browser: { mobile: true, narrow: true, deviceSettings: true },
    openSettingsDialog: vi.fn(),
    toggleVideoSettings: vi.fn(),
    state: { hasTrack: false, settingsDisabled: false }
}));

vi.mock('react-redux', () => ({
    connect: (mapState: Function, actions: object) => (Button: React.ComponentType) => (props: object) => (
        <Button
            { ...mapState({
                'features/base/devices': { permissions: { video: true } },
                'features/base/media': { video: { gumPending: IGUMPendingState.NONE } },
                'features/base/responsive-ui': { isNarrowLayout: browser.narrow }
            }) }
            { ...actions }
            { ...props } />
    )
}));
vi.mock('../../../base/environment/utils', () => ({ isMobileBrowser: () => browser.mobile }));
vi.mock('../../../base/i18n/functions', () => {
    return {
        translate: (Button: React.ComponentType<{ t: (key: string) => string; }>) => (props: object) => (
            <Button
                { ...props }
                { ...{ t: (key: string) => key } } />
        )
    };
});
vi.mock('../../../base/icons/svg', () => ({ IconArrowUp: () => null }));
vi.mock('../../../base/tracks/functions.web', () => ({ getLocalJitsiVideoTrack: () => (state.hasTrack ? {} : null) }));
vi.mock('../../../base/toolbox/components/web/ToolboxButtonWithIcon', () => ({
    default: ({ ariaControls, ariaHasPopup, children, iconDisabled, onIconClick }: {
        ariaControls?: string;
        ariaHasPopup?: boolean | string;
        children: React.ReactNode;
        iconDisabled: boolean;
        onIconClick: React.MouseEventHandler<HTMLButtonElement>;
    }) => (
        <div>
            {children}
            <button
                aria-label = 'video-settings'
                data-aria-controls = { ariaControls }
                data-aria-haspopup = { ariaHasPopup }
                disabled = { iconDisabled }
                onClick = { onIconClick } />
        </div>
    )
}));
vi.mock('../../../settings/actions.web', () => ({ openSettingsDialog, toggleVideoSettings }));
vi.mock('../../../settings/functions.web', () => ({
    getVideoSettingsVisibility: () => false,
    isSettingEnabled: (section: string) => section === 'devices' && browser.deviceSettings
}));
vi.mock('../../../settings/components/web/video/VideoSettingsPopup', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <div data-video-popup = { true }>{children}</div>
}));
vi.mock('../../functions.web', () => ({ isVideoSettingsButtonDisabled: () => state.settingsDisabled }));
vi.mock('./VideoMuteButton', () => ({ default: () => <button aria-label = 'mute' /> }));

import VideoSettingsButton from './VideoSettingsButton';

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

/**
 * Renders the toolbar button with the current browser settings.
 *
 * @returns {HTMLButtonElement | null}
 */
function renderSettingsButton() {
    flushSync(() => root.render(<VideoSettingsButton handleClick = { vi.fn() } />));

    return container.querySelector<HTMLButtonElement>('[aria-label="video-settings"]');
}

beforeEach(() => {
    browser.mobile = true;
    browser.narrow = true;
    browser.deviceSettings = true;
    state.hasTrack = false;
    state.settingsDisabled = false;
    vi.clearAllMocks();
    container = document.createElement('div');
    root = createRoot(container);
});

afterEach(() => root.unmount());

describe('Video settings toolbar shortcut', () => {
    it('opens the Video settings tab on mobile web', () => {
        const button = renderSettingsButton();

        expect(button?.disabled).toBe(false);
        expect(button?.getAttribute('data-aria-haspopup')).toBe('dialog');
        expect(button?.getAttribute('data-aria-controls')).toBeNull();
        button?.click();
        expect(openSettingsDialog).toHaveBeenCalledWith(SETTINGS_TABS.VIDEO);
        expect(toggleVideoSettings).not.toHaveBeenCalled();
        expect(container.querySelector('[aria-label="mute"]')).not.toBeNull();
    });

    it('keeps the shortcut hidden when mobile device settings are disabled', () => {
        browser.deviceSettings = false;

        expect(renderSettingsButton()).toBeNull();
    });

    it('keeps the existing video popup on desktop', () => {
        browser.mobile = false;
        browser.narrow = false;
        const button = renderSettingsButton();

        expect(button?.getAttribute('data-aria-haspopup')).toBe('true');
        expect(button?.getAttribute('data-aria-controls')).toBe('video-settings-dialog');
        button?.click();

        expect(container.querySelector('[data-video-popup]')).not.toBeNull();
        expect(toggleVideoSettings).toHaveBeenCalledOnce();
        expect(openSettingsDialog).not.toHaveBeenCalled();
    });

    it('keeps the desktop arrow enabled with a local video track when the device list is empty', () => {
        browser.mobile = false;
        browser.narrow = false;
        state.hasTrack = true;
        state.settingsDisabled = true;

        expect(renderSettingsButton()?.disabled).toBe(false);
    });
});
