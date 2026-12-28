import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import {
    CONFERENCE_FAILED,
    CONFERENCE_JOINED,
    CONFERENCE_LEFT,
    SET_PASSWORD
} from '../base/conference/actionTypes';
import { JitsiConferenceErrors } from '../base/lib-jitsi-meet';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED,
    KNOCKING_PARTICIPANT_LEFT,
    REMOVE_LOBBY_CHAT_WITH_MODERATOR,
    SET_KNOCKING_STATE,
    SET_LOBBY_MODE_ENABLED,
    SET_LOBBY_PARTICIPANT_CHAT_STATE,
    SET_LOBBY_VISIBILITY,
    SET_PASSWORD_JOIN_FAILED
} from './actionTypes';
import './reducer';

type ILobbyState = IReduxState['features/lobby'];

vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceErrors: {
        CONFERENCE_ACCESS_DENIED: 'conference.connectionError.accessDenied',
        DISPLAY_NAME_REQUIRED: 'conference.display_name_required'
    }
}));

describe('Lobby Reducer Unit Tests', () => {
    const reducer: Reducer<ILobbyState> = ReducerRegistry._elements['features/lobby'];

    it('is registered in ReducerRegistry', () => {
        expect(reducer).toBeDefined();
    });

    it('returns default state and ignores unknown actions', () => {
        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toEqual({
            isDisplayNameRequiredError: false,
            knocking: false,
            knockingParticipants: [],
            lobbyEnabled: false,
            lobbyVisible: false,
            passwordJoinFailed: false
        });
        expect(reducer(initial, { type: 'UNKNOWN_ACTION' })).toBe(initial);
    });

    describe('conference lifecycle actions', () => {
        it('handles CONFERENCE_FAILED for displayNameRequired, accessDenied, and other errors', () => {
            const knockingState: ILobbyState = Object.freeze({
                isDisplayNameRequiredError: false,
                knocking: true,
                knockingParticipants: [],
                lobbyEnabled: false,
                lobbyVisible: false,
                passwordJoinFailed: false
            });

            const nameRequired = reducer(knockingState, {
                type: CONFERENCE_FAILED,
                error: { name: JitsiConferenceErrors.DISPLAY_NAME_REQUIRED }
            });

            expect(nameRequired.isDisplayNameRequiredError).toBe(true);
            expect(nameRequired.knocking).toBe(true);

            const accessDenied = reducer(knockingState, {
                type: CONFERENCE_FAILED,
                error: { name: JitsiConferenceErrors.CONFERENCE_ACCESS_DENIED }
            });

            expect(accessDenied.knocking).toBe(false);

            const otherError = reducer(knockingState, {
                type: CONFERENCE_FAILED,
                error: { name: 'conference.other' }
            });

            expect(otherError).toBe(knockingState);
        });

        it('resets lobby flags on CONFERENCE_JOINED while preserving knockingParticipants, and resets all on CONFERENCE_LEFT', () => {
            const activeState: ILobbyState = Object.freeze({
                isDisplayNameRequiredError: true,
                knocking: true,
                knockingParticipants: [ { id: 'k1', name: 'Alice' } ],
                lobbyEnabled: true,
                lobbyVisible: true,
                passwordJoinFailed: true
            });

            const joined = reducer(activeState, { type: CONFERENCE_JOINED });

            expect(joined).toEqual({
                isDisplayNameRequiredError: false,
                knocking: false,
                knockingParticipants: [ { id: 'k1', name: 'Alice' } ],
                lobbyEnabled: false,
                lobbyVisible: false,
                passwordJoinFailed: false
            });

            const left = reducer(activeState, { type: CONFERENCE_LEFT });

            expect(left).toEqual({
                isDisplayNameRequiredError: false,
                knocking: false,
                knockingParticipants: [],
                lobbyEnabled: false,
                lobbyVisible: false,
                passwordJoinFailed: false
            });
        });
    });

    describe('knocking participants management', () => {
        it('adds, merges updates, and removes knocking participants', () => {
            let state = reducer(undefined, {
                type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED,
                participant: { id: 'k1', name: 'Alice', email: 'a@example.com' }
            });

            state = reducer(state, {
                type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED,
                participant: { id: 'k2', name: 'Bob' }
            });

            expect(state.knockingParticipants).toEqual([
                { id: 'k1', name: 'Alice', email: 'a@example.com' },
                { id: 'k2', name: 'Bob' }
            ]);

            state = reducer(state, {
                type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED,
                participant: { id: 'k1', name: 'Alice Updated' }
            });

            expect(state.knockingParticipants).toEqual([
                { id: 'k1', name: 'Alice Updated', email: 'a@example.com' },
                { id: 'k2', name: 'Bob' }
            ]);

            state = reducer(state, {
                type: KNOCKING_PARTICIPANT_LEFT,
                id: 'k2'
            });

            expect(state.knockingParticipants).toEqual([
                { id: 'k1', name: 'Alice Updated', email: 'a@example.com' }
            ]);
        });

        it('keeps the order when the email and the avatar of a waiting participant arrive', () => {
            const send = (state: ILobbyState | undefined, participant: object) => reducer(state, {
                type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED,
                participant
            });

            let state = send(undefined, { id: 'k1', name: 'Alice' });

            state = send(state, { id: 'k2', name: 'Bob' });
            state = send(state, { id: 'k3', name: 'Carol' });
            state = send(state, { id: 'k2', email: 'b@example.com' });
            state = send(state, { id: 'k1', isUsingCORS: false, loadableAvatarUrl: 'https://example.com/a.png' });

            expect(state.knockingParticipants).toEqual([
                { id: 'k1', name: 'Alice', isUsingCORS: false, loadableAvatarUrl: 'https://example.com/a.png' },
                { id: 'k2', name: 'Bob', email: 'b@example.com' },
                { id: 'k3', name: 'Carol' }
            ]);
        });

        it('puts a participant that left and knocks again at the end', () => {
            let state = [ 'k1', 'k2' ].reduce<ILobbyState | undefined>((s, id) => reducer(s, {
                type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED,
                participant: { id }
            }), undefined);

            state = reducer(state, { type: KNOCKING_PARTICIPANT_LEFT, id: 'k1' });
            state = reducer(state, { type: KNOCKING_PARTICIPANT_ARRIVED_OR_UPDATED, participant: { id: 'k1' } });

            expect(state.knockingParticipants).toEqual([ { id: 'k2' }, { id: 'k1' } ]);
        });

        it('sets and clears chattingWithModerator on knocking participants', () => {
            let state: ILobbyState = Object.freeze({
                isDisplayNameRequiredError: false,
                knocking: false,
                knockingParticipants: [
                    { id: 'k1', name: 'Alice' },
                    { id: 'k2', name: 'Bob', chattingWithModerator: 'mod-2' }
                ],
                lobbyEnabled: false,
                lobbyVisible: false,
                passwordJoinFailed: false
            });

            state = reducer(state, {
                type: SET_LOBBY_PARTICIPANT_CHAT_STATE,
                participant: { id: 'k1' },
                moderator: { id: 'mod-1' }
            });

            expect(state.knockingParticipants).toEqual([
                { id: 'k1', name: 'Alice', chattingWithModerator: 'mod-1' },
                { id: 'k2', name: 'Bob', chattingWithModerator: 'mod-2' }
            ]);

            state = reducer(state, {
                type: REMOVE_LOBBY_CHAT_WITH_MODERATOR,
                moderatorId: 'mod-1'
            });

            expect(state.knockingParticipants).toEqual([
                { id: 'k1', name: 'Alice', chattingWithModerator: undefined },
                { id: 'k2', name: 'Bob', chattingWithModerator: 'mod-2' }
            ]);
        });
    });

    describe('lobby flags and password actions', () => {
        it('handles SET_PASSWORD_JOIN_FAILED', () => {
            const state = reducer(undefined, { type: SET_PASSWORD_JOIN_FAILED, failed: true });

            expect(state.passwordJoinFailed).toBe(true);
        });

        it('handles SET_KNOCKING_STATE and clears passwordJoinFailed', () => {
            const initial = Object.freeze({
                ...reducer(undefined, { type: SET_PASSWORD_JOIN_FAILED, failed: true })
            });
            const state = reducer(initial, { type: SET_KNOCKING_STATE, knocking: true });

            expect(state.knocking).toBe(true);
            expect(state.passwordJoinFailed).toBe(false);
        });

        it('handles SET_LOBBY_MODE_ENABLED', () => {
            const state = reducer(undefined, { type: SET_LOBBY_MODE_ENABLED, enabled: true });

            expect(state.lobbyEnabled).toBe(true);
        });

        it('handles SET_LOBBY_VISIBILITY', () => {
            const state = reducer(undefined, { type: SET_LOBBY_VISIBILITY, visible: true });

            expect(state.lobbyVisible).toBe(true);
        });

        it('handles SET_PASSWORD and clears passwordJoinFailed', () => {
            const initial = Object.freeze({
                ...reducer(undefined, { type: SET_PASSWORD_JOIN_FAILED, failed: true })
            });
            const state = reducer(initial, { type: SET_PASSWORD });

            expect(state.passwordJoinFailed).toBe(false);
        });
    });
});
