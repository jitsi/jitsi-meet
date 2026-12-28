import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    capturedMiddleware,
    mockGetLocalAudioTrack,
    mockGetLocalVideoTrack,
    mockGetIsLobbyVisible,
    mockIAmVisitor,
    mockCreateLocalTracksDurationEvent,
    mockCreateNetworkInfoEvent,
    mockSetPermanentProperty,
    mockCreateHandlers,
    mockInitAnalytics,
    mockResetAnalytics,
    mockSendAnalytics
} = vi.hoisted(() => ({
    capturedMiddleware: {
        current: undefined as unknown as (store: unknown) => (next: unknown) => (action: unknown) => unknown
    },
    mockGetLocalAudioTrack: vi.fn(),
    mockGetLocalVideoTrack: vi.fn(),
    mockGetIsLobbyVisible: vi.fn(() => false),
    mockIAmVisitor: vi.fn(() => false),
    mockCreateLocalTracksDurationEvent: vi.fn((duration: unknown) => ({
        name: 'local.tracks.duration',
        duration
    })),
    mockCreateNetworkInfoEvent: vi.fn((info: unknown) => ({
        name: 'network.info',
        info
    })),
    mockSetPermanentProperty: vi.fn((properties: unknown) => ({
        type: 'SET_PERMANENT_PROPERTY',
        properties
    })),
    mockCreateHandlers: vi.fn(() => Promise.resolve([] as Array<unknown>)),
    mockInitAnalytics: vi.fn(() => true),
    mockResetAnalytics: vi.fn(),
    mockSendAnalytics: vi.fn()
}));

vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (mw: (store: unknown) => (next: unknown) => (action: unknown) => unknown) => {
            capturedMiddleware.current = mw;
        }
    }
}));

vi.mock('../base/tracks/functions', () => ({
    getLocalAudioTrack: mockGetLocalAudioTrack,
    getLocalVideoTrack: mockGetLocalVideoTrack
}));

vi.mock('../lobby/functions', () => ({
    getIsLobbyVisible: mockGetIsLobbyVisible
}));

vi.mock('../visitors/functions', () => ({
    iAmVisitor: mockIAmVisitor
}));

vi.mock('./AnalyticsEvents', () => ({
    createLocalTracksDurationEvent: mockCreateLocalTracksDurationEvent,
    createNetworkInfoEvent: mockCreateNetworkInfoEvent
}));

vi.mock('./actions', () => ({
    setPermanentProperty: mockSetPermanentProperty
}));

vi.mock('./functions', () => ({
    createHandlers: mockCreateHandlers,
    initAnalytics: mockInitAnalytics,
    resetAnalytics: mockResetAnalytics,
    sendAnalytics: mockSendAnalytics
}));

import {
    CONFERENCE_JOINED,
    CONFERENCE_WILL_LEAVE,
    SET_ROOM
} from '../base/conference/actionTypes';
import { SET_CONFIG } from '../base/config/actionTypes';
import { SET_NETWORK_INFO } from '../base/net-info/actionTypes';
import {
    TRACK_ADDED,
    TRACK_REMOVED,
    TRACK_UPDATED
} from '../base/tracks/actionTypes';
import { SET_LOBBY_VISIBILITY } from '../lobby/actionTypes';
import { I_AM_VISITOR_MODE } from '../visitors/actionTypes';

import { SET_INITIALIZED, UPDATE_LOCAL_TRACKS_DURATION } from './actionTypes';
import './middleware';

