// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPollEvent } from '../../analytics/AnalyticsEvents';
import { IReduxState } from '../../app/types';
import { openDialog } from '../../base/dialog/actions';
import { setVoteChanging } from '../actions';
import { IAnswerData, IPollData } from '../types';

import AbstractPollResults, { AbstractProps } from './AbstractPollResults';

const mocks = vi.hoisted(() => ({
    canClosePoll: vi.fn(),
    sendAnalytics: vi.fn(),
    t: vi.fn((key: string) => key)
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: mocks.t })
}));
vi.mock('../../analytics/functions', () => ({
    sendAnalytics: mocks.sendAnalytics
}));
vi.mock('../../base/dialog/actions', () => ({
    openDialog: vi.fn((name: string, component: unknown, componentProps?: object) => ({
        type: 'OPEN_DIALOG',
        name,
        component,
        componentProps
    }))
}));
vi.mock('../components/ClosePollDialog', () => ({
    default: () => null
}));
vi.mock('../functions', async importOriginal => {
    const actual = await importOriginal<typeof import('../functions')>();

    return {
        ...actual,
        canClosePoll: mocks.canClosePoll
    };
});
vi.mock('../../base/participants/functions', () => ({
    getParticipantById: (state: ITestState, id: string) => state['features/base/participants'].participants[id],
    getParticipantDisplayName: (state: ITestState, id: string) =>
        state['features/base/participants'].participants[id]?.name ?? 'Fellow Jitster'
}));

interface ITestParticipant {
    id: string;
    name: string;
}

interface ITestState {
    'features/base/participants': {
        participants: Record<string, ITestParticipant>;
    };
    'features/polls': {
        polls: Record<string, IPollData>;
    };
    'features/unrelated': {
        counter: number;
    };
}

type TestAction =
    | { id: string; name: string; type: 'UPDATE_PARTICIPANT_NAME'; }
    | { poll: Partial<IPollData>; pollId: string; type: 'UPDATE_POLL'; }
    | { type: 'INCREMENT_UNRELATED'; }
    | { type: string; };

/**
 * Creates a default poll fixture.
 *
 * @param {Partial<IPollData>} overrides - Optional poll overrides.
 * @returns {IPollData}
 */
function createPoll(overrides: Partial<IPollData> = {}): IPollData {
    return {
        answers: [
            { name: 'Yes', voters: [] },
            { name: 'No', voters: [] }
        ],
        changingVote: false,
        closed: false,
        editing: false,
        lastVote: null,
        pollId: 'poll-1',
        question: 'Coffee?',
        saved: false,
        senderId: 'creator-1',
        showResults: true,
        ...overrides
    };
}

/**
 * Creates a minimal Redux store that supports real subscriptions.
 *
 * @param {Partial<ITestState>} initialOverrides - Initial state overrides.
 * @returns {{ dispatched: Array<unknown>, store: Store<ITestState, TestAction> }}
 */
function createTestStore(initialOverrides: Partial<ITestState> = {}) {
    const dispatched: Array<unknown> = [];
    const initialState: ITestState = {
        'features/base/participants': {
            participants: {
                'creator-1': { id: 'creator-1', name: 'Creator Alice' }
            }
        },
        'features/polls': {
            polls: {
                'poll-1': createPoll()
            }
        },
        'features/unrelated': {
            counter: 0
        },
        ...initialOverrides
    };

    const reducer = (state: ITestState = initialState, action: TestAction): ITestState => {
        dispatched.push(action);

        switch (action.type) {
        case 'UPDATE_PARTICIPANT_NAME': {
            const { id, name } = action as { id: string; name: string; };

            return {
                ...state,
                'features/base/participants': {
                    participants: {
                        ...state['features/base/participants'].participants,
                        [id]: { id, name }
                    }
                }
            };
        }
        case 'UPDATE_POLL': {
            const { poll, pollId } = action as { poll: Partial<IPollData>; pollId: string; };

            return {
                ...state,
                'features/polls': {
                    polls: {
                        ...state['features/polls'].polls,
                        [pollId]: {
                            ...state['features/polls'].polls[pollId],
                            ...poll
                        }
                    }
                }
            };
        }
        case 'INCREMENT_UNRELATED':
            return {
                ...state,
                'features/unrelated': {
                    counter: state['features/unrelated'].counter + 1
                }
            };
        default:
            return state;
        }
    };

    const store: Store<ITestState, TestAction> = createStore(reducer);

    return { dispatched, store };
}

