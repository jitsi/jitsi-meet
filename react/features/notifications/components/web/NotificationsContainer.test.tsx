// @vitest-environment jsdom

import React, { Profiler } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { expect, it, vi } from 'vitest';

import NotificationsContainer from './NotificationsContainer';

vi.mock('tss-react/mui', () => ({ makeStyles: () => () => () => ({ classes: {}, cx: vi.fn() }) }));
vi.mock('../../actions', () => ({ hideNotification: vi.fn() }));
vi.mock('./Notification', () => ({ default: ({ uid }: { uid: string; }) => <span>{uid}</span> }));

const initialState = {
    'features/base/config': {},
    'features/chat': { isOpen: false },
    'features/notifications': { enabled: true, notifications: [] }
};

it('skips unrelated updates with no visible notifications and shows the queue when enabled', () => {
    const store = createStore((state: typeof initialState = initialState, action: AnyAction) => ({
        ...state,
        ...action.payload
    }));
    const container = document.createElement('div');
    const root = createRoot(container);
    const onRender = vi.fn();
    const update = (payload = {}) => act(() => {
        store.dispatch({ type: 'UPDATE_STATE', payload });
    });
    const notifications = [ { props: {}, uid: 'message' } ];

    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    try {
        act(() => root.render(
            <Provider store = { store }>
                <Profiler
                    id = 'notifications'
                    onRender = { onRender }>
                    <NotificationsContainer />
                </Profiler>
            </Provider>
        ));
        onRender.mockClear();

        for (let i = 0; i < 10; i++) {
            update();
        }
        expect(onRender).not.toHaveBeenCalled();

        update({ 'features/notifications': { enabled: false, notifications } });
        expect(onRender).not.toHaveBeenCalled();
        expect(container.textContent).toBe('');

        update({ 'features/notifications': { enabled: true, notifications } });
        expect(container.textContent).toBe('message');

        onRender.mockClear();
        update({ 'features/chat': { isOpen: true } });
        expect(onRender).not.toHaveBeenCalled();
    } finally {
        act(() => root.unmount());
        vi.unstubAllGlobals();
    }
});
