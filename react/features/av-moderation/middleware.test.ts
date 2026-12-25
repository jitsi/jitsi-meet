import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    capturedMiddleware,
    capturedListener,
    capturedListeners,
    mockMuteLocal,
    mockShowNotification,
    mockHideNotification,
    mockPlaySound,
    mockRegisterSound,
    mockUnregisterSound,
    mockRaiseHand,
    mockIsAudioMuted,
    mockIsVideoMuted,
    mockIsScreenshareMuted,
    mockIsSharingScreen,
    mockGetLocalParticipant,
    mockHasRaisedHand
} = vi.hoisted(() => ({
    capturedMiddleware: { current: undefined as unknown as (store: unknown) => (next: unknown) => (action: unknown) => unknown },
    capturedListener: {
        current: undefined as unknown as {
            listener: (conference: unknown, store: unknown, previousConference: unknown) => void;
            selector: (state: unknown) => unknown;
        }
    },
    capturedListeners: [] as Array<{
        listener: (selection: unknown, store: unknown, previousSelection: unknown) => void;
        selector: (state: unknown) => unknown;
    }>,
    mockMuteLocal: vi.fn((muted: boolean, mediaType: string) => ({ type: 'MUTE_LOCAL', muted, mediaType })),
    mockShowNotification: vi.fn((props: unknown, timeout: unknown) => ({ type: 'SHOW_NOTIFICATION', props, timeout })),
    mockHideNotification: vi.fn((uid: string) => ({ type: 'HIDE_NOTIFICATION', uid })),
    mockPlaySound: vi.fn((id: string) => ({ type: 'PLAY_SOUND', id })),
    mockRegisterSound: vi.fn((id: string, file: unknown) => ({ type: 'REGISTER_SOUND', id, file })),
    mockUnregisterSound: vi.fn((id: string) => ({ type: 'UNREGISTER_SOUND', id })),
    mockRaiseHand: vi.fn((enabled: boolean) => ({ type: 'RAISE_HAND', enabled })),
    mockIsAudioMuted: vi.fn(() => false),
    mockIsVideoMuted: vi.fn(() => false),
    mockIsScreenshareMuted: vi.fn(() => false),
    mockIsSharingScreen: vi.fn(() => false),
    mockGetLocalParticipant: vi.fn(() => ({ id: 'local-1' })),
    mockHasRaisedHand: vi.fn(() => false)
}));

vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (mw: (store: unknown) => (next: unknown) => (action: unknown) => unknown) => {
            capturedMiddleware.current = mw;
        }
    }
}));

vi.mock('../base/redux/StateListenerRegistry', () => ({
    default: {
        register: (
                selector: (state: unknown) => unknown,
                listener: (conference: unknown, store: unknown, previousConference: unknown) => void
        ) => {
            capturedListener.current = { selector, listener };
            capturedListeners.push(capturedListener.current);
        }
    }
}));

vi.mock('../base/sounds/actions', () => ({
    playSound: mockPlaySound,
    registerSound: mockRegisterSound,
    unregisterSound: mockUnregisterSound
}));

vi.mock('../notifications/actions', () => ({
    showNotification: mockShowNotification,
    hideNotification: mockHideNotification
}));

vi.mock('../video-menu/actions.any', () => ({
    muteLocal: mockMuteLocal
}));

vi.mock('../base/media/functions', () => ({
    isAudioMuted: mockIsAudioMuted,
    isVideoMuted: mockIsVideoMuted,
    isScreenshareMuted: mockIsScreenshareMuted
}));

vi.mock('../base/tracks/functions', () => ({
    isLocalVideoTrackDesktop: mockIsSharingScreen
}));

vi.mock('../base/participants/actions', () => ({
    raiseHand: mockRaiseHand
}));

vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: mockGetLocalParticipant,
    hasRaisedHand: mockHasRaisedHand
}));

vi.mock('../base/conference/functions', () => ({
    getConferenceState: (s: Record<string, unknown>) => s['features/base/conference']
}));

vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiConferenceEvents: {
        AV_MODERATION_APPROVED: 'av_moderation.approved',
        AV_MODERATION_REJECTED: 'av_moderation.rejected',
        AV_MODERATION_CHANGED: 'av_moderation.changed',
        AV_MODERATION_PARTICIPANT_APPROVED: 'av_moderation.participant_approved',
        AV_MODERATION_PARTICIPANT_REJECTED: 'av_moderation.participant_rejected'
    }
}));

