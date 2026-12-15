import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant } from '../../helpers/participants';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

const DIALOG_SELECTOR = '[role="dialog"]';
const INVITE_DIALOG_SELECTOR = '.invite-more-dialog';
const CONFERENCE_URL_SELECTOR = '.invite-more-dialog-conference-url';
const CLOSE_DIALOG_SELECTOR = 'button[aria-label="Close"]';
const INVITE_BUTTON_SELECTOR = 'button=Invite someone';

describe('Invite dialog', () => {
    it('joins the meeting', async () => {
        await ensureOneParticipant();
    });

    it('opens the invite dialog from participants pane and shows the meeting link', async () => {
        const { p1 } = ctx;
        const pane = p1.getParticipantsPane();

        await pane.open();
        await pane.clickInvite();

        const inviteDialog = p1.driver.$(INVITE_DIALOG_SELECTOR);

        await inviteDialog.waitForDisplayed({ timeout: 5000 });

        const urlElement = p1.driver.$(CONFERENCE_URL_SELECTOR);

        await urlElement.waitForDisplayed({ timeout: 3000 });

        const displayedUrl = await urlElement.getText();
        const currentUrl = await p1.driver.getUrl();
        const currentRoomPath = new URL(currentUrl).pathname;

        expect(displayedUrl).toContain(currentRoomPath);
    });

    it('copies the meeting link and closes the invite dialog', async () => {
        const { p1 } = ctx;
        const urlElement = p1.driver.$(CONFERENCE_URL_SELECTOR);

        await urlElement.click();

        await p1.driver.waitUntil(
            async () => (await urlElement.getText()).toLowerCase().includes('copied'),
            {
                timeout: 3000,
                timeoutMsg: 'Expected copy meeting link confirmation text'
            }
        );

        await p1.driver.$(CLOSE_DIALOG_SELECTOR).click();
        await p1.driver.$(DIALOG_SELECTOR).waitForDisplayed({
            reverse: true,
            timeout: 3000
        });
    });
});

describe('Invite disabled via config', () => {
    it('hides the invite button when disableInviteFunctions is true', async () => {
        await ensureOneParticipant({
            configOverwrite: {
                disableInviteFunctions: true
            }
        });

        const { p1 } = ctx;
        const pane = p1.getParticipantsPane();

        await pane.open();
        expect(await p1.driver.$(INVITE_BUTTON_SELECTOR).isExisting()).toBe(false);
    });
});
