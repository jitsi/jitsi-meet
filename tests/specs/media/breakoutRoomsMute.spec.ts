import type { Participant } from '../../helpers/Participant';
import { setTestProperties } from '../../helpers/TestProperties';
import {
    checkForScreensharingTile,
    ensureTwoParticipants,
    hangupAllParticipants
} from '../../helpers/participants';
import {
    muteVideoAndCheck,
    tryToAudioUnmuteAndCheck,
    tryToVideoUnmuteAndCheck,
    unmuteVideoAndCheck
} from '../helpers/mute';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2' ]
});

/**
 * Creates a breakout room, sends p2 to it and then joins it with p1, so that p1 can see p2's state there.
 *
 * @param {Participant} p1 - The moderator.
 * @param {Participant} p2 - The participant to move.
 * @returns {Promise<void>}
 */
async function moveBothToBreakoutRoom(p1: Participant, p2: Participant) {
    const p1BreakoutRooms = p1.getBreakoutRooms();

    await p1BreakoutRooms.addBreakoutRoom();
    await p1.driver.waitUntil(
        async () => await p1BreakoutRooms.getRoomsCount() === 1, {
            timeout: 5000,
            timeoutMsg: 'No breakout room added for p1'
        });

    const [ room ] = await p1BreakoutRooms.getRooms();

    await p1BreakoutRooms.sendParticipantToBreakoutRoom(p2, room.name);
    await p2.driver.waitUntil(
        async () => await p2.isInMuc() && await p2.isInBreakoutRoom(), {
            timeout: 10000,
            timeoutMsg: 'p2 did not move to the breakout room'
        });

    await (await p1BreakoutRooms.getRooms())[0].joinRoom();
    await p1.driver.waitUntil(
        async () => await p1.isInMuc() && await p1.isInBreakoutRoom(), {
            timeout: 10000,
            timeoutMsg: 'p1 did not join the breakout room'
        });
}

/**
 * Moves p1 and then p2 back to the main room and removes the breakout room they were in. The main room is empty
 * until p1 is back, so p1 goes first to stay the moderator there.
 *
 * @param {Participant} p1 - The moderator.
 * @param {Participant} p2 - The other participant.
 * @returns {Promise<void>}
 */
async function moveBothToMainRoom(p1: Participant, p2: Participant) {
    for (const p of [ p1, p2 ]) {
        await p.getBreakoutRooms().leaveBreakoutRoom();
        await p.driver.waitUntil(
            async () => await p.isInMuc() && !await p.isInBreakoutRoom(), {
                timeout: 10000,
                timeoutMsg: `${p.name} did not go back to the main room`
            });
    }

    const p1BreakoutRooms = p1.getBreakoutRooms();

    await p1.driver.waitUntil(
        async () => await p1BreakoutRooms.getRoomsCount() === 1, {
            timeout: 5000,
            timeoutMsg: 'p1 does not see exactly one breakout room'
        });
    await (await p1BreakoutRooms.getRooms())[0].removeRoom();
    await p1.driver.waitUntil(
        async () => await p1BreakoutRooms.getRoomsCount() === 0, {
            timeout: 5000,
            timeoutMsg: 'The breakout room was not removed'
        });
}

describe('Breakout rooms - microphone state after a move', () => {
    it('check support', async () => {
        await ensureTwoParticipants({
            skipInMeetingChecks: true,
            urlAppendString: '&config.prejoinConfig.enabled=false'
        });

        if (!await ctx.p1.isBreakoutRoomsSupported()) {
            ctx.skipSuiteTests = 'The environment does not support breakout rooms.';
        }
    });

    it('a participant who joined without media arrives muted', async () => {
        const { p1, p2 } = ctx;

        await moveBothToBreakoutRoom(p1, p2);

        await p1.waitForAudioMuted(p2, true);
        await p2.getFilmstrip().assertAudioMuteIconIsDisplayed(p2);

        // The microphone is still available: unmuting works and p1 hears it.
        await p2.getToolbar().clickAudioUnmuteButton();
        await p1.waitForAudioMuted(p2, false);
    });

    it('an unmuted participant stays unmuted', async () => {
        const { p1, p2 } = ctx;

        // Continue in the same meeting: p2 is unmuted now, move both back to the main room.
        for (const p of [ p2, p1 ]) {
            await p.getBreakoutRooms().leaveBreakoutRoom();
            await p.driver.waitUntil(
                async () => await p.isInMuc() && !await p.isInBreakoutRoom(), {
                    timeout: 10000,
                    timeoutMsg: `${p.name} did not go back to the main room`
                });
        }

        await p1.waitForAudioMuted(p2, false);
        await p2.getFilmstrip().assertAudioMuteIconIsDisplayed(p2, true);
    });
});

