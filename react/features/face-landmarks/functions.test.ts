import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { IJitsiConference } from '../base/conference/reducer';
import { getLocalParticipant } from '../base/participants/functions';

import { FACE_BOX_EVENT_TYPE, FACE_LANDMARKS_EVENT_TYPE, SEND_IMAGE_INTERVAL_MS } from './constants';
import {
    getDetectionInterval,
    getVideoObjectPosition,
    sendFaceBoxToParticipants,
    sendFaceExpressionToParticipants,
    sendFaceExpressionToServer,
    sendFaceExpressionsWebhook
} from './functions';
import logger from './logger';
import { FaceBox, FaceLandmarks } from './types';

vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: vi.fn()
}));
vi.mock('../dynamic-branding/functions.any', () => ({
    extractFqnFromPath: vi.fn(() => 'tenant/room')
}));
vi.mock('./logger', () => ({
    default: {
        error: vi.fn(),
        warn: vi.fn()
    }
}));

const mockedGetLocalParticipant = vi.mocked(getLocalParticipant);
const mockedLoggerError = vi.mocked(logger.error);
const mockedLoggerWarn = vi.mocked(logger.warn);

describe('face-landmarks functions', () => {
    afterEach(() => {
        vi.clearAllMocks();
        vi.unstubAllGlobals();
    });

    it('broadcasts face landmarks and logs on error', () => {
        const sendEndpointMessage = vi.fn();
        const faceLandmarks = { faceExpression: 'happy' } as FaceLandmarks;

        sendFaceExpressionToParticipants({ sendEndpointMessage }, faceLandmarks);
        expect(sendEndpointMessage).toHaveBeenCalledWith('', {
            faceLandmarks,
            type: FACE_LANDMARKS_EVENT_TYPE
        });
        expect(mockedLoggerWarn).not.toHaveBeenCalled();

        sendFaceExpressionToParticipants({
            sendEndpointMessage: vi.fn(() => {
                throw new Error('boom');
            })
        }, faceLandmarks);
        expect(mockedLoggerWarn).toHaveBeenCalledTimes(1);
    });

    it('broadcasts face box and logs on error', () => {
        const sendEndpointMessage = vi.fn();
        const faceBox: FaceBox = {
            left: 10,
            right: 50,
            width: 40
        };

        sendFaceBoxToParticipants({ sendEndpointMessage }, faceBox);
        expect(sendEndpointMessage).toHaveBeenCalledWith('', {
            faceBox,
            type: FACE_BOX_EVENT_TYPE
        });
        expect(mockedLoggerWarn).not.toHaveBeenCalled();

        sendFaceBoxToParticipants({
            sendEndpointMessage: vi.fn(() => {
                throw new Error('boom');
            })
        }, faceBox);
        expect(mockedLoggerWarn).toHaveBeenCalledTimes(1);
    });

    it('sends face landmarks to server when conference is defined and logs on error', () => {
        const sendFaceLandmarks = vi.fn();
        const faceLandmarks = { faceExpression: 'neutral' } as FaceLandmarks;

        sendFaceExpressionToServer(undefined, faceLandmarks);
        expect(mockedLoggerWarn).not.toHaveBeenCalled();

        sendFaceExpressionToServer({ sendFaceLandmarks } as unknown as IJitsiConference, faceLandmarks);
        expect(sendFaceLandmarks).toHaveBeenCalledWith(faceLandmarks);
        expect(mockedLoggerWarn).not.toHaveBeenCalled();

        sendFaceExpressionToServer({
            sendFaceLandmarks: vi.fn(() => {
                throw new Error('boom');
            })
        } as unknown as IJitsiConference, faceLandmarks);
        expect(mockedLoggerWarn).toHaveBeenCalledTimes(1);
    });

    it('computes video object position from faceBox or falls back to center', () => {
        const state = {
            'features/face-landmarks': {
                faceBoxes: {
                    p1: {
                        left: 20,
                        right: 60,
                        width: 40
                    },
                    p2: {
                        left: 0,
                        right: 0,
                        width: 0
                    },
                    p3: {
                        left: 20,
                        right: 60
                    }
                }
            }
        } as unknown as IReduxState;

        expect(getVideoObjectPosition(state, 'p1')).toBe('40% 50%');
        expect(getVideoObjectPosition(state, 'p2')).toBe('50% 50%');
        expect(getVideoObjectPosition(state, 'p3')).toBe('50% 50%');
        expect(getVideoObjectPosition(state, 'missing')).toBe('50% 50%');
        expect(getVideoObjectPosition(state)).toBe('50% 50%');
    });

    it('returns configured captureInterval or default SEND_IMAGE_INTERVAL_MS', () => {
        expect(getDetectionInterval({
            'features/base/config': {
                faceLandmarks: { captureInterval: 2000 }
            }
        } as unknown as IReduxState)).toBe(2000);

        expect(getDetectionInterval({
            'features/base/config': {}
        } as unknown as IReduxState)).toBe(SEND_IMAGE_INTERVAL_MS);
    });

    describe('sendFaceExpressionsWebhook', () => {
        const buffer = [ {
            emotion: 'happy',
            timestamp: 123
        } ];
        const createState = (overrides?: {
            buffer?: typeof buffer;
            jwt?: string;
            webhookProxyUrl?: string;
        }) => ({
            'features/base/config': {
                webhookProxyUrl: overrides?.webhookProxyUrl
            },
            'features/base/conference': {
                conference: {
                    getMeetingUniqueId: () => 'session-1'
                }
            },
            'features/base/connection': {
                connection: {
                    getJid: () => 'user@example.com'
                }
            },
            'features/base/jwt': {
                jwt: overrides?.jwt
            },
            'features/face-landmarks': {
                faceLandmarksBuffer: overrides?.buffer ?? buffer
            }
        }) as unknown as IReduxState;

        it('returns false without calling fetch when buffer is empty', async () => {
            const fetchMock = vi.fn();

            vi.stubGlobal('fetch', fetchMock);

            expect(await sendFaceExpressionsWebhook(createState({
                buffer: [],
                webhookProxyUrl: 'https://hooks.example.com'
            }))).toBe(false);
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('returns false without calling fetch when webhookProxyUrl is missing', async () => {
            const fetchMock = vi.fn();

            vi.stubGlobal('fetch', fetchMock);

            expect(await sendFaceExpressionsWebhook(createState())).toBe(false);
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('posts emotions with Authorization header and returns true on ok response', async () => {
            const fetchMock = vi.fn().mockResolvedValue({ ok: true });

            vi.stubGlobal('fetch', fetchMock);
            mockedGetLocalParticipant.mockReturnValue({
                jwtId: 'jwt-1',
                name: 'Alice'
            } as ReturnType<typeof getLocalParticipant>);

            expect(await sendFaceExpressionsWebhook(createState({
                jwt: 'token-123',
                webhookProxyUrl: 'https://hooks.example.com'
            }))).toBe(true);

            expect(fetchMock).toHaveBeenCalledWith(
                'https://hooks.example.com/emotions',
                expect.objectContaining({
                    body: expect.any(String),
                    headers: {
                        'Authorization': 'Bearer token-123',
                        'Content-Type': 'application/json'
                    },
                    method: 'POST'
                })
            );

            const body = JSON.parse(fetchMock.mock.calls[0][1].body);

            expect(body).toMatchObject({
                emotions: buffer,
                meetingFqn: 'tenant/room',
                participantId: 'jwt-1',
                participantJid: 'user@example.com',
                participantName: 'Alice',
                sessionId: 'session-1'
            });
        });

        it('omits Authorization header when jwt is not set', async () => {
            const fetchMock = vi.fn().mockResolvedValue({ ok: true });

            vi.stubGlobal('fetch', fetchMock);

            expect(await sendFaceExpressionsWebhook(createState({
                webhookProxyUrl: 'https://hooks.example.com'
            }))).toBe(true);
            expect(fetchMock.mock.calls[0][1].headers).toStrictEqual({
                'Content-Type': 'application/json'
            });
        });

        it('returns false and logs error on non-ok response', async () => {
            const fetchMock = vi.fn().mockResolvedValue({
                ok: false,
                status: 500
            });

            vi.stubGlobal('fetch', fetchMock);

            expect(await sendFaceExpressionsWebhook(createState({
                webhookProxyUrl: 'https://hooks.example.com'
            }))).toBe(false);
            expect(mockedLoggerError).toHaveBeenCalledWith('Status error:', 500);
        });

        it('returns false and logs error when fetch rejects', async () => {
            const error = new Error('network');
            const fetchMock = vi.fn().mockRejectedValue(error);

            vi.stubGlobal('fetch', fetchMock);

            expect(await sendFaceExpressionsWebhook(createState({
                webhookProxyUrl: 'https://hooks.example.com'
            }))).toBe(false);
            expect(mockedLoggerError).toHaveBeenCalledWith('Could not send request', error);
        });
    });
});
