import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';

import {
    E2EE_OFF_SOUND_ID,
    E2EE_ON_SOUND_ID,
    MAX_MODE,
    MAX_MODE_LIMIT,
    MAX_MODE_THRESHOLD
} from './constants';
import {
    canToggleE2EE,
    displayVerification,
    doesEveryoneSupportE2EE,
    getE2EEBlockingService,
    isE2EEOnInMeeting,
    isMaxModeReached,
    isMaxModeThresholdReached,
    registerE2eeAudioFiles,
    unregisterE2eeAudioFiles
} from './functions';
import { E2EE_OFF_SOUND_FILE, E2EE_ON_SOUND_FILE } from './sounds';

const mocks = vi.hoisted(() => ({
    getCurrentConference: vi.fn(),
    getParticipantById: vi.fn(),
    getParticipantCount: vi.fn(),
    getParticipantCountWithFake: vi.fn(),
    getSoundFileSrc: vi.fn((file: string, lang: string) => `${lang}/${file}`),
    isAsyncTranscriptionActive: vi.fn(),
    isAudioTranslationActiveInMeeting: vi.fn(),
    isLocalParticipantModerator: vi.fn(),
    isTranscribing: vi.fn(),
    registerSound: vi.fn((id: string, src: string) => ({ type: 'REGISTER_SOUND', id, src })),
    unregisterSound: vi.fn((id: string) => ({ type: 'UNREGISTER_SOUND', id }))
}));

vi.mock('i18next', () => ({ default: { language: 'en' } }));
vi.mock('../audio-translation/functions', () => ({
    isAudioTranslationActiveInMeeting: mocks.isAudioTranslationActiveInMeeting
}));
vi.mock('../base/conference/functions', () => ({
    getCurrentConference: mocks.getCurrentConference
}));
vi.mock('../base/media/functions', () => ({
    getSoundFileSrc: mocks.getSoundFileSrc
}));
vi.mock('../base/participants/functions', () => ({
    getParticipantById: mocks.getParticipantById,
    getParticipantCount: mocks.getParticipantCount,
    getParticipantCountWithFake: mocks.getParticipantCountWithFake,
    isLocalParticipantModerator: mocks.isLocalParticipantModerator
}));
vi.mock('../base/sounds/actions', () => ({
    registerSound: mocks.registerSound,
    unregisterSound: mocks.unregisterSound
}));
vi.mock('../transcribing/functions', () => ({
    isAsyncTranscriptionActive: mocks.isAsyncTranscriptionActive,
    isTranscribing: mocks.isTranscribing
}));

interface IStateOverrides {
    agents?: Record<string, { state?: string; }>;
    e2eeEnabled?: boolean;
    e2eeSupported?: boolean;
    externallyManagedKey?: boolean;
    isConferenceE2EEEnabled?: boolean;
    maxMode?: string;
    numberOfParticipantsDisabledE2EE?: number;
    numberOfParticipantsNotSupportingE2EE?: number;
    omitE2EEState?: boolean;
}

