import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockExtractFqnFromPath, mockGetLocalParticipant } = vi.hoisted(() => ({
    mockExtractFqnFromPath: vi.fn(() => 'tenant/room'),
    mockGetLocalParticipant: vi.fn(() => ({ id: 'local-1', jwtId: 'jwt-u1', name: 'Alice' }))
}));

vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: mockGetLocalParticipant
}));

vi.mock('../dynamic-branding/functions.any', () => ({
    extractFqnFromPath: mockExtractFqnFromPath
}));

import type { IReduxState } from '../app/types';

import { FACE_BOX_EVENT_TYPE, FACE_LANDMARKS_EVENT_TYPE } from './constants';
import {
    getVideoObjectPosition,
    sendFaceBoxToParticipants,
    sendFaceExpressionToParticipants,
    sendFaceExpressionToServer,
    sendFaceExpressionsWebhook
} from './functions';

const createState = (overrides: {
    buffer?: Array<any>;
    config?: Record<string, any>;
    faceBoxes?: Record<string, any>;
    jwt?: string;
} = {}) => ({
    'features/base/conference': {
        conference: { getMeetingUniqueId: () => 'sess-1' }
    },
    'features/base/config': overrides.config ?? {},
    'features/base/connection': {
        connection: { getJid: () => 'alice@meet.example.com' }
    },
    'features/base/jwt': { jwt: overrides.jwt },
    'features/face-landmarks': {
        faceBoxes: overrides.faceBoxes ?? {},
        faceLandmarksBuffer: overrides.buffer ?? []
    }
}) as unknown as IReduxState;

describe('face-landmarks functions', () => {
    const originalFetch = globalThis.fetch;

    beforeEach(() => {
        globalThis.fetch = vi.fn();
    });

    afterEach(() => {
        globalThis.fetch = originalFetch;
        vi.clearAllMocks();
    });

    it('sendFaceExpressionToParticipants and sendFaceBoxToParticipants send endpoint messages and swallow errors', () => {
        const conference = { sendEndpointMessage: vi.fn() };
        const landmarks = { duration: 1000, faceExpression: 'happy', timestamp: 10 };
        const box = { left: 10, right: 50, width: 40 };

        sendFaceExpressionToParticipants(conference, landmarks);
        expect(conference.sendEndpointMessage).toHaveBeenCalledWith('', {
            type: FACE_LANDMARKS_EVENT_TYPE,
            faceLandmarks: landmarks
        });

        sendFaceBoxToParticipants(conference, box);
        expect(conference.sendEndpointMessage).toHaveBeenCalledWith('', {
            type: FACE_BOX_EVENT_TYPE,
            faceBox: box
        });

        const broken = {
            sendEndpointMessage: vi.fn(() => {
                throw new Error('dc closed');
            })
        };

        expect(() => sendFaceExpressionToParticipants(broken, landmarks)).not.toThrow();
        expect(() => sendFaceBoxToParticipants(broken, box)).not.toThrow();
    });

    it('sendFaceExpressionToServer delegates to conference.sendFaceLandmarks', () => {
        const conference = { sendFaceLandmarks: vi.fn() } as any;
        const landmarks = { duration: 500, faceExpression: 'neutral', timestamp: 20 };

        sendFaceExpressionToServer(conference, landmarks);
        expect(conference.sendFaceLandmarks).toHaveBeenCalledWith(landmarks);
        expect(() => sendFaceExpressionToServer(undefined, landmarks)).not.toThrow();
    });

    describe('sendFaceExpressionsWebhook', () => {
        it('returns false without fetching when buffer is empty or webhookProxyUrl is missing', async () => {
            expect(await sendFaceExpressionsWebhook(createState({
                buffer: [],
                config: { webhookProxyUrl: 'https://hooks.example.com' }
            }))).toBe(false);

            expect(await sendFaceExpressionsWebhook(createState({
                buffer: [ { emotion: 'happy' } ]
            }))).toBe(false);

            expect(globalThis.fetch).not.toHaveBeenCalled();
        });

        it('posts emotions payload with Bearer JWT and returns true on ok, false on non-ok', async () => {
            vi.mocked(globalThis.fetch).mockResolvedValueOnce({ ok: true } as Response);

            const state = createState({
                buffer: [ { emotion: 'happy' } ],
                config: { webhookProxyUrl: 'https://hooks.example.com' },
                jwt: 'jwt-123'
            });

            expect(await sendFaceExpressionsWebhook(state)).toBe(true);
            expect(globalThis.fetch).toHaveBeenCalledWith('https://hooks.example.com/emotions', expect.objectContaining({
                headers: {
                    Authorization: 'Bearer jwt-123',
                    'Content-Type': 'application/json'
                },
                method: 'POST'
            }));

            vi.mocked(globalThis.fetch).mockResolvedValueOnce({ ok: false, status: 500 } as Response);
            expect(await sendFaceExpressionsWebhook(state)).toBe(false);
        });
    });

    describe('getVideoObjectPosition', () => {
        it('computes horizontal center from faceBox and falls back to 50% 50%', () => {
            const state = createState({
                faceBoxes: {
                    p1: { right: 80, width: 20 }
                }
            });

            expect(getVideoObjectPosition(state, 'p1')).toBe('70% 50%');
            expect(getVideoObjectPosition(state, 'unknown')).toBe('50% 50%');
            expect(getVideoObjectPosition(state)).toBe('50% 50%');
        });
    });
});
