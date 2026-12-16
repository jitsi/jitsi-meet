// @vitest-environment happy-dom

import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    SET_TIME_TIMER_ACKNOWLEDGED,
    SET_TIME_TIMER_CALENDAR_DURATION,
    SET_TIME_TIMER_EXPIRED,
    SET_TIME_TIMER_WARNING_TRIGGERED,
    START_TIME_TIMER,
    STOP_TIME_TIMER,
    TICK_TIME_TIMER
} from './actionTypes';
import { WARNING_THRESHOLD_SECONDS } from './constants';
import './reducer';

type ITimeTimerState = IReduxState['features/time-timer'];

describe('Time Timer Reducer Unit Tests', () => {
    const reducer: Reducer<ITimeTimerState> = ReducerRegistry._elements['features/time-timer'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            acknowledged: false,
            durationSeconds: 0,
            expired: false,
            overSeconds: 0,
            remainingSeconds: 0,
            running: false,
            warningTriggered: false
        });
        expect(reducer(Object.freeze(initial), { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    describe('SET_TIME_TIMER_CALENDAR_DURATION', () => {
        it('sets calendar duration, start time, and url', () => {
            const state = reducer(undefined, {
                type: SET_TIME_TIMER_CALENDAR_DURATION,
                durationSeconds: 3600,
                startTimeUnix: 1700000000000,
                url: 'https://example.com/meeting'
            });

            expect(state.calendarDurationSeconds).toBe(3600);
            expect(state.calendarStartTimeUnix).toBe(1700000000000);
            expect(state.calendarUrl).toBe('https://example.com/meeting');
        });

        it('preserves other state fields', () => {
            const initial: ITimeTimerState = Object.freeze({
                acknowledged: true,
                calendarDurationSeconds: 1800,
                calendarStartTimeUnix: 1000,
                calendarUrl: 'old-url',
                durationSeconds: 0,
                expired: false,
                overSeconds: 0,
                remainingSeconds: 0,
                running: false,
                scheduledEndUnix: undefined,
                warningTriggered: false
            });

            const state = reducer(initial, {
                type: SET_TIME_TIMER_CALENDAR_DURATION,
                durationSeconds: 3600,
                startTimeUnix: 2000,
                url: 'new-url'
            });

            expect(state.acknowledged).toBe(true);
            expect(state.durationSeconds).toBe(0);
            expect(state.running).toBe(false);
        });
    });

    describe('START_TIME_TIMER', () => {
        it('starts timer with zero elapsed (on-time join)', () => {
            const nowUnix = 1700000000000;
            const durationSeconds = 3600;
            const state = reducer(undefined, {
                type: START_TIME_TIMER,
                durationSeconds,
                nowUnix,
                elapsedSeconds: 0
            });

            expect(state.running).toBe(true);
            expect(state.durationSeconds).toBe(durationSeconds);
            expect(state.scheduledEndUnix).toBe(nowUnix + durationSeconds * 1000);
            expect(state.remainingSeconds).toBe(durationSeconds);
            expect(state.overSeconds).toBe(0);
            expect(state.expired).toBe(false);
            expect(state.acknowledged).toBe(false);
            expect(state.warningTriggered).toBe(false);
        });

        it('starts timer with negative elapsed (early join)', () => {
            const nowUnix = 1700000000000;
            const durationSeconds = 3600;
            const state = reducer(undefined, {
                type: START_TIME_TIMER,
                durationSeconds,
                nowUnix,
                elapsedSeconds: -600 // joined 10 min early
            });

            expect(state.running).toBe(true);
            expect(state.scheduledEndUnix).toBe(nowUnix + (durationSeconds + 600) * 1000);
            expect(state.remainingSeconds).toBe(durationSeconds);
        });

        it('starts timer with positive elapsed (late join)', () => {
            const nowUnix = 1700000000000;
            const durationSeconds = 3600;
            const state = reducer(undefined, {
                type: START_TIME_TIMER,
                durationSeconds,
                nowUnix,
                elapsedSeconds: 7200 // joined 2 hours late
            });

            expect(state.running).toBe(true);
            expect(state.scheduledEndUnix).toBe(nowUnix - 3600 * 1000);
            expect(state.remainingSeconds).toBe(0);
            expect(state.overSeconds).toBe(3600);
            expect(state.expired).toBe(true);
        });

        it('sets warningTriggered true when joining inside warning window', () => {
            const nowUnix = 1700000000000;
            const durationSeconds = 3600;
            const state = reducer(undefined, {
                type: START_TIME_TIMER,
                durationSeconds,
                nowUnix,
                elapsedSeconds: 3600 - WARNING_THRESHOLD_SECONDS + 10 // inside warning window
            });

            expect(state.warningTriggered).toBe(true);
        });

        it('sets warningTriggered true when joining after scheduled end', () => {
            const nowUnix = 1700000000000;
            const durationSeconds = 3600;
            const state = reducer(undefined, {
                type: START_TIME_TIMER,
                durationSeconds,
                nowUnix,
                elapsedSeconds: 3600 + 10 // past scheduled end
            });

            expect(state.warningTriggered).toBe(true);
        });
    });

    describe('STOP_TIME_TIMER', () => {
        it('resets running state but preserves calendar fields', () => {
            const initial: ITimeTimerState = Object.freeze({
                acknowledged: true,
                calendarDurationSeconds: 3600,
                calendarStartTimeUnix: 1700000000000,
                calendarUrl: 'https://example.com',
                durationSeconds: 3600,
                expired: false,
                overSeconds: 0,
                remainingSeconds: 1800,
                running: true,
                scheduledEndUnix: 1700000000000 + 3600000,
                warningTriggered: false
            });

            const state = reducer(initial, { type: STOP_TIME_TIMER });

            expect(state.running).toBe(false);
            expect(state.durationSeconds).toBe(0);
            expect(state.expired).toBe(false);
            expect(state.overSeconds).toBe(0);
            expect(state.remainingSeconds).toBe(0);
            expect(state.scheduledEndUnix).toBeUndefined();
            expect(state.warningTriggered).toBe(false);
            expect(state.acknowledged).toBe(false);

            // Calendar fields preserved
            expect(state.calendarDurationSeconds).toBe(3600);
            expect(state.calendarStartTimeUnix).toBe(1700000000000);
            expect(state.calendarUrl).toBe('https://example.com');
        });
    });

    describe('SET_TIME_TIMER_EXPIRED', () => {
        it('sets expired true, preserves other fields', () => {
            const initial: ITimeTimerState = Object.freeze({
                acknowledged: false,
                calendarDurationSeconds: undefined,
                calendarStartTimeUnix: undefined,
                calendarUrl: undefined,
                durationSeconds: 3600,
                expired: false,
                overSeconds: 0,
                remainingSeconds: 10,
                running: true,
                scheduledEndUnix: 1700000000000,
                warningTriggered: false
            });

            const state = reducer(initial, { type: SET_TIME_TIMER_EXPIRED });

            expect(state.expired).toBe(true);
            expect(state.running).toBe(true);
            expect(state.remainingSeconds).toBe(10);
        });
    });

    describe('SET_TIME_TIMER_ACKNOWLEDGED', () => {
        it('sets acknowledged true', () => {
            const state = reducer(undefined, { type: SET_TIME_TIMER_ACKNOWLEDGED });

            expect(state.acknowledged).toBe(true);
        });

        it('preserves other fields', () => {
            const initial: ITimeTimerState = Object.freeze({
                acknowledged: false,
                calendarDurationSeconds: 3600,
                calendarStartTimeUnix: 1700000000000,
                calendarUrl: 'https://example.com',
                durationSeconds: 3600,
                expired: true,
                overSeconds: 60,
                remainingSeconds: 0,
                running: true,
                scheduledEndUnix: 1700000000000,
                warningTriggered: true
            });

            const state = reducer(initial, { type: SET_TIME_TIMER_ACKNOWLEDGED });

            expect(state.acknowledged).toBe(true);
            expect(state.expired).toBe(true);
            expect(state.calendarDurationSeconds).toBe(3600);
        });
    });

    describe('SET_TIME_TIMER_WARNING_TRIGGERED', () => {
        it('sets warningTriggered true', () => {
            const state = reducer(undefined, { type: SET_TIME_TIMER_WARNING_TRIGGERED });

            expect(state.warningTriggered).toBe(true);
        });
    });

    describe('TICK_TIME_TIMER', () => {
        it('returns same state when not running', () => {
            const initial: ITimeTimerState = Object.freeze({
                acknowledged: false,
                calendarDurationSeconds: undefined,
                calendarStartTimeUnix: undefined,
                calendarUrl: undefined,
                durationSeconds: 3600,
                expired: false,
                overSeconds: 0,
                remainingSeconds: 1800,
                running: false,
                scheduledEndUnix: undefined,
                warningTriggered: false
            });

            const state = reducer(initial, { type: TICK_TIME_TIMER, nowUnix: 1700000000000 });

            expect(state).toBe(initial);
        });

        it('returns same state when scheduledEndUnix undefined', () => {
            const initial: ITimeTimerState = Object.freeze({
                acknowledged: false,
                calendarDurationSeconds: undefined,
                calendarStartTimeUnix: undefined,
                calendarUrl: undefined,
                durationSeconds: 3600,
                expired: false,
                overSeconds: 0,
                remainingSeconds: 1800,
                running: true,
                scheduledEndUnix: undefined,
                warningTriggered: false
            });

            const state = reducer(initial, { type: TICK_TIME_TIMER, nowUnix: 1700000000000 });

            expect(state).toBe(initial);
        });

        it('updates remaining and expired when time passes', () => {
            const nowUnix = 1700000000000;
            const durationSeconds = 3600;
            const scheduledEndUnix = nowUnix + 1800000; // 30 min remaining

            const initial: ITimeTimerState = Object.freeze({
                acknowledged: false,
                calendarDurationSeconds: undefined,
                calendarStartTimeUnix: undefined,
                calendarUrl: undefined,
                durationSeconds,
                expired: false,
                overSeconds: 0,
                remainingSeconds: 1800,
                running: true,
                scheduledEndUnix,
                warningTriggered: false
            });

            const state = reducer(initial, { type: TICK_TIME_TIMER, nowUnix: nowUnix + 600000 }); // 10 min later

            expect(state.remainingSeconds).toBe(1200); // 20 min
            expect(state.overSeconds).toBe(0);
            expect(state.expired).toBe(false);
            expect(state.scheduledEndUnix).toBe(scheduledEndUnix);
        });

        it('transitions to expired and sets overSeconds when time passes end', () => {
            const nowUnix = 1700000000000;
            const durationSeconds = 3600;
            const scheduledEndUnix = nowUnix - 1000; // just passed end

            const initial: ITimeTimerState = Object.freeze({
                acknowledged: false,
                calendarDurationSeconds: undefined,
                calendarStartTimeUnix: undefined,
                calendarUrl: undefined,
                durationSeconds,
                expired: false,
                overSeconds: 0,
                remainingSeconds: 10,
                running: true,
                scheduledEndUnix,
                warningTriggered: false
            });

            const state = reducer(initial, { type: TICK_TIME_TIMER, nowUnix: nowUnix + 5000 });

            expect(state.expired).toBe(true);
            expect(state.remainingSeconds).toBe(0);
            expect(state.overSeconds).toBe(6); // 5 sec + 1 sec original
        });

        it('does not modify warningTriggered on tick (only START sets it)', () => {
            const nowUnix = 1700000000000;
            const durationSeconds = 3600;
            const scheduledEndUnix = nowUnix + WARNING_THRESHOLD_SECONDS * 1000 + 1000; // just outside warning

            const initial: ITimeTimerState = Object.freeze({
                acknowledged: false,
                calendarDurationSeconds: undefined,
                calendarStartTimeUnix: undefined,
                calendarUrl: undefined,
                durationSeconds,
                expired: false,
                overSeconds: 0,
                remainingSeconds: WARNING_THRESHOLD_SECONDS + 1,
                running: true,
                scheduledEndUnix,
                warningTriggered: false
            });

            const state = reducer(initial, { type: TICK_TIME_TIMER, nowUnix: nowUnix + 2000 }); // crosses into warning

            // TICK does not modify warningTriggered; only START sets it
            expect(state.warningTriggered).toBe(false);
            expect(state.remainingSeconds).toBe(WARNING_THRESHOLD_SECONDS - 1);
        });
    });
});
