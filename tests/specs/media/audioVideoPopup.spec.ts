import { expect } from '@wdio/globals';
import { Key } from 'webdriverio';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant, hangupAllParticipants } from '../../helpers/participants';

const AUDIO_SETTINGS_BUTTON = '#audio-settings-button';
const AUDIO_SETTINGS_DIALOG = '#audio-settings-dialog';
const VIDEO_SETTINGS_BUTTON = '#video-settings-button';
const VIDEO_SETTINGS_DIALOG = '#video-settings-dialog';
const VIRTUAL_BACKGROUND_ITEM = '#video-settings-dialog [role="menuitem"]';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Audio and video settings popups', () => {
    it('opens audio settings popup with device group and closes on Escape', async () => {
        await ensureOneParticipant();

        const { p1 } = ctx;

        await p1.getToolbar().wakeToolbar();

        const audioBtn = p1.driver.$(AUDIO_SETTINGS_BUTTON);

        await audioBtn.waitForDisplayed({ timeout: 5000 });
        await audioBtn.click();

        const audioDialog = p1.driver.$(AUDIO_SETTINGS_DIALOG);

        await audioDialog.waitForDisplayed({ timeout: 5000 });

        const groups = await p1.driver.$$(`${AUDIO_SETTINGS_DIALOG} [role="group"]`);

        expect(groups.length).toBeGreaterThanOrEqual(1);

        await p1.driver.keys(Key.Escape);
        await audioDialog.waitForDisplayed({
            reverse: true,
            timeout: 5000
        });
    });

    it('opens video settings popup with preview and opens Virtual Background', async () => {
        const { p1 } = ctx;

        await p1.getToolbar().wakeToolbar();

        const videoBtn = p1.driver.$(VIDEO_SETTINGS_BUTTON);

        await videoBtn.waitForDisplayed({ timeout: 5000 });
        await videoBtn.click();

        const videoDialog = p1.driver.$(VIDEO_SETTINGS_DIALOG);

        await videoDialog.waitForDisplayed({ timeout: 5000 });

        const previewVideo = p1.driver.$(`${VIDEO_SETTINGS_DIALOG} video`);

        await previewVideo.waitForDisplayed({ timeout: 5000 });

        const virtualBgItem = p1.driver.$(VIRTUAL_BACKGROUND_ITEM);

        await virtualBgItem.waitForDisplayed({ timeout: 5000 });
        await virtualBgItem.click();

        await p1.driver.$('[role="dialog"]:not(.popover-content)').waitForDisplayed({ timeout: 5000 });

        await p1.driver.$('#modal-header-close-button').click();
        await hangupAllParticipants();
    });
});
