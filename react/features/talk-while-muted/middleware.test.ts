import { beforeEach, describe, expect, it, vi } from 'vitest';

import '../base/participants/testMocks';
import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../base/app/actionTypes';
import { CONFERENCE_JOINED } from '../base/conference/actionTypes';
import { IGUMPendingState } from '../base/media/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

import { TALK_WHILE_MUTED_SOUND_ID } from './constants';
import './middleware';

vi.mock('../base/redux/MiddlewareRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceEvents: {
        TALK_WHILE_MUTED: 'talk-while-muted',
        TRACK_MUTE_CHANGED: 'track-mute-changed'
    }
}));
vi.mock('../base/media/actions', () => ({
    setAudioMuted: (muted: boolean) => ({
        muted,
        type: 'SET_AUDIO_MUTED'
    })
}));
vi.mock('../base/participants/actions', () => ({
    raiseHand: (enabled: boolean) => ({
        enabled,
        type: 'RAISE_HAND'
    })
}));
vi.mock('../base/sounds/actions', () => ({
    playSound: (id: string) => ({
        id,
        type: 'PLAY_SOUND'
    }),
    registerSound: (id: string) => ({
        id,
        type: 'REGISTER_SOUND'
    }),
    unregisterSound: (id: string) => ({
        id,
        type: 'UNREGISTER_SOUND'
    })
}));
vi.mock('../notifications/actions', () => ({
    hideNotification: (uid: string) => ({
        type: 'HIDE_NOTIFICATION',
        uid
    }),
    showNotification: (props: object) => ({
        ...props,
        type: 'SHOW_NOTIFICATION'
    })
}));

const middleware = vi.mocked(MiddlewareRegistry.register).mock.lastCall?.[0] as Function;

const createState = ({ audio = {}, moderation = {}, sounds = false, uid }: {
    audio?: object;
    moderation?: object;
    sounds?: boolean;
    uid?: string;
} = {}) => ({
    'features/av-moderation': moderation,
    'features/base/config': {},
    'features/base/media': {
        audio: {
            available: true,
            gumPending: IGUMPendingState.NONE,
            muted: true,
            unmuteBlocked: false,
            ...audio
        }
    },
    'features/base/participants': {
        local: {
            id: 'local',
            local: true
        },
        remote: new Map()
    },
    'features/base/settings': { soundsTalkWhileMuted: sounds },
    'features/talk-while-muted': { currentNotificationUid: uid }
});

