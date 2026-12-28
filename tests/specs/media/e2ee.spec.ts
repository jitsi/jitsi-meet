import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureTwoParticipants, hangupAllParticipants } from '../../helpers/participants';

const E2EE_SWITCH_SELECTOR = '#e2ee-section-switch';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2' ]
});

describe('E2EE UI', () => {
    it('toggles E2EE on and off via security dialog', async () => {
        await ensureTwoParticipants();

        const { p1, p2 } = ctx;
        const securityDialog = p1.getSecurityDialog();

        await p1.getToolbar().clickSecurityButton();
        await securityDialog.waitForDisplay();

        const e2eeSwitch = p1.driver.$(E2EE_SWITCH_SELECTOR);

        await e2eeSwitch.waitForExist({ timeout: 5000 });
        expect(await securityDialog.isE2EESwitchEnabled()).toBe(true);
        expect(await e2eeSwitch.isSelected()).toBe(false);

        // Enable E2EE.
        await e2eeSwitch.moveTo();
        await e2eeSwitch.click();

        await p1.driver.waitUntil(
            async () => Boolean(await p1.execute(() => APP.store.getState()['features/e2ee'].enabled)),
            {
                timeout: 5000,
                timeoutMsg: 'Expected p1 features/e2ee.enabled to become true'
            }
        );

        await p2.driver.waitUntil(
            async () => Boolean(await p2.execute(() => APP.store.getState()['features/e2ee'].enabled)),
            {
                timeout: 10000,
                timeoutMsg: 'Expected p2 features/e2ee.enabled to become true'
            }
        );

        expect(await e2eeSwitch.isSelected()).toBe(true);

        // Close and reopen to verify the switch state persists.
        await securityDialog.clickCloseButton();
        await p1.driver.$('[role="dialog"]:not(.popover-content)').waitForExist({
            reverse: true,
            timeout: 5000
        });

        await p1.getToolbar().clickSecurityButton();
        await securityDialog.waitForDisplay();
        await e2eeSwitch.waitForExist({ timeout: 5000 });
        expect(await e2eeSwitch.isSelected()).toBe(true);

        // Disable E2EE.
        await e2eeSwitch.moveTo();
        await e2eeSwitch.click();

        await p1.driver.waitUntil(
            async () => !(await p1.execute(() => APP.store.getState()['features/e2ee'].enabled)),
            {
                timeout: 5000,
                timeoutMsg: 'Expected p1 features/e2ee.enabled to become false'
            }
        );

        await p2.driver.waitUntil(
            async () => !(await p2.execute(() => APP.store.getState()['features/e2ee'].enabled)),
            {
                timeout: 10000,
                timeoutMsg: 'Expected p2 features/e2ee.enabled to become false'
            }
        );

        expect(await e2eeSwitch.isSelected()).toBe(false);

        await securityDialog.clickCloseButton();
        await hangupAllParticipants();
    });
});
