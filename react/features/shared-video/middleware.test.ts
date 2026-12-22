// @vitest-environment happy-dom

import { AnyAction, Middleware, createStore } from 'redux';
import Thunk from 'redux-thunk';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';
import { CONFERENCE_JOIN_IN_PROGRESS, CONFERENCE_LEFT } from '../base/conference/actionTypes';
import { IJitsiConference } from '../base/conference/reducer';
import { OPEN_DIALOG } from '../base/dialog/actionTypes';
import { hideDialog } from '../base/dialog/actions';
import { participantJoined, participantLeft } from '../base/participants/actions';
import { getParticipantById } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_CONFIRM_SHOW_VIDEO } from './actionTypes';
import { playSharedVideo, setSharedVideoStatus, stopSharedVideo } from './actions';
import { ShareVideoConfirmDialog } from './components';
import { SHARED_VIDEO } from './constants';

const mocks = vi.hoisted(() => {
    // Read when base/i18n is imported, through the participants feature.
    (globalThis as any).interfaceConfig = {};

    return {
        warnings: [] as object[]
    };
});

// Initializes i18next on import, which needs a browser; reached through the participants feature.
vi.mock('../base/i18n/i18next', () => {
    return {
        default: { t: (key: string) => key }
    };
});

// Imports the connection and the WebRTC library, which cannot load here. Same selector as media-connectivity's test.
vi.mock('../base/conference/functions', () => {
    return {
        getCurrentConference: (state: any) => state['features/base/conference'].conference
    };
});

// The participants selectors import these for helpers this flow does not use, and they reach the WebRTC library,
// which cannot load here. The selectors this flow uses (getParticipantById...) stay real.
vi.mock('../base/tracks/functions.any', () => ({}));
vi.mock('../filmstrip/functions', () => ({}));
vi.mock('../invite/functions', () => ({}));

// The dialogs are React components that need a running app; only their identity matters here.
vi.mock('./components', () => {
    return {
        ShareVideoConfirmDialog: () => null,
        SharedVideoDialog: () => null
    };
});
vi.mock('../notifications/actions', () => {
    return {
        showWarningNotification: (props: object) => {
            mocks.warnings.push(props);

            return { type: 'TEST_WARNING_NOTIFICATION' };
        }
    };
});

import '../base/dialog/reducer';
import '../base/participants/reducer';
import './middleware';
import './reducer';

const LOCAL_ID = 'local';

/**
 * Not on the default allowlist, so the participants receiving it are asked to confirm it.
 */
const URL = 'https://example.com/video.mp4';
const OTHER_URL = 'https://example.com/other.mp4';

/**
 * A YouTube id, which the default allowlist lets play without asking.
 */
const YOUTUBE_ID = 'xvFZjo5PgG0';

interface IFakeConference {
    addCommandListener: (name: string, listener: Function) => void;
    isHidden: () => boolean;
    listener?: Function;
    sendCommandOnce: ReturnType<typeof vi.fn>;
}

let actions: AnyAction[];
let conference: IFakeConference;
let echoed: number;
let store: IStore;

/**
 * Creates a conference that keeps the shared video command listener the middleware adds to it.
 *
 * @param {boolean} hidden - Whether the local participant is hidden, as Jibri is.
 * @returns {IFakeConference}
 */
function createConference(hidden = false): IFakeConference {
    const fake: IFakeConference = {
        addCommandListener: (name, listener) => {
            name === SHARED_VIDEO && (fake.listener = listener);
        },
        isHidden: () => hidden,
        sendCommandOnce: vi.fn()
    };

    return fake;
}

/**
 * Starts joining a conference, which registers the shared video command listener, as base/conference does.
 *
 * @param {IFakeConference} next - The conference.
 * @returns {void}
 */
function joinConference(next: IFakeConference) {
    conference = next;
    echoed = 0;
    store.dispatch({ type: 'TEST_SET_CONFERENCE', conference });
    store.dispatch({ type: CONFERENCE_JOIN_IN_PROGRESS, conference });
}

/**
 * Builds a store with the real shared video middleware and reducer, and the real dialog and participants reducers.
 *
 * @param {Object} config - The config.
 * @returns {void}
 */
