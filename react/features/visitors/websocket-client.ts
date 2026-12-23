/* eslint-disable @typescript-eslint/naming-convention */
import { Client, StompSubscription } from '@stomp/stompjs';

import logger from './logger';

interface QueueServiceResponse {
    conference: string;
}
export interface StateResponse extends QueueServiceResponse {
    randomDelayMs: number;
    status: string;
}

export interface VisitorResponse extends QueueServiceResponse {
    visitorsWaiting: number;
}

/**
 * Websocket client impl, used for visitors queue.
 * Uses STOMP for authenticating (https://stomp.github.io/).
 */
export class WebsocketClient {
    protected stompClient: Client | undefined;

    private static instance: WebsocketClient;

    protected retriesCount = 0;

    private _connectCount = 0;

    private _subscription: StompSubscription | undefined;

    /**
     *  WebsocketClient getInstance.
     *
     * @static
     * @returns {WebsocketClient}  - WebsocketClient instance.
     */
    static getInstance(): WebsocketClient {
        if (!this.instance) {
            this.instance = new WebsocketClient();
        }

        return this.instance;
    }

    /**
     * Connect to endpoint.
     *
     * @param {string} queueServiceURL - The service URL to use.
     * @param {string} endpoint - The endpoint to subscribe to.
     * @param {Function} callback - The callback to execute when we receive a message from the endpoint.
     * @param {string} token - The token, if any, to be used for authorization.
     * @param {Function?} connectCallback - The callback to execute when successfully connected.
     *
     * @returns {void}
     */
    connect(queueServiceURL: string, // eslint-disable-line max-params
            endpoint: string,
            callback: (response: StateResponse | VisitorResponse) => void,
            token: string | undefined,
            connectCallback?: () => void): void {
        // The previous client is detached synchronously, so there is no need to wait for it to close.
        this.disconnect();
        this.retriesCount = 0;

        const client = new Client({
            brokerURL: queueServiceURL,
            forceBinaryWSFrames: true,
            appendMissingNULLonIncoming: true
        });

        const errorConnecting = (error: any) => {
            if (this.stompClient !== client) {
                return;
            }

            if (this.retriesCount > 3) {
                client.deactivate();
                this.stompClient = undefined;

                return;
            }

            this.retriesCount++;

            logger.error(`Error connecting to ${queueServiceURL} ${JSON.stringify(error)}`);
        };

        client.onWebSocketError = errorConnecting;

        client.onStompError = frame => {
            errorConnecting(frame.headers.message);
        };

        if (token) {
            client.connectHeaders = {
                Authorization: `Bearer ${token}`
            };
        }

        client.onConnect = () => {
            if (this.stompClient !== client) {
                return;
            }

            this.retriesCount = 0;

            logger.info(`Connected to:${endpoint}`);
            this._connectCount++;
            connectCallback?.();

            this._subscription = client.subscribe(endpoint, message => {
                try {
                    callback(JSON.parse(message.body));
                } catch (e) {
                    logger.error(`Error parsing response: ${message}`, e);
                }
            });
        };

        this.stompClient = client;
        client.activate();
    }

    /**
     * Unsubscribes from the current subscription.
     *
     * @returns {void}
     */
    unsubscribe(): void {
        if (this._subscription) {
            this._subscription.unsubscribe();
            logger.debug('Unsubscribed from WebSocket topic');
            this._subscription = undefined;
        }
    }

    /**
     * Disconnects the current stomp client instance and clears it.
     * Unsubscribes from any active subscriptions first if available.
     *
     * @returns {Promise}
     */
    disconnect(): Promise<any> {
        const client = this.stompClient;

        if (!client) {
            return Promise.resolve();
        }

        // Allow a new subscription while the old socket finishes closing.
        this.unsubscribe();
        this.stompClient = undefined;

        return client.deactivate().then(() => {
            logger.debug(`disconnected from: ${client.brokerURL}`);
        });
    }

    /**
     * Checks whether the instance is created and connected or in connecting state.
     *
     * @returns {boolean} Whether the connect method was executed.
     */
    isActive() {
        return this.stompClient !== undefined;
    }

    /**
     * Returns the number of connections.
     *
     * @returns {number} The number of connections for the life of the app.
     */
    get connectCount(): number {
        return this._connectCount;
    }
}