import { APP_WILL_MOUNT, APP_WILL_UNMOUNT } from '../base/app/actionTypes';
import { JitsiConferenceEvents } from '../base/lib-jitsi-meet';
import { MEDIA_TYPE as TRACK_MEDIA_TYPE } from '../base/media/constants';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';

import {
    DISABLE_MODERATION,
    ENABLE_MODERATION,
    LOCAL_PARTICIPANT_APPROVED,
    LOCAL_PARTICIPANT_MODERATION_NOTIFICATION,
    LOCAL_PARTICIPANT_REJECTED,
    PARTICIPANT_APPROVED,
    PARTICIPANT_REJECTED,
    REQUEST_DISABLE_AUDIO_MODERATION,
    REQUEST_DISABLE_DESKTOP_MODERATION,
    REQUEST_DISABLE_VIDEO_MODERATION,
    REQUEST_ENABLE_AUDIO_MODERATION,
    REQUEST_ENABLE_DESKTOP_MODERATION,
    REQUEST_ENABLE_VIDEO_MODERATION
} from './actionTypes';
import {
    disableModeration,
    enableModeration,
    localParticipantApproved,
    localParticipantRejected,
    participantApproved,
    participantRejected
} from './actions';
import {
    ASKED_TO_UNMUTE_NOTIFICATION_ID,
    ASKED_TO_UNMUTE_SOUND_ID,
    AUDIO_MODERATION_NOTIFICATION_ID,
    DESKTOP_MODERATION_NOTIFICATION_ID,
    MEDIA_TYPE,
    VIDEO_MODERATION_NOTIFICATION_ID
} from './constants';
import { ASKED_TO_UNMUTE_FILE } from './sounds';
import './middleware';

