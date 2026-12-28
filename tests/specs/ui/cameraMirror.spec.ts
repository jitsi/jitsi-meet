import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant, hangupAllParticipants } from '../../helpers/participants';

const VIDEO_SETTINGS_BUTTON = '#video-settings-button';
const VIDEO_SETTINGS_DIALOG = '#video-settings-dialog';
const MIRROR_LABEL = '#video-settings-dialog label';
const LOCAL_VIDEO_CONTAINER = '#localVideo_container';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Camera mirror UI', () => {
    it('toggles Mirror my video from the video settings popup and updates flipVideoX class', async () => {
        await ensureOneParticipant();

        const { p1 } = ctx;
        const initialFlipX = await p1.execute(
            () => Boolean(APP.store.getState()['features/base/settings']?.localFlipX)
        );

        await p1.getToolbar().wakeToolbar();

        const videoSettingsButton = p1.driver.$(VIDEO_SETTINGS_BUTTON);

        await videoSettingsButton.waitForDisplayed({ timeout: 5000 });
        await videoSettingsButton.click();

        const videoSettingsDialog = p1.driver.$(VIDEO_SETTINGS_DIALOG);

        await videoSettingsDialog.waitForDisplayed({ timeout: 5000 });

        const mirrorLabel = p1.driver.$(MIRROR_LABEL);

        await mirrorLabel.waitForDisplayed({ timeout: 5000 });
        await mirrorLabel.click();

        await p1.driver.waitUntil(
            async () => await p1.execute(
                () => Boolean(APP.store.getState()['features/base/settings']?.localFlipX)
            ) === !initialFlipX,
            {
                timeout: 5000,
                timeoutMsg: 'Expected localFlipX setting to toggle'
            }
        );

        const localVideo = p1.driver.$(LOCAL_VIDEO_CONTAINER);

        await localVideo.waitForExist({ timeout: 5000 });
        await p1.driver.waitUntil(
            async () => (await localVideo.getAttribute('class')).includes('flipVideoX') === !initialFlipX,
            {
                timeout: 5000,
                timeoutMsg: 'Expected flipVideoX class on #localVideo_container to toggle'
            }
        );

        // Toggle back to restore initial state.
        if (!(await videoSettingsDialog.isDisplayed().catch(() => false))) {
            await p1.getToolbar().wakeToolbar();
            await videoSettingsButton.click();
            await videoSettingsDialog.waitForDisplayed({ timeout: 5000 });
        }

        await mirrorLabel.click();

        await p1.driver.waitUntil(
            async () => await p1.execute(
                () => Boolean(APP.store.getState()['features/base/settings']?.localFlipX)
            ) === initialFlipX,
            {
                timeout: 5000,
                timeoutMsg: 'Expected localFlipX setting to be restored'
            }
        );

        expect((await localVideo.getAttribute('class')).includes('flipVideoX')).toBe(initialFlipX);

        await hangupAllParticipants();
    });
});
