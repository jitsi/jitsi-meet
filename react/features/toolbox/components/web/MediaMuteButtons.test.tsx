// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IGUMPendingState } from '../../../base/media/types';

import AudioMuteButton from './AudioMuteButton';
import VideoMuteButton from './VideoMuteButton';

const { dispatch } = vi.hoisted(() => ({ dispatch: vi.fn() }));

vi.mock('react-redux', () => ({ connect: () => (Component: unknown) => Component }));
vi.mock('tss-react/mui', () => ({
    withStyles: Object.assign((Component: unknown) => Component, { getClasses: () => ({}) })
}));
vi.mock('../../../analytics/AnalyticsEvents', () => ({}));
vi.mock('../../../analytics/functions', () => ({}));
vi.mock('../../../base/flags/constants', () => ({}));
vi.mock('../../../base/flags/functions', () => ({}));
vi.mock('../../../base/i18n/functions', () => ({ translate: (Component: unknown) => Component }));
vi.mock('../../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../../base/icons/svg', () => ({ IconMic: null, IconMicSlash: null, IconVideo: null, IconVideoOff: null }));
vi.mock('../../../base/media/constants', () => ({ MEDIA_TYPE: { AUDIO: 'audio', VIDEO: 'video' } }));
vi.mock('../../../base/tooltip/components/Tooltip', () => ({
    default: ({ children, content }: { children: React.ReactNode; content: string; }) => (
        <span title = { content }>{ children }</span>
    )
}));
vi.mock('../../../base/tracks/functions', () => ({}));
vi.mock('../../../base/ui/components/web/ContextMenuItem', () => ({
    default: ({ accessibilityLabel }: { accessibilityLabel: string; }) => (
        <button
            aria-label = { accessibilityLabel }
            role = 'button' />
    )
}));
vi.mock('../../../base/ui/components/web/Spinner', () => ({ default: () => null }));
vi.mock('../../../keyboard-shortcuts/actions', () => ({}));
vi.mock('../../../video-menu/actions', () => ({ muteLocal: (muted: boolean) => muted }));
vi.mock('../../actions.any', () => ({ handleToggleVideoMuted: (muted: boolean) => muted }));
vi.mock('../../constants', () => ({ SPINNER_COLOR: '' }));
vi.mock('../../functions', () => ({}));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
    dispatch.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    flushSync(() => root.unmount());
    container.remove();
});

