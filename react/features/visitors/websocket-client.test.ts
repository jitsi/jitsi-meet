import { Client, IFrame } from '@stomp/stompjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VisitorsListWebsocketClient } from './VisitorsListWebsocketClient';
import { WebsocketClient } from './websocket-client';

vi.mock('./logger', () => ({ default: { debug: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe('visitor WebSocket reconnection', () => {
    const url = 'wss://queue.example.com';
    const clients: Client[] = [];

    const failConnection = (client: Client, times: number) => {
        for (let i = 0; i < times; i++) {
            client.onWebSocketError(new Error());
        }
    };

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
        const deactivate = vi.spyOn(clients[0], 'deactivate').mockReturnValue(closing.promise);

        expect(queue.isActive()).toBe(true);

        const disconnected = queue.disconnect();

        expect(queue.isActive()).toBe(false);
        expect(deactivate).toHaveBeenCalledOnce();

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

    it('ignores connection and error callbacks from a previous visitors list client', async () => {
        const list = new VisitorsListWebsocketClient();
        const connected = vi.fn();

        list.connectVisitorsList(url, '/queue/old', '/topic/old', vi.fn(), vi.fn(), undefined, connected);
        await list.disconnect();
        list.connectVisitorsList(url, '/queue/new', '/topic/new', vi.fn(), vi.fn(), undefined);

        const subscribe = vi.spyOn(clients[0], 'subscribe').mockReturnValue({ id: 'old', unsubscribe: vi.fn() });

        clients[0].onConnect({} as IFrame);
        expect(connected).not.toHaveBeenCalled();
        expect(subscribe).not.toHaveBeenCalled();

        // A late error must not consume the replacement client's retry budget.
        clients[0].onWebSocketError(new Error());
        failConnection(clients[1], 4);
        expect(list.isActive()).toBe(true);
        failConnection(clients[1], 1);
        expect(list.isActive()).toBe(false);
    });

    describe.each([
        {
            create: () => {
                const queue = new WebsocketClient();

                return {
                    connect: () => queue.connect(url, '/queue', vi.fn(), undefined),
                    socket: queue
                };
            },
            name: 'queue'
        },
        {
            create: () => {
                const list = new VisitorsListWebsocketClient();

                return {
                    connect: () => list.connectVisitorsList(url, '/queue', '/topic', vi.fn(), vi.fn(), undefined),
                    socket: list
                };
            },
            name: 'visitors list'
        }
    ])('$name client', ({ create }) => {
        it('gives a replacement client a full retry budget', () => {
            const { connect, socket } = create();

            connect();
            failConnection(clients[0], 4);

            // Replaces a client that is still retrying.
            connect();
            failConnection(clients[1], 4);
            expect(socket.isActive()).toBe(true);
            failConnection(clients[1], 1);
            expect(socket.isActive()).toBe(false);

            // Replaces a client that has given up.
            connect();
            failConnection(clients[2], 4);
            expect(socket.isActive()).toBe(true);
            failConnection(clients[2], 1);
            expect(socket.isActive()).toBe(false);
        });

        it('resets the retry budget after a successful connection', () => {
            const { connect, socket } = create();

            connect();
            vi.spyOn(clients[0], 'subscribe').mockReturnValue({ id: 'id', unsubscribe: vi.fn() });
            failConnection(clients[0], 4);
            clients[0].onConnect({} as IFrame);
            failConnection(clients[0], 4);
            expect(socket.isActive()).toBe(true);
            failConnection(clients[0], 1);
            expect(socket.isActive()).toBe(false);
        });

        it('deactivates the active client before replacing it', async () => {
            const { connect, socket } = create();
            const closing = Promise.withResolvers<void>();
            const unsubscribe = vi.fn();

            connect();

            const subscribe = vi.spyOn(clients[0], 'subscribe').mockReturnValue({ id: 'old', unsubscribe });
            const deactivate = vi.spyOn(clients[0], 'deactivate').mockReturnValue(closing.promise);

            clients[0].onConnect({} as IFrame);

            const subscriptions = subscribe.mock.calls.length;

            connect();
            expect(deactivate).toHaveBeenCalledOnce();
            expect(unsubscribe).toHaveBeenCalledTimes(subscriptions);
            expect(clients).toHaveLength(2);

            // Neither late callbacks nor the finished deactivation may affect the replacement.
            clients[0].onConnect({} as IFrame);
            failConnection(clients[0], 5);
            closing.resolve();
            await closing.promise;

            expect(subscribe).toHaveBeenCalledTimes(subscriptions);
            failConnection(clients[1], 4);
            expect(socket.isActive()).toBe(true);
        });
    });
});
