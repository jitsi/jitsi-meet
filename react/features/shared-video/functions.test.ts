import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { IJitsiConference } from '../base/conference/reducer';
import { MEET_FEATURES } from '../base/jwt/constants';

import {
    ALLOW_ALL_URL_DOMAINS,
    PLAYBACK_START,
    PLAYBACK_STATUSES,
    SHARED_VIDEO,
    VIDEO_PLAYER_PARTICIPANT_NAME,
    YOUTUBE_PLAYER_PARTICIPANT_NAME,
    YOUTUBE_URL_DOMAIN
} from './constants';
import {
    canShareVideo,
    isShareVideoDisabled,
    isSharedVideoButtonVisible,
    isSharedVideoEnabled,
    isSharingStatus,
    isURLAllowedForSharedVideo,
    isVideoPlaying,
    sendShareVideoCommand
} from './functions';

const mocks = vi.hoisted(() => ({
    getFakeParticipants: vi.fn(),
    getLocalParticipant: vi.fn(),
    isJwtFeatureEnabled: vi.fn()
}));

vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: mocks.isJwtFeatureEnabled
}));
vi.mock('../base/participants/functions', () => ({
    getFakeParticipants: mocks.getFakeParticipants,
    getLocalParticipant: mocks.getLocalParticipant
}));

interface IStateOverrides {
    disableThirdPartyRequests?: boolean;
    ownerId?: string;
    sharedVideoRestricted?: boolean;
    status?: string;
}