/**
 * Builds a minimal Redux state for testing e2ee functions.
 *
 * @param {IStateOverrides} overrides - Optional state overrides.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    return {
        'features/base/config': {
            e2ee: { externallyManagedKey: overrides.externallyManagedKey }
        },
        'features/base/conference': {
            conference: {
                isE2EEEnabled: () => overrides.isConferenceE2EEEnabled ?? false
            },
            e2eeSupported: overrides.e2eeSupported ?? false,
            metadata: overrides.agents ? { agents: overrides.agents } : {}
        },
        'features/base/participants': {
            numberOfParticipantsDisabledE2EE: overrides.numberOfParticipantsDisabledE2EE ?? 0,
            numberOfParticipantsNotSupportingE2EE: overrides.numberOfParticipantsNotSupportingE2EE ?? 0
        },
        ...(overrides.omitE2EEState
            ? {}
            : {
                'features/e2ee': {
                    enabled: overrides.e2eeEnabled ?? false,
                    maxMode: overrides.maxMode ?? MAX_MODE.DISABLED
                }
            })
    } as unknown as IReduxState;
}

describe('E2EE Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.getParticipantCount.mockReturnValue(2);
        mocks.getParticipantCountWithFake.mockReturnValue(2);
        mocks.getParticipantById.mockReturnValue(undefined);
        mocks.isTranscribing.mockReturnValue(false);
        mocks.isAsyncTranscriptionActive.mockReturnValue(false);
        mocks.isAudioTranslationActiveInMeeting.mockReturnValue(false);
    });

    describe('doesEveryoneSupportE2EE', () => {
        it('uses conference e2eeSupported when alone in the meeting', () => {
            mocks.getParticipantCountWithFake.mockReturnValue(1);

            expect(doesEveryoneSupportE2EE(makeState({
                e2eeSupported: true,
                numberOfParticipantsNotSupportingE2EE: 1
            }))).toBe(true);

            expect(doesEveryoneSupportE2EE(makeState({
                e2eeSupported: false,
                numberOfParticipantsNotSupportingE2EE: 0
            }))).toBe(false);
        });

        it('checks numberOfParticipantsNotSupportingE2EE when multiple participants are present', () => {
            mocks.getParticipantCountWithFake.mockReturnValue(3);

            expect(doesEveryoneSupportE2EE(makeState({
                e2eeSupported: false,
                numberOfParticipantsNotSupportingE2EE: 0
            }))).toBe(true);

            expect(doesEveryoneSupportE2EE(makeState({
                e2eeSupported: true,
                numberOfParticipantsNotSupportingE2EE: 1
            }))).toBe(false);
        });
    });

    describe('isMaxModeReached and isMaxModeThresholdReached', () => {
        it.each([
            [ MAX_MODE_LIMIT - 1, false, false ],
            [ MAX_MODE_LIMIT, true, false ],
            [ MAX_MODE_LIMIT + MAX_MODE_THRESHOLD - 1, true, false ],
            [ MAX_MODE_LIMIT + MAX_MODE_THRESHOLD, true, true ]
        ])('for %i participants returns maxMode=%s and threshold=%s', (count, expectedMax, expectedThreshold) => {
            mocks.getParticipantCount.mockReturnValue(count);
            const state = makeState();

            expect(isMaxModeReached(state)).toBe(expectedMax);
            expect(isMaxModeThresholdReached(state)).toBe(expectedThreshold);
        });
    });

    describe('displayVerification', () => {
        it('returns true only when conference E2EE is enabled, verification is available, and not yet verified', () => {
            mocks.getParticipantById.mockReturnValue({
                e2eeVerificationAvailable: true,
                e2eeVerified: undefined
            });

            expect(displayVerification(makeState({ isConferenceE2EEEnabled: true }), 'p1')).toBe(true);
            expect(displayVerification(makeState({ isConferenceE2EEEnabled: false }), 'p1')).toBe(false);
        });

        it.each([
            [ 'verification is unavailable', { e2eeVerificationAvailable: false, e2eeVerified: undefined } ],
            [ 'participant is already verified', { e2eeVerificationAvailable: true, e2eeVerified: true } ],
            [ 'participant verification failed', { e2eeVerificationAvailable: true, e2eeVerified: false } ],
            [ 'participant is missing', undefined ]
        ])('returns false when %s', (_, participant) => {
            mocks.getParticipantById.mockReturnValue(participant);

            expect(displayVerification(makeState({ isConferenceE2EEEnabled: true }), 'p1')).toBe(false);
        });
    });

    describe('isE2EEOnInMeeting', () => {
        it('returns true when local features/e2ee state is enabled', () => {
            mocks.getParticipantCount.mockReturnValue(2);

            expect(isE2EEOnInMeeting(makeState({
                e2eeEnabled: true,
                numberOfParticipantsDisabledE2EE: 2
            }))).toBe(true);
        });

        it('checks participant broadcast flags when local E2EE is off or state is omitted', () => {
            mocks.getParticipantCount.mockReturnValue(3);

            expect(isE2EEOnInMeeting(makeState({
                e2eeEnabled: false,
                numberOfParticipantsDisabledE2EE: 2
            }))).toBe(true);

            expect(isE2EEOnInMeeting(makeState({ omitE2EEState: true, numberOfParticipantsDisabledE2EE: 2 }))).toBe(true);
            expect(isE2EEOnInMeeting(makeState({ omitE2EEState: true, numberOfParticipantsDisabledE2EE: 3 }))).toBe(false);
        });
    });

    describe('getE2EEBlockingService', () => {
        it('returns agent when any metadata agent is active or provisioning, ignoring failed ones', () => {
            expect(getE2EEBlockingService(makeState({
                agents: { a1: { state: 'active' } }
            }))).toBe('agent');

            expect(getE2EEBlockingService(makeState({
                agents: {
                    a1: { state: 'failed' },
                    a2: { state: 'active' }
                }
            }))).toBe('agent');

            expect(getE2EEBlockingService(makeState({
                agents: { a1: {} }
            }))).toBe('agent');

            expect(getE2EEBlockingService(makeState({
                agents: { a1: { state: 'failed' } }
            }))).toBeUndefined();
        });

        it('prioritizes agent over transcription and translation, and transcription over translation', () => {
            mocks.isTranscribing.mockReturnValue(true);
            mocks.isAudioTranslationActiveInMeeting.mockReturnValue(true);

            expect(getE2EEBlockingService(makeState({
                agents: { a1: { state: 'connecting' } }
            }))).toBe('agent');

            expect(getE2EEBlockingService(makeState())).toBe('transcription');

            mocks.isTranscribing.mockReturnValue(false);
            mocks.isAsyncTranscriptionActive.mockReturnValue(true);
            expect(getE2EEBlockingService(makeState())).toBe('transcription');

            mocks.isAsyncTranscriptionActive.mockReturnValue(false);
            expect(getE2EEBlockingService(makeState())).toBe('translation');

            mocks.isAudioTranslationActiveInMeeting.mockReturnValue(false);
            expect(getE2EEBlockingService(makeState())).toBeUndefined();
        });
    });

    describe('canToggleE2EE', () => {
        beforeEach(() => {
            mocks.isLocalParticipantModerator.mockReturnValue(true);
            mocks.getCurrentConference.mockReturnValue({ isE2EESupported: () => true });
        });

        it.each([ true, false ])('allows a moderator (enabled: %s)', enabled => {
            expect(canToggleE2EE(makeState(), enabled)).toBe(true);
        });

        it.each([ true, false ])('allows no one where it is not supported (enabled: %s)', enabled => {
            mocks.getCurrentConference.mockReturnValue({ isE2EESupported: () => false });

            expect(canToggleE2EE(makeState(), enabled)).toBe(false);
        });

        it.each([ true, false ])('allows no one outside of a conference (enabled: %s)', enabled => {
            mocks.getCurrentConference.mockReturnValue(undefined);

            expect(canToggleE2EE(makeState(), enabled)).toBe(false);
        });

        it.each([ true, false ])('allows a non-moderator only with externally managed keys (enabled: %s)', enabled => {
            mocks.isLocalParticipantModerator.mockReturnValue(false);

            expect(canToggleE2EE(makeState(), enabled)).toBe(false);
            expect(canToggleE2EE(makeState({ externallyManagedKey: true }), enabled)).toBe(true);
        });

        it.each([ MAX_MODE.ENABLED, MAX_MODE.THRESHOLD_EXCEEDED ])('only allows turning it off in "%s"', maxMode => {
            const state = makeState({ maxMode });

            expect(canToggleE2EE(state, true)).toBe(false);
            expect(canToggleE2EE(state, false)).toBe(true);
        });

        it.each([ true, false ])('only allows turning it off while an agent is in use (external keys: %s)',
            externallyManagedKey => {
                const state = makeState({
                    agents: { a1: { state: 'active' } },
                    externallyManagedKey
                });

                expect(canToggleE2EE(state, true)).toBe(false);
                expect(canToggleE2EE(state, false)).toBe(true);
            });
    });

    describe('audio file registration', () => {
        it('dispatches unregister actions for both E2EE sounds', () => {
            const dispatch = vi.fn();

            unregisterE2eeAudioFiles(dispatch as unknown as IStore['dispatch']);

            expect(dispatch.mock.calls.map(([ action ]) => action)).toEqual([
                { type: 'UNREGISTER_SOUND', id: E2EE_OFF_SOUND_ID },
                { type: 'UNREGISTER_SOUND', id: E2EE_ON_SOUND_ID }
            ]);
        });

        it('dispatches register actions with localized files and optionally unregisters first in order', () => {
            const dispatch = vi.fn();

            registerE2eeAudioFiles(dispatch as unknown as IStore['dispatch'], false);
            expect(dispatch.mock.calls.map(([ action ]) => action)).toEqual([
                { type: 'REGISTER_SOUND', id: E2EE_OFF_SOUND_ID, src: `en/${E2EE_OFF_SOUND_FILE}` },
                { type: 'REGISTER_SOUND', id: E2EE_ON_SOUND_ID, src: `en/${E2EE_ON_SOUND_FILE}` }
            ]);

            dispatch.mockClear();
            registerE2eeAudioFiles(dispatch as unknown as IStore['dispatch'], true);
            expect(dispatch.mock.calls.map(([ action ]) => action)).toEqual([
                { type: 'UNREGISTER_SOUND', id: E2EE_OFF_SOUND_ID },
                { type: 'UNREGISTER_SOUND', id: E2EE_ON_SOUND_ID },
                { type: 'REGISTER_SOUND', id: E2EE_OFF_SOUND_ID, src: `en/${E2EE_OFF_SOUND_FILE}` },
                { type: 'REGISTER_SOUND', id: E2EE_ON_SOUND_ID, src: `en/${E2EE_ON_SOUND_FILE}` }
            ]);
        });
    });
});
