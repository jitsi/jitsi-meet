import { Client, IFrame } from '@stomp/stompjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VisitorsListWebsocketClient } from './VisitorsListWebsocketClient';
import { WebsocketClient } from './websocket-client';

vi.mock('./logger', () => ({ default: { debug: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe('visitor WebSocket reconnection', () => {
    const url = 'wss://queue.example.com';
    const clients: Client[] = [];

    beforeEach(() => {
        vi.spyOn(Client.prototype, 'activate').mockImplementation(function(this: Client) {
            clients.push(this);
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        clients.length = 0;
    });

    it('allows a new visitors list subscription while the previous meeting is disconnecting', async () => {
        const list = new VisitorsListWebsocketClient();
        const closing = Promise.withResolvers<void>();
        const unsubscribeTopic = vi.fn();
        const unsubscribeQueue = vi.fn();

        list.connectVisitorsList(url, '/queue/old', '/topic/old', vi.fn(), vi.fn(), undefined);
        vi.spyOn(clients[0], 'subscribe')
            .mockReturnValueOnce({ id: 'topic', unsubscribe: unsubscribeTopic })
            .mockReturnValueOnce({ id: 'queue', unsubscribe: unsubscribeQueue });
        vi.spyOn(clients[0], 'deactivate').mockReturnValue(closing.promise);
        clients[0].onConnect({} as IFrame);

        const disconnected = list.disconnect();

        expect(unsubscribeTopic).toHaveBeenCalledOnce();
        expect(unsubscribeQueue).toHaveBeenCalledOnce();
        expect(list.isActive()).toBe(false);
        await list.disconnect();
        expect(clients[0].deactivate).toHaveBeenCalledOnce();

        list.connectVisitorsList(url, '/queue/new', '/topic/new', vi.fn(), vi.fn(), undefined);
        closing.resolve();
        await disconnected;

        expect(list.isActive()).toBe(true);
        await list.disconnect();
        expect(list.isActive()).toBe(false);
    });

    it('keeps a replacement queue connection when the previous disconnect finishes', async () => {
        const queue = new WebsocketClient();
        const closing = Promise.withResolvers<void>();

        queue.connect(url, '/queue/old', vi.fn(), undefined);
        vi.spyOn(clients[0], 'deactivate').mockReturnValue(closing.promise);

        const disconnected = queue.disconnect();

        queue.connect(url, '/queue/new', vi.fn(), undefined);
        closing.resolve();
        await disconnected;

        const subscribe = vi.spyOn(clients[1], 'subscribe').mockReturnValue({ id: 'new', unsubscribe: vi.fn() });

        clients[1].onConnect({} as IFrame);
        expect(subscribe).toHaveBeenCalledWith('/queue/new', expect.any(Function));
        expect(queue.isActive()).toBe(true);
    });

    it('ignores connection and error callbacks from a previous queue client', async () => {
        const queue = new WebsocketClient();
        const connected = vi.fn();

        queue.connect(url, '/queue/old', vi.fn(), undefined, connected);
        await queue.disconnect();
        queue.connect(url, '/queue/new', vi.fn(), undefined);

        const subscribe = vi.spyOn(clients[1], 'subscribe').mockReturnValue({ id: 'new', unsubscribe: vi.fn() });

        clients[0].onConnect({} as IFrame);
        expect(connected).not.toHaveBeenCalled();
        expect(subscribe).not.toHaveBeenCalled();

        // A late error must not consume the replacement client's retry budget.
        clients[0].onWebSocketError(new Error());
        for (let i = 0; i < 4; i++) {
            clients[1].onWebSocketError(new Error());
        }
        expect(queue.isActive()).toBe(true);
        clients[1].onWebSocketError(new Error());
        expect(queue.isActive()).toBe(false);
    });
});
