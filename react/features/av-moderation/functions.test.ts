import { describe, expect, it } from 'vitest';

import '../base/participants/testMocks';

import { IReduxState } from '../app/types';
import { PARTICIPANT_ROLE } from '../base/participants/constants';
import { IParticipant } from '../base/participants/types';

import { MEDIA_TYPE, MediaType } from './constants';
import {
    canRejectParticipant,
    isEnabled,
    isEnabledFromState,
    isForceMuted,
    isLocalParticipantApproved,
    isLocalParticipantApprovedFromState,
    isParticipantApproved,
    isSupported,
    shouldShowModeratedNotification
} from './functions';
import { IAVModerationState } from './reducer';

/**
 * Helper to create a minimal Redux state for A/V moderation selector tests.
 *
 * @param {Object} overrides - Partial overrides for feature slices.
 * @returns {IReduxState}
 */
function createState(overrides: {
    avModeration?: Partial<IAVModerationState>;
    conference?: {
        getBreakoutRooms?: () => { isBreakoutRoom: () => boolean; };
        isAVModerationSupported?: () => boolean;
    };
    localRole?: string;
} = {}): IReduxState {
    const avModeration: IAVModerationState = {
        audioModerationEnabled: false,
        videoModerationEnabled: false,
        desktopModerationEnabled: false,
        audioUnmuteApproved: false,
        videoUnmuteApproved: false,
        desktopUnmuteApproved: false,
        audioWhitelist: {},
        videoWhitelist: {},
        desktopWhitelist: {},
        ...overrides.avModeration
    };

    return {
        'features/av-moderation': avModeration,
        'features/base/conference': {
            conference: overrides.conference
        },
        'features/base/participants': {
            local: {
                id: 'local-1',
                local: true,
                role: overrides.localRole ?? PARTICIPANT_ROLE.NONE
            }
        }
    } as unknown as IReduxState;
}