describe('analytics middleware', () => {
    let dispatch: ReturnType<typeof vi.fn>;
    let next: ReturnType<typeof vi.fn>;
    let state: {
        'features/analytics': {
            localTracksDuration: {
                audio: { startedTime: number; value: number; };
                conference: { startedTime: number; value: number; };
                video: {
                    camera: { startedTime: number; value: number; };
                    desktop: { startedTime: number; value: number; };
                };
            };
        };
        'features/base/conference': {
            conference?: { id: string; };
        };
        'features/base/tracks': Array<unknown>;
    };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        vi.setSystemTime(10000);
        dispatch = vi.fn();
        next = vi.fn((action: unknown) => action);
        state = {
            'features/analytics': {
                localTracksDuration: {
                    audio: { startedTime: -1, value: 0 },
                    conference: { startedTime: -1, value: 0 },
                    video: {
                        camera: { startedTime: -1, value: 0 },
                        desktop: { startedTime: -1, value: 0 }
                    }
                }
            },
            'features/base/conference': {
                conference: { id: 'conf-1' }
            },
            'features/base/tracks': []
        };
        mockGetLocalAudioTrack.mockReturnValue(undefined);
        mockGetLocalVideoTrack.mockReturnValue(undefined);
        mockGetIsLobbyVisible.mockReturnValue(false);
        mockIAmVisitor.mockReturnValue(false);
        mockCreateHandlers.mockResolvedValue([]);
        mockInitAnalytics.mockReturnValue(true);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    const invokeMiddleware = (action: unknown) =>
        capturedMiddleware.current({ dispatch, getState: () => state })(next)(action);

    it('passes unknown actions to next and returns its result without dispatching', () => {
        const action = { type: 'UNKNOWN_ACTION' };

        next.mockReturnValue('next-result');

        expect(invokeMiddleware(action)).toBe('next-result');
        expect(next).toHaveBeenCalledWith(action);
        expect(dispatch).not.toHaveBeenCalled();
    });

    describe('I_AM_VISITOR_MODE', () => {
        it('sets isPromotedFromVisitor=true when transitioning from visitor to non-visitor', () => {
            let visitor = true;

            mockIAmVisitor.mockImplementation(() => visitor);
            next.mockImplementation(() => {
                visitor = false;

                return 'visitor-result';
            });

            expect(invokeMiddleware({ type: I_AM_VISITOR_MODE })).toBe('visitor-result');
            expect(next).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith(mockSetPermanentProperty({
                isVisitor: false,
                isPromotedFromVisitor: true
            }));
        });

        it('sets isVisitor=true and isPromotedFromVisitor=false when entering visitor mode', () => {
            let visitor = false;

            mockIAmVisitor.mockImplementation(() => visitor);
            next.mockImplementation(() => {
                visitor = true;
            });

            invokeMiddleware({ type: I_AM_VISITOR_MODE });

            expect(next).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith(mockSetPermanentProperty({
                isVisitor: true,
                isPromotedFromVisitor: false
            }));
        });
    });

    describe('SET_CONFIG', () => {
        it('resets analytics and sets initialized=false on ReactNative', () => {
            vi.stubGlobal('navigator', { product: 'ReactNative' });

            invokeMiddleware({ type: SET_CONFIG });

            expect(mockResetAnalytics).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith({
                type: SET_INITIALIZED,
                value: false
            });
        });

        it('does not reset analytics on web', () => {
            vi.stubGlobal('navigator', { product: 'Gecko' });

            invokeMiddleware({ type: SET_CONFIG });

            expect(mockResetAnalytics).not.toHaveBeenCalled();
            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('SET_ROOM', () => {
        it('calls createHandlers before next and dispatches SET_INITIALIZED when initAnalytics returns true', async () => {
            const handlers = [ { id: 'h1' } ];

            mockCreateHandlers.mockResolvedValue(handlers);
            mockInitAnalytics.mockReturnValue(true);
            next.mockReturnValue('set-room-result');

            const result = invokeMiddleware({ type: SET_ROOM });

            expect(result).toBe('set-room-result');
            expect(next).toHaveBeenCalledTimes(1);
            expect(mockCreateHandlers.mock.invocationCallOrder[0]).toBeLessThan(next.mock.invocationCallOrder[0]);

            await Promise.resolve();

            expect(mockInitAnalytics).toHaveBeenCalledWith(
                expect.objectContaining({ dispatch }),
                handlers
            );
            expect(dispatch).toHaveBeenCalledWith({
                type: SET_INITIALIZED,
                value: true
            });
        });

        it('does not dispatch SET_INITIALIZED when initAnalytics returns false', async () => {
            mockCreateHandlers.mockResolvedValue([]);
            mockInitAnalytics.mockReturnValue(false);

            invokeMiddleware({ type: SET_ROOM });
            await Promise.resolve();

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('CONFERENCE_JOINED & CONFERENCE_WILL_LEAVE', () => {
        it('initializes conference and unmuted track timers on CONFERENCE_JOINED', () => {
            mockGetLocalAudioTrack.mockReturnValue({ muted: false });
            mockGetLocalVideoTrack.mockReturnValue({ muted: false, videoType: 'camera' });

            invokeMiddleware({ type: CONFERENCE_JOINED });

            expect(next.mock.invocationCallOrder[0]).toBeLessThan(dispatch.mock.invocationCallOrder[0]);
            expect(dispatch).toHaveBeenCalledWith({
                type: UPDATE_LOCAL_TRACKS_DURATION,
                localTracksDuration: {
                    audio: { startedTime: 10000, value: 0 },
                    conference: { startedTime: 10000, value: 0 },
                    video: {
                        camera: { startedTime: 10000, value: 0 },
                        desktop: { startedTime: -1, value: 0 }
                    }
                }
            });
        });

        it('computes durations, sends analytics event, and dispatches update on CONFERENCE_WILL_LEAVE', () => {
            state['features/analytics'].localTracksDuration = {
                audio: { startedTime: 5000, value: 1000 },
                conference: { startedTime: 4000, value: 0 },
                video: {
                    camera: { startedTime: 6000, value: 500 },
                    desktop: { startedTime: 7000, value: 200 }
                }
            };
            // Muted / missing tracks stop and accumulate elapsed time
            mockGetLocalAudioTrack.mockReturnValue({ muted: true });
            mockGetLocalVideoTrack.mockReturnValue(undefined);

            invokeMiddleware({ type: CONFERENCE_WILL_LEAVE });

            const expectedDuration = {
                audio: { startedTime: -1, value: 6000 },
                conference: { startedTime: -1, value: 6000 },
                video: {
                    camera: { startedTime: -1, value: 4500 },
                    desktop: { startedTime: -1, value: 3200 }
                }
            };

            expect(mockCreateLocalTracksDurationEvent).toHaveBeenCalledWith(expectedDuration);
            expect(mockSendAnalytics).toHaveBeenCalledWith(
                mockCreateLocalTracksDurationEvent(expectedDuration)
            );
            expect(dispatch).toHaveBeenCalledWith({
                type: UPDATE_LOCAL_TRACKS_DURATION,
                localTracksDuration: expectedDuration
            });
        });
    });

    describe('SET_LOBBY_VISIBILITY', () => {
        it('dispatches wasLobbyVisible=true when lobby is visible', () => {
            mockGetIsLobbyVisible.mockReturnValue(true);

            invokeMiddleware({ type: SET_LOBBY_VISIBILITY });

            expect(dispatch).toHaveBeenCalledWith(mockSetPermanentProperty({
                wasLobbyVisible: true
            }));
        });

        it('does not dispatch when lobby is not visible', () => {
            mockGetIsLobbyVisible.mockReturnValue(false);

            invokeMiddleware({ type: SET_LOBBY_VISIBILITY });

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('SET_NETWORK_INFO', () => {
        it('sends network info analytics event', () => {
            invokeMiddleware({
                type: SET_NETWORK_INFO,
                isOnline: true,
                details: { effectiveType: '4g' },
                networkType: 'wifi'
            });

            expect(mockCreateNetworkInfoEvent).toHaveBeenCalledWith({
                isOnline: true,
                details: { effectiveType: '4g' },
                networkType: 'wifi'
            });
            expect(mockSendAnalytics).toHaveBeenCalledWith(
                mockCreateNetworkInfoEvent({
                    isOnline: true,
                    details: { effectiveType: '4g' },
                    networkType: 'wifi'
                })
            );
        });
    });

    describe('TRACK_ADDED / TRACK_REMOVED / TRACK_UPDATED', () => {
        it.each([
            TRACK_ADDED,
            TRACK_REMOVED,
            TRACK_UPDATED
        ])('does not dispatch %s before conference is joined', type => {
            state['features/analytics'].localTracksDuration.conference.startedTime = -1;

            invokeMiddleware({ type });

            expect(dispatch).not.toHaveBeenCalled();
        });

        it.each([
            TRACK_ADDED,
            TRACK_REMOVED,
            TRACK_UPDATED
        ])('updates localTracksDuration on %s when conference is joined', type => {
            state['features/analytics'].localTracksDuration.conference.startedTime = 5000;
            mockGetLocalVideoTrack.mockReturnValue({ muted: false, videoType: 'desktop' });

            invokeMiddleware({ type });

            expect(dispatch).toHaveBeenCalledWith({
                type: UPDATE_LOCAL_TRACKS_DURATION,
                localTracksDuration: {
                    audio: { startedTime: -1, value: 0 },
                    conference: { startedTime: 5000, value: 0 },
                    video: {
                        camera: { startedTime: -1, value: 0 },
                        desktop: { startedTime: 10000, value: 0 }
                    }
                }
            });
        });

        it('stops the timers of unmuted tracks when there is no conference', () => {
            state['features/base/conference'] = {};
            state['features/analytics'].localTracksDuration = {
                audio: { startedTime: 5000, value: 0 },
                conference: { startedTime: 4000, value: 0 },
                video: { camera: { startedTime: 6000, value: 0 }, desktop: { startedTime: -1, value: 0 } }
            };
            mockGetLocalAudioTrack.mockReturnValue({ muted: false });
            mockGetLocalVideoTrack.mockReturnValue({ muted: false, videoType: 'camera' });

            invokeMiddleware({ type: TRACK_UPDATED });

            expect(dispatch).toHaveBeenCalledWith({
                type: UPDATE_LOCAL_TRACKS_DURATION,
                localTracksDuration: {
                    audio: { startedTime: -1, value: 5000 },
                    conference: { startedTime: 4000, value: 0 },
                    video: { camera: { startedTime: -1, value: 4000 }, desktop: { startedTime: -1, value: 0 } }
                }
            });
        });

        it('keeps the start time of timers that are already running', () => {
            state['features/analytics'].localTracksDuration = {
                audio: { startedTime: 5000, value: 0 },
                conference: { startedTime: 4000, value: 0 },
                video: { camera: { startedTime: 6000, value: 0 }, desktop: { startedTime: -1, value: 0 } }
            };
            mockGetLocalAudioTrack.mockReturnValue({ muted: false });
            mockGetLocalVideoTrack.mockReturnValue({ muted: false, videoType: 'camera' });

            invokeMiddleware({ type: TRACK_UPDATED });

            const { localTracksDuration } = dispatch.mock.calls[0][0] as {
                localTracksDuration: typeof state['features/analytics']['localTracksDuration'];
            };

            expect(localTracksDuration.audio.startedTime).toBe(5000);
            expect(localTracksDuration.video.camera.startedTime).toBe(6000);
        });
    });
});

