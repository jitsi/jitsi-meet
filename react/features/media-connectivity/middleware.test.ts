// @vitest-environment happy-dom

import { AnyAction, Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import StateListenerRegistry from '../base/redux/StateListenerRegistry';

import './middleware';

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: any) => state['features/base/conference'].conference
}));
vi.mock('../base/config/functions.any', () => ({}));
vi.mock('../base/flags/functions', () => ({}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceEvents: { MEDIA_CONNECTIVITY_CHANGED: 'media-connectivity-changed' },
    JitsiMediaConnectivityStatus: {
        AT_RISK: 'at-risk',
        DEGRADED: 'degraded',
        FAILED: 'failed',
        GOOD: 'good',
        INTERRUPTED: 'interrupted'
    }
}));
vi.mock('../base/media/functions', () => ({}));
vi.mock('../lobby/functions', () => ({}));
vi.mock('../notifications/actions', () => ({
    hideNotification: (uid: string) => ({ type: 'HIDE_NOTIFICATION', uid }),
    showNotification: (props: object) => ({ props, type: 'NOTIFICATION' })
}));
vi.mock('../notifications/constants', () => ({
    MEDIA_CONNECTIVITY_NOTIFICATION_ID: 'MEDIA_CONNECTIVITY',
    NOTIFICATION_TIMEOUT_TYPE: { LONG: 'long', SHORT: 'short', STICKY: 'sticky' },
    NOTIFICATION_TYPE: { ERROR: 'error', SUCCESS: 'success', WARNING: 'warning' }
}));

let fixture: any;
let store: Store;

// Joins a conference; the prejoin state is only there on web.
const setUp = (prejoin?: object, notifications: object[] = []) => {
    const sent: AnyAction[] = [];
    const listeners: Function[] = [];

    fixture = {
        'features/base/conference': {},
        'features/base/config': {},
        'features/notifications': { notifications },
        ...prejoin && { 'features/prejoin': prejoin }
    };
    store = createStore((_: any, action: AnyAction) => {
        sent.push(action);

        return { ...fixture };
    });
    StateListenerRegistry.subscribe(store);
    fixture['features/base/conference'] = {
        conference: { on: (_: string, listener: Function) => listeners.push(listener) }
    };
    store.dispatch({ type: 'CONFERENCE_JOINED' });

    return {
        notified: () => sent.filter(a => a.type === 'NOTIFICATION').map(a => a.props.titleKey),
        status: (status: string) => listeners.forEach(listener => listener({ status }))
    };
};

describe('media connectivity notifications', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        // Leaving the conference clears the notification state the module keeps.
        fixture['features/base/conference'] = {};
        store.dispatch({ type: 'CONFERENCE_LEFT' });
        vi.useRealTimers();
    });

    it('notifies a failure on mobile, where there is no prejoin state', () => {
        const { notified, status } = setUp();

        expect(() => status('failed')).not.toThrow();
        vi.advanceTimersByTime(5000);

        expect(notified()).toEqual([ 'notify.mediaConnectivityFailed' ]);
    });

    it('doesn\'t notify while the audio is on the phone', () => {
        const { notified, status } = setUp({ phoneAudioActive: true });

        status('failed');
        vi.advanceTimersByTime(5000);

        expect(notified()).toEqual([]);
    });

    it('doesn\'t notify once the audio switched to the phone during the delay', () => {
        const { notified, status } = setUp({ phoneAudioActive: false });

        status('failed');
        fixture['features/prejoin'] = { phoneAudioActive: true };
        store.dispatch({ type: 'SET_PHONE_AUDIO_ACTIVE' });
        vi.advanceTimersByTime(5000);

        expect(notified()).toEqual([]);
    });

    it('leaves a failure to the phone audio offer while it\'s shown', () => {
        const { notified, status } = setUp({}, [ { uid: 'PHONE_AUDIO_OFFER_ID' } ]);

        status('failed');
        vi.advanceTimersByTime(5000);

        expect(notified()).toEqual([]);
    });

    it('notifies again once the phone audio offer is dismissed', () => {
        const { notified, status } = setUp({}, [ { uid: 'PHONE_AUDIO_OFFER_ID' } ]);

        status('at-risk');
        fixture['features/notifications'] = { notifications: [] };
        store.dispatch({ type: 'HIDE_NOTIFICATION' });
        status('failed');
        vi.advanceTimersByTime(5000);

        expect(notified()).toEqual([ 'notify.mediaConnectivityFailed' ]);
    });
});
