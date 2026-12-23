import { AnyAction, StoreEnhancer, compose, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import { SET_CONFIG } from '../base/config/actionTypes';
import { I18NEXT_INITIALIZED, LANGUAGE_CHANGED } from '../base/i18n/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { BUTTON_TYPES } from '../base/ui/constants.any';
import { openURLInBrowser } from '../base/util/openURLInBrowser';
import { showNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';

import { SYSTEM_WIDE_USER_NOTIFICATION_ID } from './constants';
import {
    addLabelsToLanguageBundles,
    getSystemWideUserNotification,
    getTextKeys,
    hide,
    isHidden
} from './functions';
import './middleware';

vi.mock('../base/util/openURLInBrowser', () => ({
    openURLInBrowser: vi.fn()
}));

vi.mock('../notifications/actions', () => ({
    showNotification: vi.fn((props: unknown, timeout: unknown) => ({
        type: 'SHOW_NOTIFICATION',
        props,
        timeout
    }))
}));

vi.mock('./functions', () => ({
    addLabelsToLanguageBundles: vi.fn(),
    getSystemWideUserNotification: vi.fn(),
    getTextKeys: vi.fn(() => ({
        buttonKey: 'button-key',
        descriptionKey: 'desc-key',
        dontShowAgainKey: 'dont-show-key',
        titleKey: 'title-key'
    })),
    hide: vi.fn(),
    isHidden: vi.fn(() => false)
}));

describe('System Wide User Notification Middleware Unit Tests', () => {
    function createTestStore() {
        const dispatchedActions: AnyAction[] = [];
        const rootReducer = (state: Partial<IReduxState> = {}): Partial<IReduxState> => state;
        const spyEnhancer: StoreEnhancer = nextCreateStore => (reducer, preloadedState) => {
            const store = nextCreateStore(reducer, preloadedState);
            const originalDispatch = store.dispatch;

            store.dispatch = (<T extends AnyAction>(action: T) => {
                dispatchedActions.push(action);

                return originalDispatch(action as unknown as Parameters<typeof originalDispatch>[0]);
            }) as typeof store.dispatch;

            return store;
        };

        const store = createStore(rootReducer, compose(MiddlewareRegistry.applyMiddleware(), spyEnhancer));

        return {
            dispatchedActions,
            store
        };
    }

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getSystemWideUserNotification).mockReset();
        vi.mocked(isHidden).mockReturnValue(false);
    });

    it.each([
        I18NEXT_INITIALIZED,
        LANGUAGE_CHANGED,
        SET_CONFIG
    ])('adds labels to language bundles on %s when config is present', actionType => {
        const config = { url: 'https://example.com', labels: {} };
        const { store } = createTestStore();

        vi.mocked(getSystemWideUserNotification).mockReturnValue(config as ReturnType<typeof getSystemWideUserNotification>);

        store.dispatch({ type: actionType });

        expect(addLabelsToLanguageBundles).toHaveBeenCalledWith(config);
    });

    it.each([
        I18NEXT_INITIALIZED,
        LANGUAGE_CHANGED,
        SET_CONFIG
    ])('does not add labels on %s when config is undefined', actionType => {
        const { store } = createTestStore();

        vi.mocked(getSystemWideUserNotification).mockReturnValue(undefined);

        store.dispatch({ type: actionType });

        expect(addLabelsToLanguageBundles).not.toHaveBeenCalled();
    });

    it('does not show notification on CONFERENCE_JOINED when config or url is missing', () => {
        const { dispatchedActions, store } = createTestStore();

        vi.mocked(getSystemWideUserNotification).mockReturnValue(undefined);
        store.dispatch({ type: CONFERENCE_JOINED });

        vi.mocked(getSystemWideUserNotification).mockReturnValue({ labels: {} } as ReturnType<typeof getSystemWideUserNotification>);
        store.dispatch({ type: CONFERENCE_JOINED });

        expect(showNotification).not.toHaveBeenCalled();
        expect(dispatchedActions).not.toContainEqual(expect.objectContaining({ type: 'SHOW_NOTIFICATION' }));
    });

    it('does not show notification on CONFERENCE_JOINED when notification is hidden', () => {
        const { dispatchedActions, store } = createTestStore();

        vi.mocked(getSystemWideUserNotification).mockReturnValue({
            url: 'https://example.com',
            labels: {}
        } as ReturnType<typeof getSystemWideUserNotification>);
        vi.mocked(isHidden).mockReturnValue(true);

        store.dispatch({ type: CONFERENCE_JOINED });

        expect(showNotification).not.toHaveBeenCalled();
        expect(dispatchedActions).not.toContainEqual(expect.objectContaining({ type: 'SHOW_NOTIFICATION' }));
    });

    it('dispatches showNotification on CONFERENCE_JOINED and wires customActionHandler callbacks', () => {
        const config = {
            url: 'https://example.com',
            labels: {}
        } as ReturnType<typeof getSystemWideUserNotification>;
        const { dispatchedActions, store } = createTestStore();

        vi.mocked(getSystemWideUserNotification).mockReturnValue(config);

        store.dispatch({ type: CONFERENCE_JOINED });

        expect(getTextKeys).toHaveBeenCalledWith(config);
        expect(showNotification).toHaveBeenCalledWith(expect.objectContaining({
            customActionNameKey: [ 'button-key', 'dont-show-key' ],
            customActionType: [ BUTTON_TYPES.PRIMARY, BUTTON_TYPES.TERTIARY ],
            descriptionKey: 'desc-key',
            titleKey: 'title-key',
            uid: SYSTEM_WIDE_USER_NOTIFICATION_ID
        }), NOTIFICATION_TIMEOUT_TYPE.STICKY);
        expect(dispatchedActions).toContainEqual(expect.objectContaining({
            type: 'SHOW_NOTIFICATION',
            timeout: NOTIFICATION_TIMEOUT_TYPE.STICKY
        }));

        const notificationProps = vi.mocked(showNotification).mock.calls[0][0] as {
            customActionHandler: Array<() => boolean>;
        };

        expect(notificationProps.customActionHandler[0]()).toBe(true);
        expect(openURLInBrowser).toHaveBeenCalledWith('https://example.com', true);

        expect(notificationProps.customActionHandler[1]()).toBe(true);
        expect(hide).toHaveBeenCalledWith(config);
    });

    it('reads the config after the reducer has stored it', () => {
        const config = { labels: {}, url: 'https://example.com' };
        const store = createStore(
            (state: { config?: typeof config; } = {}, action: AnyAction) =>
                (action.type === SET_CONFIG ? { config: action.config } : state),
            MiddlewareRegistry.applyMiddleware()
        );
        const action = { config, type: SET_CONFIG };

        vi.mocked(getSystemWideUserNotification).mockImplementation(
            (state => (state as unknown as { config?: typeof config; }).config) as typeof getSystemWideUserNotification
        );

        expect(store.dispatch(action)).toBe(action);
        expect(addLabelsToLanguageBundles).toHaveBeenCalledWith(config);
    });
});