describe('Breakout rooms - audio/video moderation after a move', () => {
    it('setup', async () => {
        // Join again with camera and microphone, the previous suite joins without media.
        await hangupAllParticipants();

        // because the participants rejoin so fast, the meeting is not properly ended,
        // so the previous breakout rooms would still be there.
        // To avoid this issue we use a different meeting
        // Respect room name suffix as it is important in multi-shard testing
        ctx.roomName += `new-${ctx.roomName}`;

        await ensureTwoParticipants();

        const { p1, p2 } = ctx;

        if (!await p1.isModerator() || await p2.isModerator()) {
            ctx.skipSuiteTests = `Unsupported moderator configuration: p1=${await p1.isModerator()},\
             p2=${await p2.isModerator()}`;
        }
    });

    it('audio moderation of the main room does not apply in a breakout room', async () => {
        const { p1, p2 } = ctx;
        const p1ParticipantsPane = p1.getParticipantsPane();

        await p2.getToolbar().clickAudioMuteButton();
        await p1.waitForAudioMuted(p2, true);
        await p1ParticipantsPane.clickContextMenuButton();
        await p1ParticipantsPane.getAVModerationMenu().clickStartAudioModeration();
        await p1ParticipantsPane.close();
        await tryToAudioUnmuteAndCheck(p2, p1);

        await moveBothToBreakoutRoom(p1, p2);
        await p2.getNotifications().closeAVModerationMutedNotification(true);
        await p2.getToolbar().clickAudioUnmuteButton();
        await p1.waitForAudioMuted(p2, false);
        await p2.getFilmstrip().assertAudioMuteIconIsDisplayed(p2, true);

        // The main room is still moderated.
        await p2.getToolbar().clickAudioMuteButton();
        await p1.waitForAudioMuted(p2, true);
        await moveBothToMainRoom(p1, p2);
        await tryToAudioUnmuteAndCheck(p2, p1);

        await p1ParticipantsPane.clickContextMenuButton();
        await p1ParticipantsPane.getAVModerationMenu().clickStopAudioModeration();
        await p1ParticipantsPane.close();
    });

    it('video moderation of the main room does not apply in a breakout room', async () => {
        const { p1, p2 } = ctx;
        const p1ParticipantsPane = p1.getParticipantsPane();

        await muteVideoAndCheck(p2, p1);
        await p1ParticipantsPane.clickContextMenuButton();
        await p1ParticipantsPane.getAVModerationMenu().clickStartVideoModeration();
        await p1ParticipantsPane.close();
        await tryToVideoUnmuteAndCheck(p2, p1);

        await moveBothToBreakoutRoom(p1, p2);
        await unmuteVideoAndCheck(p2, p1);

        // The main room is still moderated.
        await muteVideoAndCheck(p2, p1);
        await moveBothToMainRoom(p1, p2);

        // The main room is moderated again, so p2's attempt to unmute must not reach p1.
        await p2.getToolbar().clickVideoUnmuteButton();
        await p1ParticipantsPane.assertVideoMuteIconIsDisplayed(p2);

        await p1ParticipantsPane.clickContextMenuButton();
        await p1ParticipantsPane.getAVModerationMenu().clickStopVideoModeration();
        await p1ParticipantsPane.close();
        await unmuteVideoAndCheck(p2, p1);
    });

    it('desktop moderation of the main room does not apply in a breakout room', async () => {
        const { p1, p2 } = ctx;
        const p1ParticipantsPane = p1.getParticipantsPane();

        // The screen sharing tile is expected next to a camera video.
        await p1ParticipantsPane.assertVideoMuteIconIsDisplayed(p2, true);
        await p1ParticipantsPane.clickContextMenuButton();
        await p1ParticipantsPane.getAVModerationMenu().clickStartDesktopModeration();
        await p1ParticipantsPane.close();

        await moveBothToBreakoutRoom(p1, p2);
        await p2.getToolbar().clickDesktopSharingButton();
        await checkForScreensharingTile(p2, p1);
        await p2.getToolbar().clickStopDesktopSharingButton();
        await checkForScreensharingTile(p2, p1, true);

        await moveBothToMainRoom(p1, p2);
        await p1ParticipantsPane.clickContextMenuButton();
        await p1ParticipantsPane.getAVModerationMenu().clickStopDesktopModeration();
        await p1ParticipantsPane.close();
    });
});

/**
 * Keeps, in the participant's page, the screen share audio track that is captured now and records the events sent to
 * the iframe API. The page stays loaded through breakout room moves.
 *
 * @param {Participant} p - The participant, sharing the screen with audio.
 * @returns {Promise<void>}
 */
