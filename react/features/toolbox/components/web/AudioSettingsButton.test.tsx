// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IGUMPendingState } from '../../../base/media/types';
import { SETTINGS_TABS } from '../../../settings/constants';

const { browser, openSettingsDialog, toggleAudioSettings } = vi.hoisted(() => ({
    browser: { mobile: true, narrow: true, deviceSettings: true },
    openSettingsDialog: vi.fn(),
    toggleAudioSettings: vi.fn()
}));

vi.mock('react-redux', () => ({
    connect: (mapState: Function, actions: object) => (Button: React.ComponentType) => (props: object) => (
        <Button
            { ...mapState({
                'features/base/devices': { permissions: { audio: true } },
                'features/base/media': { audio: { gumPending: IGUMPendingState.NONE } },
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
vi.mock('../../../base/lib-jitsi-meet/_', () => ({
    default: { mediaDevices: { isMultipleAudioInputSupported: () => !browser.mobile } }
}));
vi.mock('../../../base/toolbox/components/web/ToolboxButtonWithIcon', () => ({
    default: ({ ariaHasPopup, children, iconDisabled, onIconClick }: {
        ariaHasPopup?: boolean | string;
        children: React.ReactNode;
        iconDisabled: boolean;
        onIconClick: React.MouseEventHandler<HTMLButtonElement>;
    }) => (
        <div>
            {children}
            <button
                aria-label = 'audio-settings'
                data-aria-haspopup = { ariaHasPopup }
                disabled = { iconDisabled }
                onClick = { onIconClick } />
        </div>
    )
}));
vi.mock('../../../settings/actions.web', () => ({ openSettingsDialog, toggleAudioSettings }));
vi.mock('../../../settings/functions.web', () => ({
    getAudioSettingsVisibility: () => false,
    isSettingEnabled: (section: string) => section === 'devices' && browser.deviceSettings
}));
vi.mock('../../../settings/components/web/audio/AudioSettingsPopup', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <div data-audio-popup = { true }>{children}</div>
}));
vi.mock('../../functions.web', () => ({ isAudioSettingsButtonDisabled: () => false }));
vi.mock('./AudioMuteButton', () => ({ default: () => <button aria-label = 'mute' /> }));

import AudioSettingsButton from './AudioSettingsButton';

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

/**
 * Renders the toolbar button with the current browser settings.
 *
 * @returns {HTMLButtonElement | null}
 */
function renderSettingsButton() {
    flushSync(() => root.render(<AudioSettingsButton handleClick = { vi.fn() } />));

    return container.querySelector<HTMLButtonElement>('[aria-label="audio-settings"]');
}

beforeEach(() => {
    browser.mobile = true;
    browser.narrow = true;
    browser.deviceSettings = true;
    vi.clearAllMocks();
    container = document.createElement('div');
    root = createRoot(container);
});

afterEach(() => root.unmount());

describe('Audio settings toolbar shortcut', () => {
    it('opens the Audio settings tab on mobile web', () => {
        const button = renderSettingsButton();

        expect(button?.disabled).toBe(false);
        expect(button?.getAttribute('data-aria-haspopup')).toBe('dialog');
        button?.click();
        expect(openSettingsDialog).toHaveBeenCalledWith(SETTINGS_TABS.AUDIO);
        expect(toggleAudioSettings).not.toHaveBeenCalled();
        expect(container.querySelector('[aria-label="mute"]')).not.toBeNull();
    });

    it('keeps the shortcut hidden when mobile device settings are disabled', () => {
        browser.deviceSettings = false;

        expect(renderSettingsButton()).toBeNull();
    });

    it('keeps the existing audio popup on desktop', () => {
        browser.mobile = false;
        browser.narrow = false;

        const button = renderSettingsButton();

        expect(button?.getAttribute('data-aria-haspopup')).toBe('true');
        button?.click();

        expect(container.querySelector('[data-audio-popup]')).not.toBeNull();
        expect(toggleAudioSettings).toHaveBeenCalledOnce();
        expect(openSettingsDialog).not.toHaveBeenCalled();
    });
});
