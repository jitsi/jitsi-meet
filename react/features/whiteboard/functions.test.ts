import { createHash } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { getCurrentConference } from '../base/conference/functions';
import {
    getParticipantCount,
    getPinnedParticipant,
    getRemoteParticipants,
    isLocalParticipantModerator
} from '../base/participants/functions';
import { IParticipant } from '../base/participants/types';
import { getCurrentRoomId, isInBreakoutRoom } from '../breakout-rooms/functions';

import { WHITEBOARD_ID, WHITEBOARD_PATH_NAME } from './constants';
import {
    generateCollabServerUrl,
    getCollabDetails,
    getCollabServerUrl,
    getStorageBackendUrl,
    getWhiteboardConfig,
    getWhiteboardInfoForURIString,
    isWhiteboardAllowed,
    isWhiteboardButtonVisible,
    isWhiteboardEnabled,
    isWhiteboardOpen,
    isWhiteboardPresent,
    isWhiteboardVisible,
    shouldEnforceUserLimit,
    shouldNotifyUserLimit
} from './functions';

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: vi.fn()
}));
vi.mock('../base/participants/functions', () => ({
    getParticipantCount: vi.fn(),
    getPinnedParticipant: vi.fn(),
    getRemoteParticipants: vi.fn(),
    isLocalParticipantModerator: vi.fn()
}));
vi.mock('../breakout-rooms/functions', () => ({
    getCurrentRoomId: vi.fn(),
    isInBreakoutRoom: vi.fn()
}));

const defaultConfig: Partial<IReduxState['features/base/config']> = {};
const defaultConnection: Partial<IReduxState['features/base/connection']> = {
    locationURL: new URL('https://meet.example.com/my-room')
};
const defaultLargeVideo: Partial<IReduxState['features/large-video']> = {
    participantId: ''
};
const defaultWhiteboard: Partial<IReduxState['features/whiteboard']> = {
    collabDetails: undefined,
    collabServerUrl: undefined,
    isOpen: false
};

const createState = (overrides: {
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/base/connection'?: Partial<IReduxState['features/base/connection']>;
    'features/large-video'?: Partial<IReduxState['features/large-video']>;
    'features/whiteboard'?: Partial<IReduxState['features/whiteboard']>;
} = {}): IReduxState => ({
    'features/base/config': {
        ...defaultConfig,
        ...overrides['features/base/config']
    },
    'features/base/connection': {
        ...defaultConnection,
        ...overrides['features/base/connection']
    },
    'features/large-video': {
        ...defaultLargeVideo,
        ...overrides['features/large-video']
    },
    'features/whiteboard': {
        ...defaultWhiteboard,
        ...overrides['features/whiteboard']
    }
}) as unknown as IReduxState;

const supportedConference = {
    getMetadataHandler: () => ({
        isSupported: () => true
    })
} as unknown as ReturnType<typeof getCurrentConference>;

