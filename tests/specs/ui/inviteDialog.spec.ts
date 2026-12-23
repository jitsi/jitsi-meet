import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant } from '../../helpers/participants';
import { assertUrlDisplayed } from '../helpers/DialIn';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

const INVITE_BUTTON_SELECTOR = 'button=Invite someone';

describe('Invite dialog', () => {
    it('joins the meeting', async () => {
        await ensureOneParticipant();
    });

    it('displays the conference URL via InviteDialog', async () => {
        await assertUrlDisplayed(ctx.p1);
    });

    it('copies the meeting link and closes the invite dialog', async () => {
        const { p1 } = ctx;
        const inviteDialog = p1.getInviteDialog();

        await inviteDialog.open();
        await inviteDialog.waitTillOpen();
        await inviteDialog.clickCopyMeetingUrl();

        await p1.driver.waitUntil(
            async () => (await inviteDialog.getMeetingURL()).toLowerCase().includes('copied'),
            {
                timeout: 3000,
                timeoutMsg: 'Expected copy meeting link confirmation text'
            }
        );

        await inviteDialog.clickCloseButton();
        await inviteDialog.waitTillOpen(true);
    });
});

describe('Invite disabled via config', () => {
    it('hides the invite button when disableInviteFunctions is true', async () => {
        await ctx.p1.hangup();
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
