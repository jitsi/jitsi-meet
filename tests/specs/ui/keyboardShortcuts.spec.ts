import { expect } from '@wdio/globals';

import type { Participant } from '../../helpers/Participant';
import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant } from '../../helpers/participants';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

const DIALOG_SELECTOR = '[role="dialog"]';
const CLOSE_DIALOG_SELECTOR = 'button[aria-label="Close"]';

/**
 * Dispatches a keyup event on the window after blurring any focused input.
 *
 * @param {Participant} p - The participant.
 * @param {string} key - The key value.
 * @param {string} code - The physical key code.
 * @param {boolean} shiftKey - Whether Shift is held.
 * @returns {Promise<void>}
 */
function pressShortcut(p: Participant, key: string, code: string, shiftKey = false): Promise<void> {
    return p.execute((k, c, shift) => {
        const activeElement = document.activeElement as HTMLElement | null;

        activeElement?.blur();

        window.dispatchEvent(new KeyboardEvent('keyup', {
            code: c,
            key: k,
            shiftKey: shift
        }));
    }, key, code, shiftKey);
}

describe('Keyboard shortcuts', () => {
    it('joins the meeting', async () => {
        await ensureOneParticipant();
    });

    it('opens and closes the shortcuts dialog with ?', async () => {
        const { p1 } = ctx;

        await pressShortcut(p1, '?', 'Slash', true);

        const dialog = p1.driver.$(DIALOG_SELECTOR);

        await dialog.waitForDisplayed({ timeout: 5000 });
        expect(await dialog.getText()).toContain('Keyboard shortcuts');

        await p1.driver.$(CLOSE_DIALOG_SELECTOR).click();
        await dialog.waitForDisplayed({
            reverse: true,
            timeout: 3000
        });
    });

    it('toggles audio mute with m', async () => {
        const { p1 } = ctx;
        const initialMuted = await p1.execute(() => APP.conference.isLocalAudioMuted());

        await pressShortcut(p1, 'm', 'KeyM');
        await p1.driver.waitUntil(
            async () => (await p1.execute(() => APP.conference.isLocalAudioMuted())) === !initialMuted,
            {
                timeout: 3000,
                timeoutMsg: 'Expected m shortcut to toggle audio mute'
            }
        );

        await pressShortcut(p1, 'm', 'KeyM');
        await p1.driver.waitUntil(
            async () => (await p1.execute(() => APP.conference.isLocalAudioMuted())) === initialMuted,
            {
                timeout: 3000,
                timeoutMsg: 'Expected m shortcut to restore audio mute'
            }
        );
    });

    it('toggles video mute with v', async () => {
        const { p1 } = ctx;
        const initialMuted = await p1.execute(() => APP.conference.isLocalVideoMuted());

        await pressShortcut(p1, 'v', 'KeyV');
        await p1.driver.waitUntil(
            async () => (await p1.execute(() => APP.conference.isLocalVideoMuted())) === !initialMuted,
            {
                timeout: 3000,
                timeoutMsg: 'Expected v shortcut to toggle video mute'
            }
        );

        await pressShortcut(p1, 'v', 'KeyV');
        await p1.driver.waitUntil(
            async () => (await p1.execute(() => APP.conference.isLocalVideoMuted())) === initialMuted,
            {
                timeout: 3000,
                timeoutMsg: 'Expected v shortcut to restore video mute'
            }
        );
    });

    it('toggles chat with c', async () => {
        const { p1 } = ctx;

        await pressShortcut(p1, 'c', 'KeyC');
        await p1.driver.waitUntil(
            async () => await p1.execute(() => APP.store.getState()['features/chat'].isOpen),
            {
                timeout: 3000,
                timeoutMsg: 'Expected c shortcut to open chat'
            }
        );

        await pressShortcut(p1, 'c', 'KeyC');
        await p1.driver.waitUntil(
            async () => !(await p1.execute(() => APP.store.getState()['features/chat'].isOpen)),
            {
                timeout: 3000,
                timeoutMsg: 'Expected c shortcut to close chat'
            }
        );
    });

    it('toggles tile view with w', async () => {
        const { p1 } = ctx;
        const initialTileView = await p1.execute(() => APP.store.getState()['features/video-layout'].tileViewEnabled);

        await pressShortcut(p1, 'w', 'KeyW');
        await p1.driver.waitUntil(
            async () => (await p1.execute(() => APP.store.getState()['features/video-layout'].tileViewEnabled))
                === !initialTileView,
            {
                timeout: 3000,
                timeoutMsg: 'Expected w shortcut to toggle tile view'
            }
        );

        await pressShortcut(p1, 'w', 'KeyW');
        await p1.driver.waitUntil(
            async () => (await p1.execute(() => APP.store.getState()['features/video-layout'].tileViewEnabled))
                === initialTileView,
            {
                timeout: 3000,
                timeoutMsg: 'Expected w shortcut to restore tile view'
            }
        );
    });

    it('toggles raise hand with r', async () => {
        const { p1 } = ctx;

        await pressShortcut(p1, 'r', 'KeyR');
        await p1.driver.waitUntil(
            async () => Boolean(await p1.execute(() =>
                APP.store.getState()['features/base/participants'].local?.raisedHand)),
            {
                timeout: 3000,
                timeoutMsg: 'Expected r shortcut to raise hand'
            }
        );

        await pressShortcut(p1, 'r', 'KeyR');
        await p1.driver.waitUntil(
            async () => !(await p1.execute(() =>
                APP.store.getState()['features/base/participants'].local?.raisedHand)),
            {
                timeout: 3000,
                timeoutMsg: 'Expected r shortcut to lower hand'
            }
        );
    });
});

describe('Keyboard shortcuts disabled via config', () => {
    it('ignores shortcuts when disableShortcuts is true', async () => {
        await ensureOneParticipant({
            configOverwrite: {
                disableShortcuts: true
            }
        });

        const { p1 } = ctx;

        expect(await p1.execute(() => APP.store.getState()['features/keyboard-shortcuts'].enabled)).toBe(false);

        const initialMuted = await p1.execute(() => APP.conference.isLocalAudioMuted());

        await pressShortcut(p1, 'm', 'KeyM');
        await pressShortcut(p1, '?', 'Slash', true);

        expect(await p1.execute(() => APP.conference.isLocalAudioMuted())).toBe(initialMuted);
        expect(await p1.driver.$(DIALOG_SELECTOR).isExisting()).toBe(false);
    });
});
