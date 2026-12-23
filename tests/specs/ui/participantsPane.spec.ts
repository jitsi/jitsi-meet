import { expect } from '@wdio/globals';
import { Key } from 'webdriverio';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureTwoParticipants } from '../../helpers/participants';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2' ]
});

const PANE_SELECTOR = '#participants-pane';
const SEARCH_INPUT_SELECTOR = 'input[placeholder="Search participants"]';
const MUTE_EVERYONE_SELECTOR = 'button=Mute all';
const AUDIO_MODERATION_OPTION_SELECTOR = 'div=Unmute themselves';

describe('Participants pane', () => {
    it('joining the meeting', async () => {
        await ensureTwoParticipants();
    });

    it('opens the participants pane and displays participant count and items', async () => {
        const { p1, p2 } = ctx;
        const pane = p1.getParticipantsPane();

        await pane.open();
        expect(await pane.isOpen()).toBe(true);

        const paneText = await p1.driver.$(PANE_SELECTOR).getText();

        expect(paneText).toContain('Meeting participants (2)');

        const p1Id = await p1.getEndpointId();
        const p2Id = await p2.getEndpointId();

        expect(await p1.driver.$(`#participant-item-${p1Id}`).isDisplayed()).toBe(true);
        expect(await p1.driver.$(`#participant-item-${p2Id}`).isDisplayed()).toBe(true);
    });

    it('filters participants using the search input and restores when cleared', async () => {
        const { p1, p2 } = ctx;
        const p1Id = await p1.getEndpointId();
        const p2Id = await p2.getEndpointId();
        const p2Name = await p2.getLocalDisplayName();
        const searchInput = p1.driver.$(SEARCH_INPUT_SELECTOR);

        await searchInput.waitForDisplayed({ timeout: 3000 });
        await searchInput.setValue(p2Name);

        await p1.driver.$(`#participant-item-${p1Id}`).waitForExist({
            reverse: true,
            timeout: 3000
        });
        expect(await p1.driver.$(`#participant-item-${p2Id}`).isDisplayed()).toBe(true);

        await searchInput.click();
        await p1.driver.keys([ Key.Ctrl, 'a' ]);
        await p1.driver.keys(Key.Backspace);
        await p1.driver.$(`#participant-item-${p1Id}`).waitForDisplayed({ timeout: 3000 });
    });

    it('allows moderator to mute a participant and open footer context menu', async () => {
        const { p1, p2 } = ctx;
        const pane = p1.getParticipantsPane();

        await pane.waitForMuteAudioAction(p2);
        await pane.muteAudio(p2);
        await p2.driver.waitUntil(
            async () => await p2.execute(() => APP.conference.isLocalAudioMuted()),
            {
                timeout: 5000,
                timeoutMsg: 'Expected p2 to be audio muted by p1'
            }
        );
        await p1.driver.$(MUTE_EVERYONE_SELECTOR).moveTo();
        await pane.assertAudioMuteIconIsDisplayed(p2);

        await p1.driver.$(MUTE_EVERYONE_SELECTOR).waitForDisplayed({ timeout: 3000 });
        await pane.clickContextMenuButton();
        await p1.driver.$(AUDIO_MODERATION_OPTION_SELECTOR).waitForDisplayed({ timeout: 3000 });
        await p1.driver.keys(Key.Escape);
    });

    it('closes the participants pane', async () => {
        const { p1 } = ctx;
        const pane = p1.getParticipantsPane();

        await pane.close();
        expect(await pane.isOpen()).toBe(false);
    });
});
