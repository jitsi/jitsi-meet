// @vitest-environment happy-dom

import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./functions', () => ({
    isRoomValid: (room?: string) => typeof room === 'string' && room !== ''
}));

vi.mock('../lib-jitsi-meet', () => ({
    JitsiConferenceErrors: {
        AUTHENTICATION_REQUIRED: 'conference.authenticationRequired',
        CONFERENCE_ACCESS_DENIED: 'conference.accessDenied',
        DISPLAY_NAME_REQUIRED: 'conference.displayNameRequired',
        MEMBERS_ONLY_ERROR: 'conference.membersOnlyError',
        PASSWORD_REQUIRED: 'conference.passwordRequired'
    }
}));

import { IReduxState } from '../../app/types';
import { LOCKED_LOCALLY, LOCKED_REMOTELY } from '../../room-lock/constants';
import { JitsiConferenceErrors } from '../lib-jitsi-meet';
import ReducerRegistry from '../redux/ReducerRegistry';

import {
    CONFERENCE_CONNECTION_ESTABLISHED,
    CONFERENCE_FAILED,
    CONFERENCE_JOINED,
    CONFERENCE_LEFT,
    CONFERENCE_LOCAL_SUBJECT_CHANGED,
    CONFERENCE_SUBJECT_CHANGED,
    CONFERENCE_TIMESTAMP_CHANGED,
    CONFERENCE_WILL_JOIN,
    CONFERENCE_WILL_LEAVE,
    DATA_CHANNEL_CLOSED,
    DATA_CHANNEL_OPENED,
    SET_ASSUMED_BANDWIDTH_BPS,
    SET_PASSWORD,
    SET_ROOM
} from './actionTypes';
import './reducer';

type IConferenceState = IReduxState['features/base/conference'];
type IJitsiConference = NonNullable<IConferenceState['conference']>;

