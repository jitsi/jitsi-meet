import { AnyAction, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_WILL_MOUNT } from '../../base/app/actionTypes';
import MiddlewareRegistry from '../../base/redux/MiddlewareRegistry';

import './middleware';

const { appNavigate, getCurrentConference, listeners } = vi.hoisted(() => {
    return {
        appNavigate: vi.fn((url?: string) => ({ type: 'NAVIGATE', url })),
        getCurrentConference: vi.fn(),
        listeners: new Map<string, () => void>()
    };
});

vi.mock('react-native', () => {
    return {
        Alert: {},
        NativeEventEmitter: class {
            addListener(event: string, listener: () => void, context: unknown) {
                listeners.set(event, listener.bind(context));

                return { remove: () => listeners.delete(event) };
            }
        },
        NativeModules: { RNCallKit: { setProviderConfiguration: vi.fn() } },
        Platform: { OS: 'ios' }
    };
});

vi.mock('uuid', () => ({ v4: () => 'uuid' }));
vi.mock('../../analytics/AnalyticsEvents', () => ({}));
vi.mock('../../analytics/functions', () => ({}));
vi.mock('../../app/actions.native', () => ({ appNavigate }));
vi.mock('../../app/functions.native', () => ({ getName: () => 'Jitsi Meet' }));
vi.mock('../../base/conference/functions', () => ({ getCurrentConference }));
vi.mock('../../base/connection/functions', () => ({}));
vi.mock('../../base/media/actions', () => ({}));
vi.mock('../../base/media/functions', () => ({}));
vi.mock('../../base/tracks/functions.native', () => ({}));
vi.mock('./ConnectionService', () => ({ default: undefined }));
vi.mock('./functions', () => ({ isCallIntegrationEnabled: () => true }));

const setup = () => {
    const store = createStore((state: any = {
        'features/call-integration': {}
    }, action: AnyAction) => {
        return action.type === 'NAVIGATE' ? { ...state, navigated: true } : state;
    }, MiddlewareRegistry.applyMiddleware());

    store.dispatch({ type: APP_WILL_MOUNT });

    const resetProvider = listeners.get('providerDidReset');

    if (!resetProvider) {
        throw new Error('CallKit did not register a providerDidReset listener');
    }

    return {
        resetProvider,
        store
    };
};

describe('call integration middleware', () => {
    beforeEach(() => {
        appNavigate.mockClear();
        getCurrentConference.mockReset();
        listeners.clear();
    });

    describe('providerDidReset', () => {
        it('ends the current call when the registered listener receives no payload', () => {
            const { resetProvider, store } = setup();
            const conference: { callUUID?: string; } = { callUUID: 'A-B-C' };

            getCurrentConference.mockReturnValue(conference);

            expect(resetProvider).not.toThrow();
            expect(conference).not.toHaveProperty('callUUID');
            expect(appNavigate).toHaveBeenCalledWith(undefined);
            expect(appNavigate).toHaveBeenCalledTimes(1);
            expect(store.getState().navigated).toBe(true);
        });

        it('does nothing when there is no conference', () => {
            const { resetProvider } = setup();

            getCurrentConference.mockReturnValue(undefined);

            expect(resetProvider).not.toThrow();
            expect(appNavigate).not.toHaveBeenCalled();
        });

        it('does nothing when the conference has no call', () => {
            const { resetProvider } = setup();

            getCurrentConference.mockReturnValue({});

            resetProvider();

            expect(appNavigate).not.toHaveBeenCalled();
        });
    });
});