function keepScreenShareAudio(p: Participant) {
    return p.execute(() => {
        const w = window as any;
        const sendEvent = APP.API._sendEvent.bind(APP.API);

        w.testShareAudio = APP.store.getState()['features/screen-share'].desktopAudioTrack.getTrack();
        w.testApiEvents = [];
        APP.API._sendEvent = (event: any) => {
            w.testApiEvents.push(event);
            sendEvent(event);
        };
    });
}

/**
 * Reads what the participant captures and sends: whether the kept screen share audio is still captured, and the audio
 * tracks its active peer connection sends that are not a device capture. Mixing the screen share audio into the
 * microphone makes the sent track a Web Audio track.
 *
 * @param {Participant} p - The participant.
 * @returns {Promise<Object>}
 */
function getSharedAudioState(p: Participant) {
    return p.execute(() => {
        const w = window as any;
        const pc = APP.conference._room?.getActivePeerConnection()?.peerconnection;
        const sent = (pc?.getSenders() ?? [])
            .map((sender: RTCRtpSender) => sender.track)
            .filter((track: MediaStreamTrack | null) => track?.kind === 'audio' && track.readyState === 'live');

        return {
            screenShareAudioCaptured: w.testShareAudio?.readyState === 'live',
            sentAudio: sent.length,
            sentAudioMixedOrShared: sent.filter((t: MediaStreamTrack) => t === w.testShareAudio
                || t.getSettings().deviceId?.startsWith('WebAudio-')).length,
            screenSharingStoppedEvents: w.testApiEvents
                .filter((e: any) => e.name === 'screen-sharing-status-changed' && !e.on).length
        };
    });
}

describe('Breakout rooms - screen share audio after a move', () => {
    it('setup', async () => {
        await hangupAllParticipants();

        // A new meeting, so that the breakout rooms of the previous suite are gone.
        ctx.roomName += `audio-${ctx.roomName}`;

        // In test mode lib-jitsi-meet requests screen share audio only for stereo audio.
        await ensureTwoParticipants({ configOverwrite: { audioQuality: { stereo: true } } });

        const { p1 } = ctx;

        if (!await p1.isBreakoutRoomsSupported() || !await p1.isModerator()) {
            ctx.skipSuiteTests = 'The environment does not support breakout rooms with p1 as moderator.';
        }
    });

    it('the screen share audio is not captured or sent in the breakout room', async function() {
        const { p1, p2 } = ctx;

        // Firefox does not capture screen share audio.
        if (p2.driver.isFirefox) {
            // eslint-disable-next-line @typescript-eslint/no-invalid-this
            this.skip();
        }

        if (await p2.execute(() => APP.conference.isLocalAudioMuted())) {
            await p2.getToolbar().clickAudioUnmuteButton();
        }
        await p2.getToolbar().clickDesktopSharingButton();
        await checkForScreensharingTile(p2, p1);

        // The screen share audio is set up after the video, which the tile above shows.
        await p2.driver.waitUntil(
            () => p2.execute(() => Boolean(APP.store.getState()['features/screen-share'].desktopAudioTrack)), {
                timeout: 10000,
                timeoutMsg: 'p2 shares no screen audio'
            });
        await keepScreenShareAudio(p2);

        // The probe must see the screen share audio mixed into the microphone, or the checks below would prove nothing.
        await p2.driver.waitUntil(async () => {
            const state = await getSharedAudioState(p2);

            return state.screenShareAudioCaptured && state.sentAudioMixedOrShared === 1;
        }, { timeout: 10000 }).catch(async () => {
            throw new Error(`The screen share audio is not mixed in: ${JSON.stringify(await getSharedAudioState(p2))}`);
        });

        // The move ends the screen share.
        await moveBothToBreakoutRoom(p1, p2);
        await checkForScreensharingTile(p2, p1, true);
        await p1.waitForAudioMuted(p2, false);

        // The audio of the share ends with it: it is neither captured nor mixed into the microphone that p2 sends.
        const expected = {
            screenShareAudioCaptured: false,
            sentAudio: 1,
            sentAudioMixedOrShared: 0,
            screenSharingStoppedEvents: 1
        };

        await p2.driver.waitUntil(
            async () => JSON.stringify(await getSharedAudioState(p2)) === JSON.stringify(expected),
            { timeout: 10000 }
        ).catch(async () => {
            throw new Error(`The screen share audio outlived the share: ${JSON.stringify(await getSharedAudioState(p2))}`);
        });

        await moveBothToMainRoom(p1, p2);
    });
});
