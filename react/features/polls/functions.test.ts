import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import { MEET_FEATURES } from '../base/jwt/constants';

import { POLLS_CLOSE_FEATURE } from './constants';
import {
    canClosePoll,
    getEditingPoll,
    getPoll,
    getPollAnswersToSend,
    getPollVoterNames,
    getUnreadPollCount,
    hasIdenticalAnswers,
    isCreatePollDisabled,
    isIdenticalToPreviousAnswer,
    isSubmitAnswerDisabled,
    shouldShowResults
} from './functions';
import { IAnswerData, IPollData } from './types';

const mocks = vi.hoisted(() => {
    return {
        getLocalParticipant: vi.fn(),
        getParticipantById: vi.fn(),
        getParticipantDisplayName: vi.fn(),
        iAmVisitor: vi.fn(),
        isJwtFeatureEnabled: vi.fn(),
        isLocalParticipantModerator: vi.fn(),
        isServerFeatureSupported: vi.fn()
    };
});

vi.mock('../base/connection/functions', () => ({
    isServerFeatureSupported: mocks.isServerFeatureSupported
}));
vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: mocks.isJwtFeatureEnabled
}));
vi.mock('../base/participants/functions', () => ({
    getLocalParticipant: mocks.getLocalParticipant,
    getParticipantById: mocks.getParticipantById,
    getParticipantDisplayName: mocks.getParticipantDisplayName,
    isLocalParticipantModerator: mocks.isLocalParticipantModerator
}));
vi.mock('../visitors/functions', () => ({
    iAmVisitor: mocks.iAmVisitor
}));

interface IStateOverrides {
    closePollFn?: unknown;
    hasConference?: boolean;
    pollCreationRequiresPermission?: boolean;
    pollCreationRestricted?: boolean;
    polls?: { [pollId: string]: Partial<IPollData>; };
    showEndPollButton?: boolean;
    unreadPollsCount?: number;
}

/**
 * Builds a minimal Redux state for testing polls functions.
 *
 * @param {IStateOverrides} overrides - Optional state fields to override.
 * @returns {IReduxState}
 */
function makeState(overrides: IStateOverrides = {}): IReduxState {
    const polls: { [pollId: string]: IPollData; } = {};

    for (const [ id, poll ] of Object.entries(overrides.polls ?? {})) {
        polls[id] = {
            answers: [ { name: 'Yes' }, { name: 'No' } ],
            changingVote: false,
            closed: false,
            editing: false,
            lastVote: null,
            pollId: id,
            question: 'Question?',
            saved: false,
            senderId: 'creator-1',
            showResults: false,
            ...poll
        };
    }

    return {
        'features/base/conference': {
            conference: overrides.hasConference === false
                ? undefined
                : overrides.closePollFn === undefined
                    ? { getPolls: () => ({ closePoll: vi.fn() }) }
                    : { getPolls: () => ({ closePoll: overrides.closePollFn }) },
            metadata: {
                permissions: {
                    pollCreationRestricted: overrides.pollCreationRestricted ?? false
                }
            }
        },
        'features/base/config': {
            showEndPollButton: overrides.showEndPollButton ?? true
        },
        'features/dynamic-branding': {
            pollCreationRequiresPermission: overrides.pollCreationRequiresPermission ?? false
        },
        'features/polls': {
            polls,
            unreadPollsCount: overrides.unreadPollsCount ?? 0
        }
    } as unknown as IReduxState;
}

