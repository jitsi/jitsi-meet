import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_INITIALIZED,
    SET_INITIAL_PERMANENT_PROPERTIES,
    UPDATE_LOCAL_TRACKS_DURATION
} from './actionTypes';
import './reducer';

type IAnalyticsState = IReduxState['features/analytics'];

describe('analytics reducer', () => {
    const reducer: Reducer<IAnalyticsState> = ReducerRegistry._elements['features/analytics'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            isInitialized: false,
            initialPermanentProperties: {},
            localTracksDuration: {
                audio: {
                    startedTime: -1,
                    value: 0
                },
                video: {
                    camera: {
                        startedTime: -1,
                        value: 0
                    },
                    desktop: {
                        startedTime: -1,
                        value: 0
                    }
                },
                conference: {
                    startedTime: -1,
                    value: 0
                }
            }
        });

        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    describe('SET_INITIALIZED', () => {
        it('sets isInitialized to true and preserves initialPermanentProperties', () => {
            const state: IAnalyticsState = Object.freeze({
                isInitialized: false,
                initialPermanentProperties: {
                    tenant: 'acme'
                },
                localTracksDuration: reducer(undefined, { type: 'INIT' }).localTracksDuration
            });

            const next = reducer(state, {
                type: SET_INITIALIZED,
                value: true
            });

            expect(next.isInitialized).toBe(true);
            expect(next.initialPermanentProperties).toEqual({ tenant: 'acme' });
        });

        it('sets isInitialized to false and resets initialPermanentProperties', () => {
            const state: IAnalyticsState = Object.freeze({
                isInitialized: true,
                initialPermanentProperties: {
                    tenant: 'acme',
                    isVisitor: true
                },
                localTracksDuration: reducer(undefined, { type: 'INIT' }).localTracksDuration
            });

            const next = reducer(state, {
                type: SET_INITIALIZED,
                value: false
            });

            expect(next.isInitialized).toBe(false);
            expect(next.initialPermanentProperties).toEqual({});
        });
    });

    describe('SET_INITIAL_PERMANENT_PROPERTIES', () => {
        it('merges new properties with existing initialPermanentProperties', () => {
            const state: IAnalyticsState = Object.freeze({
                isInitialized: false,
                initialPermanentProperties: {
                    tenant: 'acme',
                    wasLobbyVisible: false
                },
                localTracksDuration: reducer(undefined, { type: 'INIT' }).localTracksDuration
            });

            const next = reducer(state, {
                type: SET_INITIAL_PERMANENT_PROPERTIES,
                properties: {
                    wasLobbyVisible: true,
                    customProp: 'value'
                }
            });

            expect(next.initialPermanentProperties).toEqual({
                tenant: 'acme',
                wasLobbyVisible: true,
                customProp: 'value'
            });
            expect(state.initialPermanentProperties).toEqual({
                tenant: 'acme',
                wasLobbyVisible: false
            });
        });
    });

    describe('UPDATE_LOCAL_TRACKS_DURATION', () => {
        it('updates localTracksDuration while preserving other state fields', () => {
            const state: IAnalyticsState = Object.freeze({
                isInitialized: true,
                initialPermanentProperties: { tenant: 'acme' },
                localTracksDuration: reducer(undefined, { type: 'INIT' }).localTracksDuration
            });
            const updatedDuration = {
                audio: {
                    startedTime: 1000,
                    value: 5000
                },
                video: {
                    camera: {
                        startedTime: 2000,
                        value: 3000
                    },
                    desktop: {
                        startedTime: -1,
                        value: 0
                    }
                },
                conference: {
                    startedTime: 500,
                    value: 5500
                }
            };

            const next = reducer(state, {
                type: UPDATE_LOCAL_TRACKS_DURATION,
                localTracksDuration: updatedDuration
            });

            expect(next.localTracksDuration).toEqual(updatedDuration);
            expect(next.isInitialized).toBe(true);
            expect(next.initialPermanentProperties).toEqual({ tenant: 'acme' });
        });
    });
});

