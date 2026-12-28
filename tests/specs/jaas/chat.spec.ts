import type { Participant } from '../../helpers/Participant';
import { setTestProperties } from '../../helpers/TestProperties';
import { config as testsConfig } from '../../helpers/TestsConfig';
import WebhookProxy from '../../helpers/WebhookProxy';
import { joinJaasMuc, generateJaasToken as t } from '../../helpers/jaas';
import { fetchJson } from '../../helpers/utils';

setTestProperties(__filename, {
    requireWebhookProxy: true,
    useJaas: true,
    usesBrowsers: [ 'p1', 'p2' ]
});

const MAIN_ROOM_NAME = 'Main room';

interface IChatUploadedEvent {
    appId: string;
    customerId: string;
    data: {
        breakoutRoomId?: string;
        breakoutRoomName?: string;
        breakoutSessionId?: string;
        isBreakout?: boolean;
        preAuthenticatedLink: string;
    };
    eventType: string;
    fqn: string;
    sessionId?: string;
}

describe('JaaS CHAT_UPLOADED webhook.', () => {
    const tenant = testsConfig.jaas.tenant;
    const customerId = tenant?.replace('vpaas-magic-cookie-', '');
    let p1: Participant, p2: Participant;
    let webhooksProxy: WebhookProxy;
    let fqn: string;
    let breakoutRoomsSupported = false;
    let breakoutRoomName: string;
    let mainEvent: IChatUploadedEvent;

    /**
     * Checks the common fields of a CHAT_UPLOADED event and returns the uploaded chat.
     *
     * @param {IChatUploadedEvent} event - The event.
     * @returns {Promise<any>}
     */
    async function checkEventAndFetchChat(event: IChatUploadedEvent): Promise<any> {
        expect(event.appId).toBe(tenant);
        expect(event.customerId).toBe(customerId);
        expect(event.data.preAuthenticatedLink).toBeDefined();
        expect(event.eventType).toBe('CHAT_UPLOADED');
        expect(event.fqn).toBe(fqn);

        const uploadedChat: any = await fetchJson(event.data.preAuthenticatedLink);

        expect(uploadedChat.meetingFqn).toBe(fqn);
        expect(uploadedChat.messageType).toBe('CHAT');
        expect(uploadedChat.messages).toBeDefined();
        console.log(JSON.stringify(uploadedChat.messages));
        uploadedChat.messages.forEach((m: any) => {
            expect(typeof m.timestamp).toBe('number');
        });

        return uploadedChat;
    }

    it('setup', async () => {
        const room = ctx.roomName;

        webhooksProxy = ctx.webhooksProxy;
        p1 = await joinJaasMuc({ name: 'p1', token: t({ room, moderator: true }) });
        p2 = await joinJaasMuc({ name: 'p2', token: t({ room }) });
        fqn = `${testsConfig.jaas.tenant}/${room}`;
        breakoutRoomsSupported = await p1.isBreakoutRoomsSupported();
    });

    it('send messages in the main room', async () => {
        await p1.getChatPanel().sendMessage('foo');
        await p2.getChatPanel().sendMessage('bar');
        await p1.getChatPanel().sendMessage('baz');
    });

    it('send messages in a breakout room', async function() {
        if (!breakoutRoomsSupported) {
            // eslint-disable-next-line @typescript-eslint/no-invalid-this
            this.skip();
        }

        const p1BreakoutRooms = p1.getBreakoutRooms();

        await p1BreakoutRooms.addBreakoutRoom();
        await p1.driver.waitUntil(
            async () => await p1BreakoutRooms.getRoomsCount() === 1, {
                timeout: 5000,
                timeoutMsg: 'No breakout room added for p1'
            });

        // The name depends on the UI language, so take it from the UI.
        breakoutRoomName = (await p1BreakoutRooms.getRooms())[0].name;

        // Both participants join the breakout room. Once in it, the only room each one sees is the main room.
        for (const p of [ p1, p2 ]) {
            const breakoutRooms = p.getBreakoutRooms();

            await p.driver.waitUntil(
                async () => await breakoutRooms.getRoomsCount() === 1, {
                    timeout: 5000,
                    timeoutMsg: `No breakout room seen by ${p.name}`
                });
            await (await breakoutRooms.getRooms())[0].joinRoom();
            await p.driver.waitUntil(
                async () => {
                    const list = await breakoutRooms.getRooms();

                    return list?.length === 1 && list[0].name === MAIN_ROOM_NAME;
                }, {
                    timeout: 10000,
                    timeoutMsg: `${p.name} did not join the breakout room`
                });
        }

        await p1.getChatPanel().sendMessage('in breakout 1');
        await p2.getChatPanel().sendMessage('in breakout 2');
    });

    it('main room webhook', async () => {
        await p1.hangup();
        await p2.hangup();

        mainEvent = await webhooksProxy.waitForEvent('CHAT_UPLOADED', e => !e.data?.isBreakout);

        expect(mainEvent.data.isBreakout).toBeUndefined();

        const uploadedChat = await checkEventAndFetchChat(mainEvent);
        const messages: any[] = uploadedChat.messages;

        expect(uploadedChat.breakoutRoomId).toBeUndefined();
        expect(messages.length).toBe(3);
        expect(messages.some(m => m.name === 'p1' && m.content === 'foo')).toBe(true);
        expect(messages.some(m => m.name === 'p2' && m.content === 'bar')).toBe(true);
        expect(messages.some(m => m.name === 'p1' && m.content === 'baz')).toBe(true);
    });

    it('breakout room webhook', async function() {
        if (!breakoutRoomsSupported) {
            // eslint-disable-next-line @typescript-eslint/no-invalid-this
            this.skip();
        }

        const event: IChatUploadedEvent = await webhooksProxy.waitForEvent('CHAT_UPLOADED', e => e.data?.isBreakout);

        // Like the other breakout room webhooks, the event has the main room session and marks the breakout room.
        expect(event.sessionId).toBe(mainEvent.sessionId);
        expect(event.data.isBreakout).toBe(true);
        expect(event.data.breakoutRoomId).toBeDefined();
        expect(event.data.breakoutRoomName).toBe(breakoutRoomName);
        expect(event.data.breakoutSessionId).toBeDefined();

        const uploadedChat = await checkEventAndFetchChat(event);
        const mainChat = await fetchJson(mainEvent.data.preAuthenticatedLink) as any;
        const messages: any[] = uploadedChat.messages;

        // The breakout room chat is stored under its own session, tied to the main room session.
        expect(uploadedChat.sessionId).toBe(event.data.breakoutSessionId);
        expect(uploadedChat.mainSessionId).toBe(mainChat.sessionId);
        expect(uploadedChat.breakoutRoomId).toBe(event.data.breakoutRoomId);
        expect(uploadedChat.breakoutRoomName).toBe(breakoutRoomName);
        expect(messages.length).toBe(2);
        expect(messages.some(m => m.name === 'p1' && m.content === 'in breakout 1')).toBe(true);
        expect(messages.some(m => m.name === 'p2' && m.content === 'in breakout 2')).toBe(true);
    });
});
