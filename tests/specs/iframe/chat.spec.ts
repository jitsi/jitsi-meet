import type { Participant } from '../../helpers/Participant';
import { setTestProperties } from '../../helpers/TestProperties';
import { config as testsConfig } from '../../helpers/TestsConfig';
import { joinMuc } from '../../helpers/joinMuc';

import { checkIframeApi } from './util';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1', 'p2' ]
});

describe('Chat', () => {
    let p1: Participant, p2: Participant;

    it('setup', async () => {
        p1 = await joinMuc({ name: 'p1', iFrameApi: true, token: testsConfig.jwt.preconfiguredToken });
        if (!await checkIframeApi(p1)) {
            return;
        }
        p2 = await joinMuc({ name: 'p2', iFrameApi: true });

        await p1.switchToMainFrame();
        await p2.switchToMainFrame();
    });

    it('send message', async () => {
        await p2.getIframeAPI().addEventListener('chatUpdated');
        await p2.getIframeAPI().addEventListener('incomingMessage');
        await p1.getIframeAPI().addEventListener('outgoingMessage');

        const testMessage = 'Hello world';

        await p1.getIframeAPI().executeCommand('sendChatMessage', testMessage);

        const chatUpdatedEvent: {
            isOpen: boolean;
            tab: string | null;
            unreadCount: number;
        } = await p2.driver.waitUntil(() => p2.getIframeAPI().getEventResult('chatUpdated'), {
            timeout: 3000,
            timeoutMsg: 'Chat was not updated'
        });

        expect(chatUpdatedEvent).toEqual({
            isOpen: false,
            tab: null,
            unreadCount: 1
        });

        const incomingMessageEvent: {
            from: string;
            message: string;
            nick: string;
            privateMessage: boolean;
        } = await p2.getIframeAPI().getEventResult('incomingMessage');

        expect(incomingMessageEvent).toMatchObject({
            from: await p1.getEndpointId(),
            message: testMessage,
            nick: p1.name,
            privateMessage: false
        });

        const outgoingMessageEvent: {
            message: string;
            privateMessage: boolean;
        } = await p1.getIframeAPI().getEventResult('outgoingMessage');

        expect(outgoingMessageEvent).toEqual({
            message: testMessage,
            privateMessage: false
        });

        await p1.getIframeAPI().clearEventResults('outgoingMessage');
        await p2.getIframeAPI().clearEventResults('chatUpdated');
        await p2.getIframeAPI().clearEventResults('incomingMessage');
    });

    it('toggle chat', async () => {
        await p2.getIframeAPI().executeCommand('toggleChat');

        await testSendGroupMessageWithChatOpen(p1, p2);

        await p1.getIframeAPI().clearEventResults('outgoingMessage');
        await p2.getIframeAPI().clearEventResults('chatUpdated');
        await p2.getIframeAPI().clearEventResults('incomingMessage');
    });

    it('private chat', async () => {
        const testMessage = 'Hello private world!';

        await p1.getIframeAPI().executeCommand('initiatePrivateChat', await p2.getEndpointId());
        await p1.getIframeAPI().executeCommand('sendChatMessage', testMessage, await p2.getEndpointId());

        const incomingMessageEvent = await p2.driver.waitUntil(
            () => p2.getIframeAPI().getEventResult('incomingMessage'), {
                timeout: 3000,
                timeoutMsg: 'Chat was not received'
            });

        expect(incomingMessageEvent).toMatchObject({
            from: await p1.getEndpointId(),
            message: testMessage,
            nick: p1.name,
            privateMessage: true
        });

        expect(await p1.getIframeAPI().getEventResult('outgoingMessage')).toEqual({
            message: testMessage,
            privateMessage: true
        });

        await p1.getIframeAPI().executeCommand('cancelPrivateChat');

        await p2.getIframeAPI().clearEventResults('chatUpdated');
        await p2.getIframeAPI().clearEventResults('incomingMessage');

        await testSendGroupMessageWithChatOpen(p1, p2);
    });

    it('endpoint text message', async () => {
        await p1.switchToIFrame();
        await p1.waitForSendReceiveData();
        await p1.switchToMainFrame();

        await p2.switchToIFrame();
        await p2.waitForSendReceiveData();
        await p2.switchToMainFrame();

        await p1.getIframeAPI().addEventListener('endpointTextMessageReceived');
        await p2.getIframeAPI().addEventListener('endpointTextMessageReceived');

        const p1EndpointId = await p1.getEndpointId();
        const p2EndpointId = await p2.getEndpointId();
        const testMessage = 'Hello from p1 direct';

        await p2.getIframeAPI().clearEventResults('endpointTextMessageReceived');
        await p1.getIframeAPI().clearEventResults('endpointTextMessageReceived');

        await p1.getIframeAPI().executeCommand('sendEndpointTextMessage', p2EndpointId, testMessage);

        const receivedEvent = await p2.getIframeAPI().waitForEventResult(
            'endpointTextMessageReceived',
            'endpointTextMessageReceived event was not received by p2'
        );

        expect(receivedEvent?.data?.senderInfo?.id).toBe(p1EndpointId);
        expect(receivedEvent?.data?.eventData?.text).toBe(testMessage);

        // bidirectional reply from p2 to p1
        const replyMessage = 'Acknowledgment reply from p2';

        await p1.getIframeAPI().clearEventResults('endpointTextMessageReceived');

        await p2.getIframeAPI().executeCommand('sendEndpointTextMessage', p1EndpointId, replyMessage);

        const replyEvent = await p1.getIframeAPI().waitForEventResult(
            'endpointTextMessageReceived',
            'endpointTextMessageReceived reply was not received by p1'
        );

        expect(replyEvent?.data?.senderInfo?.id).toBe(p2EndpointId);
        expect(replyEvent?.data?.eventData?.text).toBe(replyMessage);

        await p1.getIframeAPI().clearEventResults('endpointTextMessageReceived');
        await p2.getIframeAPI().clearEventResults('endpointTextMessageReceived');
    });

    it('chatUpdated is sent when the panel is closed from the polls tab', async () => {
        // The chat panel is still open from the previous tests. Move to the polls tab and close it from there.
        await p2.switchToIFrame();
        await p2.getChatPanel().openPollsTab();
        await p2.switchToMainFrame();

        await p2.getIframeAPI().clearEventResults('chatUpdated');
        await p2.getIframeAPI().executeCommand('toggleChat');

        const chatUpdatedEvent: {
            isOpen: boolean;
            tab: string | null;
            unreadCount: number;
        } = await p2.driver.waitUntil(() => p2.getIframeAPI().getEventResult('chatUpdated'), {
            timeout: 3000,
            timeoutMsg: 'chatUpdated was not received when closing the panel from the polls tab'
        });

        expect(chatUpdatedEvent).toEqual({
            isOpen: false,
            tab: null,
            unreadCount: 0
        });
    });

    it('chatUpdated is sent when the panel is opened on the polls tab', async () => {
        await p2.getIframeAPI().clearEventResults('chatUpdated');

        // The polls button opens the side panel directly on the polls tab, without going through the chat tab.
        await p2.switchToIFrame();
        await p2.getToolbar().clickPollsButton();
        await p2.switchToMainFrame();

        const chatUpdatedEvent: {
            isOpen: boolean;
            tab: string | null;
            unreadCount: number;
        } = await p2.driver.waitUntil(() => p2.getIframeAPI().getEventResult('chatUpdated'), {
            timeout: 3000,
            timeoutMsg: 'chatUpdated was not received when opening the panel on the polls tab'
        });

        // All the messages were read when the panel was closed in the previous test.
        expect(chatUpdatedEvent).toEqual({
            isOpen: true,
            tab: 'polls',
            unreadCount: 0
        });
    });

    it('opens and selects the polls tab through the IFrame API', async () => {
        const api = p2.getIframeAPI();
        const chatPanel = p2.getChatPanel();

        // The previous test left the panel open. Close it to exercise opening it from the host.
        await api.clearEventResults('chatUpdated');
        await api.executeCommand('toggleChat');
        expect(await api.waitForEventResult('chatUpdated', 'The side panel did not close'))
            .toMatchObject({ isOpen: false, tab: null });

        await api.clearEventResults('chatUpdated');
        await api.executeCommand('openChatTab', 'polls');
        expect(await api.waitForEventResult('chatUpdated', 'The side panel did not open'))
            .toEqual({ isOpen: true,
                tab: 'polls',
                unreadCount: 0 });

        await p2.switchToIFrame();
        expect(await chatPanel.isPollsTabVisible()).toBe(true);
        await p2.switchToMainFrame();

        await api.executeCommand('toggleChat');
        await api.executeCommand('toggleChat');
        await api.isAudioMuted();

        await p2.switchToIFrame();
        expect(await chatPanel.isOpen()).toBe(true);
        expect(await chatPanel.isPollsTabVisible()).toBe(false);
        await p2.switchToMainFrame();

        await api.clearEventResults('chatUpdated');
        await api.executeCommand('openChatTab', 'polls');
        expect(await api.waitForEventResult('chatUpdated', 'The tab change was not reported'))
            .toMatchObject({ isOpen: true, tab: 'polls' });

        await api.clearEventResults('chatUpdated');
        await api.executeCommand('openChatTab', 'polls');
        await api.isAudioMuted();
        expect(await api.getEventResult('chatUpdated')).toBe(false);

        await p2.switchToIFrame();
        expect(await chatPanel.isPollsTabVisible()).toBe(true);
        await p2.switchToMainFrame();
    });

    it('selects captions, files and chat while preserving the private chat recipient', async () => {
        await p2.switchToIFrame();
        await p2.hangup();
        p2 = await joinMuc({ name: 'p2', iFrameApi: true }, {
            configOverwrite: { transcription: { enabled: true } }
        });

        // The upload endpoint is deployment config and cannot be set by an embedder.
        await p2.switchToIFrame();
        await p2.execute(() => {
            APP.store.dispatch({
                type: 'OVERWRITE_CONFIG',
                config: { fileSharing: { apiUrl: window.location.origin, enabled: true } }
            });
        });

        const recipientId = await p1.getEndpointId();

        await p2.switchToMainFrame();
        const api = p2.getIframeAPI();

        await api.addEventListener('chatUpdated');
        await api.executeCommand('initiatePrivateChat', recipientId);
        await api.isAudioMuted();

        for (const [ tab, panelId ] of [
            [ 'captions', 'cc-tab-panel' ],
            [ 'files', 'file_sharing-tab-panel' ],
            [ 'chat', 'chat-tab-panel' ]
        ]) {
            await api.clearEventResults('chatUpdated');
            await api.executeCommand('openChatTab', tab);
            expect(await api.waitForEventResult('chatUpdated', 'The tab change was not reported'))
                .toMatchObject({ isOpen: true, tab });

            await p2.switchToIFrame();
            await expect(p2.driver.$(`#${panelId}`)).toBeDisplayed();
            await p2.switchToMainFrame();
        }

        await p2.switchToIFrame();
        await expect(p2.driver.$('#select-chat-recipient')).toHaveValue(recipientId);
        await p2.switchToMainFrame();
    });

    it('ignores unknown and unavailable tabs', async () => {
        await p2.switchToIFrame();
        await p2.hangup();
        p2 = await joinMuc({ name: 'p2', iFrameApi: true }, { configOverwrite: { disablePolls: true } });

        await p2.switchToMainFrame();
        const api = p2.getIframeAPI();

        await api.executeCommand('openChatTab', 'polls');
        await api.executeCommand('openChatTab', 'unknown');
        await api.isAudioMuted();

        await p2.switchToIFrame();
        expect(await p2.getChatPanel().isOpen()).toBe(false);
        await p2.switchToMainFrame();
    });
});

/**
 * Send a group message from [sender], verify that it was received correctly by [receiver].
 * @param sender the Participant that sends the message.
 * @param receiver the Participant that receives the message.
 */
async function testSendGroupMessageWithChatOpen(sender: Participant, receiver: Participant) {
    const testMessage = 'Hello world again';

    await sender.getIframeAPI().executeCommand('sendChatMessage', testMessage);

    const chatUpdatedEvent: {
        isOpen: boolean;
        tab: string | null;
        unreadCount: number;
    } = await receiver.driver.waitUntil(() => receiver.getIframeAPI().getEventResult('chatUpdated'), {
        timeout: 3000,
        timeoutMsg: 'Chat was not updated'
    });

    expect(chatUpdatedEvent).toEqual({
        isOpen: true,
        tab: 'chat',
        unreadCount: 0
    });

    const incomingMessageEvent = await receiver.driver.waitUntil(
        () => receiver.getIframeAPI().getEventResult('incomingMessage'), {
            timeout: 3000,
            timeoutMsg: 'Chat was not received'
        });

    expect(incomingMessageEvent).toMatchObject({
        from: await sender.getEndpointId(),
        message: testMessage,
        nick: sender.name,
        privateMessage: false
    });
}