describe('av-moderation functions', () => {
    const remoteParticipant = { id: 'p-1', local: false, role: PARTICIPANT_ROLE.NONE } as IParticipant;
    const remoteModerator = { id: 'mod-1', local: false, role: PARTICIPANT_ROLE.MODERATOR } as IParticipant;

    describe('isEnabledFromState / isEnabled', () => {
        it.each([
            [ MEDIA_TYPE.AUDIO, 'audioModerationEnabled' ],
            [ MEDIA_TYPE.VIDEO, 'videoModerationEnabled' ],
            [ MEDIA_TYPE.DESKTOP, 'desktopModerationEnabled' ]
        ] as const)('returns true/false for %s', (mediaType, key) => {
            const enabledState = createState({ avModeration: { [key]: true } });
            const disabledState = createState({ avModeration: { [key]: false } });

            expect(isEnabledFromState(mediaType, enabledState)).toBe(true);
            expect(isEnabled(mediaType)(enabledState)).toBe(true);
            expect(isEnabledFromState(mediaType, disabledState)).toBe(false);
            expect(isEnabled(mediaType)(disabledState)).toBe(false);
        });

        it('returns false when av-moderation state slice is missing', () => {
            const state = {} as unknown as IReduxState;

            expect(isEnabledFromState(MEDIA_TYPE.AUDIO, state)).toBe(false);
        });

        it('throws on unknown media type', () => {
            const state = createState();

            expect(() => isEnabledFromState('unknown' as MediaType, state)).toThrow('Unknown media type: unknown');
        });
    });

    describe('isSupported', () => {
        it('returns true when conference supports AV moderation and not in a breakout room', () => {
            const state = createState({
                conference: {
                    getBreakoutRooms: () => ({ isBreakoutRoom: () => false }),
                    isAVModerationSupported: () => true
                }
            });

            expect(isSupported()(state)).toBe(true);
        });

        it('returns false when in a breakout room', () => {
            const state = createState({
                conference: {
                    getBreakoutRooms: () => ({ isBreakoutRoom: () => true }),
                    isAVModerationSupported: () => true
                }
            });

            expect(isSupported()(state)).toBe(false);
        });

        it('returns false when there is no conference', () => {
            const state = createState({ conference: undefined });

            expect(isSupported()(state)).toBe(false);
        });

        it('returns false when conference does not support AV moderation', () => {
            const state = createState({
                conference: {
                    getBreakoutRooms: () => ({ isBreakoutRoom: () => false }),
                    isAVModerationSupported: () => false
                }
            });

            expect(isSupported()(state)).toBe(false);
        });
    });

    describe('isLocalParticipantApprovedFromState / isLocalParticipantApproved', () => {
        it.each([
            [ MEDIA_TYPE.AUDIO, 'audioUnmuteApproved' ],
            [ MEDIA_TYPE.VIDEO, 'videoUnmuteApproved' ],
            [ MEDIA_TYPE.DESKTOP, 'desktopUnmuteApproved' ]
        ] as const)('returns true/false for %s when not a moderator', (mediaType, key) => {
            const approvedState = createState({ avModeration: { [key]: true } });
            const unapprovedState = createState({ avModeration: { [key]: false } });

            expect(isLocalParticipantApprovedFromState(mediaType, approvedState)).toBe(true);
            expect(isLocalParticipantApproved(mediaType)(approvedState)).toBe(true);
            expect(isLocalParticipantApprovedFromState(mediaType, unapprovedState)).toBe(false);
            expect(isLocalParticipantApproved(mediaType)(unapprovedState)).toBe(false);
        });

        it('always returns true when local participant is a moderator', () => {
            const state = createState({
                localRole: PARTICIPANT_ROLE.MODERATOR
            });

            expect(isLocalParticipantApprovedFromState(MEDIA_TYPE.AUDIO, state)).toBe(true);
            expect(isLocalParticipantApprovedFromState(MEDIA_TYPE.VIDEO, state)).toBe(true);
            expect(isLocalParticipantApprovedFromState(MEDIA_TYPE.DESKTOP, state)).toBe(true);
        });

        it('throws on unknown media type for non-moderator', () => {
            const state = createState();

            expect(() => isLocalParticipantApprovedFromState('unknown' as MediaType, state))
                .toThrow('Unknown media type: unknown');
        });
    });

    describe('isParticipantApproved', () => {
        it.each([
            [ MEDIA_TYPE.AUDIO, 'audioWhitelist' ],
            [ MEDIA_TYPE.VIDEO, 'videoWhitelist' ],
            [ MEDIA_TYPE.DESKTOP, 'desktopWhitelist' ]
        ] as const)('returns true when participant is in %s whitelist', (mediaType, whitelistKey) => {
            const state = createState({
                avModeration: {
                    [whitelistKey]: { 'p-1': true }
                }
            });

            expect(isParticipantApproved('p-1', mediaType)(state)).toBe(true);
            expect(isParticipantApproved('p-2', mediaType)(state)).toBe(false);
        });

        it('returns false for inherited Object.prototype keys like toString', () => {
            const state = createState({
                avModeration: {
                    audioWhitelist: {}
                }
            });

            expect(isParticipantApproved('toString', MEDIA_TYPE.AUDIO)(state)).toBe(false);
        });
    });

    describe('shouldShowModeratedNotification', () => {
        it('returns true when moderation is enabled and local participant is not approved', () => {
            const state = createState({
                avModeration: {
                    audioModerationEnabled: true,
                    audioUnmuteApproved: false
                }
            });

            expect(shouldShowModeratedNotification(MEDIA_TYPE.AUDIO, state)).toBe(true);
        });

        it('returns false when moderation is disabled', () => {
            const state = createState({
                avModeration: {
                    audioModerationEnabled: false,
                    audioUnmuteApproved: false
                }
            });

            expect(shouldShowModeratedNotification(MEDIA_TYPE.AUDIO, state)).toBe(false);
        });

        it('returns false when moderation is enabled and local participant is approved', () => {
            const state = createState({
                avModeration: {
                    audioModerationEnabled: true,
                    audioUnmuteApproved: true
                }
            });

            expect(shouldShowModeratedNotification(MEDIA_TYPE.AUDIO, state)).toBe(false);
        });
    });

    describe('isForceMuted', () => {
        const localParticipant = { id: 'local-1', local: true, role: PARTICIPANT_ROLE.NONE } as IParticipant;
        const localModerator = { id: 'local-1', local: true, role: PARTICIPANT_ROLE.MODERATOR } as IParticipant;

        it('returns false when moderation is disabled', () => {
            const state = createState({
                avModeration: { audioModerationEnabled: false }
            });

            expect(isForceMuted(remoteParticipant, MEDIA_TYPE.AUDIO, state)).toBe(false);
        });

        it('returns false for a local moderator even when not approved', () => {
            const state = createState({
                avModeration: { audioModerationEnabled: true, audioUnmuteApproved: false },
                localRole: PARTICIPANT_ROLE.MODERATOR
            });

            expect(isForceMuted(localModerator, MEDIA_TYPE.AUDIO, state)).toBe(false);
        });

        it('checks local participant approval when participant is local', () => {
            const unapprovedState = createState({
                avModeration: { audioModerationEnabled: true, audioUnmuteApproved: false }
            });
            const approvedState = createState({
                avModeration: { audioModerationEnabled: true, audioUnmuteApproved: true }
            });

            expect(isForceMuted(localParticipant, MEDIA_TYPE.AUDIO, unapprovedState)).toBe(true);
            expect(isForceMuted(localParticipant, MEDIA_TYPE.AUDIO, approvedState)).toBe(false);
        });

        it('returns false for a remote moderator', () => {
            const state = createState({
                avModeration: { audioModerationEnabled: true }
            });

            expect(isForceMuted(remoteModerator, MEDIA_TYPE.AUDIO, state)).toBe(false);
        });

        it('checks whitelist for a remote non-moderator participant', () => {
            const state = createState({
                avModeration: {
                    audioModerationEnabled: true,
                    audioWhitelist: { 'p-1': true }
                }
            });

            expect(isForceMuted(remoteParticipant, MEDIA_TYPE.AUDIO, state)).toBe(false);
            expect(isForceMuted({ ...remoteParticipant, id: 'p-2' }, MEDIA_TYPE.AUDIO, state)).toBe(true);
        });

        it('returns true for an undefined participant when moderation is enabled', () => {
            const state = createState({
                avModeration: { audioModerationEnabled: true }
            });

            expect(isForceMuted(undefined, MEDIA_TYPE.AUDIO, state)).toBe(true);
        });
    });

    describe('canRejectParticipant', () => {
        it('returns false when moderation is disabled', () => {
            const state = createState({
                avModeration: {
                    audioModerationEnabled: false,
                    audioWhitelist: { 'p-1': true }
                }
            });

            expect(canRejectParticipant(remoteParticipant, MEDIA_TYPE.AUDIO, state)).toBe(false);
        });

        it('returns false when participant is a moderator', () => {
            const state = createState({
                avModeration: { audioModerationEnabled: true }
            });

            expect(canRejectParticipant(remoteModerator, MEDIA_TYPE.AUDIO, state)).toBe(false);
        });

        it('returns false when participant is already force muted', () => {
            const state = createState({
                avModeration: {
                    audioModerationEnabled: true,
                    audioWhitelist: {}
                }
            });

            expect(canRejectParticipant(remoteParticipant, MEDIA_TYPE.AUDIO, state)).toBe(false);
        });

        it('returns true when moderation is enabled and participant is approved non-moderator', () => {
            const state = createState({
                avModeration: {
                    audioModerationEnabled: true,
                    audioWhitelist: { 'p-1': true }
                }
            });

            expect(canRejectParticipant(remoteParticipant, MEDIA_TYPE.AUDIO, state)).toBe(true);
        });
    });
});
