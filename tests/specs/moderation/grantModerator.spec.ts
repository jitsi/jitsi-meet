import { Participant } from '../../helpers/Participant';
import { setTestProperties } from '../../helpers/TestProperties';
import { expectations } from '../../helpers/expectations';
import { ensureOneParticipant, ensureTwoParticipants } from '../../helpers/participants';

setTestProperties(__filename, {
    description: 'This test checks the ability of a moderator to grant the "moderator" role to another participant. The\
     test is skipped when the "allModerators" expectation is set.',
    usesBrowsers: [ 'p1', 'p2' ]
});

describe('Grant moderator', () => {
    let p1: Participant, p2: Participant;
    let iFrameApi: boolean;

    it('setup', async () => {
        if (expectations.moderation.allModerators) {
            ctx.skipSuiteTests = 'allModerators is expected';

            return;
        }

        // The iframe API test page is uploaded to the browser, which Firefox does not support. There the role is granted
        // from the filmstrip instead.
        iFrameApi = expectations.iframe.enabled && !multiRemoteBrowser.getInstance('p1').isFirefox;

        await ensureOneParticipant({}, { name: 'p1', iFrameApi });
        p1 = ctx.p1;
        expect(await p1.isModerator()).toBe(true);

        const grantOwnerType = await p1.execute(() => typeof APP.conference._room.grantOwner);
        const functionAvailable = grantOwnerType === 'function';

        if (expectations.moderation.grantModerator) {
            expect(grantOwnerType).toBe('function');
        } else {
            if (!functionAvailable) {
                ctx.skipSuiteTests = 'grantModerator is not available and not expected';

                return;
            }
        }

        await ensureTwoParticipants({}, { name: 'p2', iFrameApi });
        p2 = ctx.p2;
        expect(await p2.isModerator()).toBe(false);

        if (iFrameApi) {
            await p1.switchToMainFrame();
            await p2.switchToMainFrame();
            await p1.getIframeAPI().addEventListener('participantRoleChanged');
            await p2.getIframeAPI().addEventListener('participantRoleChanged');
            await p1.switchToIFrame();
            await p2.switchToIFrame();
        }
    });

    it('rejects grantModerator from non-moderator via iframe API', async () => {
        if (!iFrameApi) {
            return;
        }

        const p2EpId = await p2.getEndpointId();

        await p1.switchToMainFrame();
        await p2.switchToMainFrame();
        await p1.getIframeAPI().clearEventResults('participantRoleChanged');
        await p2.getIframeAPI().clearEventResults('participantRoleChanged');

        await p2.getIframeAPI().executeCommand('grantModerator', p2EpId);
        await p2.driver.pause(1000);

        expect(await p1.getIframeAPI().getEventResult('participantRoleChanged')).toBe(false);
        expect(await p2.getIframeAPI().getEventResult('participantRoleChanged')).toBe(false);

        await p1.switchToIFrame();
        await p2.switchToIFrame();
        expect(await p2.isModerator()).toBe(false);
    });

    it('grant moderator', async () => {
        const p2EpId = await p2.getEndpointId();

        if (iFrameApi) {
            await p1.switchToMainFrame();
            await p2.switchToMainFrame();
            await p1.getIframeAPI().clearEventResults('participantRoleChanged');
            await p2.getIframeAPI().clearEventResults('participantRoleChanged');
            await p1.getIframeAPI().executeCommand('grantModerator', p2EpId);
            await p2.switchToIFrame();
        } else {
            await p1.getFilmstrip().grantModerator(p2);
        }

        await p2.driver.waitUntil(
            () => p2.isModerator(),
            {
                timeout: 3000,
                timeoutMsg: 'p2 did not become moderator'
            }
        );

        if (iFrameApi) {
            await p1.switchToMainFrame();
            await p2.switchToMainFrame();

            const p2RoleEventOnP1 = await p1.driver.waitUntil(
                async () => {
                    const event = await p1.getIframeAPI().getEventResult('participantRoleChanged');

                    return event?.id === p2EpId && event?.role === 'moderator' ? event : null;
                },
                {
                    timeout: 5000,
                    timeoutMsg: 'participantRoleChanged event for p2 as moderator was not received on p1'
                }
            );

            expect(p2RoleEventOnP1).toEqual({
                id: p2EpId,
                role: 'moderator'
            });

            const p2RoleEventOnP2 = await p2.driver.waitUntil(
                async () => {
                    const event = await p2.getIframeAPI().getEventResult('participantRoleChanged');

                    return event?.id === p2EpId && event?.role === 'moderator' ? event : null;
                },
                {
                    timeout: 5000,
                    timeoutMsg: 'participantRoleChanged event was not received on p2'
                }
            );

            expect(p2RoleEventOnP2).toEqual({
                id: p2EpId,
                role: 'moderator'
            });
        }
    });
});
