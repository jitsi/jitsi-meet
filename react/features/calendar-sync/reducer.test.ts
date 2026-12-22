// @vitest-environment happy-dom
import { jitsiLocalStorage } from '@jitsi/js-utils';
import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import PersistenceRegistry from '../base/redux/PersistenceRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CLEAR_CALENDAR_INTEGRATION,
    SET_CALENDAR_AUTHORIZATION,
    SET_CALENDAR_AUTH_STATE,
    SET_CALENDAR_ERROR,
    SET_CALENDAR_EVENTS,
    SET_CALENDAR_INTEGRATION,
    SET_CALENDAR_PROFILE_EMAIL,
    SET_LOADING_CALENDAR_EVENTS
} from './actionTypes';
import './reducer';

type ICalendarSyncState = IReduxState['features/calendar-sync'];

const DEFAULT_STATE: ICalendarSyncState = {
    authorization: undefined,
    events: [],
    integrationReady: false,
    integrationType: undefined,
    msAuthState: undefined
};

const freezeState = (state: ICalendarSyncState): ICalendarSyncState => {
    Object.freeze(state.events);
    if (state.msAuthState) {
        Object.freeze(state.msAuthState);
    }

    return Object.freeze(state);
};

describe('Calendar Sync Reducer Unit Tests', () => {
    const reducer: Reducer<ICalendarSyncState> = ReducerRegistry._elements['features/calendar-sync'];

    it('persists only integrationType and msAuthState', () => {
        const state = {
            'features/calendar-sync': {
                authorization: 'secret-auth',
                error: { error: 'err' },
                events: [],
                integrationReady: true,
                integrationType: 'google',
                isLoadingEvents: true,
                msAuthState: { token: 'abc' },
                profileEmail: 'user@example.com'
            }
        };

        expect(PersistenceRegistry._getFilteredState(state)).toStrictEqual({
            'features/calendar-sync': {
                integrationType: 'google',
                msAuthState: { token: 'abc' }
            }
        });
    });

    it('restores the non-persisted fields with their defaults on rehydration', () => {
        jitsiLocalStorage.setItem('features/calendar-sync', JSON.stringify({ integrationType: 'google' }));

        expect(PersistenceRegistry.getPersistedState()['features/calendar-sync']).toStrictEqual({
            ...DEFAULT_STATE,
            integrationType: 'google'
        });
    });

    it('returns default state', () => {
        expect(reducer(undefined, { type: 'UNKNOWN_ACTION' })).toStrictEqual(DEFAULT_STATE);
    });

    it('ignores unknown actions', () => {
        const initial = freezeState({
            ...DEFAULT_STATE,
            authorization: 'authorized',
            integrationReady: true,
            integrationType: 'google'
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('resets state to DEFAULT_STATE on CLEAR_CALENDAR_INTEGRATION', () => {
        const initial = freezeState({
            authorization: 'authorized',
            error: { error: 'err' },
            events: [ {
                calendarId: 'c1',
                endDate: '2026-01-01T11:00:00Z',
                id: 'e1',
                startDate: '2026-01-01T10:00:00Z',
                url: 'https://example.com/room'
            } ],
            integrationReady: true,
            integrationType: 'microsoft',
            isLoadingEvents: true,
            msAuthState: { token: 'abc' },
            profileEmail: 'user@example.com'
        });

        expect(reducer(initial, { type: CLEAR_CALENDAR_INTEGRATION })).toStrictEqual(DEFAULT_STATE);
    });

    it('merges msAuthState on SET_CALENDAR_AUTH_STATE and clears it when falsy', () => {
        const initial = freezeState({
            ...DEFAULT_STATE,
            integrationReady: true,
            msAuthState: { token: 'old', refresh: 'r1' }
        });

        const merged = reducer(initial, {
            type: SET_CALENDAR_AUTH_STATE,
            msAuthState: { token: 'new', expires: 12345 }
        });

        expect(merged).toStrictEqual({
            ...DEFAULT_STATE,
            integrationReady: true,
            msAuthState: { token: 'new', refresh: 'r1', expires: 12345 }
        });

        expect(reducer(freezeState(merged), {
            type: SET_CALENDAR_AUTH_STATE,
            msAuthState: undefined
        })).toStrictEqual({
            authorization: undefined,
            events: [],
            integrationReady: true,
            integrationType: undefined
        });
    });

    it('updates authorization on SET_CALENDAR_AUTHORIZATION and preserves reference when unchanged', () => {
        const initial = freezeState({
            ...DEFAULT_STATE,
            authorization: 'authorized'
        });

        expect(reducer(initial, {
            type: SET_CALENDAR_AUTHORIZATION,
            authorization: 'authorized'
        })).toBe(initial);

        expect(reducer(initial, {
            type: SET_CALENDAR_AUTHORIZATION,
            authorization: 'denied'
        })).toStrictEqual({
            ...DEFAULT_STATE,
            authorization: 'denied'
        });
    });

    it('sets error on SET_CALENDAR_ERROR while preserving other fields', () => {
        const error = { error: 'Network error' };
        const initial = freezeState({
            ...DEFAULT_STATE,
            integrationReady: true
        });

        expect(reducer(initial, {
            type: SET_CALENDAR_ERROR,
            error
        })).toStrictEqual({
            ...DEFAULT_STATE,
            error,
            integrationReady: true
        });
    });

    it('sets events on SET_CALENDAR_EVENTS while preserving other fields', () => {
        const events = [ {
            calendarId: 'c1',
            endDate: '2026-01-01T11:00:00Z',
            id: 'e1',
            startDate: '2026-01-01T10:00:00Z',
            url: 'https://example.com/room'
        } ];
        const initial = freezeState({
            ...DEFAULT_STATE,
            events: [ {
                calendarId: 'c0',
                endDate: '2026-01-01T09:00:00Z',
                id: 'e0',
                startDate: '2026-01-01T08:00:00Z',
                url: 'https://example.com/old-room'
            } ],
            integrationReady: true
        });

        expect(reducer(initial, {
            type: SET_CALENDAR_EVENTS,
            events
        })).toStrictEqual({
            ...DEFAULT_STATE,
            events,
            integrationReady: true
        });
    });

    it('updates integrationReady and integrationType on SET_CALENDAR_INTEGRATION', () => {
        const initial = freezeState({
            ...DEFAULT_STATE,
            profileEmail: 'user@example.com'
        });

        expect(reducer(initial, {
            type: SET_CALENDAR_INTEGRATION,
            integrationReady: true,
            integrationType: 'google'
        })).toStrictEqual({
            ...DEFAULT_STATE,
            integrationReady: true,
            integrationType: 'google',
            profileEmail: 'user@example.com'
        });
    });

    it('sets profileEmail on SET_CALENDAR_PROFILE_EMAIL', () => {
        const initial = freezeState({
            ...DEFAULT_STATE,
            integrationReady: true
        });

        expect(reducer(initial, {
            type: SET_CALENDAR_PROFILE_EMAIL,
            email: 'user@example.com'
        })).toStrictEqual({
            ...DEFAULT_STATE,
            integrationReady: true,
            profileEmail: 'user@example.com'
        });
    });

    it('sets isLoadingEvents on SET_LOADING_CALENDAR_EVENTS', () => {
        const initial = freezeState({
            ...DEFAULT_STATE,
            integrationReady: true
        });

        const loading = reducer(initial, {
            type: SET_LOADING_CALENDAR_EVENTS,
            isLoadingEvents: true
        });

        expect(loading).toStrictEqual({
            ...DEFAULT_STATE,
            integrationReady: true,
            isLoadingEvents: true
        });

        expect(reducer(freezeState(loading), {
            type: SET_LOADING_CALENDAR_EVENTS,
            isLoadingEvents: false
        })).toStrictEqual({
            ...DEFAULT_STATE,
            integrationReady: true,
            isLoadingEvents: false
        });
    });
});
