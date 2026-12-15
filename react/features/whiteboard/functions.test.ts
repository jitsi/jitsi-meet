import md5 from 'js-md5';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { IWhiteboardConfig } from '../base/config/configType';

import { MIN_USER_LIMIT, USER_LIMIT_THRESHOLD, WHITEBOARD_ID, WHITEBOARD_PATH_NAME } from './constants';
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

const mocks = vi.hoisted(() => ({
    getCurrentConference: vi.fn(),
    getCurrentRoomId: vi.fn(),
    getParticipantCount: vi.fn(),
    getPinnedParticipant: vi.fn(),
    getRemoteParticipants: vi.fn(),
    isInBreakoutRoom: vi.fn(),
    isLocalParticipantModerator: vi.fn()
}));

vi.mock('../base/conference/functions', () => ({
    getCurrentConference: mocks.getCurrentConference
}));

vi.mock('../base/participants/functions', () => ({
    getParticipantCount: mocks.getParticipantCount,
    getPinnedParticipant: mocks.getPinnedParticipant,
    getRemoteParticipants: mocks.getRemoteParticipants,
    isLocalParticipantModerator: mocks.isLocalParticipantModerator
}));

vi.mock('../breakout-rooms/functions', () => ({
    getCurrentRoomId: mocks.getCurrentRoomId,
    isInBreakoutRoom: mocks.isInBreakoutRoom
}));

interface IStateOverrides {
    collabDetails?: { roomId: string; roomKey: string; };
    collabServerUrl?: string;
    iAmRecorder?: boolean;
    iAmSipGateway?: boolean;
    isOpen?: boolean;
    largeVideoParticipantId?: string;
    pathname?: string;
    whiteboardConfig?: IWhiteboardConfig;
}

