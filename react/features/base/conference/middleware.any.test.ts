import { AnyAction, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';
import StateListenerRegistry from '../redux/StateListenerRegistry';

import { UPDATE_CONFERENCE_METADATA } from './actionTypes';
import './middleware.any';

vi.mock('../../../../modules/API/constants', () => ({}));
vi.mock('../../analytics/AnalyticsEvents', () => ({}));
vi.mock('../../analytics/functions', () => ({}));
vi.mock('../../app/actions', () => ({}));
vi.mock('../../authentication/actions.any', () => ({}));
vi.mock('../../authentication/functions.any', () => ({}));
vi.mock('../../chat/actions.any', () => ({}));
vi.mock('../../display-name/actions', () => ({}));
vi.mock('../../jaas/functions', () => ({}));
vi.mock('../../notifications/actions', () => ({}));
vi.mock('../../prejoin/utils', () => ({}));
vi.mock('../../recording/actions.any', () => ({}));
vi.mock('../../recording/components/Recording/LocalRecordingManager', () => ({ default: {} }));
vi.mock('../../stream-effects/audio-mixer/AudioMixerEffect', () => ({}));
vi.mock('../../visitors/functions', () => ({}));
vi.mock('../config/actions', () => ({}));
vi.mock('../config/functions.any', () => ({}));
vi.mock('../connection/actions', () => ({}));
vi.mock('../jwt/functions', () => ({}));
vi.mock('../lib-jitsi-meet', () => ({
    JitsiConferenceEvents: { METADATA_UPDATED: 'metadata-updated' }
}));
vi.mock('../lib-jitsi-meet/functions', () => ({}));
vi.mock('../participants/functions', () => ({}));
vi.mock('../tracks/functions.any', () => ({}));
vi.mock('./actions', () => ({
    updateConferenceMetadata: (metadata: unknown) => ({ metadata, type: 'UPDATE_CONFERENCE_METADATA' })
}));
vi.mock('./functions', () => ({
    getCurrentConference: (state: IReduxState) => state['features/base/conference'].conference
}));

/**
 * Creates a conference that records its metadata handlers.
 *
 * @returns {Object}
 */
function createConference() {
    const handlers: Array<(metadata: unknown) => void> = [];

    return {
        emitMetadata: (metadata: unknown) => handlers.forEach(handler => handler(metadata)),
        handlers,
        on: (event: string, handler: (metadata: unknown) => void) => {
            event === 'metadata-updated' && handlers.push(handler);
        }
    };
}

/**
 * Creates a store that keeps the current conference and its metadata, with the state listeners subscribed.
 *
 * @returns {Object}
 */
function setUp() {
    const store = createStore((state: any = { 'features/base/conference': {} }, action: AnyAction) => {
        const conferenceState = state['features/base/conference'];

        switch (action.type) {
        case 'TEST_SET_CONFERENCE':
            return { 'features/base/conference': { ...conferenceState, conference: action.conference } };
        case UPDATE_CONFERENCE_METADATA:
            return { 'features/base/conference': { ...conferenceState, metadata: action.metadata } };
        }

        return state;
    });

    StateListenerRegistry.subscribe(store);

    return {
        getMetadata: () => store.getState()['features/base/conference'].metadata,
        setConference: (conference?: ReturnType<typeof createConference>) => store.dispatch({ conference, type: 'TEST_SET_CONFERENCE' })
    };
}

describe('base/conference metadata listener', () => {
    let first: ReturnType<typeof createConference>;
    let second: ReturnType<typeof createConference>;

    beforeEach(() => {
        first = createConference();
        second = createConference();
    });

    it('handles metadata from a conference that directly replaces another', () => {
        const { getMetadata, setConference } = setUp();

        setConference(first);
        first.emitMetadata({ recording: { isTranscribingEnabled: true } });
        expect(getMetadata()).toEqual({ recording: { isTranscribingEnabled: true } });

        setConference(second);
        expect(getMetadata()).toBeNull();

        second.emitMetadata({ recording: { isTranscribingEnabled: false } });
        expect(getMetadata()).toEqual({ recording: { isTranscribingEnabled: false } });
    });

    it('ignores metadata from a conference that was left or replaced', () => {
        const { getMetadata, setConference } = setUp();

        setConference(first);
        setConference(undefined);
        first.emitMetadata({ stale: true });
        expect(getMetadata()).toBeNull();

        setConference(second);
        first.emitMetadata({ stale: true });
        expect(getMetadata()).toBeNull();
    });

    it('registers one listener when the same conference becomes current again', () => {
        const { setConference } = setUp();

        setConference(first);
        setConference(undefined);
        setConference(first);

        expect(first.handlers).toHaveLength(1);
    });
});
