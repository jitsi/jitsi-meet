import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant, hangupAllParticipants } from '../../helpers/participants';

const AUDIO_INPUT_SELECTOR = '#audioInput';
const AUDIO_OUTPUT_SELECTOR = '#audioOutput';
const VIDEO_INPUT_SELECTOR = '#videoInput';
const VIDEO_TAB_XPATH = '//div[contains(@class, "settings-dialog")]//*[text()="Video"]';
const VIDEO_PREVIEW_SELECTOR = '.settings-pane video';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Device selection', () => {
    it('renders audio and video device selectors and video preview in settings dialog', async () => {
        await ensureOneParticipant();

        const { p1 } = ctx;
        const settings = p1.getSettingsDialog();

        await p1.getToolbar().clickSettingsButton();
        await settings.waitForDisplay();

        // Audio tab is active by default.
        const audioInput = p1.driver.$(AUDIO_INPUT_SELECTOR);
        const audioOutput = p1.driver.$(AUDIO_OUTPUT_SELECTOR);

        await audioInput.waitForDisplayed({ timeout: 5000 });
        expect(await audioOutput.isDisplayed()).toBe(true);

        // Switch to Video tab and verify camera selector and video preview.
        const videoTab = p1.driver.$(VIDEO_TAB_XPATH);

        await videoTab.waitForClickable({ timeout: 5000 });
        await videoTab.click();

        const videoInput = p1.driver.$(VIDEO_INPUT_SELECTOR);

        await videoInput.waitForDisplayed({ timeout: 5000 });

        const videoPreview = p1.driver.$(VIDEO_PREVIEW_SELECTOR);

        await videoPreview.waitForDisplayed({ timeout: 5000 });

        await settings.clickCloseButton();
        await hangupAllParticipants();
    });
});