describe.each([
    { Button: AudioMuteButton, label: 'mute', toggled: 'unmute' },
    { Button: VideoMuteButton, label: 'videomute', toggled: 'videounmute' }
])('web $label button', ({ Button, label, toggled }) => {
    const render = (muted = false, disabled = false, pending = false, contextMenu = false) => {
        const props = {
            _audioMuted: muted,
            _disabled: disabled,
            _gumPending: pending ? IGUMPendingState.PENDING_UNMUTE : IGUMPendingState.NONE,
            _videoDisabled: disabled,
            _videoMuted: muted,
            contextMenu,
            dispatch,
            registerKeyboardShortcut: false,
            showLabel: contextMenu,
            t: (key: string) => key
        };

        flushSync(() => root.render(<Button { ...props } />));

        return container.querySelector<HTMLElement>('[role="button"]')!;
    };

    it('uses the action name in a context menu without a pressed state', () => {
        const button = render(true, false, false, true);

        expect(button.hasAttribute('aria-pressed')).toBe(false);
        expect(button.getAttribute('aria-label')).toBe(`toolbar.accessibilityLabel.${toggled}`);
        expect(render(false, false, false, true).getAttribute('aria-label')).toBe(`toolbar.accessibilityLabel.${label}`);
    });

    it('releases focus after a pen leaves and returns during the same press', () => {
        const button = render();
        const init = { bubbles: true, isPrimary: true, pointerId: -2, pointerType: 'pen' };

        button.focus();
        for (const name of [ 'pointerdown', 'pointerout', 'pointerover', 'pointerup', 'click' ]) {
            button.dispatchEvent(new PointerEvent(name, init));
        }
        expect(document.activeElement).not.toBe(button);
        expect(dispatch).toHaveBeenCalledTimes(1);
    });

    it('keeps the same focused toggle and changes its tooltip and pressed state', () => {
        const button = render();

        button.focus();
        for (const muted of [ false, true, false ]) {
            expect(render(muted)).toBe(button);
            expect(button.getAttribute('aria-label')).toBe(`toolbar.accessibilityLabel.${label}`);
            expect(button.getAttribute('aria-pressed')).toBe(String(muted));
            expect(button.querySelector('[title]')?.getAttribute('title')).toBe(`toolbar.${muted ? toggled : label}`);
            expect(document.activeElement).toBe(button);
        }

        expect(render(true, false, true).getAttribute('aria-label')).toBe(`toolbar.accessibilityLabel.${label}GUMPending`);
    });

    it('keeps focus on Enter and assistive clicks even with detail 1', () => {
        const button = render();

        button.focus();
        button.dispatchEvent(new KeyboardEvent('keypress', { bubbles: true, charCode: 13, key: 'Enter' }));
        expect(dispatch).toHaveBeenCalledWith(true);
        expect(document.activeElement).toBe(button);
        render(true);
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        expect(dispatch).toHaveBeenLastCalledWith(false);
        expect(document.activeElement).toBe(button);
    });

    it.each([ 'mouse', 'touch', 'pen' ])('releases focus after a delayed %s click only once', async pointerType => {
        const button = render();
        const init = { bubbles: true, isPrimary: true, pointerId: 3, pointerType };

        button.focus();
        button.dispatchEvent(new PointerEvent('pointerdown', init));
        button.dispatchEvent(new PointerEvent('pointerup', init));
        // The click can arrive in a later task than pointerup.
        await new Promise(resolve => setTimeout(resolve, 0));
        button.dispatchEvent(new PointerEvent('click', init));
        expect(document.activeElement).not.toBe(button);
        expect(dispatch).toHaveBeenCalledTimes(1);

        button.focus();
        button.dispatchEvent(new PointerEvent('click', init));
        expect(document.activeElement).toBe(button);
    });

    it('keeps focus when a click carries no matching pointer information', () => {
        const button = render();
        const init = { bubbles: true, isPrimary: true, pointerId: 1, pointerType: 'mouse' };

        button.focus();
        button.dispatchEvent(new PointerEvent('click', { ...init, detail: 1 }));
        expect(document.activeElement).toBe(button);

        button.dispatchEvent(new PointerEvent('pointerdown', init));
        button.dispatchEvent(new PointerEvent('pointerup', init));
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
        expect(document.activeElement).toBe(button);
        expect(dispatch).toHaveBeenCalledTimes(2);
    });

    it('releases focus for a legacy mouse click only after a complete pointer gesture', () => {
        const button = render();
        const init = { bubbles: true, isPrimary: true, pointerId: 1, pointerType: 'mouse' };

        button.focus();
        button.dispatchEvent(new PointerEvent('pointerdown', init));
        button.dispatchEvent(new PointerEvent('pointerup', init));
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        expect(document.activeElement).not.toBe(button);

        button.focus();
        button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        expect(document.activeElement).toBe(button);
    });

    it.each([ 'pointercancel', 'outside release', 'keydown', 'blur', 'disable', 'mismatch' ])('clears pointer state on %s', reason => {
        const button = render();
        const init = { bubbles: true, isPrimary: true, pointerId: 1, pointerType: 'mouse' };

        button.focus();
        button.dispatchEvent(new PointerEvent('pointerdown', init));
        if (reason === 'pointercancel') {
            button.dispatchEvent(new PointerEvent('pointercancel', init));
        } else if (reason === 'outside release') {
            document.body.dispatchEvent(new PointerEvent('pointerup', init));
        } else {
            button.dispatchEvent(new PointerEvent('pointerup', init));
        }

        if (reason === 'disable') {
            render(false, true);
            button.click();
            expect(dispatch).not.toHaveBeenCalled();
            render();
        } else if (reason === 'blur') {
            button.blur();
            button.focus();
        } else if (reason === 'keydown') {
            button.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }));
        }
        button.dispatchEvent(new PointerEvent('click', { ...init, pointerId: reason === 'mismatch' ? 2 : 1 }));
        expect(document.activeElement).toBe(button);
        expect(dispatch).toHaveBeenCalledTimes(1);
    });
});
