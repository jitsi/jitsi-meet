import { AnyAction, Middleware, applyMiddleware, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { CONFERENCE_JOINED, UPDATE_CONFERENCE_METADATA } from '../base/conference/actionTypes';
import { FakeParticipant, IParticipant } from '../base/participants/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { I_AM_VISITOR_MODE } from '../visitors/actionTypes';

import { allowVoiceAgent, declineVoiceAgent } from './actions';
import { CONSENT_PRESENCE_PROPERTY } from './middleware';
import './reducer';
import { IVoiceAgents } from './types';

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: IReduxState) => state['features/base/conference'].conference
}));

vi.mock('../base/dialog/actions', () => ({
    hideDialog: () => ({ type: 'MOCK_HIDE_DIALOG' }),
    openDialog: (_name: string, _component: unknown, props: Object) => ({ props, type: 'MOCK_OPEN_DIALOG' })
}));

vi.mock('../base/dialog/functions', () => ({
    isAnyDialogOpen: (state: IReduxState) => Boolean(state['features/base/dialog'].component),
    isDialogOpen: (state: IReduxState) => Boolean(state['features/base/dialog'].component)
}));

vi.mock('../base/media/actions', () => ({
    setAudioMuted: () => ({ type: 'MOCK_SET_AUDIO_MUTED' }),
    setAudioUnmutePermissions: () => ({ type: 'MOCK_SET_AUDIO_UNMUTE_PERMISSIONS' })
}));

vi.mock('../base/participants/actions', () => ({
    participantJoined: (participant: IParticipant) => ({ participant, type: 'MOCK_PARTICIPANT_JOINED' }),
    participantLeft: (id: string) => ({ id, type: 'MOCK_PARTICIPANT_LEFT' }),
    participantUpdated: (participant: IParticipant) => ({ participant, type: 'MOCK_PARTICIPANT_UPDATED' })
}));

vi.mock('../base/participants/functions', () => ({
    getParticipantById: (state: IReduxState, id: string) => state['features/base/participants'].remote.get(id)
}));

vi.mock('../base/sounds/actions', () => ({
    playSound: () => ({ type: 'MOCK_PLAY_SOUND' })
}));

vi.mock('../e2ee/functions', () => ({
    isE2EEOnInMeeting: () => false
}));

vi.mock('../notifications/actions', () => ({
    showNotification: () => ({ type: 'MOCK_SHOW_NOTIFICATION' }),
    showParticipantJoinedNotification: (name: string) => ({ name, type: 'MOCK_JOINED_NOTIFICATION' }),
    showParticipantLeftNotification: (name: string) => ({ name, type: 'MOCK_LEFT_NOTIFICATION' })
}));

vi.mock('../notifications/functions', () => ({
    joinLeaveNotificationsDisabled: () => false
}));

vi.mock('../visitors/functions', () => ({
    iAmVisitor: (state: IReduxState) => state['features/visitors'].iAmVisitor
}));

vi.mock('./components/VoiceAgentConsentDialog', () => ({
    default: 'VoiceAgentConsentDialog'
}));

const AGENT = 'agent-support';
const GRETCHEN = { displayName: 'Gretchen', sourceName: 'agent-support-a0', state: 'active' as const };

/**
 * Creates a store with the feature's reducer, middleware and state listeners, and joins a conference on it.
 *
 * @param {boolean} requireConsent - Whether the deployment asks before it lets an agent in.
 * @param {boolean} [visitor] - Whether to join as a visitor.
 * @returns {Object} The store, and what the tests look at.
 */
function joinConference(requireConsent: boolean, visitor = false) {
    const actions: AnyAction[] = [];
    const conference = {
        setAgentAudioSubscription: vi.fn(),
        setLocalParticipantProperty: vi.fn()
    };
    const initialState = {
        'features/base/conference': { conference },
        'features/base/config': { voiceAgents: { requireConsent } },
        'features/base/dialog': {},
        'features/base/media': { audio: { muted: false, unmuteBlocked: false } },
        'features/base/participants': { remote: new Map() },
        'features/base/settings': {},
        'features/visitors': { iAmVisitor: visitor },
        'features/voice-agents': ReducerRegistry._elements['features/voice-agents'](undefined, { type: '@@INIT' })
    } as unknown as IReduxState;

    const reducer = (state: IReduxState = initialState, action: AnyAction): IReduxState => {
        const remote = new Map(state['features/base/participants'].remote);
        let dialog = state['features/base/dialog'];

        switch (action.type) {
        case 'MOCK_PARTICIPANT_JOINED':
            remote.set(action.participant.id, action.participant);
            break;
        case 'MOCK_PARTICIPANT_LEFT':
            remote.delete(action.id);
            break;
        case 'MOCK_OPEN_DIALOG':
            dialog = { component: 'VoiceAgentConsentDialog', componentProps: action.props } as any;
            break;
        case 'MOCK_HIDE_DIALOG':
            dialog = {} as any;
            break;
        }

        return {
            ...state,
            'features/base/dialog': dialog,
            'features/base/participants': { ...state['features/base/participants'], remote },
            'features/visitors': action.type === I_AM_VISITOR_MODE
                ? { ...state['features/visitors'], iAmVisitor: action.enabled }
                : state['features/visitors'],
            'features/voice-agents': ReducerRegistry._elements['features/voice-agents'](
                state['features/voice-agents'], action)
        };
    };
    const thunk: Middleware = ({ dispatch, getState }) => next => action =>
        typeof action === 'function' ? action(dispatch, getState) : next(action);
    const recorder: Middleware = () => next => action => {
        actions.push(action as AnyAction);

        return next(action);
    };
    const store = createStore(reducer, initialState,
        applyMiddleware(thunk, ...MiddlewareRegistry._elements, recorder));

    StateListenerRegistry.subscribe(store);
    store.dispatch({ conference, type: CONFERENCE_JOINED });

    return {
        advertisedConsent: () => conference.setLocalParticipantProperty.mock.calls
            .filter(([ name ]) => name === CONSENT_PRESENCE_PROPERTY)
            .map(([ , value ]) => JSON.parse(value))
            .pop(),
        count: (type: string) => actions.filter(action => action.type === type).length,
        dispatch: store.dispatch as (action: AnyAction | Function) => void,
        isOnRoster: () => store.getState()['features/base/participants'].remote.get(AGENT)?.fakeParticipant
            === FakeParticipant.Agent,

        // On a reconnect the metadata is cleared, and then the room sends what holds now.
        reconnect: (agents: IVoiceAgents) => {
            store.dispatch({ metadata: null, type: UPDATE_CONFERENCE_METADATA });
            store.dispatch({ conference, type: CONFERENCE_JOINED });
            store.dispatch({ metadata: { agents }, type: UPDATE_CONFERENCE_METADATA });
        },
        voiceAgents: () => store.getState()['features/voice-agents']
    };
}