describe('AbstractPollResults', () => {
    let container: HTMLDivElement;
    let root: Root;
    let latestProps: AbstractProps;
    let renderCount: number;

    const PollResults = AbstractPollResults(props => {
        latestProps = props;
        renderCount++;

        return null;
    });

    /**
     * Renders PollResults inside a Redux Provider.
     *
     * @param {Store<ITestState, TestAction>} store - Redux store.
     * @param {string} pollId - Poll ID to render.
     * @returns {void}
     */
    function renderResults(store: Store<ITestState, TestAction>, pollId = 'poll-1') {
        flushSync(() => {
            root.render(
                <Provider store = { store as unknown as Store<IReduxState> }>
                    <PollResults pollId = { pollId } />
                </Provider>
            );
        });
    }

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.canClosePoll.mockReturnValue(false);
        renderCount = 0;
        container = document.createElement('div');
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
    });

    describe('result calculations', () => {
        it('returns zero percentages and zero voter counts when a poll has no votes', () => {
            const { store } = createTestStore();

            renderResults(store);

            expect(latestProps.answers).toEqual([
                { name: 'Yes', percentage: 0, voterCount: 0, voters: [] },
                { name: 'No', percentage: 0, voterCount: 0, voters: [] }
            ]);
        });

        it('calculates 100% and 0% for a single voter', () => {
            const { store } = createTestStore({
                'features/polls': {
                    polls: {
                        'poll-1': createPoll({
                            answers: [
                                { name: 'Yes', voters: [ { id: 'v1', name: 'Bob' } ] },
                                { name: 'No', voters: [] }
                            ]
                        })
                    }
                }
            });

            renderResults(store);

            expect(latestProps.answers).toEqual([
                { name: 'Yes', percentage: 100, voterCount: 1, voters: [ { id: 'v1', name: 'Bob' } ] },
                { name: 'No', percentage: 0, voterCount: 0, voters: [] }
            ]);
        });

        it('calculates and rounds percentages accurately for multiple voters', () => {
            const { store } = createTestStore({
                'features/polls': {
                    polls: {
                        'poll-1': createPoll({
                            answers: [
                                {
                                    name: 'Option A',
                                    voters: [
                                        { id: 'v1', name: 'Alice' },
                                        { id: 'v2', name: 'Bob' }
                                    ]
                                },
                                {
                                    name: 'Option B',
                                    voters: [ { id: 'v3', name: 'Carol' } ]
                                },
                                {
                                    name: 'Option C',
                                    voters: []
                                }
                            ]
                        })
                    }
                }
            });

            renderResults(store);

            expect(latestProps.answers).toEqual([
                {
                    name: 'Option A',
                    percentage: 67,
                    voterCount: 2,
                    voters: [
                        { id: 'v1', name: 'Alice' },
                        { id: 'v2', name: 'Bob' }
                    ]
                },
                {
                    name: 'Option B',
                    percentage: 33,
                    voterCount: 1,
                    voters: [ { id: 'v3', name: 'Carol' } ]
                },
                {
                    name: 'Option C',
                    percentage: 0,
                    voterCount: 0,
                    voters: []
                }
            ]);
        });

        it('handles missing or non-array voter data safely', () => {
            const { store } = createTestStore({
                'features/polls': {
                    polls: {
                        'poll-1': createPoll({
                            answers: [
                                { name: 'Undefined voters' },
                                { name: 'Non-array object', voters: { v1: 'Alice' } as unknown as IAnswerData['voters'] },
                                { name: 'Valid', voters: [ { id: 'v1', name: 'Alice' } ] }
                            ]
                        })
                    }
                }
            });

            renderResults(store);

            expect(latestProps.answers).toEqual([
                { name: 'Undefined voters', percentage: 0, voterCount: 0, voters: undefined },
                { name: 'Non-array object', percentage: 0, voterCount: 0, voters: undefined },
                { name: 'Valid', percentage: 100, voterCount: 1, voters: [ { id: 'v1', name: 'Alice' } ] }
            ]);
        });
    });

    describe('multiple-answer polls', () => {
        it('counts each participant once in the denominator so combined percentages may exceed 100%', () => {
            const { store } = createTestStore({
                'features/polls': {
                    polls: {
                        'poll-1': createPoll({
                            answers: [
                                {
                                    name: 'Tea',
                                    voters: [
                                        { id: 'v1', name: 'Alice' },
                                        { id: 'v2', name: 'Bob' }
                                    ]
                                },
                                {
                                    name: 'Coffee',
                                    voters: [
                                        { id: 'v2', name: 'Bob' },
                                        { id: 'v3', name: 'Carol' }
                                    ]
                                }
                            ]
                        })
                    }
                }
            });

            renderResults(store);

            expect(latestProps.answers[0]).toMatchObject({ name: 'Tea', percentage: 67, voterCount: 2 });
            expect(latestProps.answers[1]).toMatchObject({ name: 'Coffee', percentage: 67, voterCount: 2 });
            expect(latestProps.answers[0].percentage + latestProps.answers[1].percentage).toBe(134);
        });
    });

    describe('voter names, immutability and subscriptions', () => {
        it('prefers current participant display names and falls back to stored voter names', () => {
            const { store } = createTestStore({
                'features/base/participants': {
                    participants: {
                        'creator-1': { id: 'creator-1', name: 'Creator Alice' },
                        'v1': { id: 'v1', name: 'Bob Current' }
                    }
                },
                'features/polls': {
                    polls: {
                        'poll-1': createPoll({
                            answers: [
                                {
                                    name: 'Yes',
                                    voters: [
                                        { id: 'v1', name: 'Bob Stored' },
                                        { id: 'v2', name: 'Carol Left' }
                                    ]
                                }
                            ]
                        })
                    }
                }
            });

            renderResults(store);

            expect(latestProps.answers[0].voters).toEqual([
                { id: 'v1', name: 'Bob Current' },
                { id: 'v2', name: 'Carol Left' }
            ]);
        });

        it('updates rendered voter names when a participant renames without changing poll answers', () => {
            const { store } = createTestStore({
                'features/base/participants': {
                    participants: {
                        'creator-1': { id: 'creator-1', name: 'Creator Alice' },
                        'v1': { id: 'v1', name: 'Initial Name' }
                    }
                },
                'features/polls': {
                    polls: {
                        'poll-1': createPoll({
                            answers: [
                                {
                                    name: 'Yes',
                                    voters: [ { id: 'v1', name: 'Stored Name' } ]
                                }
                            ]
                        })
                    }
                }
            });

            renderResults(store);
            expect(latestProps.answers[0].voters).toEqual([ { id: 'v1', name: 'Initial Name' } ]);

            flushSync(() => {
                store.dispatch({ type: 'UPDATE_PARTICIPANT_NAME', id: 'v1', name: 'Renamed Bob' });
            });

            expect(latestProps.answers[0].voters).toEqual([ { id: 'v1', name: 'Renamed Bob' } ]);
        });

        it('does not mutate the original poll answers or voter objects', () => {
            const voter = { id: 'v1', name: 'Stored Name' };
            const answer = { name: 'Yes', voters: [ voter ] };
            const answers = [ answer ];
            const snapshot = JSON.parse(JSON.stringify(answers));

            const { store } = createTestStore({
                'features/base/participants': {
                    participants: {
                        'creator-1': { id: 'creator-1', name: 'Creator Alice' },
                        'v1': { id: 'v1', name: 'Current Name' }
                    }
                },
                'features/polls': {
                    polls: {
                        'poll-1': createPoll({ answers })
                    }
                }
            });

            renderResults(store);

            expect(latestProps.answers[0].voters?.[0].name).toBe('Current Name');
            expect(answers).toEqual(snapshot);
            expect(latestProps.answers[0]).not.toBe(answer);
            expect(latestProps.answers[0].voters?.[0]).not.toBe(voter);
        });

        it('does not re-render on unrelated Redux state updates', () => {
            const { store } = createTestStore({
                'features/base/participants': {
                    participants: {
                        'creator-1': { id: 'creator-1', name: 'Creator Alice' },
                        'v1': { id: 'v1', name: 'Bob' },
                        'other': { id: 'other', name: 'Non-voter' }
                    }
                },
                'features/polls': {
                    polls: {
                        'poll-1': createPoll({
                            answers: [ { name: 'Yes', voters: [ { id: 'v1', name: 'Bob' } ] } ]
                        })
                    }
                }
            });

            renderResults(store);
            const countAfterMount = renderCount;

            flushSync(() => {
                store.dispatch({ type: 'INCREMENT_UNRELATED' });
            });
            flushSync(() => {
                store.dispatch({ type: 'UPDATE_PARTICIPANT_NAME', id: 'other', name: 'Non-voter Renamed' });
            });

            expect(renderCount).toBe(countAfterMount);
        });
    });

    describe('result interactions', () => {
        it('starts with showDetails as false and toggles it with analytics', () => {
            const { store } = createTestStore();

            renderResults(store);
            expect(latestProps.showDetails).toBe(false);

            flushSync(() => latestProps.toggleIsDetailed());
            expect(latestProps.showDetails).toBe(true);
            expect(mocks.sendAnalytics).toHaveBeenCalledWith(createPollEvent('vote.detailsViewed'));

            flushSync(() => latestProps.toggleIsDetailed());
            expect(latestProps.showDetails).toBe(false);
            expect(mocks.sendAnalytics).toHaveBeenCalledTimes(2);
        });

        it('dispatches setVoteChanging and sends analytics when changing a vote', () => {
            const { dispatched, store } = createTestStore();

            renderResults(store);
            latestProps.changeVote();

            expect(dispatched).toContainEqual(setVoteChanging('poll-1', true));
            expect(mocks.sendAnalytics).toHaveBeenCalledWith(createPollEvent('vote.changed'));
        });
    });

    describe('poll state and close callback', () => {
        it('passes haveVoted, closed, creatorName, question, pollId and t correctly', () => {
            const { store } = createTestStore({
                'features/polls': {
                    polls: {
                        'poll-1': createPoll({
                            closed: false,
                            lastVote: null,
                            question: 'Best day?',
                            senderId: 'creator-1'
                        })
                    }
                }
            });

            renderResults(store);

            expect(latestProps.pollId).toBe('poll-1');
            expect(latestProps.question).toBe('Best day?');
            expect(latestProps.creatorName).toBe('Creator Alice');
            expect(latestProps.closed).toBe(false);
            expect(latestProps.haveVoted).toBe(false);
            expect(latestProps.t).toBe(mocks.t);

            flushSync(() => {
                store.dispatch({
                    type: 'UPDATE_POLL',
                    pollId: 'poll-1',
                    poll: { closed: true, lastVote: [ true, false ] }
                });
            });

            expect(latestProps.closed).toBe(true);
            expect(latestProps.haveVoted).toBe(true);
        });

        it('exposes canClose and closePoll from useClosePoll', () => {
            mocks.canClosePoll.mockReturnValue(true);
            const { store } = createTestStore();

            renderResults(store);

            expect(latestProps.canClose).toBe(true);
            latestProps.closePoll();

            expect(openDialog).toHaveBeenCalledWith(
                'ClosePollDialog',
                expect.any(Function),
                expect.objectContaining({ onSubmit: expect.any(Function) })
            );
        });
    });
});
