import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant } from '../../helpers/participants';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

/**
 * Blocks or allows unmuting the microphone, like a consent request does.
 *
 * @param {boolean} blocked - Whether unmuting is blocked.
 * @returns {Promise<void>}
 */
async function setUnmuteBlocked(blocked: boolean) {
    await ctx.p1.execute(isBlocked => {
        APP.store.dispatch({
            type: 'SET_AUDIO_UNMUTE_PERMISSIONS',
            blocked: isBlocked,
            skipNotification: true
        });
    }, blocked);
}

/**
 * Waits for the microphone of p1 to be muted or unmuted.
 *
 * @param {boolean} muted - The expected state.
 * @returns {Promise<void>}
 */
async function waitForAudioMuted(muted: boolean) {
    await ctx.p1.driver.waitUntil(
        async () => await ctx.p1.execute(() => APP.conference.isLocalAudioMuted()) === muted, {
            timeout: 5000,
            timeoutMsg: `The microphone is not ${muted ? 'muted' : 'unmuted'}`
        });
}

/**
 * Checks that the microphone of p1 does not get unmuted.
 *
 * @returns {Promise<void>}
 */
async function checkStaysMuted() {
    await ctx.p1.driver.pause(2000);
    expect(await ctx.p1.execute(() => APP.conference.isLocalAudioMuted())).toBe(true);
}

describe('Unmute blocked', () => {
    it('setup', async () => {
        await ensureOneParticipant();
        await ctx.p1.getToolbar().clickAudioMuteButton();
        await waitForAudioMuted(true);
    });

    it('push to talk unmutes when it is allowed', async () => {
        const { driver } = ctx.p1;

        await driver.action('key').down(' ').perform(/* skipRelease */ true);
        await waitForAudioMuted(false);

        await driver.releaseActions();
        await waitForAudioMuted(true);
    });

    it('push to talk does not unmute when it is blocked', async () => {
        const { driver } = ctx.p1;

        await setUnmuteBlocked(true);

        await driver.action('key').down(' ').perform(/* skipRelease */ true);
        try {
            await checkStaysMuted();
        } finally {
            await driver.releaseActions();
            await waitForAudioMuted(true);
        }
    });

    it('toggling the audio does not unmute when it is blocked', async () => {
        await ctx.p1.execute(() => APP.conference.toggleAudioMuted(false));
        await checkStaysMuted();
    });

    it('toggling the audio mutes when unmuting is blocked', async () => {
        await setUnmuteBlocked(false);
        await ctx.p1.execute(() => APP.conference.toggleAudioMuted(false));
        await waitForAudioMuted(false);

        await setUnmuteBlocked(true);
        await ctx.p1.execute(() => APP.conference.toggleAudioMuted(false));
        await waitForAudioMuted(true);
    });
});