describe('Polls Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.iAmVisitor.mockReturnValue(false);
        mocks.isJwtFeatureEnabled.mockReturnValue(false);
        mocks.isServerFeatureSupported.mockReturnValue(true);
        mocks.getLocalParticipant.mockReturnValue({ id: 'local-1' });
        mocks.isLocalParticipantModerator.mockReturnValue(false);
    });

    describe('shouldShowResults', () => {
        it.each([
            [ true, 'showResults is true', { showResults: true, closed: false }, 'poll-1' ],
            [ true, 'poll is closed', { showResults: false, closed: true }, 'poll-1' ],
            [ false, 'neither showResults nor closed is true', { showResults: false, closed: false }, 'poll-1' ],
            [ false, 'poll does not exist', {}, 'missing-poll' ]
        ])('returns %s when %s', (expected, _, pollOverrides, targetId) => {
            const state = makeState({
                polls: { 'poll-1': pollOverrides }
            });

            expect(shouldShowResults(targetId)(state)).toBe(expected);
        });
    });

    describe('getPoll and getUnreadPollCount', () => {
        it('returns the requested poll or undefined if missing', () => {
            const state = makeState({ polls: { 'poll-1': { question: 'Ready?' } } });

            expect(getPoll('poll-1')(state)?.question).toBe('Ready?');
            expect(getPoll('missing')(state)).toBeUndefined();
        });

        it('returns unreadPollsCount from state', () => {
            const state = makeState({ unreadPollsCount: 4 });

            expect(getUnreadPollCount(state)).toBe(4);
        });
    });

    describe('getEditingPoll', () => {
        it('returns the poll that is being edited', () => {
            const state = makeState({
                polls: {
                    'poll-1': { editing: false, question: 'First?' },
                    'poll-2': { editing: true, question: 'Second?' }
                }
            });

            const editingPoll = getEditingPoll(state);

            expect(editingPoll?.[0]).toBe('poll-2');
            expect(editingPoll?.[1].question).toBe('Second?');
        });

        it('returns undefined when no poll is being edited', () => {
            const state = makeState({ polls: { 'poll-1': { editing: false } } });

            expect(getEditingPoll(state)).toBeUndefined();
        });
    });

    describe('isSubmitAnswerDisabled', () => {
        it.each([
            [ [], true ],
            [ [ false, false ], true ],
            [ [ false, true ], false ],
            [ [ true, true ], false ]
        ])('for %j returns %s', (checkBoxStates, expected) => {
            expect(isSubmitAnswerDisabled(checkBoxStates)).toBe(expected);
        });
    });

    describe('hasIdenticalAnswers', () => {
        it.each<[string, Array<IAnswerData>, boolean]>([
            [ 'distinct non-empty answers', [ { name: 'Yes' }, { name: 'No' } ], false ],
            [ 'duplicate non-empty answers', [ { name: 'Yes' }, { name: 'Yes' } ], true ],
            [ 'multiple empty answers', [ { name: '' }, { name: '' }, { name: 'Yes' } ], false ],
            [ 'empty answers with duplicate non-empty answers', [ { name: '' }, { name: 'A' }, { name: 'A' } ], true ],
            [ 'answers differing only in surrounding whitespace', [ { name: 'Yes' }, { name: 'Yes ' } ], true ],
            [ 'multiple whitespace-only answers', [ { name: 'Yes' }, { name: 'No' }, { name: ' ' }, { name: ' ' } ],
                false ]
        ])('handles %s', (_, answers, expected) => {
            expect(hasIdenticalAnswers(answers)).toBe(expected);
        });
    });

    describe('getPollAnswersToSend', () => {
        it('trims the answer names and drops the blank answers', () => {
            const answers = [ { name: 'Yes ' }, { name: ' ' }, { name: ' No' }, { name: '' }, { name: 'Maybe' } ];

            expect(getPollAnswersToSend(answers)).toEqual([ { name: 'Yes' }, { name: 'No' }, { name: 'Maybe' } ]);
        });

        it('keeps the other answer fields', () => {
            const voters = [ { id: 'p1', name: 'Alice' } ];

            expect(getPollAnswersToSend([ { name: 'Yes ', voters } ])).toEqual([ { name: 'Yes', voters } ]);
        });
    });

    describe('isIdenticalToPreviousAnswer', () => {
        const answers = [ { name: 'Yes' }, { name: ' ' }, { name: 'No' }, { name: ' Yes' }, { name: ' ' } ];

        it.each([
            [ 0, false ],
            [ 1, false ],
            [ 2, false ],
            [ 3, true ],
            [ 4, false ]
        ])('for the answer at index %i returns %s', (index, expected) => {
            expect(isIdenticalToPreviousAnswer(answers, index)).toBe(expected);
        });
    });

    describe('isCreatePollDisabled', () => {
        it('disables poll creation for visitors', () => {
            mocks.iAmVisitor.mockReturnValue(true);
            const state = makeState();

            expect(isCreatePollDisabled(state)).toBe(true);
            expect(mocks.isJwtFeatureEnabled).not.toHaveBeenCalled();
        });

        it('allows poll creation when neither branding nor room metadata restricts it', () => {
            const state = makeState({
                pollCreationRequiresPermission: false,
                pollCreationRestricted: false
            });

            expect(isCreatePollDisabled(state)).toBe(false);
        });

        it.each([
            [ 'branding restriction with JWT feature enabled', true, false, true, false ],
            [ 'branding restriction with JWT feature disabled', true, false, false, true ],
            [ 'room metadata restriction with JWT feature enabled', false, true, true, false ],
            [ 'room metadata restriction with JWT feature disabled', false, true, false, true ]
        ])('checks JWT feature for %s', (_, brandingRestricted, roomRestricted, jwtEnabled, expectedDisabled) => {
            mocks.isJwtFeatureEnabled.mockReturnValue(jwtEnabled);
            const state = makeState({
                pollCreationRequiresPermission: brandingRestricted,
                pollCreationRestricted: roomRestricted
            });

            expect(isCreatePollDisabled(state)).toBe(expectedDisabled);
            expect(mocks.isJwtFeatureEnabled).toHaveBeenCalledWith(state, MEET_FEATURES.CREATE_POLLS, false);
        });
    });

    describe('canClosePoll', () => {
        it('returns false when showEndPollButton is disabled in config', () => {
            const state = makeState({
                polls: { 'poll-1': { senderId: 'local-1' } },
                showEndPollButton: false
            });

            expect(canClosePoll(state, 'poll-1')).toBe(false);
        });

        it('returns false when server does not support POLLS_CLOSE_FEATURE', () => {
            mocks.isServerFeatureSupported.mockReturnValue(false);
            const state = makeState({
                polls: { 'poll-1': { senderId: 'local-1' } }
            });

            expect(canClosePoll(state, 'poll-1')).toBe(false);
            expect(mocks.isServerFeatureSupported).toHaveBeenCalledWith(state, POLLS_CLOSE_FEATURE);
        });

        it.each<[string, IStateOverrides, string]>([
            [ 'poll is missing', {}, 'missing' ],
            [ 'poll is already closed', { polls: { 'poll-1': { closed: true, senderId: 'local-1' } } }, 'poll-1' ],
            [ 'conference is missing', { hasConference: false, polls: { 'poll-1': { senderId: 'local-1' } } }, 'poll-1' ],
            [ 'closePoll API is unavailable', { closePollFn: null, polls: { 'poll-1': { senderId: 'local-1' } } }, 'poll-1' ]
        ])('returns false when %s', (_, overrides, pollId) => {
            expect(canClosePoll(makeState(overrides), pollId)).toBe(false);
        });

        it('allows the poll creator or a moderator to close an open poll', () => {
            const creatorState = makeState({
                polls: { 'poll-1': { senderId: 'local-1' } }
            });

            expect(canClosePoll(creatorState, 'poll-1')).toBe(true);

            mocks.isLocalParticipantModerator.mockReturnValue(true);
            const moderatorState = makeState({
                polls: { 'poll-1': { senderId: 'other-user' } }
            });

            expect(canClosePoll(moderatorState, 'poll-1')).toBe(true);
        });

        it('returns false when local participant is neither creator nor moderator', () => {
            const state = makeState({
                polls: { 'poll-1': { senderId: 'other-user' } }
            });

            expect(canClosePoll(state, 'poll-1')).toBe(false);
        });
    });

    describe('getPollVoterNames', () => {
        it('returns an empty object when the poll is missing or has no voters', () => {
            expect(getPollVoterNames(makeState(), 'missing')).toEqual({});

            const state = makeState({
                polls: {
                    'poll-1': {
                        answers: [
                            { name: 'Yes' },
                            { name: 'No', voters: undefined }
                        ]
                    }
                }
            });

            expect(getPollVoterNames(state, 'poll-1')).toEqual({});
        });

        it('resolves active participants via getParticipantDisplayName and falls back to stored name', () => {
            mocks.getParticipantById.mockImplementation((_state, id: string) =>
                id === 'p1' ? { id: 'p1', name: 'Alice Renamed' } : undefined);
            mocks.getParticipantDisplayName.mockImplementation((_state, id: string) =>
                id === 'p1' ? 'Alice Renamed' : '');

            const state = makeState({
                polls: {
                    'poll-1': {
                        answers: [
                            {
                                name: 'Yes',
                                voters: [
                                    { id: 'p1', name: 'Alice' },
                                    { id: 'p2', name: 'Bob (Left)' }
                                ]
                            },
                            {
                                name: 'No',
                                voters: [
                                    { id: 'p1', name: 'Alice' }
                                ]
                            }
                        ]
                    }
                }
            });

            expect(getPollVoterNames(state, 'poll-1')).toEqual({
                p1: 'Alice Renamed',
                p2: 'Bob (Left)'
            });
            expect(mocks.getParticipantDisplayName).toHaveBeenCalledTimes(1);
        });

        it('handles voter ids that match Object.prototype keys such as toString and constructor', () => {
            mocks.getParticipantById.mockImplementation((_state, id: string) =>
                id === 'toString' ? { id: 'toString', name: 'ToString User' } : undefined);
            mocks.getParticipantDisplayName.mockImplementation((_state, id: string) =>
                id === 'toString' ? 'ToString User' : '');

            const state = makeState({
                polls: {
                    'poll-1': {
                        answers: [
                            {
                                name: 'Yes',
                                voters: [
                                    { id: 'toString', name: 'Fallback' },
                                    { id: 'constructor', name: 'Constructor User' }
                                ]
                            }
                        ]
                    }
                }
            });

            const voterNames = getPollVoterNames(state, 'poll-1');

            expect(Object.prototype.hasOwnProperty.call(voterNames, 'toString')).toBe(true);
            expect(Object.prototype.hasOwnProperty.call(voterNames, 'constructor')).toBe(true);
            expect(voterNames.toString).toBe('ToString User');
            expect(voterNames.constructor).toBe('Constructor User');
        });
    });
});
