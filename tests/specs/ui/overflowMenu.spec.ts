import { expect } from '@wdio/globals';
import { Key } from 'webdriverio';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant, hangupAllParticipants } from '../../helpers/participants';

const OVERFLOW_BUTTON = '[aria-label="More actions"]';
const OVERFLOW_MENU = '[aria-label="More actions menu"]';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Overflow menu', () => {
    it('opens overflow menu and dismisses it with Escape', async () => {
        await ensureOneParticipant();

        const { p1 } = ctx;

        await p1.getToolbar().wakeToolbar();

        const overflowButton = p1.driver.$(OVERFLOW_BUTTON);

        await overflowButton.waitForDisplayed({ timeout: 5000 });
        await overflowButton.click();

        const overflowMenu = p1.driver.$(OVERFLOW_MENU);

        await overflowMenu.waitForDisplayed({ timeout: 5000 });

        await p1.driver.keys(Key.Escape);
        await overflowMenu.waitForDisplayed({
            reverse: true,
            timeout: 5000
        });

        await hangupAllParticipants();
    });

    it('hides overflow button when toolbarButtons has no overflow items', async () => {
        await ensureOneParticipant({
            configOverwrite: {
                toolbarButtons: [ 'microphone', 'camera', 'hangup' ]
            }
        });

        const { p1 } = ctx;

        await p1.getToolbar().wakeToolbar();
        expect(await p1.driver.$(OVERFLOW_BUTTON).isExisting()).toBe(false);

        await hangupAllParticipants();
    });
});
