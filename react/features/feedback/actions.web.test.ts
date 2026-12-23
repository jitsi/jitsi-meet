// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
    (globalThis as any).interfaceConfig = {};
});

vi.mock('./components/FeedbackDialog.web', () => ({
    default: () => null
}));

vi.mock('../jaas/functions', () => ({
    isVpaasMeeting: () => true
}));

import { SUBMIT_FEEDBACK_ERROR, SUBMIT_FEEDBACK_SUCCESS } from './actionTypes';
import { submitFeedback } from './actions.web';

function createMockStore() {
    const getState = () => ({
        'features/base/config': {
            jaasFeedbackMetadataURL: 'https://example.com/feedback'
        },
        'features/base/conference': {
            room: 'test-room'
        },
        'features/base/jwt': {
            jwt: 'mock-jwt',
            tenant: 'vpaas-magic-cookie-1234',
            user: { id: 'user-1' }
        }
    });

    const dispatch = vi.fn((action: any) => {
        if (typeof action === 'function') {
            return action(dispatch, getState);
        }

        return action;
    });

    return { dispatch, getState };
}

describe('submitFeedback', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('dispatches SUBMIT_FEEDBACK_ERROR with string error on HTTP failure and resolves', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: false,
            status: 500
        } as Response);

        const { dispatch, getState } = createMockStore();
        const conference = { sessionId: 'session-1' } as any;

        await expect(submitFeedback(4, 'ok', conference)(dispatch, getState as any)).resolves.toBeUndefined();

        expect(dispatch).toHaveBeenCalledWith({
            type: SUBMIT_FEEDBACK_ERROR,
            error: 'Status error: 500'
        });
    });

    it('dispatches SUBMIT_FEEDBACK_ERROR with string error on network failure and resolves', async () => {
        vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network down'));

        const { dispatch, getState } = createMockStore();
        const conference = { sessionId: 'session-1' } as any;

        await expect(submitFeedback(4, 'ok', conference)(dispatch, getState as any)).resolves.toBeUndefined();

        expect(dispatch).toHaveBeenCalledWith({
            type: SUBMIT_FEEDBACK_ERROR,
            error: 'Network down'
        });
    });

    it('dispatches SUBMIT_FEEDBACK_SUCCESS when request succeeds', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            status: 200
        } as Response);

        const { dispatch, getState } = createMockStore();
        const conference = { sessionId: 'session-1' } as any;

        await expect(submitFeedback(5, 'great', conference)(dispatch, getState as any)).resolves.toBeUndefined();

        expect(dispatch).toHaveBeenCalledWith({
            type: SUBMIT_FEEDBACK_SUCCESS
        });
    });
});