describe('av-moderation middleware', () => {
    let dispatch: ReturnType<typeof vi.fn>;
    let next: ReturnType<typeof vi.fn>;
    let mockConference: {
        disableAVModeration: ReturnType<typeof vi.fn>;
        enableAVModeration: ReturnType<typeof vi.fn>;
        on: ReturnType<typeof vi.fn>;
    };
    let state: Record<string, unknown>;

    beforeEach(() => {
        vi.clearAllMocks();
        dispatch = vi.fn();
        next = vi.fn((action: unknown) => action);
        mockConference = {
            enableAVModeration: vi.fn(),
            disableAVModeration: vi.fn(),
            on: vi.fn()
        };
        state = {
            'features/base/conference': {
                conference: mockConference
            },
            'features/av-moderation': {
                audioUnmuteApproved: false,
                videoUnmuteApproved: false,
                desktopUnmuteApproved: false
            },
            'features/notifications': {
                notifications: []
            }
        };
        mockIsAudioMuted.mockReturnValue(false);
        mockIsVideoMuted.mockReturnValue(false);
        mockIsScreenshareMuted.mockReturnValue(false);
        mockIsSharingScreen.mockReturnValue(false);
        mockGetLocalParticipant.mockReturnValue({ id: 'local-1' });
        mockHasRaisedHand.mockReturnValue(false);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const invokeMiddleware = (action: unknown) =>
        capturedMiddleware.current({ dispatch, getState: () => state })(next)(action);

    describe('action handling', () => {
        it('registers and unregisters the asked-to-unmute sound on mount/unmount', () => {
            invokeMiddleware({ type: APP_WILL_MOUNT });
            expect(dispatch).toHaveBeenCalledWith(mockRegisterSound(ASKED_TO_UNMUTE_SOUND_ID, ASKED_TO_UNMUTE_FILE));

            invokeMiddleware({ type: APP_WILL_UNMOUNT });
            expect(dispatch).toHaveBeenCalledWith(mockUnregisterSound(ASKED_TO_UNMUTE_SOUND_ID));
        });

        it.each([
            [ MEDIA_TYPE.AUDIO, 'notify.moderationInEffectTitle', AUDIO_MODERATION_NOTIFICATION_ID ],
            [ MEDIA_TYPE.VIDEO, 'notify.moderationInEffectVideoTitle', VIDEO_MODERATION_NOTIFICATION_ID ],
            [ MEDIA_TYPE.DESKTOP, 'notify.moderationInEffectCSTitle', DESKTOP_MODERATION_NOTIFICATION_ID ]
        ] as const)('shows moderation notification for %s and raises hand if not raised', (mediaType, titleKey, uid) => {
            mockHasRaisedHand.mockReturnValue(false);

            invokeMiddleware({ type: LOCAL_PARTICIPANT_MODERATION_NOTIFICATION, mediaType });

            expect(dispatch).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'SHOW_NOTIFICATION',
                    props: expect.objectContaining({
                        customActionNameKey: [ 'notify.raiseHandAction' ],
                        titleKey,
                        uid
                    }),
                    timeout: NOTIFICATION_TIMEOUT_TYPE.MEDIUM
                })
            );

            const notificationProps = mockShowNotification.mock.calls[0][0] as {
                customActionHandler: Array<() => void>;
            };

            notificationProps.customActionHandler[0]();
            expect(dispatch).toHaveBeenCalledWith(mockRaiseHand(true));
            expect(dispatch).toHaveBeenCalledWith(mockHideNotification(uid));
        });

        it('does not raise hand again if already raised when notification action is clicked', () => {
            mockHasRaisedHand.mockReturnValue(true);

            invokeMiddleware({ type: LOCAL_PARTICIPANT_MODERATION_NOTIFICATION, mediaType: MEDIA_TYPE.AUDIO });

            const notificationProps = mockShowNotification.mock.calls[0][0] as {
                customActionHandler: Array<() => void>;
            };

            notificationProps.customActionHandler[0]();
            expect(mockHasRaisedHand).toHaveBeenCalledWith({ id: 'local-1' });
            expect(dispatch).not.toHaveBeenCalledWith(mockRaiseHand(true));
            expect(dispatch).toHaveBeenCalledWith(mockHideNotification(AUDIO_MODERATION_NOTIFICATION_ID));
        });

        it.each([
            [ REQUEST_ENABLE_AUDIO_MODERATION, 'enableAVModeration', MEDIA_TYPE.AUDIO ],
            [ REQUEST_ENABLE_VIDEO_MODERATION, 'enableAVModeration', MEDIA_TYPE.VIDEO ],
            [ REQUEST_ENABLE_DESKTOP_MODERATION, 'enableAVModeration', MEDIA_TYPE.DESKTOP ],
            [ REQUEST_DISABLE_AUDIO_MODERATION, 'disableAVModeration', MEDIA_TYPE.AUDIO ],
            [ REQUEST_DISABLE_VIDEO_MODERATION, 'disableAVModeration', MEDIA_TYPE.VIDEO ],
            [ REQUEST_DISABLE_DESKTOP_MODERATION, 'disableAVModeration', MEDIA_TYPE.DESKTOP ]
        ] as const)('forwards %s to conference.%s(%s)', (type, method, mediaType) => {
            invokeMiddleware({ type });
            expect(mockConference[method]).toHaveBeenCalledWith(mediaType);
        });

        it.each([
            REQUEST_ENABLE_AUDIO_MODERATION,
            REQUEST_ENABLE_VIDEO_MODERATION,
            REQUEST_ENABLE_DESKTOP_MODERATION,
            REQUEST_DISABLE_AUDIO_MODERATION,
            REQUEST_DISABLE_VIDEO_MODERATION,
            REQUEST_DISABLE_DESKTOP_MODERATION
        ])('does not throw for %s when conference is missing', type => {
            state['features/base/conference'] = {};
            const action = { type };

            expect(() => invokeMiddleware(action)).not.toThrow();
            expect(next).toHaveBeenCalledWith(action);
        });

        it.each([
            [ ENABLE_MODERATION, { mediaType: MEDIA_TYPE.AUDIO }, 'notifyModerationChanged', [ MEDIA_TYPE.AUDIO, true ] ],
            [ ENABLE_MODERATION, { mediaType: MEDIA_TYPE.VIDEO }, 'notifyModerationChanged', [ MEDIA_TYPE.VIDEO, true ] ],
            [ DISABLE_MODERATION, { mediaType: MEDIA_TYPE.VIDEO }, 'notifyModerationChanged', [ MEDIA_TYPE.VIDEO, false ] ],
            [ DISABLE_MODERATION, { mediaType: MEDIA_TYPE.DESKTOP }, 'notifyModerationChanged', [ MEDIA_TYPE.DESKTOP, false ] ],
            [ LOCAL_PARTICIPANT_APPROVED, { mediaType: MEDIA_TYPE.AUDIO }, 'notifyParticipantApproved', [ 'local-1', MEDIA_TYPE.AUDIO ] ],
            [ LOCAL_PARTICIPANT_APPROVED, { mediaType: MEDIA_TYPE.DESKTOP }, 'notifyParticipantApproved', [ 'local-1', MEDIA_TYPE.DESKTOP ] ],
            [ PARTICIPANT_APPROVED, { id: 'p-1', mediaType: MEDIA_TYPE.VIDEO }, 'notifyParticipantApproved', [ 'p-1', MEDIA_TYPE.VIDEO ] ],
            [ PARTICIPANT_APPROVED, { id: 'p-1', mediaType: MEDIA_TYPE.AUDIO }, 'notifyParticipantApproved', [ 'p-1', MEDIA_TYPE.AUDIO ] ],
            [ LOCAL_PARTICIPANT_REJECTED, { mediaType: MEDIA_TYPE.DESKTOP }, 'notifyParticipantRejected', [ 'local-1', MEDIA_TYPE.DESKTOP ] ],
            [ LOCAL_PARTICIPANT_REJECTED, { mediaType: MEDIA_TYPE.AUDIO }, 'notifyParticipantRejected', [ 'local-1', MEDIA_TYPE.AUDIO ] ],
            [ PARTICIPANT_REJECTED, { id: 'p-2', mediaType: MEDIA_TYPE.DESKTOP }, 'notifyParticipantRejected', [ 'p-2', MEDIA_TYPE.DESKTOP ] ],
            [ PARTICIPANT_REJECTED, { id: 'p-2', mediaType: MEDIA_TYPE.VIDEO }, 'notifyParticipantRejected', [ 'p-2', MEDIA_TYPE.VIDEO ] ]
        ] as const)('notifies APP.API.%s for %s when APP is defined', (type, payload, method, expectedArgs) => {
            const mockAPI = {
                notifyModerationChanged: vi.fn(),
                notifyParticipantApproved: vi.fn(),
                notifyParticipantRejected: vi.fn()
            };

            vi.stubGlobal('APP', { API: mockAPI });

            invokeMiddleware({ type, ...payload });
            expect(mockAPI[method]).toHaveBeenCalledWith(...expectedArgs);
        });

        it.each([
            [ ENABLE_MODERATION, { mediaType: MEDIA_TYPE.AUDIO } ],
            [ DISABLE_MODERATION, { mediaType: MEDIA_TYPE.VIDEO } ],
            [ LOCAL_PARTICIPANT_APPROVED, { mediaType: MEDIA_TYPE.AUDIO } ],
            [ PARTICIPANT_APPROVED, { id: 'p-1', mediaType: MEDIA_TYPE.VIDEO } ],
            [ LOCAL_PARTICIPANT_REJECTED, { mediaType: MEDIA_TYPE.DESKTOP } ],
            [ PARTICIPANT_REJECTED, { id: 'p-2', mediaType: MEDIA_TYPE.DESKTOP } ]
        ] as const)('does not throw for %s when APP is undefined and still calls next', (type, payload) => {
            vi.stubGlobal('APP', undefined);
            const action = { type, ...payload };

            expect(() => invokeMiddleware(action)).not.toThrow();
            expect(next).toHaveBeenCalledWith(action);
        });

        it('passes action to next and returns its result', () => {
            const action = { type: 'UNKNOWN_ACTION' };

            next.mockReturnValue('next-result');
            expect(invokeMiddleware(action)).toBe('next-result');
            expect(next).toHaveBeenCalledWith(action);
        });
    });

    describe('conference StateListenerRegistry', () => {
        const registerConferenceListeners = () => {
            const handlers: Record<string, (arg: unknown) => void> = {};

            mockConference.on.mockImplementation((event: string, handler: (arg: unknown) => void) => {
                handlers[event] = handler;
            });

            capturedListener.current.listener(mockConference, { dispatch, getState: () => state }, undefined);

            return handlers;
        };

        it('does not attach listeners if conference is missing', () => {
            expect(capturedListener.current.selector(state)).toBe(mockConference);
            capturedListener.current.listener(undefined, { dispatch, getState: () => state }, undefined);

            expect(mockConference.on).not.toHaveBeenCalled();
        });

        it('attaches listeners once to a conference that directly replaces another', () => {
            const store = { dispatch, getState: () => state };
            const replacement = { on: vi.fn() };

            capturedListener.current.listener(mockConference, store, undefined);
            capturedListener.current.listener(replacement, store, mockConference);
            expect(replacement.on).toHaveBeenCalledTimes(5);

            capturedListener.current.listener(undefined, store, replacement);
            capturedListener.current.listener(mockConference, store, undefined);
            expect(mockConference.on).toHaveBeenCalledTimes(5);
        });

        it.each([
            [ 'left', undefined ],
            [ 'replaced', { on: vi.fn() } ]
        ])('ignores events from a conference that was %s', (_label, current) => {
            const handlers = registerConferenceListeners();
            const event = { enabled: true, mediaType: MEDIA_TYPE.AUDIO, participant: { _id: 'p-1' } };

            state['features/base/conference'] = { conference: current };
            expect(Object.keys(handlers)).toHaveLength(5);
            Object.values(handlers).forEach(handler => handler(event));

            expect(dispatch).not.toHaveBeenCalled();
        });

        it.each([
            MEDIA_TYPE.AUDIO,
            MEDIA_TYPE.VIDEO,
            MEDIA_TYPE.DESKTOP
        ])('omits unmute actions when %s is already unmuted', mediaType => {
            const handlers = registerConferenceListeners();

            handlers[JitsiConferenceEvents.AV_MODERATION_APPROVED]({ mediaType });

            expect(dispatch).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'SHOW_NOTIFICATION',
                    props: expect.objectContaining({
                        customActionNameKey: [],
                        customActionHandler: []
                    }),
                    timeout: NOTIFICATION_TIMEOUT_TYPE.STICKY
                })
            );
        });

        it.each([
            [ MEDIA_TYPE.VIDEO, 'audioUnmuteApproved', () => mockIsAudioMuted.mockReturnValue(true), () => mockIsVideoMuted.mockReturnValue(true), [ 'notify.unmute', 'notify.unmuteVideo' ] ],
            [ MEDIA_TYPE.AUDIO, 'videoUnmuteApproved', () => mockIsVideoMuted.mockReturnValue(true), () => mockIsAudioMuted.mockReturnValue(true), [ 'notify.unmute', 'notify.unmuteVideo' ] ],
            [ MEDIA_TYPE.AUDIO, 'desktopUnmuteApproved', () => mockIsScreenshareMuted.mockReturnValue(true), () => mockIsAudioMuted.mockReturnValue(true), [ 'notify.unmute', 'notify.unmuteScreen' ] ]
        ] as const)('on %s approval also offers unmute for the type flagged by %s', (approvedType, flag, muteOther, muteCurrent, expectedKeys) => {
            const handlers = registerConferenceListeners();

            (state['features/av-moderation'] as Record<string, boolean>)[flag] = true;
            muteOther();
            muteCurrent();

            handlers[JitsiConferenceEvents.AV_MODERATION_APPROVED]({ mediaType: approvedType });

            expect(dispatch).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'SHOW_NOTIFICATION',
                    props: expect.objectContaining({
                        customActionNameKey: [ ...expectedKeys ]
                    }),
                    timeout: NOTIFICATION_TIMEOUT_TYPE.STICKY
                })
            );
        });

        it.each([
            [ MEDIA_TYPE.VIDEO, 'audio', () => mockIsAudioMuted.mockReturnValue(true), () => mockIsVideoMuted.mockReturnValue(true), 'notify.unmuteVideo' ],
            [ MEDIA_TYPE.AUDIO, 'video', () => mockIsVideoMuted.mockReturnValue(true), () => mockIsAudioMuted.mockReturnValue(true), 'notify.unmute' ],
            [ MEDIA_TYPE.AUDIO, 'screen', () => mockIsScreenshareMuted.mockReturnValue(true), () => mockIsAudioMuted.mockReturnValue(true), 'notify.unmute' ]
        ] as const)('on %s approval does not offer unmute for muted but unapproved %s', (approvedType, _otherLabel, muteOther, muteCurrent, expectedKey) => {
            const handlers = registerConferenceListeners();

            muteOther();
            muteCurrent();

            handlers[JitsiConferenceEvents.AV_MODERATION_APPROVED]({ mediaType: approvedType });

            expect(dispatch).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'SHOW_NOTIFICATION',
                    props: expect.objectContaining({
                        customActionNameKey: [ expectedKey ]
                    }),
                    timeout: NOTIFICATION_TIMEOUT_TYPE.STICKY
                })
            );
        });

        it.each([
            [ MEDIA_TYPE.AUDIO, () => mockIsAudioMuted.mockReturnValue(true), 'notify.unmute', TRACK_MEDIA_TYPE.AUDIO, false ],
            [ MEDIA_TYPE.DESKTOP, () => mockIsScreenshareMuted.mockReturnValue(true), 'notify.unmuteScreen', TRACK_MEDIA_TYPE.SCREENSHARE, true ],
            [ MEDIA_TYPE.VIDEO, () => mockIsVideoMuted.mockReturnValue(true), 'notify.unmuteVideo', TRACK_MEDIA_TYPE.VIDEO, true ]
        ] as const)('handles AV_MODERATION_APPROVED for %s when only that type is muted', (mediaType, muteOnlyThis, actionKey, trackMediaType, shouldLowerHand) => {
            muteOnlyThis();
            const handlers = registerConferenceListeners();

            handlers[JitsiConferenceEvents.AV_MODERATION_APPROVED]({ mediaType });

            expect(dispatch).toHaveBeenCalledWith(localParticipantApproved(mediaType));
            expect(dispatch).toHaveBeenCalledWith(mockPlaySound(ASKED_TO_UNMUTE_SOUND_ID));
            expect(dispatch).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'SHOW_NOTIFICATION',
                    props: expect.objectContaining({
                        titleKey: 'notify.hostAskedUnmute',
                        customActionNameKey: [ actionKey ],
                        uid: ASKED_TO_UNMUTE_NOTIFICATION_ID
                    }),
                    timeout: NOTIFICATION_TIMEOUT_TYPE.STICKY
                })
            );

            const props = mockShowNotification.mock.calls[0][0] as {
                customActionHandler: Array<() => void>;
            };

            props.customActionHandler[0]();
            expect(dispatch).toHaveBeenCalledWith(mockMuteLocal(false, trackMediaType));
            expect(dispatch).toHaveBeenCalledWith(mockHideNotification(ASKED_TO_UNMUTE_NOTIFICATION_ID));

            if (shouldLowerHand) {
                expect(dispatch).toHaveBeenCalledWith(mockRaiseHand(false));
            } else {
                expect(dispatch).not.toHaveBeenCalledWith(mockRaiseHand(false));
            }
        });

        describe('the asked to unmute notification', () => {
            const showAskedToUnmute = (...customActionNameKey: string[]) => {
                state['features/notifications'] = {
                    notifications: [ {
                        props: { customActionNameKey },
                        uid: ASKED_TO_UNMUTE_NOTIFICATION_ID
                    } ]
                };
            };

            /**
             * Calls the state listeners whose selection the given change affects, like the registry does.
             *
             * @param {Function} change - Changes the state.
             * @returns {void}
             */
            const changeState = (change: () => void) => {
                const previous = capturedListeners.map(({ selector }) => selector(state));

                change();
                capturedListeners.forEach(({ listener, selector }, index) => {
                    const selection = selector(state);

                    selection === previous[index] || listener(selection, {
                        dispatch,
                        getState: () => state
                    }, previous[index]);
                });
            };

            const muteAll = () => {
                mockIsAudioMuted.mockReturnValue(true);
                mockIsVideoMuted.mockReturnValue(true);
            };

            it.each([
                [ 'the microphone', 'notify.unmute', () => mockIsAudioMuted.mockReturnValue(false) ],
                [ 'the camera', 'notify.unmuteVideo', () => mockIsVideoMuted.mockReturnValue(false) ],
                [ 'the screen share', 'notify.unmuteScreen', () => mockIsSharingScreen.mockReturnValue(true) ]
            ])('is hidden when %s is turned on without it', (_name, actionKey, unmute) => {
                muteAll();
                showAskedToUnmute(actionKey);

                changeState(unmute);

                expect(mockHideNotification).toHaveBeenCalledWith(ASKED_TO_UNMUTE_NOTIFICATION_ID);
            });

            it('stays when a media type it does not offer is unmuted', () => {
                muteAll();
                showAskedToUnmute('notify.unmute');

                changeState(() => mockIsVideoMuted.mockReturnValue(false));

                expect(mockHideNotification).not.toHaveBeenCalled();
            });

            it('stays when the microphone is muted', () => {
                showAskedToUnmute('notify.unmute');

                changeState(muteAll);

                expect(mockHideNotification).not.toHaveBeenCalled();
            });

            it('is hidden when the moderator withdraws the permission it offers', () => {
                const handlers = registerConferenceListeners();

                showAskedToUnmute('notify.unmute');

                handlers[JitsiConferenceEvents.AV_MODERATION_REJECTED]({ mediaType: MEDIA_TYPE.VIDEO });
                expect(mockHideNotification).not.toHaveBeenCalled();

                handlers[JitsiConferenceEvents.AV_MODERATION_REJECTED]({ mediaType: MEDIA_TYPE.AUDIO });
                expect(mockHideNotification).toHaveBeenCalledWith(ASKED_TO_UNMUTE_NOTIFICATION_ID);
            });
        });

        it('handles AV_MODERATION_REJECTED, AV_MODERATION_CHANGED, and participant events across media types', () => {
            const handlers = registerConferenceListeners();
            const actor = { id: 'mod-1' };

            handlers[JitsiConferenceEvents.AV_MODERATION_REJECTED]({ mediaType: MEDIA_TYPE.AUDIO });
            expect(dispatch).toHaveBeenCalledWith(localParticipantRejected(MEDIA_TYPE.AUDIO));
            handlers[JitsiConferenceEvents.AV_MODERATION_REJECTED]({ mediaType: MEDIA_TYPE.VIDEO });
            expect(dispatch).toHaveBeenCalledWith(localParticipantRejected(MEDIA_TYPE.VIDEO));

            handlers[JitsiConferenceEvents.AV_MODERATION_CHANGED]({
                enabled: true,
                mediaType: MEDIA_TYPE.VIDEO,
                actor
            });
            expect(dispatch).toHaveBeenCalledWith(enableModeration(MEDIA_TYPE.VIDEO, actor));
            handlers[JitsiConferenceEvents.AV_MODERATION_CHANGED]({
                enabled: true,
                mediaType: MEDIA_TYPE.AUDIO,
                actor
            });
            expect(dispatch).toHaveBeenCalledWith(enableModeration(MEDIA_TYPE.AUDIO, actor));
            handlers[JitsiConferenceEvents.AV_MODERATION_CHANGED]({
                enabled: false,
                mediaType: MEDIA_TYPE.DESKTOP,
                actor
            });
            expect(dispatch).toHaveBeenCalledWith(disableModeration(MEDIA_TYPE.DESKTOP, actor));
            handlers[JitsiConferenceEvents.AV_MODERATION_CHANGED]({
                enabled: false,
                mediaType: MEDIA_TYPE.VIDEO,
                actor
            });
            expect(dispatch).toHaveBeenCalledWith(disableModeration(MEDIA_TYPE.VIDEO, actor));

            handlers[JitsiConferenceEvents.AV_MODERATION_PARTICIPANT_APPROVED]({
                participant: { _id: 'p-1' },
                mediaType: MEDIA_TYPE.AUDIO
            });
            expect(dispatch).toHaveBeenCalledWith(participantApproved('p-1', MEDIA_TYPE.AUDIO));
            handlers[JitsiConferenceEvents.AV_MODERATION_PARTICIPANT_APPROVED]({
                participant: { _id: 'p-1' },
                mediaType: MEDIA_TYPE.DESKTOP
            });
            expect(dispatch).toHaveBeenCalledWith(participantApproved('p-1', MEDIA_TYPE.DESKTOP));

            handlers[JitsiConferenceEvents.AV_MODERATION_PARTICIPANT_REJECTED]({
                participant: { _id: 'p-2' },
                mediaType: MEDIA_TYPE.DESKTOP
            });
            expect(dispatch).toHaveBeenCalledWith(participantRejected('p-2', MEDIA_TYPE.DESKTOP));
            handlers[JitsiConferenceEvents.AV_MODERATION_PARTICIPANT_REJECTED]({
                participant: { _id: 'p-2' },
                mediaType: MEDIA_TYPE.AUDIO
            });
            expect(dispatch).toHaveBeenCalledWith(participantRejected('p-2', MEDIA_TYPE.AUDIO));
        });
    });
});