describe('voice-agents/middleware', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('an agent that reads the chat now and did not when it was decided about', () => {
        it('is asked about again when it was allowed, and gets nothing until then', () => {
            const client = joinConference(true);

            client.dispatch({ metadata: { agents: { [AGENT]: GRETCHEN } }, type: UPDATE_CONFERENCE_METADATA });
            expect(client.count('MOCK_OPEN_DIALOG')).toBe(1);
            client.dispatch(allowVoiceAgent(AGENT));
            expect(client.advertisedConsent()).toEqual([ AGENT ]);
            expect(client.isOnRoster()).toBe(true);

            client.reconnect({ [AGENT]: { ...GRETCHEN, chat: true } });

            expect(client.count('MOCK_OPEN_DIALOG')).toBe(2);
            expect(client.advertisedConsent()).toEqual([]);
            expect(client.isOnRoster()).toBe(false);
            expect(client.voiceAgents()).toEqual(expect.objectContaining({
                agents: { [AGENT]: { ...GRETCHEN, chat: true } },
                consent: {}
            }));

            client.dispatch(allowVoiceAgent(AGENT));
            expect(client.advertisedConsent()).toEqual([ AGENT ]);
            expect(client.isOnRoster()).toBe(true);

            // The new decision covers the chat.
            client.reconnect({ [AGENT]: { ...GRETCHEN, chat: true } });
            expect(client.count('MOCK_OPEN_DIALOG')).toBe(2);
            expect(client.advertisedConsent()).toEqual([ AGENT ]);
        });

        it('stays declined when it was declined', () => {
            const client = joinConference(true);

            client.dispatch({ metadata: { agents: { [AGENT]: GRETCHEN } }, type: UPDATE_CONFERENCE_METADATA });
            client.dispatch(declineVoiceAgent(AGENT));

            client.reconnect({ [AGENT]: { ...GRETCHEN, chat: true } });

            expect(client.count('MOCK_OPEN_DIALOG')).toBe(1);
            expect(client.voiceAgents()).toEqual(expect.objectContaining({
                agents: { [AGENT]: { ...GRETCHEN, chat: true } },
                consent: { [AGENT]: false }
            }));
        });

        it('stays allowed where participants are not asked', () => {
            const client = joinConference(false);

            client.dispatch({ metadata: { agents: { [AGENT]: GRETCHEN } }, type: UPDATE_CONFERENCE_METADATA });
            client.reconnect({ [AGENT]: { ...GRETCHEN, chat: true } });

            expect(client.count('MOCK_OPEN_DIALOG')).toBe(0);
            expect(client.count('MOCK_LEFT_NOTIFICATION')).toBe(0);
            expect(client.advertisedConsent()).toEqual([ AGENT ]);
            expect(client.isOnRoster()).toBe(true);
            expect(client.voiceAgents().agents[AGENT].chat).toBe(true);
        });
    });

    describe('a visitor who is promoted', () => {
        const agents = { [AGENT]: { ...GRETCHEN, chat: true } };

        it('is asked about the agents, which they heard without being asked', () => {
            const client = joinConference(true, true);

            client.dispatch({ metadata: { agents }, type: UPDATE_CONFERENCE_METADATA });
            expect(client.count('MOCK_OPEN_DIALOG')).toBe(0);
            expect(client.isOnRoster()).toBe(true);

            client.dispatch({ enabled: false, type: I_AM_VISITOR_MODE });
            client.reconnect(agents);

            expect(client.count('MOCK_OPEN_DIALOG')).toBe(1);
            expect(client.advertisedConsent()).toEqual([]);
            expect(client.voiceAgents().consent).toEqual({});
        });

        it('keeps the agents where participants are not asked', () => {
            const client = joinConference(false, true);

            client.dispatch({ metadata: { agents }, type: UPDATE_CONFERENCE_METADATA });
            client.dispatch({ enabled: false, type: I_AM_VISITOR_MODE });
            client.reconnect(agents);

            expect(client.count('MOCK_OPEN_DIALOG')).toBe(0);
            expect(client.count('MOCK_JOINED_NOTIFICATION')).toBe(1);
            expect(client.advertisedConsent()).toEqual([ AGENT ]);
        });
    });
});