/**
 * Builds a minimal Redux state for testing shared-video functions.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    return {
        'features/base/config': {
            disableThirdPartyRequests: overrides.disableThirdPartyRequests
        },
        'features/shared-video': {
            ownerId: overrides.ownerId,
            sharedVideoRestricted: overrides.sharedVideoRestricted ?? false,
            status: overrides.status
        }
    } as unknown as IReduxState;
}

describe('Shared Video Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getFakeParticipants.mockReturnValue(new Map());
        mocks.getLocalParticipant.mockReturnValue({ id: 'local-1' });
        mocks.isJwtFeatureEnabled.mockReturnValue(false);
    });

    describe('isSharingStatus', () => {
        it.each([
            [ PLAYBACK_STATUSES.PLAYING, true ],
            [ PLAYBACK_STATUSES.PAUSED, true ],
            [ PLAYBACK_START, true ],
            [ PLAYBACK_STATUSES.STOPPED, false ],
            [ '', false ]
        ])('status=%s -> %s', (status, expected) => {
            expect(isSharingStatus(status)).toBe(expected);
        });
    });

    describe('isVideoPlaying', () => {
        it.each([
            [ true, 'video player fake participant', [ [ 'f1', { name: VIDEO_PLAYER_PARTICIPANT_NAME } ] ] ],
            [ true, 'YouTube player fake participant', [ [ 'f1', { name: YOUTUBE_PLAYER_PARTICIPANT_NAME } ] ] ],
            [ false, 'unrelated fake participant', [ [ 'f1', { name: 'ScreenShare' } ] ] ],
            [ false, 'no fake participants', [] ]
        ])('returns %s for %s', (expected, _, entries) => {
            mocks.getFakeParticipants.mockReturnValue(new Map(entries as Array<[string, { name: string; }]>));

            expect(isVideoPlaying(makeState())).toBe(expected);
        });
    });

    describe('feature availability and permissions', () => {
        it('isSharedVideoEnabled reflects disableThirdPartyRequests', () => {
            expect(isSharedVideoEnabled(makeState())).toBe(true);
            expect(isSharedVideoEnabled(makeState({ disableThirdPartyRequests: false }))).toBe(true);
            expect(isSharedVideoEnabled(makeState({ disableThirdPartyRequests: true }))).toBe(false);
        });

        it('isShareVideoDisabled checks JWT feature only when sharedVideoRestricted is true', () => {
            expect(isShareVideoDisabled(makeState({ sharedVideoRestricted: false }))).toBe(false);
            expect(mocks.isJwtFeatureEnabled).not.toHaveBeenCalled();

            mocks.isJwtFeatureEnabled.mockReturnValue(false);
            expect(isShareVideoDisabled(makeState({ sharedVideoRestricted: true }))).toBe(true);
            expect(mocks.isJwtFeatureEnabled).toHaveBeenCalledWith(expect.any(Object), MEET_FEATURES.SHARE_VIDEO, false);

            mocks.isJwtFeatureEnabled.mockReturnValue(true);
            expect(isShareVideoDisabled(makeState({ sharedVideoRestricted: true }))).toBe(false);
        });

        it('canShareVideo requires both third-party requests enabled and permission allowed', () => {
            expect(canShareVideo(makeState())).toBe(true);
            expect(canShareVideo(makeState({ disableThirdPartyRequests: true }))).toBe(false);
            expect(canShareVideo(makeState({ sharedVideoRestricted: true }))).toBe(false);
        });

        describe('isSharedVideoButtonVisible', () => {
            it('keeps button visible for local owner while sharing even when restricted', () => {
                expect(isSharedVideoButtonVisible(makeState({
                    ownerId: 'local-1',
                    sharedVideoRestricted: true,
                    status: PLAYBACK_STATUSES.PLAYING
                }))).toBe(true);

                expect(isSharedVideoButtonVisible(makeState({
                    ownerId: 'local-1',
                    sharedVideoRestricted: true,
                    status: PLAYBACK_STATUSES.PAUSED
                }))).toBe(true);

                expect(isSharedVideoButtonVisible(makeState({
                    ownerId: 'local-1',
                    sharedVideoRestricted: true,
                    status: PLAYBACK_START
                }))).toBe(true);
            });

            it('returns false when ownerId is missing and local participant is undefined', () => {
                mocks.getLocalParticipant.mockReturnValueOnce(undefined);
                expect(isSharedVideoButtonVisible(makeState({
                    ownerId: undefined,
                    sharedVideoRestricted: true,
                    status: PLAYBACK_STATUSES.PAUSED
                }))).toBe(false);
            });

            it('returns false for non-owner, stopped state, or disabled third-party requests', () => {
                expect(isSharedVideoButtonVisible(makeState({
                    ownerId: 'remote-2',
                    sharedVideoRestricted: true,
                    status: PLAYBACK_STATUSES.PLAYING
                }))).toBe(false);

                expect(isSharedVideoButtonVisible(makeState({
                    ownerId: 'local-1',
                    sharedVideoRestricted: true,
                    status: PLAYBACK_STATUSES.STOPPED
                }))).toBe(false);

                expect(isSharedVideoButtonVisible(makeState({
                    disableThirdPartyRequests: true,
                    ownerId: 'local-1',
                    sharedVideoRestricted: false,
                    status: PLAYBACK_STATUSES.PLAYING
                }))).toBe(false);
            });
        });
    });

    describe('isURLAllowedForSharedVideo', () => {
        it.each([
            [ false, 'empty URL', '', [ YOUTUBE_URL_DOMAIN ], true ],
            [ false, 'non-HTTP protocol', 'javascript:alert(1)', [ ALLOW_ALL_URL_DOMAINS ], false ],
            [ false, 'ftp protocol', 'ftp://example.com/video.mp4', [ ALLOW_ALL_URL_DOMAINS ], false ],
            [ true, 'matching domain', `https://${YOUTUBE_URL_DOMAIN}/watch?v=123`, [ YOUTUBE_URL_DOMAIN ], false ],
            [ false, 'unlisted domain', 'https://evil.example.com/video.mp4', [ YOUTUBE_URL_DOMAIN ], false ],
            [ true, 'wildcard ALLOW_ALL_URL_DOMAINS', 'https://example.com/video.mp4', [ ALLOW_ALL_URL_DOMAINS ], false ],
            [ true, 'YouTube ID when allowed and enabled', 'dQw4w9WgXcQ', [ YOUTUBE_URL_DOMAIN ], true ],
            [ false, 'YouTube ID when non-URLs are disallowed', 'dQw4w9WgXcQ', [ YOUTUBE_URL_DOMAIN ], false ],
            [ false, 'YouTube ID when YouTube domain is not allowed', 'dQw4w9WgXcQ', [ 'vimeo.com' ], true ]
        ])('returns %s for %s', (expected, _, url, allowedDomains, considerNonURLs) => {
            expect(isURLAllowedForSharedVideo(url, allowedDomains, considerNonURLs)).toBe(expected);
        });
    });

    describe('sendShareVideoCommand', () => {
        it('sends SHARED_VIDEO command via conference.sendCommandOnce', () => {
            const sendCommandOnce = vi.fn();

            sendShareVideoCommand({
                conference: { sendCommandOnce } as unknown as IJitsiConference,
                id: 'vid-1',
                localParticipantId: 'p1',
                muted: true,
                status: PLAYBACK_STATUSES.PLAYING,
                time: 12.5,
                volume: 0.8
            });

            expect(sendCommandOnce).toHaveBeenCalledWith(SHARED_VIDEO, {
                value: 'vid-1',
                attributes: {
                    from: 'p1',
                    muted: true,
                    state: PLAYBACK_STATUSES.PLAYING,
                    time: 12.5,
                    volume: 0.8
                }
            });
        });

        it('does not throw when conference is missing', () => {
            expect(() => sendShareVideoCommand({
                id: 'vid-1',
                status: PLAYBACK_STATUSES.STOPPED,
                time: 0
            })).not.toThrow();
        });
    });
});
