import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureTwoParticipants } from '../../helpers/participants';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2' ]
});

const LIST_SELECTOR = '[role="list"][aria-label="Participants"]';
const ITEM_SELECTOR = `${LIST_SELECTOR} [role="listitem"]`;
const SEARCH_INPUT_SELECTOR = 'input[aria-label="Search participants"]';
const CLOSE_BUTTON_SELECTOR = 'button[aria-label="Close"]';

describe('Speaker stats', () => {
    it('joining the meeting', async () => {
        await ensureTwoParticipants();
    });

    it('opens the speaker stats dialog and lists all participants', async () => {
        const { p1, p2 } = ctx;

        await p1.getToolbar().clickSpeakerStatsButton();

        const list = p1.driver.$(LIST_SELECTOR);

        await list.waitForDisplayed({ timeout: 5000 });

        const items = await p1.driver.$$(ITEM_SELECTOR);

        expect(items).toHaveLength(2);

        const p1Name = await p1.getLocalDisplayName();
        const p2Name = await p2.getLocalDisplayName();
        const itemTexts = await Promise.all(items.map(item => item.getText()));

        expect(itemTexts.some(text => text.includes(p1Name))).toBe(true);
        expect(itemTexts.some(text => text.includes(p2Name))).toBe(true);
    });

    it('filters participants by search criteria and resets when cleared', async () => {
        const { p1, p2 } = ctx;
        const p2Name = await p2.getLocalDisplayName();
        const searchInput = p1.driver.$(SEARCH_INPUT_SELECTOR);

        await searchInput.waitForDisplayed({ timeout: 3000 });
        await searchInput.setValue(p2Name);

        await p1.driver.waitUntil(
            async () => (await p1.driver.$$(ITEM_SELECTOR)).length === 1,
            {
                timeout: 3000,
                timeoutMsg: 'Expected speaker stats list to filter to 1 participant'
            }
        );

        const filteredText = await p1.driver.$(ITEM_SELECTOR).getText();

        expect(filteredText).toContain(p2Name);

        await searchInput.clearValue();
        await p1.driver.waitUntil(
            async () => (await p1.driver.$$(ITEM_SELECTOR)).length === 2,
            {
                timeout: 3000,
                timeoutMsg: 'Expected speaker stats list to restore all participants after clearing search'
            }
        );
    });

    it('closes the speaker stats dialog', async () => {
        const { p1 } = ctx;

        await p1.driver.$(CLOSE_BUTTON_SELECTOR).click();
        await p1.driver.$(LIST_SELECTOR).waitForDisplayed({
            reverse: true,
            timeout: 3000
        });
    });
});