/**
 * Builds a minimal Redux state for testing whiteboard functions.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    return {
        'features/base/config': {
            iAmRecorder: overrides.iAmRecorder ?? false,
            iAmSipGateway: overrides.iAmSipGateway ?? false,
            whiteboard: overrides.whiteboardConfig
        },
        'features/base/connection': {
            locationURL: overrides.pathname ? { pathname: overrides.pathname } : undefined
        },
        'features/large-video': {
            participantId: overrides.largeVideoParticipantId
        },
        'features/whiteboard': {
            collabDetails: overrides.collabDetails,
            collabServerUrl: overrides.collabServerUrl,
            isOpen: overrides.isOpen ?? false
        }
    } as unknown as IReduxState;
}

describe('Whiteboard Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getCurrentConference.mockReturnValue({
            getMetadataHandler: () => ({
                isSupported: () => true
            })
        });
        mocks.getCurrentRoomId.mockReturnValue('main-room');
        mocks.getParticipantCount.mockReturnValue(2);
        mocks.getPinnedParticipant.mockReturnValue(undefined);
        mocks.getRemoteParticipants.mockReturnValue(new Map());
        mocks.isInBreakoutRoom.mockReturnValue(false);
        mocks.isLocalParticipantModerator.mockReturnValue(false);
    });

    describe('basic selectors', () => {
        it('returns whiteboard config or empty object fallback', () => {
            const config: IWhiteboardConfig = {
                collabServerBaseUrl: 'https://wb.example.com',
                enabled: true,
                storageBackendUrl: 'https://storage.example.com',
                userLimit: 20
            };

            expect(getWhiteboardConfig(makeState({ whiteboardConfig: config }))).toEqual(config);
            expect(getWhiteboardConfig(makeState())).toEqual({});
        });

        it('reads collabDetails, collabServerUrl, and storageBackendUrl', () => {
            const collabDetails = { roomId: 'room-1', roomKey: 'key-1' };
            const state = makeState({
                collabDetails,
                collabServerUrl: 'https://wb.example.com?room=abc',
                whiteboardConfig: {
                    storageBackendUrl: 'https://storage.example.com'
                }
            });

            expect(getCollabDetails(state)).toEqual(collabDetails);
            expect(getCollabServerUrl(state)).toBe('https://wb.example.com?room=abc');
            expect(getStorageBackendUrl(state)).toBe('https://storage.example.com');
        });
    });

    describe('isWhiteboardEnabled and isWhiteboardAllowed', () => {
        it('returns true when explicitly enabled with collabServerBaseUrl and metadata support', () => {
            const state = makeState({
                whiteboardConfig: {
                    collabServerBaseUrl: 'https://wb.example.com',
                    enabled: true
                }
            });

            expect(isWhiteboardEnabled(state)).toBe(true);
        });

        it('falls back to collabDetails when config.enabled is undefined', () => {
            const state = makeState({
                collabDetails: { roomId: 'r1', roomKey: 'k1' },
                whiteboardConfig: {
                    collabServerBaseUrl: 'https://wb.example.com'
                }
            });

            expect(isWhiteboardEnabled(state)).toBe(true);
        });

        it('returns false when config.enabled is false even if collabDetails exist', () => {
            const state = makeState({
                collabDetails: { roomId: 'r1', roomKey: 'k1' },
                whiteboardConfig: {
                    collabServerBaseUrl: 'https://wb.example.com',
                    enabled: false
                }
            });

            expect(isWhiteboardEnabled(state)).toBe(false);
        });

        it('returns falsy when collabServerBaseUrl is missing or metadata handler is unsupported', () => {
            expect(isWhiteboardEnabled(makeState({
                whiteboardConfig: { enabled: true }
            }))).toBeFalsy();

            mocks.getCurrentConference.mockReturnValueOnce({
                getMetadataHandler: () => ({
                    isSupported: () => false
                })
            });
            expect(isWhiteboardEnabled(makeState({
                whiteboardConfig: {
                    collabServerBaseUrl: 'https://wb.example.com',
                    enabled: true
                }
            }))).toBeFalsy();
        });

        it('isWhiteboardAllowed requires both enabled whiteboard and local moderator role', () => {
            const state = makeState({
                whiteboardConfig: {
                    collabServerBaseUrl: 'https://wb.example.com',
                    enabled: true
                }
            });

            mocks.isLocalParticipantModerator.mockReturnValueOnce(false);
            expect(isWhiteboardAllowed(state)).toBe(false);

            mocks.isLocalParticipantModerator.mockReturnValueOnce(true);
            expect(isWhiteboardAllowed(state)).toBe(true);
        });
    });

    describe('visibility and presence', () => {
        it('isWhiteboardOpen returns false for recorders and SIP gateways', () => {
            expect(isWhiteboardOpen(makeState({ isOpen: true }))).toBe(true);
            expect(isWhiteboardOpen(makeState({ iAmRecorder: true, isOpen: true }))).toBe(false);
            expect(isWhiteboardOpen(makeState({ iAmSipGateway: true, isOpen: true }))).toBe(false);
        });

        it('isWhiteboardButtonVisible allows moderators, open whiteboards, or active collabDetails when enabled', () => {
            const baseConfig: IWhiteboardConfig = {
                collabServerBaseUrl: 'https://wb.example.com',
                enabled: true
            };

            expect(isWhiteboardButtonVisible(makeState({ whiteboardConfig: baseConfig }))).toBe(false);

            mocks.isLocalParticipantModerator.mockReturnValueOnce(true);
            expect(isWhiteboardButtonVisible(makeState({ whiteboardConfig: baseConfig }))).toBe(true);

            expect(isWhiteboardButtonVisible(makeState({
                isOpen: true,
                whiteboardConfig: baseConfig
            }))).toBe(true);

            expect(isWhiteboardButtonVisible(makeState({
                collabDetails: { roomId: 'r1', roomKey: 'k1' },
                whiteboardConfig: baseConfig
            }))).toBe(true);
        });

        it('isWhiteboardPresent checks remote participants map for WHITEBOARD_ID', () => {
            expect(isWhiteboardPresent(makeState())).toBe(false);

            mocks.getRemoteParticipants.mockReturnValueOnce(new Map([ [ WHITEBOARD_ID, {} ] ]));
            expect(isWhiteboardPresent(makeState())).toBe(true);
        });

        it('isWhiteboardVisible checks pinned participant or large video participant', () => {
            expect(isWhiteboardVisible(makeState())).toBe(false);

            mocks.getPinnedParticipant.mockReturnValueOnce({ id: WHITEBOARD_ID });
            expect(isWhiteboardVisible(makeState())).toBe(true);

            expect(isWhiteboardVisible(makeState({ largeVideoParticipantId: WHITEBOARD_ID }))).toBe(true);
        });
    });

    describe('user limit enforcement and notifications', () => {
        it('returns false for both checks when userLimit is unset', () => {
            mocks.getParticipantCount.mockReturnValue(100);
            const state = makeState({ whiteboardConfig: {} });

            expect(shouldEnforceUserLimit(state)).toBe(false);
            expect(shouldNotifyUserLimit(state)).toBe(false);
        });

        it('enforces MIN_USER_LIMIT floor when configured userLimit is smaller', () => {
            const state = makeState({
                whiteboardConfig: { userLimit: 3 }
            });

            mocks.getParticipantCount.mockReturnValueOnce(MIN_USER_LIMIT);
            expect(shouldEnforceUserLimit(state)).toBe(false);

            mocks.getParticipantCount.mockReturnValueOnce(MIN_USER_LIMIT + 1);
            expect(shouldEnforceUserLimit(state)).toBe(true);
        });

        it('checks shouldNotifyUserLimit against USER_LIMIT_THRESHOLD and skips recorders/SIP gateways', () => {
            const limit = MIN_USER_LIMIT + 4;
            const state = makeState({
                whiteboardConfig: { userLimit: limit }
            });

            mocks.getParticipantCount.mockReturnValueOnce(limit - USER_LIMIT_THRESHOLD);
            expect(shouldNotifyUserLimit(state)).toBe(false);

            mocks.getParticipantCount.mockReturnValueOnce(limit - USER_LIMIT_THRESHOLD + 1);
            expect(shouldNotifyUserLimit(state)).toBe(true);

            expect(shouldNotifyUserLimit(makeState({
                iAmRecorder: true,
                whiteboardConfig: { userLimit: limit }
            }))).toBe(false);
            expect(shouldNotifyUserLimit(makeState({
                iAmSipGateway: true,
                whiteboardConfig: { userLimit: limit }
            }))).toBe(false);
        });
    });

    describe('URL generation', () => {
        it('generateCollabServerUrl returns undefined when collabServerBaseUrl is missing', () => {
            expect(generateCollabServerUrl(makeState())).toBeUndefined();
        });

        it('generateCollabServerUrl hashes room path and appends breakout room id when in breakout room', () => {
            const mainUrl = generateCollabServerUrl(makeState({
                pathname: '/my-meeting',
                whiteboardConfig: { collabServerBaseUrl: 'https://wb.example.com' }
            }));

            expect(mainUrl).toBe(`https://wb.example.com/?room=${md5.hex('/my-meeting')}`);

            mocks.isInBreakoutRoom.mockReturnValueOnce(true);
            mocks.getCurrentRoomId.mockReturnValueOnce('breakout-room-1');

            const breakoutUrl = generateCollabServerUrl(makeState({
                pathname: '/my-meeting',
                whiteboardConfig: { collabServerBaseUrl: 'https://wb.example.com' }
            }));

            expect(breakoutUrl).toBe(`https://wb.example.com/?room=${md5.hex('/my-meeting|breakout-room-1')}`);
        });

        it('getWhiteboardInfoForURIString returns undefined when locationUrl or collabServerUrl is missing', () => {
            expect(getWhiteboardInfoForURIString('', 'https://wb.example.com', { roomId: 'r', roomKey: 'k' }, 'Alice'))
                .toBeUndefined();
            expect(getWhiteboardInfoForURIString('https://meet.example.com/room', '', { roomId: 'r', roomKey: 'k' }, 'Alice'))
                .toBeUndefined();
        });

        it('getWhiteboardInfoForURIString encodes whiteboard state into the hash fragment', () => {
            vi.stubGlobal('window', { TextEncoder });

            try {
                const result = getWhiteboardInfoForURIString(
                    'https://meet.example.com/my-room',
                    'https://wb.example.com?room=123',
                    { roomId: 'wb-room', roomKey: 'wb-key' },
                    'Alice'
                );

                expect(result).toBeDefined();
                expect(result?.startsWith(`https://meet.example.com/${WHITEBOARD_PATH_NAME}#state=`)).toBe(true);

                const encodedState = result?.split('#state=')[1] ?? '';
                const normalizedBase64 = encodedState.replace(/-/g, '+').replace(/_/g, '/');
                const decoded = JSON.parse(Buffer.from(normalizedBase64, 'base64').toString('utf8'));

                expect(decoded).toEqual({
                    collabServerUrl: 'https://wb.example.com?room=123',
                    localParticipantName: 'Alice',
                    roomId: 'wb-room',
                    roomKey: 'wb-key'
                });
            } finally {
                vi.unstubAllGlobals();
            }
        });
    });
});
