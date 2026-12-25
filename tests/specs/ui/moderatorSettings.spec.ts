import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant, hangupAllParticipants, joinSecondParticipant } from '../../helpers/participants';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2' ]
});

describe('Moderator settings', () => {
    it('enables startAudioMuted, startVideoMuted, and followMe from the Moderator tab', async () => {
        await ensureOneParticipant();

        const { p1 } = ctx;
        const settings = p1.getSettingsDialog();

        await p1.getToolbar().clickSettingsButton();
        await settings.waitForDisplay();
        await settings.setStartAudioMuted(true);
        await settings.setStartVideoMuted(true);
        await settings.setFollowMe(true);
        await settings.clickOkButton();

        const p2 = await joinSecondParticipant();

        await p2.driver.waitUntil(
            async () => Boolean(await p2.execute(() =>
                Boolean(APP.store.getState()['features/base/media'].audio.muted)
                && Boolean(APP.store.getState()['features/base/media'].video.muted)
            )),
            {
                timeout: 10000,
                timeoutMsg: 'Expected p2 to join audio and video muted due to moderator settings'
            }
        );

        await hangupAllParticipants();
    });
});