describe('talk-while-muted/middleware', () => {
    let dispatch: ReturnType<typeof vi.fn>;
    let handlers: Record<string, Function>;
    let shownUid: string | undefined;
    let state: ReturnType<typeof createState>;

    const run = (action: object) => {
        const next = vi.fn(a => a);

        expect(middleware({
            dispatch,
            getState: () => state
        })(next)(action)).toBe(action);
        expect(next).toHaveBeenCalledExactlyOnceWith(action);
    };
    const getDispatched = () => dispatch.mock.calls.map(([ action ]) => action);
    const join = (options?: Parameters<typeof createState>[0]) => {
        state = createState(options);
        run({
            conference: {
                on: (event: string, handler: Function) => {
                    handlers[event] = handler;
                }
            },
            type: CONFERENCE_JOINED
        });
    };

    beforeEach(() => {
        handlers = {};
        shownUid = 'uid-1';
        state = createState();
        dispatch = vi.fn(action => action.type === 'SHOW_NOTIFICATION' && shownUid ? { uid: shownUid } : undefined);
    });

    it('registers the sound while the app is mounted', () => {
        run({ type: APP_WILL_MOUNT });
        run({ type: APP_WILL_UNMOUNT });

        expect(getDispatched()).toStrictEqual([
            {
                id: TALK_WHILE_MUTED_SOUND_ID,
                type: 'REGISTER_SOUND'
            },
            {
                id: TALK_WHILE_MUTED_SOUND_ID,
                type: 'UNREGISTER_SOUND'
            }
        ]);
    });

    describe('when the local participant talks while muted', () => {
        it('offers to unmute and remembers the notification', () => {
            join();
            handlers['talk-while-muted']();

            const [ notification, ...others ] = getDispatched();

            expect(notification).toMatchObject({
                customActionNameKey: [ 'notify.unmute' ],
                titleKey: 'toolbar.talkWhileMutedPopup',
                type: 'SHOW_NOTIFICATION'
            });
            expect(others).toStrictEqual([ expect.objectContaining({ uid: 'uid-1' }) ]);

            notification.customActionHandler[0]();
            expect(dispatch).toHaveBeenLastCalledWith({
                muted: false,
                type: 'SET_AUDIO_MUTED'
            });
        });

        it('offers to raise the hand when the moderator does not allow to unmute', () => {
            join({ moderation: { audioModerationEnabled: true } });
            handlers['talk-while-muted']();

            const [ notification ] = getDispatched();

            expect(notification.customActionNameKey).toStrictEqual([ 'notify.raiseHandAction' ]);

            notification.customActionHandler[0]();
            expect(dispatch).toHaveBeenLastCalledWith({
                enabled: true,
                type: 'RAISE_HAND'
            });
        });

        it('offers to unmute again once the moderator approved it', () => {
            join({
                moderation: {
                    audioModerationEnabled: true,
                    audioUnmuteApproved: true
                }
            });
            handlers['talk-while-muted']();

            expect(getDispatched()[0].customActionNameKey).toStrictEqual([ 'notify.unmute' ]);
        });

        it.each([
            [ 'there is no microphone', { available: false } ],
            [ 'unmuting is blocked', { unmuteBlocked: true } ],
            [ 'an unmute is pending', { gumPending: IGUMPendingState.PENDING_UNMUTE } ]
        ])('stays silent when %s', (_, audio) => {
            join({
                audio,
                sounds: true
            });
            handlers['talk-while-muted']();

            expect(dispatch).not.toHaveBeenCalled();
        });

        it.each([
            [ true, 1 ],
            [ false, 0 ]
        ])('respects the sound setting %s', (sounds, times) => {
            join({ sounds });
            handlers['talk-while-muted']();

            expect(getDispatched().filter(({ type }) => type === 'PLAY_SOUND')).toHaveLength(times);
        });

        it('uses the state from the time of the event and not of the join', () => {
            join();
            state = createState({ audio: { available: false } });
            handlers['talk-while-muted']();

            expect(dispatch).not.toHaveBeenCalled();
        });

        it('does not remember a notification which was not shown', () => {
            shownUid = undefined;
            join();
            handlers['talk-while-muted']();

            expect(getDispatched().map(({ type }) => type)).toStrictEqual([ 'SHOW_NOTIFICATION' ]);
        });
    });

    describe('when a track is muted or unmuted', () => {
        const createTrack = ({ audio = true, local = true, muted = false } = {}) => ({
            isAudioTrack: () => audio,
            isLocal: () => local,
            isMuted: () => muted
        });

        it('hides the notification once the local audio is unmuted', () => {
            join({ uid: 'uid-1' });
            handlers['track-mute-changed'](createTrack());

            expect(getDispatched()).toStrictEqual([
                {
                    type: 'HIDE_NOTIFICATION',
                    uid: 'uid-1'
                },
                expect.objectContaining({ uid: undefined })
            ]);
        });

        it.each([
            [ 'the local audio is muted', { muted: true } ],
            [ 'the track is remote', { local: false } ],
            [ 'the track is a video', { audio: false } ]
        ])('keeps the notification when %s', (_, track) => {
            join({ uid: 'uid-1' });
            handlers['track-mute-changed'](createTrack(track));

            expect(dispatch).not.toHaveBeenCalled();
        });

        it('does nothing without a notification', () => {
            join();
            handlers['track-mute-changed'](createTrack());

            expect(dispatch).not.toHaveBeenCalled();
        });
    });
});
