// @vitest-environment happy-dom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
    isVisitor: false
}));

const mockApi = vi.hoisted(() => ({
    _getFormattedDisplayName: vi.fn(() => 'Test User'),
    _getLargeVideo: vi.fn(() => null),
    _getOnStageParticipant: vi.fn(() => 'p1'),
    _getPrejoinVideo: vi.fn(() => null),
    _isLargeVideoVisible: vi.fn(() => false),
    _isPrejoinVideoVisible: vi.fn(() => false),
    _sendDocumentPiPSignal: vi.fn(),
    executeCommand: vi.fn(),
    getAvatarURL: vi.fn(() => ''),
    getCustomAvatarBackgrounds: vi.fn(() => Promise.resolve({ avatarBackgrounds: [] })),
    getDisplayName: vi.fn(() => 'Test User'),
    isAudioAvailable: vi.fn(() => Promise.resolve(true)),
    isAudioDisabled: vi.fn(() => Promise.resolve(false)),
    isAudioMuted: vi.fn(() => Promise.resolve(false)),
    isVideoAvailable: vi.fn(() => Promise.resolve(true)),
    isVideoMuted: vi.fn(() => Promise.resolve(false)),
    isVisitor: vi.fn(() => mockState.isVisitor),
    on: vi.fn(),
    removeListener: vi.fn()
}));

vi.hoisted(() => {
    (globalThis as any).window = (globalThis as any).window || globalThis;
    (globalThis as any).window.alwaysOnTop = { api: mockApi };
});

vi.mock('../base/media-cast/MediaCastReceiver', () => ({
    default: class StubMediaCastReceiver {
        dispose() { /* no-op */ }
        handleSignal() { /* no-op */ }
    }
}));

import AlwaysOnTop from './AlwaysOnTop';
import DocumentPiP from './DocumentPiP';

const TOOLBAR_TIMEOUT = 4000;

/**
 * Helper to flush pending microtasks inside act.
 *
 * @returns {Promise<void>}
 */
async function flushPromises() {
    await act(async () => {
        await Promise.resolve();
    });
}

/**
 * Dispatches a keydown event on window inside act.
 *
 * @param {string} key - The key value.
 * @param {KeyboardEventInit} init - Optional event flags.
 * @returns {KeyboardEvent}
 */
function pressKey(key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key,
        ...init
    });

    act(() => {
        (document.activeElement || document.body).dispatchEvent(event);
    });

    return event;
}

