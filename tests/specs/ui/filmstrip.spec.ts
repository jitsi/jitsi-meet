import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureTwoParticipants, hangupAllParticipants } from '../../helpers/participants';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2' ]
});

const TOGGLE_BUTTON_SELECTOR = '#toggleFilmstripButton';

describe('Filmstrip', () => {
    it('joining the meeting', async () => {
        await ensureTwoParticipants();
    });

    it('toggles filmstrip visibility with the toggle button', async () => {
        const { p1 } = ctx;

        expect(await p1.execute(() => APP.store.getState()['features/filmstrip'].visible)).toBe(true);

        const toggleBtn = p1.driver.$(TOGGLE_BUTTON_SELECTOR);

        await toggleBtn.waitForExist({ timeout: 5000 });
        await toggleBtn.click();

        await p1.driver.waitUntil(
            async () => !(await p1.execute(() => APP.store.getState()['features/filmstrip'].visible)),
            {
                timeout: 3000,
                timeoutMsg: 'Expected filmstrip to hide after clicking toggle button'
            }
        );

        await toggleBtn.click();

        await p1.driver.waitUntil(
            async () => await p1.execute(() => APP.store.getState()['features/filmstrip'].visible),
            {
                timeout: 3000,
                timeoutMsg: 'Expected filmstrip to show after clicking toggle button again'
            }
        );
    });

    it('toggles filmstrip visibility with the f keyboard shortcut', async () => {
        const { p1 } = ctx;

        await p1.execute(() => {
            (document.activeElement as HTMLElement | null)?.blur();
            window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF', key: 'f' }));
        });

        await p1.driver.waitUntil(
            async () => !(await p1.execute(() => APP.store.getState()['features/filmstrip'].visible)),
            {
                timeout: 3000,
                timeoutMsg: 'Expected f shortcut to hide filmstrip'
            }
        );

        await p1.execute(() => {
            window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF', key: 'f' }));
        });

        await p1.driver.waitUntil(
            async () => await p1.execute(() => APP.store.getState()['features/filmstrip'].visible),
            {
                timeout: 3000,
                timeoutMsg: 'Expected f shortcut to show filmstrip'
            }
        );
    });
});

describe('Filmstrip resize disabled via config', () => {
    it('does not render resize handle when filmstrip.disableResizable is true', async () => {
        await hangupAllParticipants();
        await ensureTwoParticipants({
            configOverwrite: {
                filmstrip: {
                    disableResizable: true
                }
            }
        });

        const { p1 } = ctx;

        expect(await p1.execute(() =>
            APP.store.getState()['features/base/config'].filmstrip?.disableResizable)).toBe(true);
        expect(await p1.driver.$('#remoteVideos .dragHandle').isExisting()).toBe(false);
    });
});
