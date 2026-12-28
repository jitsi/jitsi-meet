import { expect } from '@wdio/globals';
import { Key } from 'webdriverio';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant } from '../../helpers/participants';

const SLIDER_SELECTOR = '.custom-slider';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Video quality', () => {
    it('joining the meeting', async () => {
        await ensureOneParticipant();
    });

    it('changes preferredVideoQuality via slider and persists across reopen', async () => {
        const { p1 } = ctx;
        const dialog = p1.getVideoQualityDialog();

        await p1.getToolbar().clickVideoQualityButton();

        const slider = p1.driver.$(SLIDER_SELECTOR);

        await slider.waitForDisplayed({ timeout: 5000 });

        const minVal = parseInt(await slider.getAttribute('min'), 10);
        const maxVal = parseInt(await slider.getAttribute('max'), 10);

        expect(maxVal).toBeGreaterThan(minVal + 1);

        // Click the slider first to focus it (clicking may also move the thumb), then read its current value.
        await slider.click();

        const lowPreset = minVal + 1;
        const currentVal = parseInt(await slider.getAttribute('value'), 10);
        const stepsToLow = lowPreset - currentVal;
        const direction = stepsToLow > 0 ? Key.ArrowRight : Key.ArrowLeft;

        for (let i = 0; i < Math.abs(stepsToLow); i++) {
            await p1.driver.keys(direction);
        }

        await p1.driver.waitUntil(
            async () => parseInt(await slider.getAttribute('value'), 10) === lowPreset,
            {
                timeout: 3000,
                timeoutMsg: `Expected slider value to be ${lowPreset}`
            }
        );

        const lowQualityInStore = await p1.execute(
            () => APP.store.getState()['features/video-quality'].preferredVideoQuality
        );

        expect(lowQualityInStore).toBe(180);

        // Close the dialog and wait for it to unmount.
        await dialog.clickCloseButton();
        await p1.driver.$('[role="dialog"]:not(.popover-content)').waitForExist({
            reverse: true,
            timeout: 5000
        });
    });

    it('persists preferredVideoQuality across dialog reopen and updates to standard', async () => {
        const { p1 } = ctx;
        const dialog = p1.getVideoQualityDialog();
        const minVal = 0;
        const lowPreset = minVal + 1;

        await p1.getToolbar().clickVideoQualityButton();

        const slider = p1.driver.$(SLIDER_SELECTOR);

        await slider.waitForDisplayed({ timeout: 5000 });

        expect(parseInt(await slider.getAttribute('value'), 10)).toBe(lowPreset);

        // Move to Standard Definition (min + 2 -> 360p).
        const standardPreset = minVal + 2;

        await slider.click();

        const afterClickVal = parseInt(await slider.getAttribute('value'), 10);
        const stepsToStandard = standardPreset - afterClickVal;
        const stdDirection = stepsToStandard > 0 ? Key.ArrowRight : Key.ArrowLeft;

        for (let i = 0; i < Math.abs(stepsToStandard); i++) {
            await p1.driver.keys(stdDirection);
        }

        await p1.driver.waitUntil(
            async () => parseInt(await slider.getAttribute('value'), 10) === standardPreset,
            {
                timeout: 3000,
                timeoutMsg: `Expected slider value to be ${standardPreset}`
            }
        );

        const standardQualityInStore = await p1.execute(
            () => APP.store.getState()['features/video-quality'].preferredVideoQuality
        );

        expect(standardQualityInStore).toBe(360);

        await dialog.clickCloseButton();
    });
});
