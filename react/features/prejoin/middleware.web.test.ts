// @vitest-environment happy-dom

import { AnyAction, createStore } from 'redux';
import thunk from 'redux-thunk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';
import { CONFERENCE_JOINED, CONFERENCE_WILL_LEAVE } from '../base/conference/actionTypes';
import { SET_AUDIO_MUTED } from '../base/media/actionTypes';
import { PARTICIPANT_UPDATED } from '../base/participants/actionTypes';
import { SET_PRECALL_TEST_RESULTS } from '../base/premeeting/actionTypes';
import '../base/premeeting/reducer.web';
import { PreCallTestStatus } from '../base/premeeting/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { SET_DIALOUT_COUNTRY, SET_DIALOUT_NUMBER } from './actionTypes';
import {
    dialOut,
    joinByDialingIn,
    joinConferenceWithoutAudio,
    joinWithAudioChoice,
    setJoinByPhoneDialogVisiblity,
    setPhoneAudioPending,
    setPrejoinAudioChoice,
    switchToPhoneAudio
} from './actions.web';
import { PrejoinAudio } from './constants';
import './middleware.web';
import './reducer';

const mocks = vi.hoisted(() => {
    return { connect: vi.fn(), dialOutRequest: vi.fn(), dialOutStatus: vi.fn() };
});

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: (state: any) => state['features/base/conference'].conference,
    getRoomName: () => 'room'
}));
vi.mock('../base/config/actions', () => ({
    updateConfig: (config: object) => ({ config, type: 'UPDATE_CONFIG' })
}));
vi.mock('../base/config/functions', () => ({
    getDialOutStatusUrl: (state: any) => state['features/base/config'].guestDialOutStatusUrl,
    getDialOutUrl: (state: any) => state['features/base/config'].guestDialOutUrl
}));
vi.mock('../base/config/functions.any', () => ({
    getDialOutStatusUrl: (state: any) => state['features/base/config'].guestDialOutStatusUrl,
    getDialOutUrl: (state: any) => state['features/base/config'].guestDialOutUrl
}));
vi.mock('../base/connection/actions', () => ({ connect: mocks.connect }));
vi.mock('../base/dialog/actions', () => ({
    hideDialog: (name: string) => ({ name, type: 'HIDE_DIALOG' }),
    openDialog: (name: string) => ({ name, type: 'OPEN_DIALOG' })
}));
vi.mock('../base/flags/functions', () => ({}));
vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: (state: any, feature: string, ifNotInFeatures: boolean) =>
        feature === 'outbound-call' ? state.outboundCall ?? ifNotInFeatures : false
}));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceEvents: { MEDIA_CONNECTIVITY_CHANGED: 'media-connectivity-changed' },
    JitsiMediaConnectivityStatus: { DEGRADED: 'degraded', FAILED: 'failed', GOOD: 'good' },
    JitsiMediaRecovery: { NONE: 'none', RESTART_ONLY: 'restart-only' }
}));
vi.mock('../base/lib-jitsi-meet/functions', () => ({}));
vi.mock('../base/media/actions', () => ({ setAudioMuted: (muted: boolean) => ({ muted, type: SET_AUDIO_MUTED }) }));
vi.mock('../base/media/functions', () => ({}));
vi.mock('../base/participants/functions', () => ({
    isLocalParticipantModerator: (state: any) => Boolean(state.moderator)
}));
vi.mock('../base/redux/PersistenceRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('../base/settings/actions', () => ({ updateSettings: () => ({ type: 'UPDATE_SETTINGS' }) }));
vi.mock('../base/tracks/actions', () => ({}));
vi.mock('../base/tracks/actions.any', () => ({}));
vi.mock('../base/tracks/functions', () => ({ getLocalAudioTrack: () => undefined }));
vi.mock('../base/util/isInsecureRoomName', () => ({ preloadZxcvbn: vi.fn() }));
vi.mock('../base/util/openURLInBrowser', () => ({}));
vi.mock('../breakout-rooms/functions', () => ({ isInBreakoutRoom: (state: any) => Boolean(state.breakout) }));
vi.mock('../device-permissions/actions.web', () => ({}));
vi.mock('../device-permissions/functions', () => ({ isPermissionDenied: () => false }));
vi.mock('../invite/functions', () => ({
    executeDialOutRequest: mocks.dialOutRequest,
    executeDialOutStatusRequest: mocks.dialOutStatus,
    isDialInEnabled: () => true,
    isDialOutEnabled: (state: any) => Boolean(state.outboundCall && state.sip),
    shouldDisplayDialIn: (dialIn: { available?: boolean; }) => Boolean(dialIn.available)
}));
vi.mock('../lobby/functions', () => ({}));
vi.mock('../notifications/actions', () => ({
    hideNotification: (uid: string) => ({ type: 'HIDE_NOTIFICATION', uid }),
    showErrorNotification: (props: object) => ({ props, type: 'ERROR_NOTIFICATION' }),
    showNotification: (props: object) => ({ props, type: 'NOTIFICATION' })
}));
vi.mock('../notifications/constants', () => ({
    MEDIA_CONNECTIVITY_NOTIFICATION_ID: 'MEDIA_CONNECTIVITY',
    NOTIFICATION_ICON: { WARNING: 'warning' },
    NOTIFICATION_TIMEOUT_TYPE: { LONG: 'long', STICKY: 'sticky' }
}));
vi.mock('../visitors/functions', () => ({ iAmVisitor: () => false }));
vi.mock('./components/web/dialogs/PhoneAudioDialog', () => ({ default: () => null }));
vi.mock('./components/web/dialogs/PhoneDialInDialog', () => ({ default: () => null }));
vi.mock('./logger', () => ({ default: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

interface IFixture {
    dialIn?: boolean;
    disableAudioChoice?: boolean;
    guestDialOut?: boolean;
    knocking?: boolean;
    media?: string;
    mediaRecovery?: boolean;
    moderator?: boolean;
    outboundCall?: boolean;
    sip?: boolean;
}

const realReducers = ReducerRegistry.combineReducers();

/**
 * Creates a store with the real prejoin and premeeting reducers and the prejoin middleware, the rest of the state
 * coming from a fixture that tests can change, and records the actions that reach the reducer.
 *
 * @param {IFixture} options - The fixture.
 * @returns {Object}
 */
function setUp({
    dialIn = true,
    disableAudioChoice = false,
    guestDialOut = false,
    knocking = false,
    media,
    mediaRecovery = true,
    moderator = true,
    outboundCall = true,
    sip = true
}: IFixture = {}) {
    const sent: AnyAction[] = [];
    const dial = vi.fn(() => Promise.resolve());
    const listeners: Function[] = [];
    const setMediaRecovery = vi.fn();
    const fixture: any = {
        'features/base/conference': {
            conference: {
                dial,
                getMediaConnectivity: () => fixture.media && { status: fixture.media },
                isSIPCallingSupported: () => sip,
                on: (_: string, listener: Function) => listeners.push(listener),
                setMediaRecovery: mediaRecovery ? setMediaRecovery : undefined
            }
        },
        'features/base/config': {
            guestDialOutStatusUrl: guestDialOut ? 'https://example.com/status' : undefined,
            guestDialOutUrl: guestDialOut ? 'https://example.com/call' : undefined,
            prejoinConfig: { disableAudioChoice }
        },
        'features/base/tracks': [],
        'features/invite': { available: dialIn },
        'features/lobby': { knocking },
        media,
        moderator,
        outboundCall,
        sip
    };
    const reducer = (state: any, action: AnyAction) => {
        sent.push(action);

        return {
            ...fixture,
            ...realReducers({
                'features/base/premeeting': state?.['features/base/premeeting'],
                'features/prejoin': state?.['features/prejoin']
            }, action)
        };
    };
    const store = createStore(reducer, MiddlewareRegistry.applyMiddleware(thunk)) as unknown as IStore;
    const types = (type: string) => sent.filter(a => a.type === type);
    const titles = () => sent.filter(a => a.type.endsWith('NOTIFICATION')).map(a => a.props.titleKey);
    const connectivity = (status?: string) => {
        fixture.media = status;
        listeners.forEach(listener => listener());
    };

    store.dispatch({ type: SET_DIALOUT_COUNTRY, value: { code: 'gb', dialCode: '44', name: 'United Kingdom' } });

    return { connectivity, dial, fixture, sent, setMediaRecovery, store, titles, types };
}

const result = (status: string, connected?: boolean) => {
    return {
        type: SET_PRECALL_TEST_RESULTS,
        value: { result: connected === undefined ? undefined : { connected, durationMs: 10000 }, status }
    };
};
const choice = (store: IStore) => store.getState()['features/prejoin'].audioChoice;

describe('prejoin phone audio middleware', () => {
    beforeEach(() => {
        mocks.connect.mockReset();
        mocks.connect.mockImplementation(() => () => Promise.resolve());
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('the pre-call test result', () => {
        it('doesn\'t pick phone audio or arm the in-meeting offer while the prejoin screen shows the result', () => {
            const { store } = setUp();

            store.dispatch(result(PreCallTestStatus.FINISHED, false));

            expect(choice(store)).toBe(PrejoinAudio.COMPUTER);
            expect(store.getState()['features/prejoin'].phoneAudioOffer).toBeUndefined();
        });

        it('arms the in-meeting offer for a result that arrives once the user is joining', () => {
            const { store } = setUp();

            store.dispatch({ type: 'PREJOIN_JOINING_IN_PROGRESS', value: true });
            store.dispatch(result(PreCallTestStatus.FINISHED, false));

            expect(store.getState()['features/prejoin'].phoneAudioOffer).toBe('due');
        });

        it('offers phone audio once admitted, when calls turn out to be blocked while knocking in the lobby', () => {
            const { fixture, sent, store } = setUp({ knocking: true, media: 'failed' });
            const { conference } = fixture['features/base/conference'];

            fixture['features/base/conference'] = {};
            store.dispatch(result(PreCallTestStatus.FINISHED, false));

            expect(store.getState()['features/prejoin'].phoneAudioOffer).toBe('due');

            fixture['features/base/conference'] = { conference };
            fixture['features/lobby'] = { knocking: false };
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(sent.filter(a => a.props?.uid === 'PHONE_AUDIO_OFFER_ID')).toHaveLength(1);
        });
    });

    describe('joining with the chosen audio', () => {
        it('joins with the computer audio as before', () => {
            const { store, types } = setUp();

            store.dispatch(joinWithAudioChoice(PrejoinAudio.COMPUTER));

            expect(mocks.connect).toHaveBeenCalledTimes(1);
            expect(types('UPDATE_CONFIG')).toEqual([]);
            expect(store.getState()['features/prejoin'].phoneAudioPending).toBeUndefined();
        });

        it.each([
            [ 'no audio', PrejoinAudio.NONE, undefined ],
            [ 'dial-in', PrejoinAudio.DIAL_IN, PrejoinAudio.DIAL_IN ],
            [ 'Call me from the meeting', PrejoinAudio.CALL_ME, PrejoinAudio.CALL_ME ]
        ])('joins silent for %s', (_, audio, pending) => {
            const { store, types } = setUp();

            store.dispatch({ type: SET_DIALOUT_NUMBER, value: '2071234567' });
            store.dispatch(joinWithAudioChoice(audio));

            expect(types('UPDATE_CONFIG')[0].config).toEqual({ startSilent: true });
            expect(types(SET_AUDIO_MUTED)).toEqual([ { muted: true, type: SET_AUDIO_MUTED } ]);
            expect(mocks.connect).toHaveBeenCalledTimes(1);
            expect(choice(store)).toBe(audio);
            expect(store.getState()['features/prejoin'].phoneAudioPending).toBe(pending);
        });

        it('lets the guest dial-out dialog call before joining', () => {
            const { store, types } = setUp({ guestDialOut: true });

            store.dispatch({ type: SET_DIALOUT_NUMBER, value: '2071234567' });
            store.dispatch(joinWithAudioChoice(PrejoinAudio.CALL_ME));

            expect(types('SET_JOIN_BY_PHONE_DIALOG_VISIBLITY')[0].value).toBe(true);
            expect(mocks.connect).not.toHaveBeenCalled();
        });

        it.each([
            [ 'joins once the guest call connects', false, 1 ],
            [ 'ignores a guest call that connects after its dialog was closed', true, 0 ]
        ])('%s', async (_, close, joins) => {
            const { store } = setUp({ guestDialOut: true });
            const onSuccess = vi.fn();
            let answer: (status: string) => void = () => undefined;

            mocks.dialOutRequest.mockResolvedValue({});
            mocks.dialOutStatus.mockReturnValue(new Promise(resolve => {
                answer = resolve;
            }));
            store.dispatch(setJoinByPhoneDialogVisiblity(true));
            await store.dispatch(dialOut(onSuccess, vi.fn()));
            close && store.dispatch(setJoinByPhoneDialogVisiblity(false));
            answer('CONNECTED');
            await new Promise(resolve => setTimeout(resolve, 0));

            expect(onSuccess).toHaveBeenCalledTimes(joins);
        });

        it('forgets the phone audio of a guest call that didn\'t go through when joining with the computer', () => {
            const { store } = setUp({ guestDialOut: true });

            store.dispatch({ type: SET_DIALOUT_NUMBER, value: '2071234567' });
            store.dispatch(joinWithAudioChoice(PrejoinAudio.CALL_ME));
            store.dispatch(joinWithAudioChoice(PrejoinAudio.COMPUTER));

            expect(choice(store)).toBe(PrejoinAudio.COMPUTER);
            expect(store.getState()['features/prejoin'].phoneAudioPending).toBeUndefined();
        });

        it('goes back to computer audio when the guest call is closed before joining', () => {
            const { store } = setUp({ guestDialOut: true });

            store.dispatch({ type: SET_DIALOUT_NUMBER, value: '2071234567' });
            store.dispatch(joinWithAudioChoice(PrejoinAudio.CALL_ME));
            store.dispatch(setJoinByPhoneDialogVisiblity(false));

            expect(choice(store)).toBe(PrejoinAudio.COMPUTER);
            expect(store.getState()['features/prejoin'].phoneAudioPending).toBeUndefined();
        });

        it('keeps Call me once the guest call connected and the meeting is joining', () => {
            const { store } = setUp({ guestDialOut: true });

            store.dispatch({ type: SET_DIALOUT_NUMBER, value: '2071234567' });
            store.dispatch(joinWithAudioChoice(PrejoinAudio.CALL_ME));
            store.dispatch(joinConferenceWithoutAudio());
            store.dispatch(setJoinByPhoneDialogVisiblity(false));

            expect(choice(store)).toBe(PrejoinAudio.CALL_ME);
            expect(store.getState()['features/prejoin'].phoneAudioPending).toBe(PrejoinAudio.CALL_ME);
        });

        it('keeps the audio of a join under way, e.g. on Enter in the name while joining', () => {
            const { store } = setUp();

            store.dispatch(joinWithAudioChoice(PrejoinAudio.DIAL_IN));
            store.dispatch(joinWithAudioChoice(PrejoinAudio.COMPUTER));

            expect(mocks.connect).toHaveBeenCalledTimes(1);
            expect(choice(store)).toBe(PrejoinAudio.DIAL_IN);
            expect(store.getState()['features/prejoin'].phoneAudioPending).toBe(PrejoinAudio.DIAL_IN);
        });

        it('does not join to call an empty number', () => {
            const { store } = setUp();

            store.dispatch(joinWithAudioChoice(PrejoinAudio.CALL_ME));

            expect(mocks.connect).not.toHaveBeenCalled();
            expect(choice(store)).toBe(PrejoinAudio.COMPUTER);
            expect(store.getState()['features/prejoin'].phoneAudioPending).toBeUndefined();
        });
    });

    describe('setting up phone audio once joined', () => {
        it('does nothing when no phone audio is pending', () => {
            const { dial, store, titles, types } = setUp();

            store.dispatch(setPrejoinAudioChoice(PrejoinAudio.DIAL_IN));
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(types('OPEN_DIALOG')).toEqual([]);
            expect(titles()).toEqual([]);
            expect(dial).not.toHaveBeenCalled();
        });

        it('shows the dial-in number once, even if the meeting is joined again', () => {
            const { store, types } = setUp();

            store.dispatch(setPhoneAudioPending(PrejoinAudio.DIAL_IN));
            store.dispatch({ type: CONFERENCE_JOINED });
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(types('OPEN_DIALOG')).toHaveLength(1);
        });

        it('follows the audio chosen when joining, not a later change', () => {
            const { store, types } = setUp();

            store.dispatch(setPhoneAudioPending(PrejoinAudio.DIAL_IN));
            store.dispatch(setPrejoinAudioChoice(PrejoinAudio.COMPUTER));
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(types('OPEN_DIALOG')).toHaveLength(1);
        });

        it('says phone audio is unavailable when the meeting has no dial-in', () => {
            const { fixture, store, titles, types } = setUp();

            fixture['features/invite'] = { available: false };
            store.dispatch(setPhoneAudioPending(PrejoinAudio.DIAL_IN));
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(types('OPEN_DIALOG')).toEqual([]);
            expect(titles()).toEqual([ 'prejoin.phoneAudio.unavailable' ]);
        });

        it('leaves the call to the guest dial-out service', () => {
            const { dial, store, titles } = setUp({ guestDialOut: true });

            store.dispatch(setPhoneAudioPending(PrejoinAudio.CALL_ME));
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(dial).not.toHaveBeenCalled();
            expect(titles()).toEqual([ 'prejoin.phoneAudio.title' ]);
        });

        it('shows the dial-in number after joining from the dial-in step of a guest call that failed', () => {
            const { store, titles, types } = setUp({ guestDialOut: true });

            store.dispatch({ type: SET_DIALOUT_NUMBER, value: '2071234567' });
            store.dispatch(joinWithAudioChoice(PrejoinAudio.CALL_ME));
            store.dispatch(joinByDialingIn());
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(choice(store)).toBe(PrejoinAudio.DIAL_IN);
            expect(types('OPEN_DIALOG').map(a => a.name)).toEqual([ 'PhoneDialInDialog' ]);
            expect(titles()).toEqual([]);
        });

        it('joins from the dial-in step as before when phone audio wasn\'t chosen in the join options', () => {
            const { store } = setUp({ guestDialOut: true });

            store.dispatch(joinByDialingIn());

            expect(choice(store)).toBe(PrejoinAudio.COMPUTER);
            expect(store.getState()['features/prejoin'].phoneAudioPending).toBeUndefined();
        });

        it('says the phone stays in the main room when the computer moves to a breakout room', () => {
            const { fixture, store, titles } = setUp();

            store.dispatch(setPhoneAudioPending(PrejoinAudio.DIAL_IN));
            store.dispatch({ type: CONFERENCE_JOINED });
            store.dispatch({ type: CONFERENCE_WILL_LEAVE });
            fixture.breakout = true;
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(titles()).toEqual([ 'prejoin.phoneAudio.mainRoom' ]);

            store.dispatch({ type: CONFERENCE_WILL_LEAVE });
            fixture.breakout = false;
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(titles()).toEqual([ 'prejoin.phoneAudio.mainRoom' ]);
        });

        it('calls the number from the meeting as a moderator', async () => {
            const { dial, store, titles } = setUp();

            store.dispatch({ type: SET_DIALOUT_NUMBER, value: '2071234567' });
            store.dispatch(setPhoneAudioPending(PrejoinAudio.CALL_ME));
            store.dispatch({ type: CONFERENCE_JOINED });
            await Promise.resolve();

            expect(dial).toHaveBeenCalledWith('+442071234567');
            expect(titles()).toEqual([ 'prejoin.phoneAudio.calling' ]);
        });

        it('calls once moderator rights arrive after joining', () => {
            vi.useFakeTimers();

            const { dial, fixture, store } = setUp({ moderator: false });

            store.dispatch(setPhoneAudioPending(PrejoinAudio.CALL_ME));
            store.dispatch({ type: CONFERENCE_JOINED });
            expect(dial).not.toHaveBeenCalled();

            fixture.moderator = true;
            store.dispatch({ participant: { id: 'local', role: 'moderator' }, type: PARTICIPANT_UPDATED });

            expect(dial).toHaveBeenCalledTimes(1);
        });

        it('offers dial-in to a participant who stays without moderator rights', () => {
            vi.useFakeTimers();

            const { dial, store, titles, types } = setUp({ moderator: false });

            store.dispatch(setPhoneAudioPending(PrejoinAudio.CALL_ME));
            store.dispatch({ type: CONFERENCE_JOINED });
            vi.advanceTimersByTime(5000);

            expect(dial).not.toHaveBeenCalled();
            expect(types('OPEN_DIALOG')).toHaveLength(1);
            expect(titles()).toEqual([ 'prejoin.phoneAudio.callFailed' ]);
        });

        it('stops waiting for moderator rights when leaving', () => {
            vi.useFakeTimers();

            const { store, types } = setUp({ moderator: false });

            store.dispatch(setPhoneAudioPending(PrejoinAudio.CALL_ME));
            store.dispatch({ type: CONFERENCE_JOINED });
            store.dispatch({ type: CONFERENCE_WILL_LEAVE });
            vi.advanceTimersByTime(5000);

            expect(types('OPEN_DIALOG')).toEqual([]);
        });

        it('offers dial-in when the meeting has no SIP gateway', () => {
            const { dial, store, titles, types } = setUp({ sip: false });

            store.dispatch(setPhoneAudioPending(PrejoinAudio.CALL_ME));
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(dial).not.toHaveBeenCalled();
            expect(types('OPEN_DIALOG')).toHaveLength(1);
            expect(titles()).toEqual([ 'prejoin.phoneAudio.callFailed' ]);
        });

        it('offers dial-in when the call is refused', async () => {
            const { dial, store, titles, types } = setUp();

            dial.mockImplementation(() => Promise.reject(new Error('forbidden')));
            store.dispatch(setPhoneAudioPending(PrejoinAudio.CALL_ME));
            store.dispatch({ type: CONFERENCE_JOINED });
            await new Promise(resolve => setTimeout(resolve));

            expect(types('OPEN_DIALOG')).toHaveLength(1);
            expect(titles()).toEqual([ 'prejoin.phoneAudio.callFailed' ]);
        });
    });
    describe('media recovery on phone audio', () => {
        it('keeps restarting, without reloading, for phone audio chosen on the prejoin screen', () => {
            const { setMediaRecovery, store } = setUp();

            store.dispatch(setPhoneAudioPending(PrejoinAudio.DIAL_IN));
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(setMediaRecovery).toHaveBeenCalledWith('restart-only');
            expect(store.getState()['features/prejoin'].phoneAudioActive).toBe(true);
        });

        it('stops recovering and hides the connectivity notification when switching in the meeting', async () => {
            const { dial, setMediaRecovery, store, types } = setUp();

            store.dispatch({ type: SET_DIALOUT_NUMBER, value: '2071234567' });
            store.dispatch(switchToPhoneAudio(PrejoinAudio.CALL_ME));
            await Promise.resolve();

            expect(setMediaRecovery).toHaveBeenCalledWith('none');
            expect(types('HIDE_NOTIFICATION').map(a => a.uid)).toContain('MEDIA_CONNECTIVITY');
            expect(store.getState()['features/prejoin'].phoneAudioActive).toBe(true);
            expect(dial).toHaveBeenCalledWith('+442071234567');
        });

        it('calls the phone once, however often the switch is confirmed', async () => {
            const { dial, store } = setUp();

            store.dispatch({ type: SET_DIALOUT_NUMBER, value: '2071234567' });
            store.dispatch(switchToPhoneAudio(PrejoinAudio.CALL_ME));
            store.dispatch(switchToPhoneAudio(PrejoinAudio.CALL_ME));
            await Promise.resolve();

            expect(dial).toHaveBeenCalledTimes(1);
        });

        it('waits for moderator rights once, however often the switch is confirmed', () => {
            vi.useFakeTimers();

            const { dial, fixture, store, types } = setUp({ moderator: false });

            store.dispatch(switchToPhoneAudio(PrejoinAudio.CALL_ME));
            store.dispatch(switchToPhoneAudio(PrejoinAudio.CALL_ME));
            fixture.moderator = true;
            store.dispatch({ participant: { id: 'local', role: 'moderator' }, type: PARTICIPANT_UPDATED });
            vi.advanceTimersByTime(5000);

            expect(dial).toHaveBeenCalledTimes(1);
            expect(types('OPEN_DIALOG')).toEqual([]);
        });

        it.each([
            [ 'chosen on the prejoin screen', 'restart-only', (store: IStore) => {
                store.dispatch(setPrejoinAudioChoice(PrejoinAudio.DIAL_IN));
                store.dispatch(setPhoneAudioPending(PrejoinAudio.DIAL_IN));
                store.dispatch({ type: CONFERENCE_JOINED });
            } ],
            [ 'switched to in the meeting', 'none', (store: IStore) => {
                store.dispatch({ type: CONFERENCE_JOINED });
                store.dispatch(switchToPhoneAudio(PrejoinAudio.DIAL_IN));
            } ]
        ])('recovers the next conference, e.g. a breakout room, as the first one for phone audio %s',
            (_, recovery, start) => {
                const { setMediaRecovery, store } = setUp();

                start(store);
                store.dispatch({ type: CONFERENCE_WILL_LEAVE });
                store.dispatch({ type: CONFERENCE_JOINED });

                expect(setMediaRecovery.mock.calls).toEqual([ [ recovery ], [ recovery ] ]);
            });
    });

    describe('offering phone audio after joining', () => {
        const join = (store: IStore) => {
            store.dispatch({ type: 'SET_PREJOIN_PAGE_VISIBILITY', value: false });
            store.dispatch({ type: CONFERENCE_JOINED });
        };
        const offers = (sent: AnyAction[]) => sent.filter(a => a.props?.uid === 'PHONE_AUDIO_OFFER_ID');

        it('offers it once audio and video fail to connect, after calls were found blocked', () => {
            const { connectivity, sent, store, types } = setUp();

            join(store);
            store.dispatch(result(PreCallTestStatus.FINISHED, false));
            connectivity('at-risk');
            expect(offers(sent)).toEqual([]);

            connectivity('failed');
            connectivity('failed');
            store.dispatch(result(PreCallTestStatus.FINISHED, false));

            expect(offers(sent)).toHaveLength(1);
            expect(offers(sent)[0].props.titleKey).toBe('prejoin.connection.blocked.title');
            expect(types('HIDE_NOTIFICATION').map(a => a.uid)).toEqual([ 'MEDIA_CONNECTIVITY' ]);
        });

        it('withdraws it once audio and video connect, and offers it again if they fail', () => {
            const { connectivity, sent, store, types } = setUp({ media: 'failed' });

            join(store);
            store.dispatch(result(PreCallTestStatus.FINISHED, false));
            connectivity('good');

            expect(types('HIDE_NOTIFICATION').map(a => a.uid)).toEqual([ 'MEDIA_CONNECTIVITY', 'PHONE_AUDIO_OFFER_ID' ]);
            expect(types('HIDE_DIALOG').map(a => a.name)).toEqual([ 'PhoneAudioDialog' ]);

            connectivity('failed');

            expect(offers(sent)).toHaveLength(2);
        });

        it('withdraws it when the conference ends, and offers it in the next one once audio and video fail', () => {
            const { connectivity, fixture, sent, store, types } = setUp({ media: 'failed' });

            join(store);
            store.dispatch(result(PreCallTestStatus.FINISHED, false));
            store.dispatch({ type: CONFERENCE_WILL_LEAVE });
            fixture.media = undefined;
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(types('HIDE_NOTIFICATION').map(a => a.uid)).toEqual([ 'MEDIA_CONNECTIVITY', 'PHONE_AUDIO_OFFER_ID' ]);
            expect(offers(sent)).toHaveLength(1);

            connectivity('failed');

            expect(offers(sent)).toHaveLength(2);
        });

        it('offers it on joining when the result came while joining and audio and video failed', () => {
            const { fixture, sent, store } = setUp({ media: 'failed' });
            const { conference } = fixture['features/base/conference'];

            fixture['features/base/conference'] = {};
            store.dispatch({ type: 'SET_PREJOIN_PAGE_VISIBILITY', value: false });
            store.dispatch(result(PreCallTestStatus.FINISHED, false));
            expect(offers(sent)).toEqual([]);

            fixture['features/base/conference'] = { conference };
            store.dispatch({ type: CONFERENCE_JOINED });

            expect(offers(sent)).toHaveLength(1);
        });

        it('doesn\'t offer it again for a result the prejoin screen already showed', () => {
            const { sent, store } = setUp({ media: 'failed' });

            store.dispatch(result(PreCallTestStatus.FINISHED, false));
            store.dispatch(setPrejoinAudioChoice(PrejoinAudio.COMPUTER));
            join(store);

            expect(offers(sent)).toEqual([]);
        });

        it.each([
            [ 'audio and video connected', { media: 'good' } ],
            [ 'only over TCP', { media: 'degraded' } ],
            [ 'audio and video still connecting', { media: 'at-risk' } ],
            [ 'no dial-in', { dialIn: false, media: 'failed' } ],
            [ 'the audio choice disabled', { disableAudioChoice: true, media: 'failed' } ],
            [ 'a lib-jitsi-meet that can\'t stay in the meeting', { media: 'failed', mediaRecovery: false } ]
        ])('doesn\'t offer it with %s', (_, options) => {
            const { sent, store } = setUp(options);

            join(store);
            store.dispatch(result(PreCallTestStatus.FINISHED, false));

            expect(offers(sent)).toEqual([]);
        });

        it('doesn\'t offer it to a user who joined without audio', () => {
            const { sent, store } = setUp({ media: 'failed' });

            store.dispatch(setPrejoinAudioChoice(PrejoinAudio.NONE));
            join(store);
            store.dispatch(result(PreCallTestStatus.FINISHED, false));

            expect(offers(sent)).toEqual([]);
        });

        it('lets the user choose Call me or dial-in where the meeting can call out', () => {
            const { sent, store, types } = setUp({ media: 'failed' });

            join(store);
            store.dispatch(result(PreCallTestStatus.FINISHED, false));

            expect(offers(sent)[0].props.customActionHandler[0]()).toBe(true);
            expect(types('OPEN_DIALOG').map(a => a.name)).toEqual([ 'PhoneAudioDialog' ]);
        });

        it('goes straight to dial-in where the meeting can\'t call out', () => {
            const { sent, setMediaRecovery, store, types } = setUp({ media: 'failed', outboundCall: false });

            join(store);
            store.dispatch(result(PreCallTestStatus.FINISHED, false));
            offers(sent)[0].props.customActionHandler[0]();

            expect(types('OPEN_DIALOG').map(a => a.name)).toEqual([ 'PhoneDialInDialog' ]);
            expect(setMediaRecovery).toHaveBeenCalledWith('none');
        });

        it('goes straight to dial-in for a participant who isn\'t a moderator, as only moderators can call out', () => {
            const { sent, store, types } = setUp({ media: 'failed', moderator: false });

            join(store);
            store.dispatch(result(PreCallTestStatus.FINISHED, false));
            offers(sent)[0].props.customActionHandler[0]();

            expect(types('OPEN_DIALOG').map(a => a.name)).toEqual([ 'PhoneDialInDialog' ]);
        });
    });
});
