import { expect } from '@wdio/globals';

import type { Participant } from '../../../helpers/Participant';
import { setTestProperties } from '../../../helpers/TestProperties';
import { joinJaasMuc, generateJaasToken as t } from '../../../helpers/jaas';

setTestProperties(__filename, {
    useJaas: true,
    useWebhookProxy: true,
    usesBrowsers: [ 'p1', 'p2', 'p3' ]
});

type IVisitorRequest = { displayName: string; id: string; };

/**
 * Tests the iframe API commands and events a moderator uses to answer the requests of visitors to join the main
 * room, and to move participants back to the visitors.
 */
describe('Visitors iframe API commands and events', () => {
    let moderator: Participant;
    let v1: Participant;
    let v2: Participant;
    let r1: IVisitorRequest;
    let r2: IVisitorRequest;

    /**
     * Waits until the participant is (or is no longer) a visitor.
     *
     * In the main room it also waits until the client knows that the room supports visitors. The client learns this
     * from the room info it requests after it joins, and it refuses demoteToVisitor until then.
     *
     * @param p The participant.
     * @param visitor Whether the participant must be a visitor.
     * @param timeoutMsg The message when the state is not reached.
     */
    async function waitForVisitor(p: Participant, visitor: boolean, timeoutMsg: string) {
        await p.switchToIFrame();
        await p.driver.waitUntil(async () => await p.isVisitor() === visitor && await p.isInMuc()
            && (visitor || await p.execute(() => APP.store.getState()['features/visitors'].supported)), {
            timeout: 30_000,
            timeoutMsg
        });
    }

    /**
     * Raises the hand of a visitor through the iframe API and waits for the moderator to get its request.
     *
     * @param v The visitor.
     * @returns The request as received by the moderator.
     */
    async function requestToJoin(v: Participant): Promise<IVisitorRequest> {
        await v.switchToIFrame();
        const name = await v.execute(() => APP.store.getState()['features/base/participants'].local?.name);

        await moderator.switchToMainFrame();
        await moderator.getIframeAPI().clearEventResults('visitorPromotionRequested');

        await v.switchToMainFrame();
        await v.getIframeAPI().executeCommand('toggleRaiseHand');

        await moderator.switchToMainFrame();

        return await moderator.driver.waitUntil(async () => {
            const event = await moderator.getIframeAPI().getEventResult('visitorPromotionRequested');

            return event?.displayName === name ? event : false;
        }, {
            timeout: 10_000,
            timeoutMsg: `The moderator did not receive visitorPromotionRequested for ${name}`
        });
    }

    it('setup', async () => {
        ctx.webhooksProxy.defaultMeetingSettings = {
            participantsSoftLimit: 1,
            visitorsEnabled: true
        };

        moderator = await joinJaasMuc({
            iFrameApi: true,
            token: t({ room: ctx.roomName, displayName: 'Mo de Rator', moderator: true })
        });

        await moderator.switchToIFrame();
        expect(await moderator.isVisitor()).toBe(false);

        await moderator.switchToMainFrame();
        await moderator.getIframeAPI().addEventListener('visitorPromotionRequested');
        await moderator.getIframeAPI().addEventListener('visitorPromotionRequestCleared');

        v1 = await joinJaasMuc({
            iFrameApi: true,
            name: 'p2',
            token: t({ room: ctx.roomName, displayName: 'Visitor One' })
        });
        v2 = await joinJaasMuc({
            iFrameApi: true,
            name: 'p3',
            token: t({ room: ctx.roomName, displayName: 'Visitor Two' })
        });

        await waitForVisitor(v1, true, 'p2 did not join as a visitor');
        await waitForVisitor(v2, true, 'p3 did not join as a visitor');
    });

    it('moderator gets the requests of the visitors', async () => {
        r1 = await requestToJoin(v1);
        r2 = await requestToJoin(v2);

        expect(r1.id).toBeTruthy();
        expect(r2.id).toBeTruthy();
        expect(r1.id).not.toBe(r2.id);

        await moderator.switchToMainFrame();
        const pending = await moderator.getIframeAPI().getVisitorPromotionRequests();

        expect(pending.length).toBe(2);
        expect(pending).toEqual(expect.arrayContaining([ r1, r2 ]));
    });

    it('rejectVisitor keeps the visitor out of the main room', async () => {
        await moderator.switchToMainFrame();
        await moderator.getIframeAPI().clearEventResults('visitorPromotionRequestCleared');
        await moderator.getIframeAPI().executeCommand('rejectVisitor', r2.id);

        expect(await moderator.getIframeAPI().waitForEventResult('visitorPromotionRequestCleared'))
            .toEqual({ id: r2.id });
        expect(await moderator.getIframeAPI().getVisitorPromotionRequests()).toEqual([ r1 ]);

        // Give a wrongly admitted visitor the time to move to the main room.
        await v2.driver.pause(5000);
        await v2.switchToIFrame();
        expect(await v2.isVisitor()).toBe(true);
    });

    it('approveVisitor moves the visitor to the main room', async () => {
        await v1.switchToMainFrame();
        const visitorApi = v1.getIframeAPI();

        await visitorApi.addEventListener('videoConferenceLeft');
        await visitorApi.clearEventResults('videoConferenceJoined');

        await moderator.switchToMainFrame();
        await moderator.getIframeAPI().clearEventResults('visitorPromotionRequestCleared');
        await moderator.getIframeAPI().executeCommand('approveVisitor', r1.id);

        expect(await moderator.getIframeAPI().waitForEventResult('visitorPromotionRequestCleared'))
            .toEqual({ id: r1.id });
        expect(await moderator.getIframeAPI().getVisitorPromotionRequests()).toEqual([]);

        await waitForVisitor(v1, false, 'p2 did not join the main room after approveVisitor');

        await v1.switchToMainFrame();
        expect(await visitorApi.waitForEventResult('videoConferenceLeft')).toMatchObject({
            breakoutRoom: false,
            visitor: true,
            willRejoin: true
        });
        expect(await visitorApi.waitForEventResult('videoConferenceJoined')).toMatchObject({ visitor: false });
    });

    it('demoteToVisitor moves a participant back to the visitors', async () => {
        await v1.switchToIFrame();
        const v1Id = await v1.getEndpointId();

        await moderator.switchToMainFrame();
        await moderator.getIframeAPI().executeCommand('demoteToVisitor', v1Id);

        await waitForVisitor(v1, true, 'p2 did not become a visitor after demoteToVisitor');
    });

    it('demoteToVisitor without an id moves the local participant to the visitors', async () => {
        const request = await requestToJoin(v1);

        await moderator.switchToMainFrame();
        await moderator.getIframeAPI().executeCommand('approveVisitor', request.id);
        await waitForVisitor(v1, false, 'p2 did not join the main room after the second approveVisitor');

        await v1.switchToMainFrame();
        await v1.getIframeAPI().executeCommand('demoteToVisitor');

        await waitForVisitor(v1, true, 'p2 did not become a visitor after demoting itself');
    });

    it('reports visitor status on hangup', async () => {
        await v1.switchToMainFrame();
        const visitorApi = v1.getIframeAPI();

        await visitorApi.clearEventResults('videoConferenceLeft');
        await visitorApi.executeCommand('hangup', false);

        expect(await visitorApi.waitForEventResult('videoConferenceLeft')).toMatchObject({
            breakoutRoom: false,
            visitor: true,
            willRejoin: false
        });
    });
});
