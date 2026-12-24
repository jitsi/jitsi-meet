import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureTwoParticipants, hangupAllParticipants } from '../../helpers/participants';

const LOCAL_VIDEO_SELECTOR = '#localVideoContainer';
const CONNECTION_INDICATOR_SELECTOR = `${LOCAL_VIDEO_SELECTOR} #participant-connection-indicator`;
const SHOW_MORE_BUTTON_SELECTOR = 'button.showmore';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2' ]
});

describe('Connection stats', () => {
    it('displays connection stats popover and expands additional stats', async () => {
        await ensureTwoParticipants();

        const { p1 } = ctx;
        const localThumbnail = p1.driver.$(LOCAL_VIDEO_SELECTOR);

        await localThumbnail.waitForDisplayed({ timeout: 5000 });
        await localThumbnail.moveTo();

        const indicator = p1.driver.$(CONNECTION_INDICATOR_SELECTOR);

        await indicator.waitForExist({ timeout: 5000 });
        await indicator.moveTo();

        const showMoreButton = p1.driver.$(SHOW_MORE_BUTTON_SELECTOR);

        await showMoreButton.waitForDisplayed({ timeout: 5000 });

        const statsTables = await p1.driver.$$('div[role="dialog"] table, .popover-content table');

        expect(statsTables.length).toBeGreaterThanOrEqual(1);

        const summaryText = await statsTables[0].getText();

        expect(summaryText).toContain('Bitrate');
        expect(summaryText).toContain('Packet loss');
        expect(summaryText).toContain('Resolution');
        expect(summaryText).toContain('Codecs');

        await showMoreButton.click();

        await p1.driver.waitUntil(
            async () => (await p1.driver.$$('div[role="dialog"] table, .popover-content table')).length >= 2,
            {
                timeout: 5000,
                timeoutMsg: 'Expected additional stats table to appear after clicking Show more'
            }
        );

        const expandedTables = await p1.driver.$$('div[role="dialog"] table, .popover-content table');
        const additionalText = await expandedTables[1].getText();

        expect(additionalText).toContain('Transport:');
        expect(additionalText).toContain('Participant id:');

        await hangupAllParticipants();
    });
});
