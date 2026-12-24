// @vitest-environment happy-dom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import thunk from 'redux-thunk';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CONFERENCE_JOINED, CONFERENCE_WILL_JOIN, CONFERENCE_WILL_LEAVE } from '../../../base/conference/actionTypes';
import MiddlewareRegistry from '../../../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../../../base/redux/ReducerRegistry';
import StateListenerRegistry from '../../../base/redux/StateListenerRegistry';
import { setRequestingSubtitles } from '../../../subtitles/actions.any';
import '../../../subtitles/middleware';
import '../../../subtitles/reducer';
import { transcriberJoined, transcriberLeft } from '../../../transcribing/actions';
import '../../../transcribing/reducer';
import { ChatTabs } from '../../constants';

import ClosedCaptionsTab from './ClosedCaptionsTab';

const { openRecordingTranscriptionDialog, showErrorNotification } = vi.hoisted(() => ({
    openRecordingTranscriptionDialog: vi.fn(() => ({ type: 'OPEN_DIALOG' })),
    showErrorNotification: vi.fn(() => ({ type: 'SHOW_ERROR' }))
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../base/i18n/i18next', () => ({ DEFAULT_LANGUAGE: 'en' }));
vi.mock('../../../base/icons/svg', () => ({ IconSubtitles: () => null }));
vi.mock('../../../base/jwt/functions', () => ({ isJwtFeatureEnabled: () => true }));
vi.mock('../../../base/lib-jitsi-meet', () => ({
    default: { constants: { transcriptionStatus: { OFF: 'OFF', ON: 'ON' } } }
}));
vi.mock('../../../base/participants/constants', () => ({ TRANSCRIBER_ID: 'transcriber' }));
vi.mock('../../../base/tooltip/components/Tooltip', () => ({ default: () => null }));
vi.mock('../../../e2ee/functions', () => ({ isE2EEOnInMeeting: () => false }));
vi.mock('../../../jaas/actions', () => ({ maybeShowPremiumFeatureDialog: () => () => false }));
vi.mock('../../../notifications/actions', () => ({ showErrorNotification, showNotification: vi.fn() }));
vi.mock('../../../recording/actions', () => ({ openRecordingTranscriptionDialog }));
vi.mock('../../../recording/constants', () => ({ RECORDING_METADATA_ID: 'recording' }));
vi.mock('../../../recording/functions', () => ({ isFileRecordingRequested: () => true }));
vi.mock('../../../recording/middleware', () => ({ maybeNotifyRecordingStart: vi.fn() }));
vi.mock('../../../subtitles/components/web/LanguageSelector', () => ({ default: () => null }));
vi.mock('../../../subtitles/functions', () => ({ notifyTranscriptionChunkReceived: vi.fn() }));
vi.mock('../../../subtitles/functions.any', () => ({ canStartSubtitles: () => true }));
vi.mock('../../functions', () => ({ getFocusedTab: () => ChatTabs.CLOSED_CAPTIONS }));
vi.mock('./SubtitlesMessagesContainer', () => ({ SubtitlesMessagesContainer: () => null }));

// @types/react 17 does not declare act.
const { act } = React as unknown as { act: <T>(callback: () => T) => T; };

const START_TIMEOUT_MS = 60000;
const cleanups: Array<() => void> = [];
const noResponse = () => new Promise<void>(() => { /* Never settles. */ });

/**
 * Creates a conference with a controllable transcriber.
 *
 * @param {Function} dial - The implementation of dial.
 * @param {Object} metadata - The room metadata.
 * @returns {Object}
 */
function createConference(dial: () => Promise<void> = noResponse, metadata = {}) {
    const setMetadata = vi.fn();

    return {
        dial: vi.fn(dial),
        getMetadataHandler: () => ({ getMetadata: () => metadata,
            setMetadata }),
        getTranscriptionStatus: () => 'OFF',
        setLocalParticipantProperty: vi.fn(),
        setMetadata
    };
}

/**
 * Renders the tab in a joined conference, with the real subtitles middleware and the real subtitles and transcribing
 * reducers.
 *
 * @param {Object} conference - The conference.
 * @returns {Object}
 */
function setup(conference: ReturnType<typeof createConference>) {
    const store = createStore(ReducerRegistry.combineReducers({
        'features/base/conference': (state: any = {}, action: AnyAction) => {
            switch (action.type) {
            case CONFERENCE_JOINED:
                return { conference: action.conference };
            case CONFERENCE_WILL_LEAVE:
                return {};
            }

            return state;
        },
        'features/base/config': () => ({}),
        'features/recording': () => ({})
    }), MiddlewareRegistry.applyMiddleware(thunk));
    const dispatch = (action: any) => act(() => {
        store.dispatch(action);
    });
    const join = (room: object) => {
        dispatch({ type: CONFERENCE_WILL_JOIN,
            conference: room });
        dispatch({ type: CONFERENCE_JOINED,
            conference: room });
    };

    StateListenerRegistry.subscribe(store as any);
    join(conference);

    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => root.render(
        <Provider store = { store }>
            <ClosedCaptionsTab />
        </Provider>
    ));
    cleanups.push(() => {
        act(() => root.unmount());
        store.dispatch({ type: CONFERENCE_WILL_LEAVE });
    });

    const button = () => container.querySelector('button') as HTMLButtonElement;

    return {
        button,
        click: () => act(() => button().click()),
        dispatch,
        moveTo: (room: object) => {
            dispatch({ type: CONFERENCE_WILL_LEAVE });
            join(room);
        },
        subtitles: () => (store.getState() as any)['features/subtitles']
    };
}

/**
 * Advances the time, and lets the pending promises settle.
 *
 * @param {number} ms - The time to advance.
 * @returns {Promise<void>}
 */
const advance = (ms = 0) => act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
});

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

    return () => {
        cleanups.splice(0).forEach(cleanup => cleanup());
        vi.useRealTimers();
        vi.unstubAllGlobals();
    };
});