function setUp(config: object = {}) {
    actions = [];
    mocks.warnings.length = 0;

    const recorder: Middleware = () => next => action => {
        actions.push(action);

        return next(action);
    };
    const reducer = ReducerRegistry.combineReducers({
        'features/base/conference': (state: object = {}, action: AnyAction) =>
            action.type === 'TEST_SET_CONFERENCE' ? { conference: action.conference } : state,
        'features/base/config': () => config,
        'features/base/jwt': () => ({})
    });

    const initial = reducer(undefined, { type: '@@INIT' });

    // The participants reducer updates the maps of its default state in place: give each store its own.
    const participants = Object.fromEntries(Object.entries(initial['features/base/participants']).map(
        ([ key, value ]) => [ key, value instanceof Map ? new Map() : value instanceof Set ? new Set() : value ]));

    store = createStore(reducer, { ...initial, 'features/base/participants': participants },
        MiddlewareRegistry.applyMiddleware(Thunk, recorder)) as unknown as IStore;
    store.dispatch(participantJoined({ id: LOCAL_ID, local: true, name: 'Me' }));
    joinConference(createConference((config as { iAmRecorder?: boolean; }).iAmRecorder));
    addParticipant('B');
    addParticipant('C');
}

/**
 * A remote participant joins the current conference.
 *
 * @param {string} id - The participant.
 * @returns {void}
 */
function addParticipant(id: string) {
    store.dispatch(participantJoined({ conference: conference as unknown as IJitsiConference, id, name: `Name ${id}` }));
}

/**
 * A remote participant leaves, as base/conference reports it.
 *
 * @param {string} id - The participant.
 * @param {IFakeConference} from - The conference they leave.
 * @returns {void}
 */
function leave(id: string, from: IFakeConference = conference) {
    store.dispatch(participantLeft(id, from as unknown as IJitsiConference));
}

/**
 * Delivers a shared video command, as lib-jitsi-meet does with the sender's endpoint id.
 *
 * @param {string} from - The sender.
 * @param {string} value - The shared video URL.
 * @param {string} state - The playback state: start, playing, pause or stop.
 * @param {number} time - The playback position.
 * @param {boolean} muted - Whether the sharer muted the video.
 * @param {Object} other - The attributes of the command that do not affect the playback.
 * @returns {void}
 */
function receive(from: string, value: string, state: string, time = 0, muted = false, other = {}) {
    conference.listener?.({ attributes: { ...other, muted: String(muted), state, time: String(time) }, value }, from);
}

/**
 * The server sends back to the local participant the commands they sent since the last call, in order.
 *
 * @param {number} count - How many commands to send back, all of them by default.
 * @returns {void}
 */
function echo(count = Infinity) {
    const { calls } = conference.sendCommandOnce.mock;

    // Only the commands sent by now: delivering one can send another.
    calls.slice(echoed, echoed + Math.min(count, calls.length - echoed)).forEach(([ , { attributes, value } ]) => {
        echoed++;
        receive(LOCAL_ID, value, attributes.state, attributes.time, attributes.muted);
    });
}

/**
 * The player of the local participant, who shares the video, reports its playback state.
 *
 * @param {string} videoUrl - The shared video URL.
 * @param {string} status - The playback state: playing or pause.
 * @param {number} time - The playback position.
 * @returns {void}
 */
function reportPlayback(videoUrl: string, status: string, time = 0) {
    store.dispatch(setSharedVideoStatus({ muted: false, ownerId: LOCAL_ID, status, time, videoUrl }));
}

const sentStates = () => conference.sendCommandOnce.mock.calls.map(([ , { attributes } ]) => attributes.state);
const sharedVideo = () => store.getState()['features/shared-video'];
const dialogState = () => store.getState()['features/base/dialog'];
const dialogProps = () => dialogState().componentProps as { actorName: string; onSubmit: () => unknown; };
const isConfirmDialogOpen = () => dialogState().component === ShareVideoConfirmDialog;
const dialogOpenings = () => actions.filter(a => a.type === OPEN_DIALOG).length;
const confirmUpdates = () => actions.filter(a => a.type === SET_CONFIRM_SHOW_VIDEO).length;
const isVideoShown = (url: string) => getParticipantById(store.getState(), url)?.fakeParticipant === 'SharedVideo';

/**
 * The OK button of the dialog that is open now. Kept, it is the callback of a dialog left open on screen.
 *
 * @returns {Function}
 */
function okButton(): () => unknown {
    return dialogProps().onSubmit;
}

/**
 * Closes the dialog without confirming, as its cancel and close buttons do (web Dialog onClose).
 *
 * @returns {void}
 */
function cancel() {
    store.dispatch(hideDialog());
}

