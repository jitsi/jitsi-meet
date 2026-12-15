import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant } from '../../helpers/participants';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Noise suppression', () => {
    it('joining the meeting', async () => {
        await ensureOneParticipant();
    });

    it('toggles noise suppression on and off via toolbar', async () => {
        const { p1 } = ctx;

        expect(await p1.execute(() => APP.store.getState()['features/noise-suppression'].enabled)).toBe(false);

        await p1.getToolbar().clickNoiseSuppressionButton();
        await p1.driver.waitUntil(
            async () => await p1.execute(() => APP.store.getState()['features/noise-suppression'].enabled),
            {
                timeout: 5000,
                timeoutMsg: 'Expected noise suppression to be enabled'
            }
        );

        await p1.getToolbar().clickNoiseSuppressionButton();
        await p1.driver.waitUntil(
            async () => !(await p1.execute(() => APP.store.getState()['features/noise-suppression'].enabled)),
            {
                timeout: 5000,
                timeoutMsg: 'Expected noise suppression to be disabled'
            }
        );
    });
});
