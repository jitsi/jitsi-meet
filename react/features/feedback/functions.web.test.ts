import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { sendFeedbackToJaaSRequest, shouldSendJaaSFeedbackMetadata } from './functions.web';
import logger from './logger';

vi.mock('./logger', () => ({
    default: {
        error: vi.fn()
    }
}));

const mockedLoggerError = vi.mocked(logger.error);

describe('feedback web functions', () => {
    afterEach(() => {
        vi.clearAllMocks();
        vi.unstubAllGlobals();
    });

    describe('shouldSendJaaSFeedbackMetadata', () => {
        it('returns true for a vpaas meeting when jaasFeedbackMetadataURL is configured', () => {
            const state = {
                'features/base/config': {
                    jaasFeedbackMetadataURL: 'https://jaas.example.com/feedback'
                },
                'features/base/connection': {
                    locationURL: new URL('https://8x8.vc/vpaas-magic-cookie-123/myroom')
                }
            } as unknown as IReduxState;

            expect(shouldSendJaaSFeedbackMetadata(state)).toBe(true);
        });

        it('returns false for non-vpaas meetings or when jaasFeedbackMetadataURL is missing', () => {
            expect(shouldSendJaaSFeedbackMetadata({
                'features/base/config': {
                    jaasFeedbackMetadataURL: 'https://jaas.example.com/feedback'
                },
                'features/base/connection': {
                    locationURL: new URL('https://meet.jit.si/myroom')
                }
            } as unknown as IReduxState)).toBe(false);

            expect(shouldSendJaaSFeedbackMetadata({
                'features/base/config': {},
                'features/base/connection': {
                    locationURL: new URL('https://8x8.vc/vpaas-magic-cookie-123/myroom')
                }
            } as unknown as IReduxState)).toBe(false);

            expect(shouldSendJaaSFeedbackMetadata({
                'features/base/config': {
                    jaasFeedbackMetadataURL: 'https://jaas.example.com/feedback'
                },
                'features/base/connection': {}
            } as unknown as IReduxState)).toBe(false);
        });
    });

    describe('sendFeedbackToJaaSRequest', () => {
        const feedbackData = {
            jwt: 'jwt-token',
            meetingFqn: 'tenant/room',
            message: 'Great call',
            score: 5,
            sessionId: 'session-1',
            tenant: 'tenant',
            userId: 'user-1'
        };

        it('throws TypeError immediately when url is undefined without calling fetch', async () => {
            const fetchMock = vi.fn();

            vi.stubGlobal('fetch', fetchMock);

            await expect(sendFeedbackToJaaSRequest(undefined, feedbackData)).rejects.toThrow(TypeError);
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('posts formatted feedback metadata with Authorization header when url is provided', async () => {
            const fetchMock = vi.fn().mockResolvedValue({ ok: true });

            vi.stubGlobal('fetch', fetchMock);

            await expect(sendFeedbackToJaaSRequest('https://jaas.example.com/feedback', feedbackData))
                .resolves.toBeUndefined();

            expect(fetchMock).toHaveBeenCalledWith(
                'https://jaas.example.com/feedback',
                expect.objectContaining({
                    body: expect.any(String),
                    headers: {
                        'Authorization': 'Bearer jwt-token',
                        'Content-Type': 'application/json'
                    },
                    method: 'POST'
                })
            );

            const payload = JSON.parse(fetchMock.mock.calls[0][1].body);

            expect(payload).toMatchObject({
                comments: 'Great call',
                meetingFqn: 'tenant/room',
                rating: 5,
                sessionId: 'session-1',
                tenant: 'tenant',
                userId: 'user-1'
            });
            expect(typeof payload.submitted).toBe('number');
        });

        it('logs and rethrows when fetch rejects', async () => {
            const error = new Error('network down');

            vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error));

            await expect(sendFeedbackToJaaSRequest('https://jaas.example.com/feedback', feedbackData))
                .rejects.toBe(error);
            expect(mockedLoggerError).toHaveBeenCalledWith('Could not send request', error);
        });

        it('logs and throws when response is not ok', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
                ok: false,
                status: 503
            }));

            await expect(sendFeedbackToJaaSRequest('https://jaas.example.com/feedback', feedbackData))
                .rejects.toThrow('Status error: 503');
            expect(mockedLoggerError).toHaveBeenCalledWith('Status error:', 503);
        });
    });
});
