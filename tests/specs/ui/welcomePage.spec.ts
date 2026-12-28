import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant, hangupAllParticipants } from '../../helpers/participants';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Welcome page', () => {
    it('displays room input, join button, and recent meeting after leaving', async () => {
        await ensureOneParticipant({
            configOverwrite: {
                prejoinConfig: {
                    enabled: false
                }
            }
        });

        const joinedRoom = ctx.roomName;

        // Hang up via toolbar so Jitsi navigates to the welcome page (or navigate directly if configured otherwise).
        await ctx.p1.getToolbar().clickHangupButton();

        const welcomePage = ctx.p1.driver.$('#welcome_page');
        const isOnWelcome = await welcomePage.waitForDisplayed({ timeout: 5000 }).catch(() => false);

        if (!isOnWelcome) {
            await ctx.p1.driver.url('/');
            await welcomePage.waitForDisplayed({ timeout: 10000 });
        }

        const roomInput = ctx.p1.driver.$('#enter_room_field');
        const joinButton = ctx.p1.driver.$('#enter_room_button');

        await roomInput.waitForDisplayed({ timeout: 5000 });
        await joinButton.waitForDisplayed({ timeout: 5000 });

        await ctx.p1.driver.$('.meetings-list .item .title').waitForDisplayed({ timeout: 5000 });

        const recentTitles = await ctx.p1.driver.$$('.meetings-list .item .title');
        const titlesText: string[] = [];

        for (const el of recentTitles) {
            titlesText.push(await el.getText());
        }

        expect(titlesText.some(t => t.toLowerCase().includes(joinedRoom.toLowerCase()))).toBe(true);
    });

    it('joins a room from the welcome page input', async () => {
        const roomInput = ctx.p1.driver.$('#enter_room_field');
        const joinButton = ctx.p1.driver.$('#enter_room_button');
        const targetRoom = `welcome-e2e-${Date.now()}`;

        await roomInput.setValue(targetRoom);
        await joinButton.click();

        await ctx.p1.driver.$('#welcome_page').waitForDisplayed({
            reverse: true,
            timeout: 10000
        });

        const currentUrl = await ctx.p1.driver.getUrl();

        expect(currentUrl).toContain(targetRoom);

        await hangupAllParticipants();
    });

    it('skips welcome page when welcomePage.disabled is true', async () => {
        await ctx.p1.driver.url('/#config.welcomePage.disabled=true');

        await ctx.p1.driver.waitUntil(
            async () => !(await ctx.p1.driver.$('#welcome_page').isDisplayed().catch(() => false)),
            {
                timeout: 10000,
                timeoutMsg: 'Expected welcome page not to be displayed when welcomePage.disabled is true'
            }
        );

        await hangupAllParticipants();
    });
});