describe('shared video confirmation', () => {
    beforeEach(() => setUp());

    it('asks before playing a video from a URL that is not allowed', () => {
        receive('B', URL, 'start');

        expect(isConfirmDialogOpen()).toBe(true);
        expect(sharedVideo().confirmShowVideo).toBe(false);
        expect(isVideoShown(URL)).toBe(false);
    });

    describe('when the sharer leaves before the participant answers', () => {
        it('closes the dialog and forgets the request', () => {
            receive('B', URL, 'start');
            leave('B');

            expect(isConfirmDialogOpen()).toBe(false);
            expect(sharedVideo().confirmShowVideo).toBeUndefined();

            // Nothing is sent on behalf of the participant who left.
            expect(conference.sendCommandOnce).not.toHaveBeenCalled();
        });

        it('lets a video shared afterwards play, also after the dialog was cancelled', () => {
            receive('B', URL, 'start');
            cancel();
            leave('B');
            receive('C', YOUTUBE_ID, 'start');

            expect(sharedVideo().ownerId).toBe('C');
            expect(isVideoShown(YOUTUBE_ID)).toBe(true);
        });

        it('asks again about a video that is not allowed, shared afterwards', () => {
            receive('B', URL, 'start');
            leave('B');
            receive('C', OTHER_URL, 'start');

            expect(isConfirmDialogOpen()).toBe(true);
            expect(dialogProps().actorName).toBe('Name C');
        });

        it('lets the participant share a video afterwards', () => {
            receive('B', URL, 'start');
            leave('B');
            receive(LOCAL_ID, YOUTUBE_ID, 'start');

            expect(sharedVideo().ownerId).toBe(LOCAL_ID);
            expect(isVideoShown(YOUTUBE_ID)).toBe(true);
        });

        it('plays nothing when the dialog is confirmed afterwards', () => {
            receive('B', URL, 'start');
            const ok = okButton();

            leave('B');
            ok();

            expect(sharedVideo().ownerId).toBeUndefined();
            expect(sharedVideo().confirmShowVideo).not.toBe(true);
            expect(isVideoShown(URL)).toBe(false);

            // Another participant can share, and is not blocked by the participant who left.
            receive('C', YOUTUBE_ID, 'start');

            expect(sharedVideo().ownerId).toBe('C');
        });

        it('does not answer the request of another sharer when the dialog is confirmed afterwards', () => {
            receive('B', URL, 'start');
            const okB = okButton();

            leave('B');
            receive('C', OTHER_URL, 'start');
            okB();

            // C's request is neither accepted nor dropped by B's dialog.
            expect(sharedVideo().ownerId).toBeUndefined();
            expect(sharedVideo().confirmShowVideo).toBe(false);
            expect(isVideoShown(URL)).toBe(false);
            expect(isVideoShown(OTHER_URL)).toBe(false);
            expect(isConfirmDialogOpen()).toBe(true);

            okButton()();

            expect(sharedVideo()).toMatchObject({ ownerId: 'C', videoUrl: OTHER_URL });
        });
    });

    describe('while the participant is asked', () => {
        it('plays the video as the sharer has it now when confirmed', () => {
            receive('B', URL, 'start');
            receive('B', URL, 'playing', 60);
            receive('B', URL, 'pause', 120);
            okButton()();

            expect(sharedVideo()).toMatchObject({ ownerId: 'B', status: 'pause', time: 120, videoUrl: URL });
            expect(isVideoShown(URL)).toBe(true);
        });

        it('asks once about a request sent again, and plays its latest state', () => {
            receive('B', URL, 'start');
            receive('B', URL, 'start', 5);

            expect(dialogOpenings()).toBe(1);

            okButton()();

            expect(sharedVideo()).toMatchObject({ ownerId: 'B', status: 'start', time: 5 });
        });

        it('does not update the request when the sharer sends the same playback state again', () => {
            receive('B', URL, 'playing', 60);
            const { pendingConfirm } = sharedVideo();

            receive('B', URL, 'playing', 60);

            expect(confirmUpdates()).toBe(1);
            expect(sharedVideo().pendingConfirm).toBe(pendingConfirm);

            okButton()();

            expect(sharedVideo()).toMatchObject({ muted: false, ownerId: 'B', status: 'playing', time: 60 });
        });

        it.each([
            { changed: 'from', other: { from: 'other', volume: '50' } },
            { changed: 'volume', other: { from: 'B', volume: '80' } }
        ])('does not update the request when only $changed changes', ({ other }) => {
            receive('B', URL, 'playing', 60, false, { from: 'B', volume: '50' });
            receive('B', URL, 'playing', 60, false, other);

            expect(confirmUpdates()).toBe(1);
        });

        it.each([
            { changed: 'state', muted: false, status: 'pause', time: 60 },
            { changed: 'time', muted: false, status: 'playing', time: 65 },
            { changed: 'muted', muted: true, status: 'playing', time: 60 }
        ])('updates the request when only $changed changes', ({ muted, status, time }) => {
            receive('B', URL, 'playing', 60);
            receive('B', URL, status, time, muted);

            expect(confirmUpdates()).toBe(2);

            okButton()();

            expect(sharedVideo()).toMatchObject({ muted, ownerId: 'B', status, time });
        });

        it('does not take updates from another participant or for another URL', () => {
            receive('B', URL, 'start');
            receive('C', OTHER_URL, 'playing', 30);
            receive('B', OTHER_URL, 'pause', 40);
            okButton()();

            expect(dialogOpenings()).toBe(1);
            expect(sharedVideo()).toMatchObject({ ownerId: 'B', status: 'start', time: 0, videoUrl: URL });
        });

        it('keeps the state of the sharer when another participant sends the same URL', () => {
            receive('B', URL, 'start');
            receive('B', URL, 'pause', 60);
            receive('C', URL, 'playing', 30);
            okButton()();

            expect(sharedVideo()).toMatchObject({ ownerId: 'B', status: 'pause', time: 60, videoUrl: URL });
        });

        it('keeps the request when another participant leaves', () => {
            receive('B', URL, 'start');
            leave('C');

            expect(isConfirmDialogOpen()).toBe(true);
            expect(sharedVideo().confirmShowVideo).toBe(false);

            okButton()();

            expect(sharedVideo().ownerId).toBe('B');
        });

        it('keeps the request when another participant stops a video', () => {
            receive('B', URL, 'start');
            receive('C', OTHER_URL, 'stop');

            expect(isConfirmDialogOpen()).toBe(true);
            expect(mocks.warnings).toHaveLength(0);

            okButton()();

            expect(sharedVideo().ownerId).toBe('B');
        });

        it('ends the request when the sharer stops another video, as the sharer shares one video at a time', () => {
            receive('B', URL, 'start');
            receive('B', OTHER_URL, 'stop');

            expect(isConfirmDialogOpen()).toBe(false);
            expect(sharedVideo().confirmShowVideo).toBeUndefined();
            expect(mocks.warnings).toHaveLength(1);
        });

        it('closes the dialog and tells the participant when the sharer stops', () => {
            receive('B', URL, 'start');
            receive('B', URL, 'stop');

            expect(isConfirmDialogOpen()).toBe(false);
            expect(sharedVideo().confirmShowVideo).toBeUndefined();
            expect(mocks.warnings).toEqual([
                expect.objectContaining({ titleKey: 'dialog.shareVideoLinkStopped' })
            ]);
        });

        it('does not answer a new request for the same video with the dialog of a stopped one', () => {
            receive('B', URL, 'start');
            const oldOk = okButton();

            receive('B', URL, 'stop');
            receive('B', URL, 'start', 7);
            oldOk();

            expect(sharedVideo().ownerId).toBeUndefined();
            expect(sharedVideo().confirmShowVideo).toBe(false);
            expect(isVideoShown(URL)).toBe(false);
            expect(isConfirmDialogOpen()).toBe(true);

            okButton()();

            expect(sharedVideo()).toMatchObject({ ownerId: 'B', status: 'start', time: 7 });
        });
    });

    describe('after the dialog is cancelled', () => {
        it('keeps ignoring the video while the sharer stays', () => {
            receive('B', URL, 'start');
            cancel();
            receive('B', URL, 'playing', 10);
            receive('C', YOUTUBE_ID, 'start');

            expect(isConfirmDialogOpen()).toBe(false);
            expect(sharedVideo().confirmShowVideo).toBe(false);
            expect(sharedVideo().ownerId).toBeUndefined();
            expect(isVideoShown(URL)).toBe(false);
        });

        it('lets the participant be asked again once the sharer stops', () => {
            receive('B', URL, 'start');
            cancel();
            receive('B', URL, 'stop');
            receive('B', URL, 'start');

            expect(isConfirmDialogOpen()).toBe(true);
        });
    });

    describe('on mobile', () => {
        // The native dialog closes only when its onSubmit returns a truthy value.
        it('closes the dialog when it is confirmed', () => {
            receive('B', URL, 'start');

            expect(okButton()()).toBe(true);
        });

        it('closes a dialog confirmed after its sharer left', () => {
            receive('B', URL, 'start');
            const ok = okButton();

            leave('B');

            expect(ok()).toBe(true);
        });
    });

    describe('when the conference changes', () => {
        it('plays nothing when a dialog left from the conference is confirmed', () => {
            receive('B', URL, 'start');
            const ok = okButton();

            store.dispatch({ type: CONFERENCE_LEFT, conference });
            ok();

            expect(sharedVideo().ownerId).toBeUndefined();
            expect(sharedVideo().confirmShowVideo).not.toBe(true);
            expect(isVideoShown(URL)).toBe(false);
        });

        it('plays nothing when confirmed before the participants of the replaced conference are removed', () => {
            receive('B', URL, 'start');
            const ok = okButton();

            joinConference(createConference());
            ok();

            expect(sharedVideo().ownerId).toBeUndefined();
            expect(sharedVideo().confirmShowVideo).not.toBe(true);
            expect(isVideoShown(URL)).toBe(false);
        });

        it('forgets the request when the next conference is joined without CONFERENCE_LEFT', () => {
            const previous = conference;

            receive('B', URL, 'start');
            const ok = okButton();

            // A failed conference is replaced without CONFERENCE_LEFT; base/participants then removes the
            // participants of the previous conference.
            joinConference(createConference());
            leave('B', previous);
            leave('C', previous);
            addParticipant('D');

            receive('D', YOUTUBE_ID, 'start');

            expect(sharedVideo().ownerId).toBe('D');
            expect(isVideoShown(YOUTUBE_ID)).toBe(true);

            // The dialog of the previous conference does not replace it.
            ok();

            expect(sharedVideo().ownerId).toBe('D');
            expect(isVideoShown(URL)).toBe(false);
        });
    });

    describe('without asking', () => {
        it('plays a video from an allowed URL', () => {
            receive('B', YOUTUBE_ID, 'start');

            expect(dialogOpenings()).toBe(0);
            expect(sharedVideo().ownerId).toBe('B');
        });

        it('plays a video on the recorder', () => {
            setUp({ iAmRecorder: true });
            receive('B', URL, 'start');

            expect(dialogOpenings()).toBe(0);
            expect(sharedVideo().ownerId).toBe('B');
        });

        it('removes a confirmed video when its owner leaves', () => {
            receive('B', URL, 'start');
            okButton()();
            leave('B');

            expect(sharedVideo().ownerId).toBeUndefined();
            expect(sharedVideo().confirmShowVideo).toBeUndefined();
            expect(isVideoShown(URL)).toBe(false);
        });
    });
});

