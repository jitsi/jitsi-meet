import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant, hangupAllParticipants } from '../../helpers/participants';

const ADD_PASSWORD_SELECTOR = '.add-password';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Security dialog', () => {
    it('shows lobby and password sections by default for moderator', async () => {
        await ensureOneParticipant();

        const { p1 } = ctx;
        const securityDialog = p1.getSecurityDialog();

        await p1.getToolbar().clickSecurityButton();
        await securityDialog.waitForDisplay();

        expect(await securityDialog.isLobbySectionPresent()).toBe(true);
        expect(await p1.driver.$(ADD_PASSWORD_SELECTOR).isExisting()).toBe(true);

        await securityDialog.clickCloseButton();
        await hangupAllParticipants();
    });

    it('hides lobby section when securityUi.hideLobbyButton is true', async () => {
        await ensureOneParticipant({
            configOverwrite: {
                securityUi: {
                    hideLobbyButton: true
                }
            }
        });

        const { p1 } = ctx;
        const securityDialog = p1.getSecurityDialog();

        await p1.getToolbar().clickSecurityButton();
        await securityDialog.waitForDisplay();

        expect(await securityDialog.isLobbySectionPresent()).toBe(false);
        expect(await p1.driver.$(ADD_PASSWORD_SELECTOR).isExisting()).toBe(true);

        await securityDialog.clickCloseButton();
        await hangupAllParticipants();
    });

    it('hides password section when securityUi.disableLobbyPassword is true', async () => {
        await ensureOneParticipant({
            configOverwrite: {
                securityUi: {
                    disableLobbyPassword: true
                }
            }
        });

        const { p1 } = ctx;
        const securityDialog = p1.getSecurityDialog();

        await p1.getToolbar().clickSecurityButton();
        await securityDialog.waitForDisplay();

        expect(await securityDialog.isLobbySectionPresent()).toBe(true);
        expect(await p1.driver.$(ADD_PASSWORD_SELECTOR).isExisting()).toBe(false);

        await securityDialog.clickCloseButton();
        await hangupAllParticipants();
    });
});