describe('Conference Reducer Unit Tests', () => {
    const reducer: Reducer<IConferenceState> = ReducerRegistry._elements['features/base/conference'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state for unknown action', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(typeof state).toBe('object');
        expect(state.conference).toBeUndefined();
        expect(state.room).toBeUndefined();
    });

    it('sets room name on SET_ROOM', () => {
        const state = reducer(undefined, {
            room: 'my-awesome-test-room',
            type: SET_ROOM
        });

        expect(state.room).toBe('my-awesome-test-room');
    });

    it('normalizes invalid room name to undefined and clears error on SET_ROOM', () => {
        const initialState = {
            error: new Error('Previous error'),
            room: 'old-room'
        } as Partial<IConferenceState> as IConferenceState;

        const state = reducer(initialState, {
            room: '',
            type: SET_ROOM
        });

        expect(state.room).toBeUndefined();
        expect(state.error).toBeUndefined();
    });

    it('marks ICE connection established on CONFERENCE_CONNECTION_ESTABLISHED', () => {
        const initialState = { iceConnected: false } as Partial<IConferenceState> as IConferenceState;
        const state = reducer(initialState, {
            type: CONFERENCE_CONNECTION_ESTABLISHED
        });

        expect(state.iceConnected).toBe(true);
    });

    it('updates subject and localSubject on respective actions', () => {
        const stateWithSubject = reducer(undefined, {
            subject: 'Sprint Planning Meeting',
            type: CONFERENCE_SUBJECT_CHANGED
        });

        expect(stateWithSubject.subject).toBe('Sprint Planning Meeting');

        const stateWithLocalSubject = reducer(stateWithSubject, {
            localSubject: 'Custom Local Topic',
            type: CONFERENCE_LOCAL_SUBJECT_CHANGED
        });

        expect(stateWithLocalSubject.localSubject).toBe('Custom Local Topic');
        expect(stateWithLocalSubject.subject).toBe('Sprint Planning Meeting');
    });

    it('sets conference timestamp on CONFERENCE_TIMESTAMP_CHANGED', () => {
        const timestamp = 1750001234;
        const state = reducer(undefined, {
            conferenceTimestamp: timestamp,
            type: CONFERENCE_TIMESTAMP_CHANGED
        });

        expect(state.conferenceTimestamp).toBe(timestamp);
    });

    it('tracks data channel opened and closed states', () => {
        const openState = reducer(undefined, {
            type: DATA_CHANNEL_OPENED
        });

        expect(openState.dataChannelOpen).toBe(true);

        const closedState = reducer(openState, {
            type: DATA_CHANNEL_CLOSED
        });

        expect(closedState.dataChannelOpen).toBe(false);
    });

    it('sets conference password on SET_PASSWORD with lock method', () => {
        const mockConference = {
            lock: () => undefined
        } as unknown as IJitsiConference;

        const lockedState = reducer(undefined, {
            conference: mockConference,
            method: mockConference.lock,
            password: 'secretPassword123',
            type: SET_PASSWORD
        });

        expect(lockedState.password).toBe('secretPassword123');
        expect(lockedState.locked).toBe(LOCKED_LOCALLY);

        const unlockedState = reducer(lockedState, {
            conference: mockConference,
            method: mockConference.lock,
            password: '',
            type: SET_PASSWORD
        });

        expect(unlockedState.password).toBe('');
        expect(unlockedState.locked).toBeUndefined();
    });

    it('sets conference password on SET_PASSWORD with join method', () => {
        const mockConference = {
            join: () => undefined
        } as unknown as IJitsiConference;
        const state = reducer(undefined, {
            conference: mockConference,
            method: mockConference.join,
            password: 'joinPassword123',
            type: SET_PASSWORD
        });

        expect(state.password).toBe('joinPassword123');
        expect(state.joining).toBe(mockConference);
        expect(state.locked).toBe(LOCKED_REMOTELY);
    });

    it('sets assumed bandwidth on SET_ASSUMED_BANDWIDTH_BPS', () => {
        const state = reducer(undefined, {
            assumedBandwidthBps: 2000000,
            type: SET_ASSUMED_BANDWIDTH_BPS
        });

        expect(state.assumedBandwidthBps).toBe(2000000);
    });

    it('handles CONFERENCE_WILL_JOIN and CONFERENCE_JOINED lifecycle', () => {
        const mockConference = {
            id: 'conf-123',
            isE2EESupported: () => true,
            room: { locked: true }
        } as unknown as IJitsiConference;

        const joiningState = reducer(undefined, {
            conference: mockConference,
            type: CONFERENCE_WILL_JOIN
        });

        expect(joiningState.joining).toBe(mockConference);
        expect(joiningState.conference).toBeUndefined();

        const joinedState = reducer(joiningState, {
            conference: mockConference,
            type: CONFERENCE_JOINED
        });

        expect(joinedState.conference).toBe(mockConference);
        expect(joinedState.joining).toBeUndefined();
        expect(joinedState.e2eeSupported).toBe(true);
        expect(joinedState.locked).toBe(LOCKED_REMOTELY);
    });

    it('handles CONFERENCE_WILL_LEAVE and CONFERENCE_LEFT lifecycle', () => {
        const mockConference = { id: 'conf-123' } as unknown as IJitsiConference;
        const initialState = {
            conference: mockConference,
            iceConnected: true,
            password: 'pass'
        } as Partial<IConferenceState> as IConferenceState;

        const leavingState = reducer(initialState, {
            conference: mockConference,
            type: CONFERENCE_WILL_LEAVE
        });

        expect(leavingState.leaving).toBe(mockConference);

        const leftState = reducer(leavingState, {
            conference: mockConference,
            type: CONFERENCE_LEFT
        });

        expect(leftState.conference).toBeUndefined();
        expect(leftState.leaving).toBeUndefined();
        expect(leftState.iceConnected).toBeUndefined();
        expect(leftState.password).toBeUndefined();
    });

    it('resets dataChannelOpen when the current conference is left', () => {
        const mockConference = { id: 'conf-123' } as unknown as IJitsiConference;
        const initialState = {
            dataChannelOpen: true,
            leaving: mockConference
        } as Partial<IConferenceState> as IConferenceState;

        const leftState = reducer(initialState, {
            conference: mockConference,
            type: CONFERENCE_LEFT
        });

        expect(leftState.dataChannelOpen).toBeUndefined();
    });

    it('keeps dataChannelOpen when an old conference is left after a new one was joined', () => {
        const oldConference = { id: 'old' } as unknown as IJitsiConference;
        const newConference = { id: 'new' } as unknown as IJitsiConference;
        const initialState = {
            conference: newConference,
            dataChannelOpen: true,
            leaving: oldConference
        } as Partial<IConferenceState> as IConferenceState;

        const leftState = reducer(initialState, {
            conference: oldConference,
            type: CONFERENCE_LEFT
        });

        expect(leftState.conference).toBe(newConference);
        expect(leftState.dataChannelOpen).toBe(true);
    });

    describe('CONFERENCE_FAILED', () => {
        const mockConference = { id: 'conf-123' } as unknown as IJitsiConference;

        it('records error and clears joining state on generic failure', () => {
            const mockError = new Error('Connection failed');
            const initialState = {
                conference: undefined,
                joining: mockConference
            } as Partial<IConferenceState> as IConferenceState;

            const failedState = reducer(initialState, {
                conference: mockConference,
                error: mockError,
                type: CONFERENCE_FAILED
            });

            expect(failedState.error).toBe(mockError);
            expect(failedState.joining).toBeUndefined();
        });

        it('sets passwordRequired and locked on PASSWORD_REQUIRED', () => {
            const mockError = Object.assign(new Error('Password required'), {
                name: JitsiConferenceErrors.PASSWORD_REQUIRED
            });
            const initialState = {
                joining: mockConference
            } as Partial<IConferenceState> as IConferenceState;

            const failedState = reducer(initialState, {
                conference: mockConference,
                error: mockError,
                type: CONFERENCE_FAILED
            });

            expect(failedState.passwordRequired).toBe(mockConference);
            expect(failedState.locked).toBe(LOCKED_REMOTELY);
            expect(failedState.joining).toBeUndefined();
            expect(failedState.error).toBe(mockError);
        });

        it('sets authRequired on AUTHENTICATION_REQUIRED', () => {
            const mockError = Object.assign(new Error('Auth required'), {
                name: JitsiConferenceErrors.AUTHENTICATION_REQUIRED
            });
            const initialState = {
                joining: mockConference
            } as Partial<IConferenceState> as IConferenceState;

            const failedState = reducer(initialState, {
                conference: mockConference,
                error: mockError,
                type: CONFERENCE_FAILED
            });

            expect(failedState.authRequired).toBe(mockConference);
            expect(failedState.joining).toBeUndefined();
            expect(failedState.error).toBe(mockError);
        });

        it('sets membersOnly and lobbyWaitingForHost on MEMBERS_ONLY_ERROR', () => {
            const mockError = Object.assign(new Error('Members only'), {
                name: JitsiConferenceErrors.MEMBERS_ONLY_ERROR,
                params: [ 'lobby@example.com', true ]
            });
            const initialState = {
                joining: mockConference
            } as Partial<IConferenceState> as IConferenceState;

            const failedState = reducer(initialState, {
                conference: mockConference,
                error: mockError,
                type: CONFERENCE_FAILED
            });

            expect(failedState.membersOnly).toBe(mockConference);
            expect(failedState.lobbyWaitingForHost).toBe(true);
            expect(failedState.joining).toBeUndefined();
            expect(failedState.error).toBe(mockError);
        });

        it('leaves state unchanged when failure belongs to a different conference', () => {
            const otherConference = { id: 'conf-other' } as unknown as IJitsiConference;
            const mockError = Object.assign(new Error('Password required'), {
                name: JitsiConferenceErrors.PASSWORD_REQUIRED
            });
            const initialState = {
                joining: mockConference
            } as Partial<IConferenceState> as IConferenceState;

            const failedState = reducer(initialState, {
                conference: otherConference,
                error: mockError,
                type: CONFERENCE_FAILED
            });

            expect(failedState).toBe(initialState);
        });
    });
});
