// @vitest-environment happy-dom

import { AnyAction, Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DATA_CHANNEL_CLOSED_NOTIFICATION_ID } from '../../notifications/constants';
import { JitsiConferenceErrors } from '../lib-jitsi-meet';
import MiddlewareRegistry from '../redux/MiddlewareRegistry';
import ReducerRegistry from '../redux/ReducerRegistry';

import {
    CONFERENCE_FAILED,
    CONFERENCE_LEFT,
    CONFERENCE_WILL_LEAVE,
    DATA_CHANNEL_CLOSED,
    DATA_CHANNEL_OPENED
} from './actionTypes';
import { getCurrentConference, processDestroyConferenceEvent } from './functions';
import './reducer';
import './middleware.web';

vi.mock('../../lobby/actionTypes', () => ({ SET_KNOCKING_STATE: 'SET_KNOCKING_STATE' }));
vi.mock('../../prejoin/actions.web', () => ({
    setPrejoinPageVisibility: vi.fn(),
    setSkipPrejoinOnReload: vi.fn()
}));
vi.mock('../../prejoin/functions', () => ({ isPrejoinPageVisible: () => false }));
vi.mock('../../visitors/functions', () => ({ iAmVisitor: () => false }));
vi.mock('i18next', () => ({ default: { t: (k: string) => k } }));
vi.mock('../i18n/i18next', () => ({ default: { t: (k: string) => k } }));
vi.mock('../lib-jitsi-meet', () => ({
    JitsiConferenceErrors: { CONFERENCE_DESTROYED: 'conference.destroyed' },
    JitsiConnectionErrors: {},
    JitsiRecordingConstants: { status: {} },
    browser: {}
}));
vi.mock('../connection/actions.web', () => ({ hangup: vi.fn() }));
vi.mock('../media/actions', () => ({ gumPending: vi.fn(), setInitialGUMPromise: vi.fn() }));
vi.mock('../tracks/actions.any', () => ({ replaceLocalTrack: vi.fn() }));
vi.mock('../tracks/functions.any', () => ({ getLocalTracks: () => [] }));
vi.mock('./functions', () => ({
    getCurrentConference: vi.fn(),
    processDestroyConferenceEvent: vi.fn()
}));
vi.mock('./middleware.any', () => ({}));
vi.mock('../config/functions', () => ({
    getSsrcRewritingFeatureFlag: (state: any) => Boolean(state['features/base/config'].ssrcRewritingEnabled)
}));
vi.mock('../../notifications/actions', () => ({
    hideNotification: (uid: string) => ({ type: 'HIDE_NOTIFICATION', uid }),
    showWarningNotification: (props: object, timeout: string) => ({ props, timeout, type: 'SHOW_NOTIFICATION' })
}));

const dataChannelOpened = () => ({ type: DATA_CHANNEL_OPENED });
const dataChannelClosed = (code: number, reason: string) => ({ code,
    reason,
    type: DATA_CHANNEL_CLOSED });

