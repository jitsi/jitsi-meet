import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureTwoParticipants, hangupAllParticipants } from '../../helpers/participants';

const RAISED_HAND_NOTIFICATION_SELECTOR = 'div[data-testid="notify.raisedHand"]';
const JOIN_ONE_NOTIFICATION_SELECTOR = 'div[data-testid="notify.connectedOneMember"]';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2' ]
});

describe('Notifications config', () => {
    it('suppresses notifications listed in disabledNotifications', async () => {
        await ensureTwoParticipants({
            configOverwrite: {
                disabledNotifications: [ 'notify.raisedHand' ]
            }
        });

        const { p1, p2 } = ctx;

        await p2.getToolbar().clickRaiseHandButton();

        // Wait until p1 observes p2's raised hand in Redux state so we know the signaling event arrived.
        await p1.driver.waitUntil(
            async () => Boolean(await p1.execute(
                id => APP.store.getState()['features/base/participants'].remote.get(id)?.raisedHandTimestamp,
                await p2.getEndpointId()
            )),
            {
                timeout: 10000,
                timeoutMsg: 'Expected p1 to receive raisedHandTimestamp for p2'
            }
        );

        expect(await p1.driver.$(RAISED_HAND_NOTIFICATION_SELECTOR).isExisting()).toBe(false);

        await hangupAllParticipants();
    });

    it('only displays notifications included in the notifications allowlist', async () => {
        await ensureTwoParticipants({
            configOverwrite: {
                notifications: [ 'notify.raisedHand' ]
            }
        });

        const { p1, p2 } = ctx;

        // Join notification is not in the allowlist, so it must not be rendered.
        expect(await p1.driver.$(JOIN_ONE_NOTIFICATION_SELECTOR).isExisting()).toBe(false);

        // Raised hand notification is in the allowlist, so it must appear.
        await p2.getToolbar().clickRaiseHandButton();
        await p1.getNotifications().waitForRaisedHandNotification();

        await hangupAllParticipants();
    });
});
