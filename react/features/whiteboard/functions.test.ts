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
    getParticipantCount: vi.fn(() => 1),
    getPinnedParticipant: vi.fn(),
    getRemoteParticipants: vi.fn(() => new Map()),
    isLocalParticipantModerator: vi.fn(() => false)
}));
vi.mock('../breakout-rooms/functions', () => ({
    getCurrentRoomId: vi.fn(() => 'main-room'),
    isInBreakoutRoom: vi.fn(() => false)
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
        it('returns true when enabled, collabServerBaseUrl is set, and metadata handler is supported', () => {
            vi.mocked(getCurrentConference).mockReturnValue(supportedConference);

            const state = createState({
                'features/base/config': {
                    whiteboard: {
                        collabServerBaseUrl: 'https://collab.example.com',
                        enabled: true
                    }
                }
            });

            expect(Boolean(isWhiteboardEnabled(state))).toBe(true);
        });

        it('returns falsy when collabServerBaseUrl or metadata support is missing', () => {
            expect(Boolean(isWhiteboardEnabled(createState({
                'features/base/config': { whiteboard: { enabled: true } }
            })))).toBe(false);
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
        it('checks enabled state plus moderator, open, or collabDetails', () => {
            vi.mocked(getCurrentConference).mockReturnValue(supportedConference);

            const baseEnabled = createState({
                'features/base/config': {
                    whiteboard: { collabServerBaseUrl: 'https://collab.example.com', enabled: true }
                }
            });

            expect(Boolean(isWhiteboardButtonVisible(baseEnabled))).toBe(false);
            expect(Boolean(isWhiteboardAllowed(baseEnabled))).toBe(false);

            vi.mocked(isLocalParticipantModerator).mockReturnValue(true);
            expect(Boolean(isWhiteboardButtonVisible(baseEnabled))).toBe(true);
            expect(Boolean(isWhiteboardAllowed(baseEnabled))).toBe(true);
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
        it('returns undefined when collabServerBaseUrl is missing and appends room param when set', () => {
            expect(generateCollabServerUrl(createState())).toBeUndefined();

            const url = generateCollabServerUrl(createState({
                'features/base/config': {
                    whiteboard: { collabServerBaseUrl: 'https://collab.example.com' }
                }
            }));

            expect(url).toMatch(/^https:\/\/collab\.example\.com\/\?room=[a-f0-9]{32}$/);
        });
    });

    describe('shouldEnforceUserLimit & shouldNotifyUserLimit', () => {
        it('enforces and notifies based on participant count vs userLimit', () => {
            const state = createState({
                'features/base/config': { whiteboard: { userLimit: 10 } }
            });

            vi.mocked(getParticipantCount).mockReturnValue(8);
            expect(shouldEnforceUserLimit(state)).toBe(false);
            expect(shouldNotifyUserLimit(state)).toBe(true);

            vi.mocked(getParticipantCount).mockReturnValue(11);
            expect(shouldEnforceUserLimit(state)).toBe(true);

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
        });
    });
});
