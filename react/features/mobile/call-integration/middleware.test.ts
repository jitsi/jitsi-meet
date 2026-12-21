import { AnyAction, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_WILL_MOUNT } from '../../base/app/actionTypes';
import MiddlewareRegistry from '../../base/redux/MiddlewareRegistry';

import './middleware';

const { appNavigate, getCurrentConference, registerSubscriptions } = vi.hoisted(() => {
    return {
        appNavigate: vi.fn((url?: string) => ({ type: 'NAVIGATE', url })),
        getCurrentConference: vi.fn(),
        registerSubscriptions: vi.fn(() => [])
    };
});

vi.mock('react-native', () => {
    return {
        Alert: {},
        NativeModules: {},
        Platform: { OS: 'ios' }
    };
});

vi.mock('uuid', () => ({ v4: () => 'uuid' }));
vi.mock('../../analytics/AnalyticsEvents', () => ({}));
vi.mock('../../analytics/functions', () => ({}));
vi.mock('../../app/actions.native', () => ({ appNavigate }));
vi.mock('../../base/conference/functions', () => ({ getCurrentConference }));
vi.mock('../../base/connection/functions', () => ({}));
vi.mock('../../base/media/actions', () => ({}));
vi.mock('../../base/media/functions', () => ({}));
vi.mock('../../base/tracks/functions.native', () => ({}));
vi.mock('./CallKit', () => ({ default: { registerSubscriptions } }));
vi.mock('./ConnectionService', () => ({ default: undefined }));
vi.mock('./functions', () => ({ isCallIntegrationEnabled: () => true }));

const setup = () => {
    const store = createStore((state: any = {
        'features/call-integration': {}
    }, action: AnyAction) => {
        return action.type === 'NAVIGATE' ? { ...state, navigated: true } : state;
    }, MiddlewareRegistry.applyMiddleware());

    store.dispatch({ type: APP_WILL_MOUNT });

    const [ , delegate ] = registerSubscriptions.mock.calls[0] as unknown as [ unknown, any ];
    const context = {
        dispatch: vi.fn(),
        getState: store.getState
    };

    return {
        context,
        delegate
    };
};

describe('call integration middleware', () => {
    beforeEach(() => {
        appNavigate.mockClear();
        getCurrentConference.mockReset();
        registerSubscriptions.mockClear();
    });

    describe('providerDidReset', () => {
        it('ends the current call although the event carries no data', () => {
            const { context, delegate } = setup();
            const conference: { callUUID?: string; } = { callUUID: 'A-B-C' };

            getCurrentConference.mockReturnValue(conference);

            expect(() => delegate._onProviderDidReset.call(context)).not.toThrow();
            expect(conference.callUUID).toBeUndefined();
            expect(appNavigate).toHaveBeenCalledWith(undefined);
            expect(context.dispatch).toHaveBeenCalledTimes(1);
        });

        it('does nothing when there is no conference', () => {
            const { context, delegate } = setup();

            getCurrentConference.mockReturnValue(undefined);

            expect(() => delegate._onProviderDidReset.call(context)).not.toThrow();
            expect(context.dispatch).not.toHaveBeenCalled();
        });

        it('does nothing when the conference has no call', () => {
            const { context, delegate } = setup();

            getCurrentConference.mockReturnValue({});

            delegate._onProviderDidReset.call(context);

            expect(context.dispatch).not.toHaveBeenCalled();
        });
    });
});