describe('sharing a video', () => {
    beforeEach(() => {
        setUp();
        store.dispatch(playSharedVideo(URL));
    });

    it('starts the video when the start command comes back', () => {
        expect(sharedVideo().ownerId).toBeUndefined();

        echo();

        expect(sharedVideo()).toMatchObject({ ownerId: LOCAL_ID, status: 'start', videoUrl: URL });
        expect(isVideoShown(URL)).toBe(true);
        expect(sentStates()).toEqual([ 'start' ]);
    });

    it.each([ 'playing', 'pause' ])('stays stopped when a %s command sent before the stop comes back', status => {
        echo();
        reportPlayback(URL, status, 1);
        store.dispatch(stopSharedVideo());
        echo(1);

        expect(sharedVideo().ownerId).toBeUndefined();

        echo();

        expect(sharedVideo().ownerId).toBeUndefined();
        expect(sharedVideo().status).toBeUndefined();
        expect(isVideoShown(URL)).toBe(false);

        // Nothing after the stop, which would start the video again for the other participants.
        expect(sentStates()).toEqual([ 'start', status, 'stop' ]);
    });

    it.each([
        { url: URL, video: 'the same video' },
        { url: OTHER_URL, video: 'another video' }
    ])('shares $video right after the stop', ({ url }) => {
        echo();
        reportPlayback(URL, 'playing', 1);
        store.dispatch(stopSharedVideo());
        store.dispatch(playSharedVideo(url));
        echo();

        expect(sharedVideo()).toMatchObject({ ownerId: LOCAL_ID, status: 'start', time: 0, videoUrl: url });
        expect(isVideoShown(url)).toBe(true);
        expect(sentStates()).toEqual([ 'start', 'playing', 'stop', 'start' ]);

        reportPlayback(url, 'playing', 2);
        echo();

        expect(sharedVideo()).toMatchObject({ ownerId: LOCAL_ID, status: 'playing', time: 2, videoUrl: url });
        expect(sentStates()).toEqual([ 'start', 'playing', 'stop', 'start', 'playing' ]);
    });
});
