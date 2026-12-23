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
        ] as const)('checks %s whitelist for approved, missing, and rejected participants', (mediaType, whitelistKey) => {
            const approvedState = createState({
                avModeration: {
                    [whitelistKey]: { 'p-1': true }
                }
            });
            const rejectedState = createState({
                avModeration: {
                    [whitelistKey]: { 'p-1': false }
                }
            });

            expect(isParticipantApproved('p-1', mediaType)(approvedState)).toBe(true);
            expect(isParticipantApproved('p-2', mediaType)(approvedState)).toBe(false);
            expect(isParticipantApproved('p-1', mediaType)(rejectedState)).toBe(false);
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
        const mediaCases = [
            [ MEDIA_TYPE.AUDIO, 'audioModerationEnabled', 'audioUnmuteApproved' ],
            [ MEDIA_TYPE.VIDEO, 'videoModerationEnabled', 'videoUnmuteApproved' ],
            [ MEDIA_TYPE.DESKTOP, 'desktopModerationEnabled', 'desktopUnmuteApproved' ]
        ] as const;

        it.each(mediaCases)(
            'returns true for %s when moderation is enabled and local participant is not approved',
            (mediaType, enabledKey, approvedKey) => {
                const state = createState({
                    avModeration: {
                        [enabledKey]: true,
                        [approvedKey]: false
                    }
                });

                expect(shouldShowModeratedNotification(mediaType, state)).toBe(true);
            }
        );

        it.each(mediaCases)(
            'returns false for %s when moderation is disabled',
            (mediaType, enabledKey, approvedKey) => {
                const state = createState({
                    avModeration: {
                        [enabledKey]: false,
                        [approvedKey]: false
                    }
                });

                expect(shouldShowModeratedNotification(mediaType, state)).toBe(false);
            }
        );

        it.each(mediaCases)(
            'returns false for %s when moderation is enabled and local participant is approved',
            (mediaType, enabledKey, approvedKey) => {
                const state = createState({
                    avModeration: {
                        [enabledKey]: true,
                        [approvedKey]: true
                    }
                });

                expect(shouldShowModeratedNotification(mediaType, state)).toBe(false);
            }
        );
    });

    describe('isForceMuted', () => {
        const localParticipant = { id: 'local-1', local: true, role: PARTICIPANT_ROLE.NONE } as IParticipant;
        const localModerator = { id: 'local-1', local: true, role: PARTICIPANT_ROLE.MODERATOR } as IParticipant;
        const mediaCases = [
            [ MEDIA_TYPE.AUDIO, 'audioModerationEnabled', 'audioUnmuteApproved', 'audioWhitelist' ],
            [ MEDIA_TYPE.VIDEO, 'videoModerationEnabled', 'videoUnmuteApproved', 'videoWhitelist' ],
            [ MEDIA_TYPE.DESKTOP, 'desktopModerationEnabled', 'desktopUnmuteApproved', 'desktopWhitelist' ]
        ] as const;

        it.each(mediaCases)('returns false for %s when moderation is disabled', (mediaType, enabledKey) => {
            const state = createState({
                avModeration: { [enabledKey]: false }
            });

            expect(isForceMuted(remoteParticipant, mediaType, state)).toBe(false);
        });

        it.each(mediaCases)(
            'returns false for %s for a local moderator even when not approved',
            (mediaType, enabledKey, approvedKey) => {
                const state = createState({
                    avModeration: { [enabledKey]: true, [approvedKey]: false },
                    localRole: PARTICIPANT_ROLE.MODERATOR
                });

                expect(isForceMuted(localModerator, mediaType, state)).toBe(false);
            }
        );

        it.each(mediaCases)(
            'checks local participant approval for %s when participant is local',
            (mediaType, enabledKey, approvedKey) => {
                const unapprovedState = createState({
                    avModeration: { [enabledKey]: true, [approvedKey]: false }
                });
                const approvedState = createState({
                    avModeration: { [enabledKey]: true, [approvedKey]: true }
                });

                expect(isForceMuted(localParticipant, mediaType, unapprovedState)).toBe(true);
                expect(isForceMuted(localParticipant, mediaType, approvedState)).toBe(false);
            }
        );

        it.each(mediaCases)('returns false for %s for a remote moderator', (mediaType, enabledKey) => {
            const state = createState({
                avModeration: { [enabledKey]: true }
            });

            expect(isForceMuted(remoteModerator, mediaType, state)).toBe(false);
        });

        it.each(mediaCases)(
            'checks %s whitelist for a remote non-moderator participant',
            (mediaType, enabledKey, _approvedKey, whitelistKey) => {
                const state = createState({
                    avModeration: {
                        [enabledKey]: true,
                        [whitelistKey]: { 'p-1': true }
                    }
                });

                expect(isForceMuted(remoteParticipant, mediaType, state)).toBe(false);
                expect(isForceMuted({ ...remoteParticipant, id: 'p-2' }, mediaType, state)).toBe(true);
            }
        );

        it.each(mediaCases)(
            'treats an undefined participant as not approved and returns true for %s when moderation is enabled',
            (mediaType, enabledKey) => {
                const state = createState({
                    avModeration: { [enabledKey]: true }
                });

                expect(isForceMuted(undefined, mediaType, state)).toBe(true);
            }
        );
    });

    describe('canRejectParticipant', () => {
        const mediaCases = [
            [ MEDIA_TYPE.AUDIO, 'audioModerationEnabled', 'audioWhitelist' ],
            [ MEDIA_TYPE.VIDEO, 'videoModerationEnabled', 'videoWhitelist' ],
            [ MEDIA_TYPE.DESKTOP, 'desktopModerationEnabled', 'desktopWhitelist' ]
        ] as const;

        it.each(mediaCases)(
            'returns false for %s when moderation is disabled',
            (mediaType, enabledKey, whitelistKey) => {
                const state = createState({
                    avModeration: {
                        [enabledKey]: false,
                        [whitelistKey]: { 'p-1': true }
                    }
                });

                expect(canRejectParticipant(remoteParticipant, mediaType, state)).toBe(false);
            }
        );

        it.each(mediaCases)('returns false for %s when participant is a moderator', (mediaType, enabledKey) => {
            const state = createState({
                avModeration: { [enabledKey]: true }
            });

            expect(canRejectParticipant(remoteModerator, mediaType, state)).toBe(false);
        });

        it.each(mediaCases)(
            'returns false for %s when participant is already force muted',
            (mediaType, enabledKey, whitelistKey) => {
                const state = createState({
                    avModeration: {
                        [enabledKey]: true,
                        [whitelistKey]: {}
                    }
                });

                expect(canRejectParticipant(remoteParticipant, mediaType, state)).toBe(false);
            }
        );

        it.each(mediaCases)('returns false for %s when participant is undefined', (mediaType, enabledKey) => {
            const state = createState({
                avModeration: { [enabledKey]: true }
            });

            expect(canRejectParticipant(undefined, mediaType, state)).toBe(false);
        });

        it.each(mediaCases)(
            'returns true for %s when moderation is enabled and participant is approved non-moderator',
            (mediaType, enabledKey, whitelistKey) => {
                const state = createState({
                    avModeration: {
                        [enabledKey]: true,
                        [whitelistKey]: { 'p-1': true }
                    }
                });

                expect(canRejectParticipant(remoteParticipant, mediaType, state)).toBe(true);
            }
        );
    });
});
