import { Key } from 'webdriverio';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureTwoParticipants, hangupAllParticipants } from '../../helpers/participants';

const VOLUME_SLIDER_SELECTOR = '.popupmenu__volume-slider';
const MUTE_LINK_SELECTOR = '//div[contains(@class, "popover")]//div[contains(@class, "mutelink")]';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2' ]
});

describe('Remote video menu', () => {
    it('opens remote menu, adjusts volume, mutes participant, and pins participant', async () => {
        await ensureTwoParticipants();

        const { p1, p2 } = ctx;
        const p2Id = await p2.getEndpointId();
        const p2Thumbnail = p1.driver.$(`//span[@id='participant_${p2Id}']`);
        const p2MenuTrigger = p1.driver.$(
            `//span[@id='participant_${p2Id}']//span[@id='remotevideomenu']//div[@id='remote-video-menu-trigger']`
        );

        await p2Thumbnail.waitForDisplayed({ timeout: 5000 });
        await p2Thumbnail.moveTo();
        await p2MenuTrigger.moveTo();

        const volumeSlider = p1.driver.$(VOLUME_SLIDER_SELECTOR);
        const muteLink = p1.driver.$(MUTE_LINK_SELECTOR);

        await volumeSlider.waitForDisplayed({ timeout: 5000 });
        await muteLink.waitForDisplayed({ timeout: 5000 });

        // Adjust remote participant volume via slider.
        await volumeSlider.click();

        const initialVolume = parseInt(await volumeSlider.getAttribute('aria-valuenow'), 10);

        await p1.driver.keys(Key.ArrowLeft);

        await p1.driver.waitUntil(
            async () => parseInt(await volumeSlider.getAttribute('aria-valuenow'), 10) < initialVolume,
            {
                timeout: 3000,
                timeoutMsg: 'Expected volume slider value to decrease after ArrowLeft'
            }
        );

        // Mute remote participant audio via remote menu.
        await p1.getFilmstrip().muteAudio(p2);
        await p1.getFilmstrip().assertAudioMuteIconIsDisplayed(p2);

        // Pin remote participant via filmstrip.
        await p1.getFilmstrip().pinParticipant(p2);
        await p1.driver.$(`//div[@id="pin-indicator-${p2Id}"]`).waitForDisplayed({ timeout: 5000 });

        await hangupAllParticipants();
    });
});
