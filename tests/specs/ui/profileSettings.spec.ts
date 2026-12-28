import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant, hangupAllParticipants } from '../../helpers/participants';

const DISPLAY_NAME_FIELD = '#setDisplayName';
const EMAIL_FIELD = '#setEmail';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Profile settings', () => {
    it('updates display name and email from the Profile tab', async () => {
        await ensureOneParticipant();

        const { p1 } = ctx;
        const settings = p1.getSettingsDialog();

        await p1.getToolbar().clickSettingsButton();
        await settings.waitForDisplay();
        await settings.openProfileTab();

        const displayNameInput = p1.driver.$(DISPLAY_NAME_FIELD);
        const emailInput = p1.driver.$(EMAIL_FIELD);

        await displayNameInput.waitForDisplayed({ timeout: 5000 });
        await displayNameInput.click();
        await displayNameInput.setValue('Updated E2E Name');

        await emailInput.waitForDisplayed({ timeout: 5000 });
        await emailInput.click();
        await emailInput.setValue('e2e@example.com');

        await settings.clickOkButton();

        await p1.driver.waitUntil(
            async () => {
                const { localName, settingsDisplayName } = await p1.execute(() => ({
                    localName: APP.store.getState()['features/base/participants'].local?.name,
                    settingsDisplayName: APP.store.getState()['features/base/settings'].displayName
                }));

                return localName === 'Updated E2E Name' || settingsDisplayName === 'Updated E2E Name';
            },
            {
                timeout: 5000,
                timeoutMsg: 'Expected displayName to update after saving Profile settings'
            }
        );

        await hangupAllParticipants();
    });

    it('disables display name input when readOnlyName is true', async () => {
        await ensureOneParticipant({
            configOverwrite: {
                readOnlyName: true
            }
        });

        const { p1 } = ctx;
        const settings = p1.getSettingsDialog();

        await p1.getToolbar().clickSettingsButton();
        await settings.waitForDisplay();
        await settings.openProfileTab();

        const displayNameInput = p1.driver.$(DISPLAY_NAME_FIELD);

        await displayNameInput.waitForDisplayed({ timeout: 5000 });
        expect(await displayNameInput.isEnabled()).toBe(false);

        await settings.clickCloseButton();
        await hangupAllParticipants();
    });
});