describe('Whiteboard Functions Unit Tests', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(getCurrentConference).mockReturnValue(undefined);
        vi.mocked(getParticipantCount).mockReturnValue(1);
        vi.mocked(getPinnedParticipant).mockReturnValue(undefined);
        vi.mocked(getRemoteParticipants).mockReturnValue(new Map());
        vi.mocked(isLocalParticipantModerator).mockReturnValue(false);
        vi.mocked(getCurrentRoomId).mockReturnValue('main-room');
        vi.mocked(isInBreakoutRoom).mockReturnValue(false);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('getWhiteboardConfig, getCollabDetails, getCollabServerUrl, getStorageBackendUrl', () => {
        it('returns whiteboard config and state fields', () => {
            const state = createState({
                'features/base/config': {
                    whiteboard: {
                        collabServerBaseUrl: 'https://collab.example.com',
                        storageBackendUrl: 'https://storage.example.com'
                    }
                },
                'features/whiteboard': {
                    collabDetails: { roomId: 'r1', roomKey: 'k1' },
                    collabServerUrl: 'https://collab.example.com?room=abc'
                }
            });

            expect(getWhiteboardConfig(state)).toEqual({
                collabServerBaseUrl: 'https://collab.example.com',
                storageBackendUrl: 'https://storage.example.com'
            });
            expect(getCollabDetails(state)).toEqual({ roomId: 'r1', roomKey: 'k1' });
            expect(getCollabServerUrl(state)).toBe('https://collab.example.com?room=abc');
            expect(getStorageBackendUrl(state)).toBe('https://storage.example.com');
        });
    });

    describe('isWhiteboardEnabled', () => {
        it('returns truthy when enabled, collabServerBaseUrl is set, and metadata handler is supported', () => {
            vi.mocked(getCurrentConference).mockReturnValue(supportedConference);

            const state = createState({
                'features/base/config': {
                    whiteboard: {
                        collabServerBaseUrl: 'https://collab.example.com',
                        enabled: true
                    }
                }
            });

            // isWhiteboardEnabled returns collabServerBaseUrl (string) or undefined at runtime despite its boolean type.
            expect(Boolean(isWhiteboardEnabled(state))).toBe(true);
        });

        it('returns falsy when collabServerBaseUrl is missing', () => {
            vi.mocked(getCurrentConference).mockReturnValue(supportedConference);

            expect(Boolean(isWhiteboardEnabled(createState({
                'features/base/config': { whiteboard: { enabled: true } }
            })))).toBe(false);
        });

        it('returns falsy when metadata handler is not supported', () => {
            expect(Boolean(isWhiteboardEnabled(createState({
                'features/base/config': {
                    whiteboard: {
                        collabServerBaseUrl: 'https://collab.example.com',
                        enabled: true
                    }
                }
            })))).toBe(false);
        });

        it('falls back to hasCollabDetails when enabled is omitted', () => {
            vi.mocked(getCurrentConference).mockReturnValue(supportedConference);

            expect(Boolean(isWhiteboardEnabled(createState({
                'features/base/config': {
                    whiteboard: { collabServerBaseUrl: 'https://collab.example.com' }
                },
                'features/whiteboard': {
                    collabDetails: { roomId: 'r1', roomKey: 'k1' }
                }
            })))).toBe(true);
        });
    });

    describe('isWhiteboardOpen', () => {
        it('returns false for recorders and SIP gateways even when state.isOpen is true', () => {
            expect(isWhiteboardOpen(createState({
                'features/base/config': { iAmRecorder: true },
                'features/whiteboard': { isOpen: true }
            }))).toBe(false);

            expect(isWhiteboardOpen(createState({
                'features/base/config': { iAmSipGateway: true },
                'features/whiteboard': { isOpen: true }
            }))).toBe(false);
        });

        it('returns state.isOpen for regular participants', () => {
            expect(isWhiteboardOpen(createState({ 'features/whiteboard': { isOpen: true } }))).toBe(true);
            expect(isWhiteboardOpen(createState({ 'features/whiteboard': { isOpen: false } }))).toBe(false);
        });
    });

    describe('isWhiteboardButtonVisible & isWhiteboardAllowed', () => {
        const enabledConfig = {
            whiteboard: { collabServerBaseUrl: 'https://collab.example.com', enabled: true }
        };

        it('returns false when enabled but user is not moderator and whiteboard is closed without collabDetails', () => {
            vi.mocked(getCurrentConference).mockReturnValue(supportedConference);
            const state = createState({ 'features/base/config': enabledConfig });

            expect(Boolean(isWhiteboardButtonVisible(state))).toBe(false);
            expect(Boolean(isWhiteboardAllowed(state))).toBe(false);
        });

        it('returns true for moderators', () => {
            vi.mocked(getCurrentConference).mockReturnValue(supportedConference);
            vi.mocked(isLocalParticipantModerator).mockReturnValue(true);
            const state = createState({ 'features/base/config': enabledConfig });

            expect(Boolean(isWhiteboardButtonVisible(state))).toBe(true);
            expect(Boolean(isWhiteboardAllowed(state))).toBe(true);
        });

        it('returns true for isWhiteboardButtonVisible when whiteboard is open', () => {
            vi.mocked(getCurrentConference).mockReturnValue(supportedConference);
            const state = createState({
                'features/base/config': enabledConfig,
                'features/whiteboard': { isOpen: true }
            });

            expect(Boolean(isWhiteboardButtonVisible(state))).toBe(true);
            expect(Boolean(isWhiteboardAllowed(state))).toBe(false);
        });

        it('returns true for isWhiteboardButtonVisible when collabDetails exist', () => {
            vi.mocked(getCurrentConference).mockReturnValue(supportedConference);
            const state = createState({
                'features/base/config': enabledConfig,
                'features/whiteboard': { collabDetails: { roomId: 'r1', roomKey: 'k1' } }
            });

            expect(Boolean(isWhiteboardButtonVisible(state))).toBe(true);
            expect(Boolean(isWhiteboardAllowed(state))).toBe(false);
        });
    });

    describe('isWhiteboardPresent & isWhiteboardVisible', () => {
        it('checks remote participants for WHITEBOARD_ID and stage visibility', () => {
            vi.mocked(getRemoteParticipants).mockReturnValue(new Map([
                [ WHITEBOARD_ID, { id: WHITEBOARD_ID } as IParticipant ]
            ]));
            expect(isWhiteboardPresent(createState())).toBe(true);

            vi.mocked(getPinnedParticipant).mockReturnValue({ id: WHITEBOARD_ID } as IParticipant);
            expect(isWhiteboardVisible(createState())).toBe(true);

            vi.mocked(getPinnedParticipant).mockReturnValue(undefined);
            expect(isWhiteboardVisible(createState({ 'features/large-video': { participantId: WHITEBOARD_ID } }))).toBe(true);
            expect(isWhiteboardVisible(createState())).toBe(false);
        });
    });

    describe('generateCollabServerUrl', () => {
        it('returns undefined when collabServerBaseUrl is missing', () => {
            expect(generateCollabServerUrl(createState())).toBeUndefined();
        });

        it('appends md5 of location pathname as room param for main room', () => {
            const url = generateCollabServerUrl(createState({
                'features/base/config': {
                    whiteboard: { collabServerBaseUrl: 'https://collab.example.com' }
                }
            }));
            const expectedRoom = createHash('md5').update('/my-room').digest('hex');

            expect(url).toBe(`https://collab.example.com/?room=${expectedRoom}`);
        });

        it('uses a different room hash when in a breakout room', () => {
            const state = createState({
                'features/base/config': {
                    whiteboard: { collabServerBaseUrl: 'https://collab.example.com' }
                }
            });
            const mainUrl = generateCollabServerUrl(state);

            vi.mocked(isInBreakoutRoom).mockReturnValue(true);
            vi.mocked(getCurrentRoomId).mockReturnValue('breakout-1');
            const breakoutUrl = generateCollabServerUrl(state);
            const expectedBreakoutRoom = createHash('md5').update('/my-room|breakout-1').digest('hex');

            expect(breakoutUrl).toBe(`https://collab.example.com/?room=${expectedBreakoutRoom}`);
            expect(breakoutUrl).not.toBe(mainUrl);
        });
    });

    describe('shouldEnforceUserLimit & shouldNotifyUserLimit', () => {
        it('returns false for both when userLimit is not configured', () => {
            vi.mocked(getParticipantCount).mockReturnValue(50);

            expect(shouldEnforceUserLimit(createState())).toBe(false);
            expect(shouldNotifyUserLimit(createState())).toBe(false);
        });

        it('clamps userLimit below MIN_USER_LIMIT (10) and enforces at count > limit', () => {
            const state = createState({
                'features/base/config': { whiteboard: { userLimit: 3 } }
            });

            vi.mocked(getParticipantCount).mockReturnValue(10);
            expect(shouldEnforceUserLimit(state)).toBe(false);
            expect(shouldNotifyUserLimit(state)).toBe(true);

            vi.mocked(getParticipantCount).mockReturnValue(11);
            expect(shouldEnforceUserLimit(state)).toBe(true);
        });

        it('does not notify when iAmRecorder is true', () => {
            vi.mocked(getParticipantCount).mockReturnValue(8);

            expect(shouldNotifyUserLimit(createState({
                'features/base/config': { iAmRecorder: true, whiteboard: { userLimit: 10 } }
            }))).toBe(false);
        });
    });

    describe('getWhiteboardInfoForURIString', () => {
        it('returns undefined when collabServerUrl or locationUrl is missing', () => {
            expect(getWhiteboardInfoForURIString('', 'https://collab.example.com', { roomId: 'r', roomKey: 'k' }, 'Bob'))
                .toBeUndefined();
            expect(getWhiteboardInfoForURIString('https://meet.example.com/room', '', { roomId: 'r', roomKey: 'k' }, 'Bob'))
                .toBeUndefined();
        });

        it('builds static whiteboard URL with encoded state hash parameter', () => {
            vi.stubGlobal('window', { TextEncoder });

            const uri = getWhiteboardInfoForURIString(
                'https://meet.example.com/my-room',
                'https://collab.example.com',
                { roomId: 'r1', roomKey: 'k1' },
                'Alice'
            );

            expect(uri).toContain(`https://meet.example.com/${WHITEBOARD_PATH_NAME}#state=`);
            const encodedState = uri?.split('#state=')[1] ?? '';
            const decoded = JSON.parse(Buffer.from(encodedState, 'base64url').toString('utf8'));

            expect(decoded).toEqual({
                collabServerUrl: 'https://collab.example.com',
                localParticipantName: 'Alice',
                roomId: 'r1',
                roomKey: 'k1'
            });
        });
    });
});