describe.each([
    [ 'AlwaysOnTop', AlwaysOnTop ],
    [ 'DocumentPiP', DocumentPiP ]
])('%s toolbar keyboard focus', (_name, Component) => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    beforeEach(async () => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        vi.useFakeTimers();
        mockState.isVisitor = false;
        vi.clearAllMocks();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        act(() => {
            root.render(<Component />);
        });
        await flushPromises();
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
        vi.useRealTimers();
    });

    const getToolbar = () => container.querySelector('.always-on-top-toolbox') as HTMLElement;
    const getButtons = () => Array.from(
        container.querySelectorAll<HTMLElement>('.always-on-top-toolbox [role="button"][tabindex="0"]')
    );

    it('fades out after timeout when idle, then reveals and focuses first control on Tab', () => {
        expect(getToolbar().className).toContain('fadeIn');

        act(() => {
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT);
        });
        expect(getToolbar().className).toContain('fadeOut');

        const event = pressKey('Tab');

        expect(event.defaultPrevented).toBe(true);
        expect(getToolbar().className).toContain('fadeIn');
        expect(document.activeElement).toBe(getButtons()[0]);
    });

    it('reveals and focuses last control on Shift+Tab after fade out', () => {
        act(() => {
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT);
        });
        expect(getToolbar().className).toContain('fadeOut');

        const event = pressKey('Tab', { shiftKey: true });
        const buttons = getButtons();

        expect(event.defaultPrevented).toBe(true);
        expect(getToolbar().className).toContain('fadeIn');
        expect(document.activeElement).toBe(buttons[buttons.length - 1]);
    });

    it('restores focus to the last mouse-selected control on Tab after fade out', () => {
        const buttons = getButtons();
        const videoMuteButton = buttons[1];

        act(() => {
            document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
            videoMuteButton.focus();
        });
        expect(document.activeElement).toBe(videoMuteButton);

        act(() => {
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT);
        });
        expect(getToolbar().className).toContain('fadeOut');

        const event = pressKey('Tab');

        expect(event.defaultPrevented).toBe(true);
        expect(getToolbar().className).toContain('fadeIn');
        expect(document.activeElement).toBe(videoMuteButton);
    });

    it('resets timeout on keyboard activity, fades out after idle, and restores last keyboard-focused control', () => {
        const buttons = getButtons();

        act(() => {
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT);
        });
        expect(getToolbar().className).toContain('fadeOut');

        pressKey('Tab');
        expect(getToolbar().className).toContain('fadeIn');
        expect(document.activeElement).toBe(buttons[0]);

        act(() => {
            buttons[1].focus();
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT - 500);
        });
        expect(getToolbar().className).toContain('fadeIn');

        pressKey('Tab');
        act(() => {
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT - 500);
        });
        expect(getToolbar().className).toContain('fadeIn');

        act(() => {
            vi.advanceTimersByTime(500);
        });
        expect(getToolbar().className).toContain('fadeOut');
        expect(document.activeElement).toBe(document.body);

        pressKey('Tab');
        expect(getToolbar().className).toContain('fadeIn');
        expect(document.activeElement).toBe(buttons[1]);
    });

    it('does not prevent native Tab when toolbar is already visible', () => {
        expect(getToolbar().className).toContain('fadeIn');

        const event = pressKey('Tab');

        expect(event.defaultPrevented).toBe(false);
    });

    it('ignores modified Tab shortcuts (Alt/Ctrl/Meta)', () => {
        act(() => {
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT);
        });
        expect(getToolbar().className).toContain('fadeOut');

        const altTab = pressKey('Tab', { altKey: true });
        const ctrlTab = pressKey('Tab', { ctrlKey: true });
        const metaTab = pressKey('Tab', { metaKey: true });

        expect(altTab.defaultPrevented).toBe(false);
        expect(ctrlTab.defaultPrevented).toBe(false);
        expect(metaTab.defaultPrevented).toBe(false);
        expect(getToolbar().className).toContain('fadeOut');
    });

    it('fades out after timeout when focus came from a pointer click', () => {
        act(() => {
            document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
            getButtons()[0].focus();
        });
        expect(getToolbar().className).toContain('fadeIn');

        act(() => {
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT);
        });
        expect(getToolbar().className).toContain('fadeOut');
    });

    it('reveals toolbar when a control receives focus directly while faded out', () => {
        act(() => {
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT);
        });
        expect(getToolbar().className).toContain('fadeOut');

        act(() => {
            getButtons()[1].focus();
        });
        expect(getToolbar().className).toContain('fadeIn');
    });

    it('focuses HangupButton for visitors on Tab and Shift+Tab after fade out', async () => {
        mockState.isVisitor = true;

        act(() => {
            root.unmount();
            root = createRoot(container);
            root.render(<Component />);
        });
        await flushPromises();

        expect(getButtons()).toHaveLength(1);

        act(() => {
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT);
        });
        expect(getToolbar().className).toContain('fadeOut');

        pressKey('Tab');
        expect(getToolbar().className).toContain('fadeIn');
        expect(document.activeElement).toBe(getButtons()[0]);

        act(() => {
            getButtons()[0].blur();
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT);
        });
        expect(getToolbar().className).toContain('fadeOut');

        pressKey('Tab', { shiftKey: true });
        expect(getToolbar().className).toContain('fadeIn');
        expect(document.activeElement).toBe(getButtons()[0]);
    });
});