describe('data channel closed notification', () => {
    let store: Store<any, AnyAction>;
    let dispatched: AnyAction[];
    const getMediaSessions = vi.fn(() => [ { isP2P: false } ]);

    const types = () => dispatched.map(a => a.type);
    const shown = () => dispatched.filter(a => a.type === 'SHOW_NOTIFICATION');

    beforeEach(() => {
        vi.useFakeTimers();
        dispatched = [];
        getMediaSessions.mockReset();
        vi.mocked(getCurrentConference, { partial: true }).mockReturnValue({ getMediaSessions });

        const recorder = () => (next: Function) => (action: AnyAction) => {
            dispatched.push(action);

            return next(action);
        };

        const rootReducer = ReducerRegistry.combineReducers({
            'features/base/config': (state = { ssrcRewritingEnabled: false }, action: AnyAction) =>
                action.type === 'SET_SSRC_REWRITING' ? { ssrcRewritingEnabled: true } : state,
            'features/base/media': (state = {}) => state
        });

        store = createStore(rootReducer, MiddlewareRegistry.applyMiddleware(recorder as any));
    });

    afterEach(() => {
        store.dispatch({ type: CONFERENCE_WILL_LEAVE });
        vi.useRealTimers();
    });

    it('notifies after 60s when a channel that was open closes, but dispatches the close at once', () => {
        store.dispatch(dataChannelOpened());
        store.dispatch(dataChannelClosed(1006, 'abnormal'));

        expect(types()).toContain('DATA_CHANNEL_CLOSED');

        vi.advanceTimersByTime(59999);
        expect(shown()).toHaveLength(0);

        vi.advanceTimersByTime(1);
        expect(shown()).toHaveLength(1);
        expect(shown()[0].props.uid).toBe(DATA_CHANNEL_CLOSED_NOTIFICATION_ID);
        expect(shown()[0].props.titleKey).toBe('notify.dataChannelClosed');
    });

    it('uses the audio wording when ssrc rewriting is enabled', () => {
        store.dispatch({ type: 'SET_SSRC_REWRITING' });
        store.dispatch(dataChannelClosed(1006, 'abnormal'));
        vi.advanceTimersByTime(15000);

        expect(shown()[0].props.titleKey).toBe('notify.dataChannelClosedWithAudio');
        expect(shown()[0].props.descriptionKey).toBe('notify.dataChannelClosedDescriptionWithAudio');
    });

    it('notifies after 15s when the channel never opened', () => {
        store.dispatch(dataChannelClosed(1006, 'abnormal'));

        vi.advanceTimersByTime(14999);
        expect(shown()).toHaveLength(0);

        vi.advanceTimersByTime(1);
        expect(shown()).toHaveLength(1);
    });

    it('does not notify when the channel reopens in time', () => {
        store.dispatch(dataChannelOpened());
        store.dispatch(dataChannelClosed(1006, 'abnormal'));
        vi.advanceTimersByTime(30000);
        store.dispatch(dataChannelOpened());

        vi.advanceTimersByTime(120000);

        expect(shown()).toHaveLength(0);
        expect(dispatched).toContainEqual({ type: 'HIDE_NOTIFICATION', uid: DATA_CHANNEL_CLOSED_NOTIFICATION_ID });
    });

    it('does not notify when the JVB session ends during the reconnect delay', () => {
        store.dispatch(dataChannelOpened());
        store.dispatch(dataChannelClosed(1006, 'abnormal'));
        vi.advanceTimersByTime(30000);
        getMediaSessions.mockReturnValue([]);
        vi.advanceTimersByTime(30000);

        expect(shown()).toHaveLength(0);
    });

    it('does not fire early for a second close after a reopen', () => {
        store.dispatch(dataChannelOpened());
        store.dispatch(dataChannelClosed(1006, 'abnormal'));
        vi.advanceTimersByTime(50000);
        store.dispatch(dataChannelOpened());
        store.dispatch(dataChannelClosed(1006, 'abnormal'));

        vi.advanceTimersByTime(59999);
        expect(shown()).toHaveLength(0);

        vi.advanceTimersByTime(1);
        expect(shown()).toHaveLength(1);
    });

    it('clears the pending notification when the conference is left or fails', () => {
        for (const type of [ CONFERENCE_WILL_LEAVE, CONFERENCE_LEFT, CONFERENCE_FAILED ]) {
            dispatched.length = 0;
            store.dispatch(dataChannelClosed(1006, 'abnormal'));
            store.dispatch({ error: { name: 'other' },
                type });

            vi.advanceTimersByTime(120000);

            expect(shown()).toHaveLength(0);
        }
    });

    it('clears the pending notification when conference destruction triggers a reconnect', () => {
        vi.mocked(processDestroyConferenceEvent).mockReturnValueOnce(true);
        store.dispatch(dataChannelClosed(1006, 'abnormal'));
        store.dispatch({
            error: { name: JitsiConferenceErrors.CONFERENCE_DESTROYED, params: [] },
            type: CONFERENCE_FAILED
        });

        expect(vi.getTimerCount()).toBe(0);
    });

    it('applies the 15s rule again after the conference was left', () => {
        store.dispatch(dataChannelOpened());
        store.dispatch({ type: CONFERENCE_LEFT });
        store.dispatch(dataChannelClosed(1006, 'abnormal'));

        vi.advanceTimersByTime(15000);

        expect(shown()).toHaveLength(1);
    });
});
