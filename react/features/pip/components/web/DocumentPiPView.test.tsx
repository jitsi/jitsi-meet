// @vitest-environment happy-dom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-redux', () => ({
    useSelector: (selector: (state: any) => any) => selector({
        'features/base/participants': { local: { id: 'local' } },
        'features/large-video': { participantId: 'remote' },
        'features/pip': {}
    })
}));

vi.mock('../../../base/avatar/components/Avatar', () => ({
    default: () => <div data-testid = 'avatar' />
}));

vi.mock('../../../base/participants/functions', () => ({
    getLocalParticipant: () => ({ id: 'local' }),
    getParticipantDisplayName: () => 'Test Participant'
}));

vi.mock('../../../display-name/components/web/DisplayNameBadge', () => ({
    default: ({ name }: { name: string; }) => <span>{ name }</span>
}));

vi.mock('../../../display-name/components/web/styles', () => ({
    getStageParticipantTypography: () => ({})
}));

vi.mock('../../../large-video/functions', () => ({
    getLargeVideoParticipant: () => ({ id: 'remote' })
}));

vi.mock('../../../prejoin/functions.any', () => ({
    isPrejoinPageVisible: () => false
}));

vi.mock('../../../toolbox/components/web/AudioMuteButton', () => ({
    default: () => (
        <div
            aria-label = 'Unmute microphone'
            role = 'button'
            tabIndex = { 0 } />
    )
}));

vi.mock('../../../toolbox/components/web/VideoMuteButton', () => ({
    default: () => (
        <div
            aria-label = 'Start camera'
            role = 'button'
            tabIndex = { 0 } />
    )
}));

vi.mock('../../../toolbox/components/HangupButton', () => ({
    default: () => (
        <div
            aria-label = 'Leave the meeting'
            role = 'button'
            tabIndex = { 0 } />
    )
}));

vi.mock('../../functions', () => ({
    getPiPVideoTrack: () => undefined,
    shouldShowPiPAvatar: () => true
}));

import { TOOLBAR_TIMEOUT } from '../../../always-on-top/toolbarFocus';

import { DocumentPiPView } from './DocumentPiPView';

/**
 * Dispatches a keydown event on the active element or body inside act.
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

describe('DocumentPiPView keyboard focus', () => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    beforeEach(() => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        vi.useFakeTimers();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        act(() => {
            root.render(<DocumentPiPView />);
        });
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
        vi.useRealTimers();
    });

    const getControls = () => container.querySelector('.toolbox-content-items') as HTMLElement;
    const getButtons = () => Array.from(
        container.querySelectorAll<HTMLElement>('.toolbox-content-items [role="button"][tabindex="0"]')
    );

    it('keeps controls hidden initially and reveals + focuses first control on Tab', () => {
        const controls = getControls();

        expect(getComputedStyle(controls).opacity).toBe('0');
        expect(getComputedStyle(controls).pointerEvents).toBe('none');

        const event = pressKey('Tab');

        expect(event.defaultPrevented).toBe(true);
        expect(getComputedStyle(controls).opacity).toBe('1');
        expect(getComputedStyle(controls).pointerEvents).toBe('auto');
        expect(document.activeElement).toBe(getButtons()[0]);
    });

    it('reveals controls and focuses last control on Shift+Tab when hidden', () => {
        const controls = getControls();
        const buttons = getButtons();

        const event = pressKey('Tab', { shiftKey: true });

        expect(event.defaultPrevented).toBe(true);
        expect(getComputedStyle(controls).opacity).toBe('1');
        expect(getComputedStyle(controls).pointerEvents).toBe('auto');
        expect(document.activeElement).toBe(buttons[buttons.length - 1]);
    });

    it('hides controls when keyboard focus leaves and does not prevent native Tab while visible', () => {
        const controls = getControls();

        pressKey('Tab');
        expect(getComputedStyle(controls).opacity).toBe('1');

        const nextTab = pressKey('Tab');

        expect(nextTab.defaultPrevented).toBe(false);

        act(() => {
            getButtons()[0].blur();
        });
        expect(getComputedStyle(controls).opacity).toBe('0');
        expect(getComputedStyle(controls).pointerEvents).toBe('none');
    });

    it('does not keep controls visible on pointer focus and restores last mouse-selected control on Tab', () => {
        const controls = getControls();
        const buttons = getButtons();
        const camera = buttons[1];

        act(() => {
            document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
            camera.focus();
        });
        expect(document.activeElement).toBe(camera);
        expect(getComputedStyle(controls).opacity).toBe('0');

        const event = pressKey('Tab');

        expect(event.defaultPrevented).toBe(true);
        expect(getComputedStyle(controls).opacity).toBe('1');
        expect(document.activeElement).toBe(camera);
    });

    it('fades out automatically after 4s of keyboard inactivity and restores last keyboard-focused control on Tab', () => {
        const controls = getControls();
        const buttons = getButtons();

        pressKey('Tab');
        expect(getComputedStyle(controls).opacity).toBe('1');
        expect(document.activeElement).toBe(buttons[0]);

        act(() => {
            buttons[1].focus();
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT - 500);
        });
        expect(getComputedStyle(controls).opacity).toBe('1');

        pressKey('Tab');
        act(() => {
            vi.advanceTimersByTime(TOOLBAR_TIMEOUT - 500);
        });
        expect(getComputedStyle(controls).opacity).toBe('1');

        act(() => {
            vi.advanceTimersByTime(500);
        });
        expect(getComputedStyle(controls).opacity).toBe('0');
        expect(getComputedStyle(controls).pointerEvents).toBe('none');
        expect(document.activeElement).toBe(document.body);

        pressKey('Tab');
        expect(getComputedStyle(controls).opacity).toBe('1');
        expect(document.activeElement).toBe(buttons[1]);
    });

    it('hides keyboard controls when the PiP window loses focus', () => {
        const controls = getControls();

        pressKey('Tab');
        expect(getComputedStyle(controls).opacity).toBe('1');

        act(() => {
            window.dispatchEvent(new Event('blur'));
        });
        expect(getComputedStyle(controls).opacity).toBe('0');
        expect(getComputedStyle(controls).pointerEvents).toBe('none');
    });
});