describe('start closed captions button', () => {
    it('starts once on double click and allows a retry after a failed start', async () => {
        let failDial: (error: Error) => void = () => { /* Set below. */ };
        const conference = createConference(() => new Promise((_, reject) => {
            failDial = reject;
        }));
        const { button, click } = setup(conference);

        click();
        click();
        expect(conference.dial).toHaveBeenCalledTimes(1);
        expect(button().disabled).toBe(true);

        failDial(new Error('service-unavailable'));
        await advance();
        expect(button().disabled).toBe(false);
        expect(showErrorNotification).toHaveBeenCalledTimes(1);

        click();
        expect(conference.dial).toHaveBeenCalledTimes(2);
        expect(button().disabled).toBe(true);
    });

    it('does not invite a second transcriber when the language changes during a pending start', () => {
        const conference = createConference();
        const { button, click, dispatch, subtitles } = setup(conference);

        click();
        dispatch(setRequestingSubtitles(true, true, 'translation-languages:fr'));

        expect(conference.dial).toHaveBeenCalledTimes(1);
        expect(button().disabled).toBe(true);
        expect(subtitles()).toMatchObject({ _displaySubtitles: true,
            _language: 'translation-languages:fr' });
    });

    it('is enabled in a breakout room and back in the main room, and keeps the subtitles preferences', async () => {
        const main = createConference(() => Promise.resolve());
        const breakout = createConference();
        const { button, click, dispatch, moveTo, subtitles } = setup(main);
        const preferences = {
            _displaySubtitles: true,
            _language: 'translation-languages:fr',
            _requestingSubtitles: true
        };

        click();
        await advance();
        dispatch(transcriberJoined('transcriber'));
        expect(button()).toBeNull();
        dispatch(setRequestingSubtitles(true, true, 'translation-languages:fr'));

        // The transcriber leaves the main room meanwhile, which is not visible from the breakout room.
        moveTo(breakout);
        expect(button().disabled).toBe(false);
        expect(subtitles()).toMatchObject(preferences);

        moveTo(createConference());
        expect(button().disabled).toBe(false);
        expect(subtitles()).toMatchObject(preferences);
    });

    it('ignores the dial error and the timer of the previous room', async () => {
        let failDial: (error: Error) => void = () => { /* Set below. */ };
        const main = createConference(() => new Promise((_, reject) => {
            failDial = reject;
        }));
        const breakout = createConference();
        const { button, click, moveTo, subtitles } = setup(main);

        click();
        await advance(START_TIMEOUT_MS / 2);
        moveTo(breakout);
        expect(button().disabled).toBe(false);

        click();
        expect(breakout.dial).toHaveBeenCalledTimes(1);

        failDial(new Error('late'));
        await advance(START_TIMEOUT_MS / 2);
        expect(button().disabled).toBe(true);
        expect(subtitles()._requestingSubtitles).toBe(true);
        expect(showErrorNotification).not.toHaveBeenCalled();

        await advance(START_TIMEOUT_MS / 2);
        expect(button().disabled).toBe(false);
        expect(showErrorNotification).toHaveBeenCalledTimes(1);
    });

    it.each([
        [ 'the dial is accepted but the transcriber never joins', () => Promise.resolve() ],
        [ 'the dial gets no response', noResponse ]
    ])('times out when %s, and allows a retry', async (_, dial) => {
        const conference = createConference(dial);
        const { button, click, dispatch } = setup(conference);

        click();
        await advance(START_TIMEOUT_MS - 1);
        expect(button().disabled).toBe(true);
        expect(showErrorNotification).not.toHaveBeenCalled();

        await advance(1);
        expect(button().disabled).toBe(false);
        expect(showErrorNotification).toHaveBeenCalledTimes(1);
        expect(conference.setLocalParticipantProperty).toHaveBeenCalledWith('requestingTranscription', false);

        click();
        expect(conference.dial).toHaveBeenCalledTimes(2);
        expect(button().disabled).toBe(true);

        dispatch(transcriberJoined('transcriber'));
        await advance(START_TIMEOUT_MS);
        expect(button()).toBeNull();
        expect(showErrorNotification).toHaveBeenCalledTimes(1);
    });

    it('ignores a dial error which arrives after the timeout', async () => {
        const failDial: Array<(error: Error) => void> = [];
        const { button, click } = setup(createConference(() => new Promise((_, reject) => {
            failDial.push(reject);
        })));

        click();
        await advance(START_TIMEOUT_MS);
        click();
        failDial[0](new Error('late'));
        await advance();

        expect(button().disabled).toBe(true);
        expect(showErrorNotification).toHaveBeenCalledTimes(1);
    });

    it('gives a start its own time limit after the previous one was cancelled', async () => {
        const conference = createConference();
        const { button, click, dispatch } = setup(conference);

        click();
        await advance(START_TIMEOUT_MS / 2);
        dispatch(setRequestingSubtitles(false, false, null));
        expect(button().disabled).toBe(false);

        click();
        expect(conference.dial).toHaveBeenCalledTimes(2);
        await advance(START_TIMEOUT_MS / 2);
        expect(button().disabled).toBe(true);

        await advance(START_TIMEOUT_MS / 2);
        expect(button().disabled).toBe(false);
        expect(showErrorNotification).toHaveBeenCalledTimes(1);
    });

    it('is enabled after the transcriber leaves, with no late timeout', async () => {
        const { button, click, dispatch } = setup(createConference());

        click();
        dispatch(transcriberJoined('transcriber'));
        dispatch(transcriberLeft('transcriber', false));
        expect(button().disabled).toBe(false);

        await advance(START_TIMEOUT_MS);
        expect(showErrorNotification).not.toHaveBeenCalled();
    });

    it.each([ false, true ])('cleans up the room metadata on timeout (cancelled: %s)', async cancelled => {
        const conference = createConference();
        const { dispatch } = setup(conference);

        dispatch(setRequestingSubtitles(true, false, null, true, true));
        cancelled && dispatch(setRequestingSubtitles(false, false, null));
        await advance(START_TIMEOUT_MS);

        expect(conference.setMetadata).toHaveBeenLastCalledWith('recording', {
            isRecordingRequested: true,
            isTranscribingEnabled: false
        });

        // Nobody waits for a cancelled start.
        expect(showErrorNotification).toHaveBeenCalledTimes(cancelled ? 0 : 1);
    });

    it('opens the recording dialog with async transcription', () => {
        const conference = createConference(noResponse, { asyncTranscription: true });
        const { button, click } = setup(conference);

        click();
        expect(openRecordingTranscriptionDialog).toHaveBeenCalledWith({ recordAudioAndVideo: false });
        expect(conference.dial).not.toHaveBeenCalled();
        expect(button().disabled).toBe(false);
    });
});
