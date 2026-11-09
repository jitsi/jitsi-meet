import { AnyAction, createStore } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import mainLang from '../../../../lang/main.json';
import MiddlewareRegistry from '../redux/MiddlewareRegistry';
import StateListenerRegistry from '../redux/StateListenerRegistry';

import './middleware';

vi.mock('../../av-moderation/actions', () => ({}));
vi.mock('../../av-moderation/constants', () => ({}));
vi.mock('../../av-moderation/functions', () => ({}));
vi.mock('../../breakout-rooms/functions', () => ({}));
vi.mock('../../e2ee/actions', () => ({}));
vi.mock('../../e2ee/constants', () => ({}));
vi.mock('../../notifications/constants', () => ({
    LOCAL_RECORDING_NOTIFICATION_ID: 'local-recording',
    NOTIFICATION_TIMEOUT_TYPE: { MEDIUM: 'medium' }
}));
vi.mock('../../participants-pane/actions', () => ({}));
vi.mock('../../presence-status/constants', () => ({}));
vi.mock('../../reactions/constants', () => ({}));
vi.mock('../../recording/constants', () => ({ RECORDING_OFF_SOUND_ID: 'off', RECORDING_ON_SOUND_ID: 'on' }));
vi.mock('../../visitors/functions', () => ({}));
vi.mock('../conference/functions', () => ({}));
vi.mock('../config/functions.any', () => ({}));
vi.mock('../util/uri', () => ({}));
vi.mock('./constants', () => ({}));
vi.mock('./logger', () => ({ default: {} }));
vi.mock('./sounds', () => ({}));
vi.mock('./subscriber', () => ({}));

vi.mock('../lib-jitsi-meet', () => {
    return {
        JitsiConferenceEvents: {
            PARTICIPANT_PROPERTY_CHANGED: 'conference.participant_property_changed',
            PERMISSIONS_RECEIVED: 'conference.permissions_received'
        }
    };
});
vi.mock('../../notifications/actions', () => {
    return {
        showNotification: (props: object) => ({
            props,
            type: 'SHOW_NOTIFICATION_TEST'
        })
    };
});
vi.mock('../sounds/actions', () => {
    return {
        playSound: (soundId: string) => ({
            soundId,
            type: 'PLAY_SOUND_TEST'
        })
    };
});
vi.mock('./actions', () => {
    return {
        participantUpdated: (participant: object) => ({
            participant,
            type: 'PARTICIPANT_UPDATED_TEST'
        })
    };
});
vi.mock('./functions', () => {
    return {
        getParticipantById: () => ({ localRecording: false }),
        getParticipantDisplayName: () => 'Alice'
    };
});

describe('participants middleware', () => {
    it('names the participant who started a local recording', () => {
        const actions: AnyAction[] = [];
        const handlers: { [event: string]: Function; } = {};
        const conference = {
            getParticipants: () => [],
            on: (event: string, handler: Function) => {
                handlers[event] = handler;
            }
        };
        const store = createStore((state = { 'features/base/conference': {} }, action: AnyAction) => {
            actions.push(action);

            return action.type === 'SET_CONFERENCE_TEST'
                ? { 'features/base/conference': { conference: action.conference } }
                : state;
        }, MiddlewareRegistry.applyMiddleware());

        StateListenerRegistry.subscribe(store);
        store.dispatch({
            conference,
            type: 'SET_CONFERENCE_TEST'
        });

        handlers['conference.participant_property_changed']({ getId: () => 'alice' }, 'localRecording', '', 'true');

        const notification = actions.find(action => action.type === 'SHOW_NOTIFICATION_TEST');

        expect(notification?.props).toMatchObject({
            descriptionArguments: { name: 'Alice' },
            descriptionKey: 'notify.localRecordingStarted'
        });
        expect(mainLang.notify.localRecordingStarted).toContain('{{name}}');
    });
});
