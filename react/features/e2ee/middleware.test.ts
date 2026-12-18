import { AnyAction, createStore } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import { PARTICIPANT_JOINED, PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { MAX_MODE, MAX_MODE_LIMIT, MAX_MODE_THRESHOLD } from './constants';

import './middleware';
import './reducer';

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (getState: () => { 'features/base/conference': { conference: unknown; }; }) =>
        getState()['features/base/conference'].conference
}));
vi.mock('../base/dialog/actions', () => ({ openDialog: vi.fn() }));
vi.mock('../base/lib-jitsi-meet', () => ({ JitsiConferenceEvents: {} }));
vi.mock('../base/participants/actions', () => ({
    participantUpdated: (participant: object) => ({ type: PARTICIPANT_UPDATED, participant })
}));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: () => ({ id: 'local' }),
    getParticipantCount: (state: { 'features/base/participants': number; }) => state['features/base/participants'],
    isScreenShareParticipant: () => false
}));
vi.mock('../base/media/functions', () => ({}));
vi.mock('../base/sounds/actions', () => ({ playSound: (id: string) => ({ type: 'PLAY_SOUND', id }) }));
vi.mock('../audio-translation/functions', () => ({}));
vi.mock('../transcribing/functions', () => ({}));
vi.mock('./components/ParticipantVerificationDialog', () => ({ default: {} }));
vi.mock('./logger', () => ({ default: { debug: vi.fn() } }));

const threshold = MAX_MODE_LIMIT + MAX_MODE_THRESHOLD;

/**
 * Creates a store with the real E2EE middleware and reducer.
 *
 * @param {number} count - The initial participant count.
 * @param {boolean} enabled - Whether E2EE is enabled.
 * @param {boolean} externallyManagedKey - Whether the key is externally managed.
 * @returns {Object}
 */
function makeStore(count: number, enabled: boolean, externallyManagedKey = false) {
    let conferenceEnabled = enabled;
    const toggleE2EE = vi.fn((value: boolean) => {
        conferenceEnabled = value;
    });
    const conference = {
        isE2EEEnabled: () => conferenceEnabled,
        isE2EESupported: () => true,
        toggleE2EE
    };
    const reducer = ReducerRegistry.combineReducers({
        'features/base/conference': (state = { conference }) => state,
        'features/base/config': (state = { e2ee: { externallyManagedKey } }) => state,
        'features/base/participants': (state = count, action: AnyAction) =>
            action.type === PARTICIPANT_JOINED ? state + 1 : state
    });
    const store = createStore(reducer, {
        ...reducer(undefined, { type: 'INIT' }),
        'features/e2ee': { enabled, maxMode: MAX_MODE.ENABLED }
    }, MiddlewareRegistry.applyMiddleware());

    return { store, toggleE2EE };
}

describe('E2EE max mode middleware', () => {
    it('disables E2EE when the participant count reaches the threshold', () => {
        const { store, toggleE2EE } = makeStore(threshold - 2, true);

        store.dispatch({ type: PARTICIPANT_JOINED, participant: { id: 'first' } });
        expect(store.getState()['features/e2ee'].enabled).toBe(true);
        expect(toggleE2EE).not.toHaveBeenCalled();

        store.dispatch({ type: PARTICIPANT_JOINED, participant: { id: 'second' } });
        expect(store.getState()['features/e2ee']).toEqual({ enabled: false, maxMode: MAX_MODE.THRESHOLD_EXCEEDED });
        expect(toggleE2EE).toHaveBeenCalledExactlyOnceWith(false);

        store.dispatch({ type: PARTICIPANT_JOINED, participant: { id: 'third' } });
        expect(toggleE2EE).toHaveBeenCalledTimes(1);
    });

    it('disables E2EE when joining a conference already at the threshold', () => {
        const { store, toggleE2EE } = makeStore(threshold, true);

        store.dispatch({ type: CONFERENCE_JOINED });
        expect(store.getState()['features/e2ee'].enabled).toBe(false);
        expect(toggleE2EE).toHaveBeenCalledExactlyOnceWith(false);
    });

    it('does not toggle E2EE when it is already disabled', () => {
        const { store, toggleE2EE } = makeStore(threshold - 1, false);

        store.dispatch({ type: PARTICIPANT_JOINED, participant: { id: 'remote' } });
        expect(store.getState()['features/e2ee']).toEqual({ enabled: false, maxMode: MAX_MODE.THRESHOLD_EXCEEDED });
        expect(toggleE2EE).not.toHaveBeenCalled();
    });

    it('preserves externally managed keys above the threshold', () => {
        const { store, toggleE2EE } = makeStore(threshold - 1, true, true);

        store.dispatch({ type: PARTICIPANT_JOINED, participant: { id: 'remote' } });
        expect(store.getState()['features/e2ee'].enabled).toBe(true);
        expect(toggleE2EE).not.toHaveBeenCalled();
    });
});
