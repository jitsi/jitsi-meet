import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant, hangupAllParticipants } from '../../helpers/participants';

const EMBED_INPUT_SELECTOR = '#embed-meeting-input';
const EMBED_COPY_BUTTON_SELECTOR = '#embed-meeting-copy-button';
const CLOSE_DIALOG_BUTTON_SELECTOR = '#modal-header-close-button';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Embed meeting dialog', () => {
    it('displays iframe embed code with room URL, copies it, and closes', async () => {
        await ensureOneParticipant();

        const { p1 } = ctx;

        await p1.getToolbar().clickEmbedMeetingButton();

        const embedInput = p1.driver.$(EMBED_INPUT_SELECTOR);

        await embedInput.waitForDisplayed({ timeout: 5000 });

        const embedCode = await embedInput.getValue();

        expect(embedCode).toContain('<iframe');
        expect(embedCode).toContain(ctx.roomName);

        const copyButton = p1.driver.$(EMBED_COPY_BUTTON_SELECTOR);

        await copyButton.waitForDisplayed({ timeout: 3000 });
        await copyButton.click();

        await p1.driver.waitUntil(
            async () => (await copyButton.getText()).includes('Copied'),
            {
                timeout: 3000,
                timeoutMsg: 'Expected copy button text to change to Copied'
            }
        );

        await p1.driver.$(CLOSE_DIALOG_BUTTON_SELECTOR).click();
        await embedInput.waitForDisplayed({
            reverse: true,
            timeout: 3000
        });

        await hangupAllParticipants();
    });

    it('hides embed meeting button when omitted from toolbarButtons', async () => {
        await ensureOneParticipant({
            configOverwrite: {
                toolbarButtons: [ 'microphone', 'camera', 'hangup' ]
            }
        });

        const { p1 } = ctx;

        expect(await p1.driver.$('[aria-label="Embed meeting"]').isExisting()).toBe(false);

        await hangupAllParticipants();
    });
});
