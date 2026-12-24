import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../../app/types';
import ReducerRegistry from '../redux/ReducerRegistry';

import { SET_LOGGING_CONFIG, SET_LOG_COLLECTOR } from './actionTypes';
import './reducer';

type ILoggingState = IReduxState['features/base/logging'];

describe('Logging Reducer Unit Tests', () => {
    const reducer: Reducer<ILoggingState> = ReducerRegistry._elements['features/base/logging'];

    it('returns default state', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state).toStrictEqual({
            config: {
                defaultLogLevel: 'trace',
                loggers: {
                    'rtc:TraceablePeerConnection': 'info',
                    'xmpp:strophe.util': 'log'
                }
            },
            logCollector: undefined
        });
    });

    it('ignores unknown actions', () => {
        const initial: ILoggingState = Object.freeze({
            config: Object.freeze({
                defaultLogLevel: 'info',
                loggers: Object.freeze({})
            }),
            logCollector: undefined
        });

        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    it('merges SET_LOGGING_CONFIG with defaults while preserving logCollector', () => {
        const logCollector = {
            flush: () => undefined,
            start: () => undefined,
            stop: () => undefined
        };
        const initial: ILoggingState = Object.freeze({
            config: Object.freeze({
                defaultLogLevel: 'trace',
                loggers: Object.freeze({})
            }),
            logCollector
        });

        const state = reducer(initial, {
            config: {
                defaultLogLevel: 'warn',
                loggers: {
                    'app:custom': 'error'
                }
            },
            type: SET_LOGGING_CONFIG
        });

        expect(state).toStrictEqual({
            config: {
                defaultLogLevel: 'warn',
                loggers: {
                    'app:custom': 'error',
                    'rtc:TraceablePeerConnection': 'info',
                    'xmpp:strophe.util': 'log'
                }
            },
            logCollector
        });
        expect(state.logCollector).toBe(logCollector);
    });

    it('resets the config to the defaults when SET_LOGGING_CONFIG receives no config', () => {
        const initial: ILoggingState = Object.freeze({
            config: Object.freeze({
                defaultLogLevel: 'warn',
                disableLogCollector: true,
                loggers: Object.freeze({
                    'app:custom': 'error'
                })
            }),
            logCollector: undefined
        });

        expect(reducer(initial, {
            config: undefined,
            type: SET_LOGGING_CONFIG
        })).toStrictEqual({
            config: {
                defaultLogLevel: 'trace',
                loggers: {
                    'rtc:TraceablePeerConnection': 'info',
                    'xmpp:strophe.util': 'log'
                }
            },
            logCollector: undefined
        });
    });

    it('returns the same state when SET_LOGGING_CONFIG produces an equal config', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(reducer(initial, {
            config: {
                defaultLogLevel: 'trace'
            },
            type: SET_LOGGING_CONFIG
        })).toBe(initial);
    });

    it('sets and clears logCollector on SET_LOG_COLLECTOR while preserving config', () => {
        const config = Object.freeze({
            defaultLogLevel: 'warn' as const,
            loggers: Object.freeze({})
        });
        const logCollector = {
            flush: () => undefined,
            start: () => undefined,
            stop: () => undefined
        };
        const initial: ILoggingState = Object.freeze({
            config,
            logCollector: undefined
        });

        const withCollector = reducer(initial, {
            logCollector,
            type: SET_LOG_COLLECTOR
        });

        expect(withCollector).toStrictEqual({
            config,
            logCollector
        });
        expect(withCollector.logCollector).toBe(logCollector);
        expect(withCollector.config).toBe(config);

        expect(reducer(withCollector, {
            logCollector: undefined,
            type: SET_LOG_COLLECTOR
        })).toStrictEqual({
            config
        });
    });
});
