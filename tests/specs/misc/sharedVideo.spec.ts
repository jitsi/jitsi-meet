import { extractYoutubeIdOrURL } from '../../../react/features/shared-video/youtube';
import { Participant } from '../../helpers/Participant';
import { setTestProperties } from '../../helpers/TestProperties';
import { expectations } from '../../helpers/expectations';
import { ensureTwoParticipants, joinThirdParticipant } from '../../helpers/participants';
import { OK_BUTTON } from '../../pageobjects/BaseDialog';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2', 'p3' ]
});

/**
 * A YouTube id, so remote participants play it without a confirmation dialog.
 */
const VIDEO_ID = 'xvFZjo5PgG0';
const YOUTUBE_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`;

describe('Shared video', () => {
    let p1: Participant, p2: Participant;
    let p1Id: string, p2Id: string;

    it('extracts YouTube ID or URL from various formats', () => {
        const tests = [
            { expected: 'dQw4w9WgXcQ', input: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
            { expected: 'dQw4w9WgXcQ', input: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s' },
            { expected: 'dQw4w9WgXcQ', input: 'https://youtu.be/dQw4w9WgXcQ' },
            { expected: 'dQw4w9WgXcQ', input: 'https://youtu.be/dQw4w9WgXcQ?t=10s' },
            { expected: 'dQw4w9WgXcQ', input: 'https://www.youtube.com/embed/dQw4w9WgXcQ' },
            { expected: 'dQw4w9WgXcQ', input: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' },
            { expected: 'dQw4w9WgXcQ', input: 'https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share' },
            { expected: 'dQw4w9WgXcQ', input: 'https://www.youtube.com/shorts/dQw4w9WgXcQ#t=10' },
            { expected: 'dQw4w9WgXcQ', input: 'https://www.youtube.com/live/dQw4w9WgXcQ' },
            { expected: 'dQw4w9WgXcQ', input: 'https://www.youtube.com/live/dQw4w9WgXcQ?feature=share' },
            { expected: 'dQw4w9WgXcQ', input: 'https://www.youtube.com/live/dQw4w9WgXcQ#t=10' },
            { expected: 'https://www.youtube.com/shorts/dQw4w9WgXcQ1', input: 'https://www.youtube.com/shorts/dQw4w9WgXcQ1' },
            { expected: 'https://example.com/video.mp4', input: 'https://example.com/video.mp4' }
        ];

        for (const { expected, input } of tests) {
            expect(extractYoutubeIdOrURL(input)).toBe(expected);
        }
    });

    it('setup', async () => {
        await ensureTwoParticipants({}, { name: 'p1', iFrameApi: true });
        p1 = ctx.p1;
        p2 = ctx.p2;
        p1Id = await p1.getEndpointId();
        p2Id = await p2.getEndpointId();
    });

    it('share and stop a video', async () => {
        await sendSharedVideoCommand(p1, VIDEO_ID, 'start');

        await waitForSharedVideoParticipant(p1);
        await waitForSharedVideoParticipant(p2);

        // The way stopSharedVideo() stops it: the owner clears its state, then sends the stop command.
        await p1.execute(() => APP.store.dispatch({ type: 'RESET_SHARED_VIDEO_STATUS' }));

        await waitForSharedVideoParticipant(p1, true);
        await waitForSharedVideoParticipant(p2, true);
    });

    it('share and stop a video via iframe API commands', async function() {
        if (!expectations.iframe.enabled) {
            // eslint-disable-next-line @typescript-eslint/no-invalid-this
            this.skip();
        }

        await p1.switchToMainFrame();
        await p1.getIframeAPI().executeCommand('startShareVideo', YOUTUBE_URL);

        await p1.switchToIFrame();

        // Wait for the SharedVideo fake participant on both participants
        await waitForSharedVideoParticipant(p1);
        await waitForSharedVideoParticipant(p2);

        // Stop via iframe API command
        await p1.switchToMainFrame();
        await p1.getIframeAPI().executeCommand('stopShareVideo');

        await p1.switchToIFrame();

        await waitForSharedVideoParticipant(p1, true);
        await waitForSharedVideoParticipant(p2, true);
    });

    it('handles startShareVideo with non-video domain by not adding fake participant on receivers', async function() {
        if (!expectations.iframe.enabled) {
            // eslint-disable-next-line @typescript-eslint/no-invalid-this
            this.skip();
        }

        const invalidUrl = 'https://invalid-non-video-domain.example.com/not-a-video';

        await p1.switchToMainFrame();
        await p1.getIframeAPI().executeCommand('startShareVideo', invalidUrl);

        await p1.switchToIFrame();

        // Sharer plays its own URL regardless of domain
        await p1.driver.waitUntil(
            async () => (await getParticipantInfo(p1, invalidUrl)).exists,
            {
                timeout: 10_000,
                timeoutMsg: 'Shared video participant was not added on p1'
            }
        );

        // The domain check applies to receivers: verify p2 does not register the shared video participant
        const okButton = p2.driver.$('#modal-dialog-ok-button');

        await okButton.waitForDisplayed({
            timeout: 10_000,
            timeoutMsg: 'Confirm dialog was not shown on p2'
        });

        expect((await getParticipantInfo(p2, invalidUrl)).exists).toBe(false);

        // Clean up the running video on p1
        await p1.switchToMainFrame();
        await p1.getIframeAPI().executeCommand('stopShareVideo');
        await p1.switchToIFrame();

        await p1.driver.waitUntil(
            async () => !(await getParticipantInfo(p1, invalidUrl)).exists,
            {
                timeout: 10_000,
                timeoutMsg: 'Shared video participant was not removed on p1'
            }
        );

        await okButton.waitForDisplayed({
            reverse: true,
            timeout: 10_000,
            timeoutMsg: 'Confirm dialog was not closed on p2'
        });
    });

    it('start with the id of a participant', async () => {
        await sendSharedVideoCommand(p2, p1Id, 'start');
        await p1.driver.pause(3000);

        expect(await getParticipantInfo(p1, p1Id)).toEqual({ exists: true, fake: false });
        expect(await getParticipantInfo(p2, p1Id)).toEqual({ exists: true, fake: false });
    });

    it('stop with the id of another participant', async () => {
        await sendSharedVideoCommand(p2, p1Id, 'stop');
        await p1.driver.pause(3000);

        expect(await getParticipantInfo(p1, p1Id)).toEqual({ exists: true, fake: false });
        expect(await getParticipantInfo(p2, p1Id)).toEqual({ exists: true, fake: false });
    });

    it('stop with the id of the sender', async () => {
        await sendSharedVideoCommand(p2, p2Id, 'stop');
        await p1.driver.pause(3000);

        expect(await getParticipantInfo(p1, p2Id)).toEqual({ exists: true, fake: false });
        expect(await getParticipantInfo(p2, p2Id)).toEqual({ exists: true, fake: false });
    });

    it('late joiner sees all participants', async () => {
        // The last stop command stays in p2's presence, so the new participant receives it on join.
        const p3 = await joinThirdParticipant();

        await p3.waitToJoinMUC();
        await p3.waitForParticipants(2);
        await p3.driver.pause(3000);

        expect(await getParticipantInfo(p3, p1Id)).toEqual({ exists: true, fake: false });
        expect(await getParticipantInfo(p3, p2Id)).toEqual({ exists: true, fake: false });
    });

    it('a video to confirm goes away when its sharer leaves', async () => {
        const { p3 } = ctx;

        // The deployment is not on the default allowlist, so the others are asked whether to play its file. It has to be
        // one that plays: p2 stops sharing a video that fails to load, and that closes the dialogs as well.
        const url = new URL('/sounds/outgoingStart.mp3', await p2.driver.getUrl()).href;

        await sendSharedVideoCommand(p2, url, 'start');
        await p2.driver.waitUntil(
            () => p2.execute(() =>
                [ 'playing', 'pause' ].includes(APP.store.getState()['features/shared-video'].status ?? '')), {
                timeout: 10_000,
                timeoutMsg: 'p2 does not play the video it shares'
            });
        await Promise.all([ waitForConfirmation(p1), waitForConfirmation(p3) ]);

        // Leaving sends no stop command, the others only see the participant leave.
        await p2.hangup();
        await Promise.all([ waitForConfirmation(p1, true), waitForConfirmation(p3, true) ]);

        // A video shared afterwards plays, instead of being ignored as the unanswered one is.
        await sendSharedVideoCommand(p3, VIDEO_ID, 'start');
        await waitForSharedVideoParticipant(p1);
    });
});

/**
 * Sends a shared video command the way sendShareVideoCommand() does.
 *
 * @param {Participant} sender - The participant to send the command.
 * @param {string} value - The id of the video.
 * @param {string} state - The playback state.
 * @returns {Promise<void>}
 */
async function sendSharedVideoCommand(sender: Participant, value: string, state: string) {
    await sender.execute((v, s) => {
        const room = APP.conference._room;

        room.sendCommandOnce('shared-video', {
            value: v,
            attributes: {
                from: room.myUserId(),
                muted: true,
                state: s,
                time: 0
            }
        });
    }, value, state);
}

/**
 * Returns whether the observer knows a participant with the given id, and whether it is a fake participant.
 *
 * @param {Participant} observer - The participant whose state to read.
 * @param {string} id - The id of the participant.
 * @returns {Promise<{ exists: boolean, fake: boolean }>}
 */
function getParticipantInfo(observer: Participant, id: string) {
    return observer.execute(participantId => {
        const { local, remote } = APP.store.getState()['features/base/participants'];
        const participant = local?.id === participantId ? local : remote.get(participantId);

        return {
            exists: Boolean(participant),
            fake: Boolean(participant?.fakeParticipant)
        };
    }, id);
}

/**
 * Waits for the dialog asking the observer whether to play a shared video to show up, or to go away.
 *
 * @param {Participant} observer - The participant who is asked.
 * @param {boolean} reverse - Whether to wait for the dialog to go away.
 * @returns {Promise<void>}
 */
async function waitForConfirmation(observer: Participant, reverse = false) {
    await observer.driver.$(`#${OK_BUTTON}`).waitForDisplayed({
        reverse,
        timeout: 10_000,
        timeoutMsg: `${observer.name} was ${reverse ? 'still' : 'not'} asked to play the shared video`
    });
}

/**
 * Waits for the shared video participant to show up, or to go away.
 *
 * @param {Participant} observer - The participant whose state to read.
 * @param {boolean} reverse - Whether to wait for it to go away.
 * @returns {Promise<void>}
 */
async function waitForSharedVideoParticipant(observer: Participant, reverse = false) {
    await observer.driver.waitUntil(
        async () => reverse !== (await observer.execute(videoId =>
            APP.store.getState()['features/base/participants'].remote.get(videoId)?.fakeParticipant
                === 'SharedVideo', VIDEO_ID)), {
            timeout: 10_000,
            timeoutMsg: `The shared video participant did not ${reverse ? 'leave' : 'join'} for ${observer.name}`
        });
}
