// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ClosePollDialog from './components/ClosePollDialog';
import { useClosePoll, useScrollToNewestPoll } from './hooks.any';

const mocks = vi.hoisted(() => ({
    canClosePoll: vi.fn(),
    closePollAction: vi.fn((pollId: string) => ({ type: 'CLOSE_POLL_THUNK', pollId })),
    dispatch: vi.fn(),
    openDialog: vi.fn((name: string, component: unknown, componentProps?: object) => ({
        type: 'OPEN_DIALOG',
        name,
        component,
        componentProps
    })),
    state: { 'features/polls': { polls: {} } }
}));

vi.mock('react-redux', () => ({
    useDispatch: () => mocks.dispatch,
    useSelector: (selector: (state: unknown) => unknown) => selector(mocks.state)
}));
vi.mock('../base/dialog/actions', () => ({
    openDialog: mocks.openDialog
}));
vi.mock('./actions', () => ({
    closePoll: mocks.closePollAction
}));
vi.mock('./components/ClosePollDialog', () => ({
    default: () => null
}));
vi.mock('./functions', () => ({
    canClosePoll: mocks.canClosePoll
}));

let closePollResult: ReturnType<typeof useClosePoll>;
let hookCall: (() => void) | undefined;

/**
 * Renders the currently scheduled hook call inside a stable component instance.
 *
 * @returns {null}
 */
const HookRunner = () => {
    hookCall?.();

    return null;
};

describe('polls hooks.any', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.canClosePoll.mockReturnValue(false);
        container = document.createElement('div');
        root = createRoot(container);
    });

    afterEach(() => {
        hookCall = undefined;
        root.unmount();
    });

    describe('useClosePoll', () => {

        /**
         * Renders useClosePoll with the given pollId.
         *
         * @param {string} pollId - Poll ID.
         * @returns {void}
         */
        function renderClosePoll(pollId: string) {
            hookCall = () => {
                closePollResult = useClosePoll(pollId);
            };

            flushSync(() => {
                root.render(<HookRunner />);
            });
        }

        it('returns canClose from canClosePoll selector', () => {
            mocks.canClosePoll.mockReturnValue(true);
            renderClosePoll('poll-1');

            expect(mocks.canClosePoll).toHaveBeenCalledWith(mocks.state, 'poll-1');
            expect(closePollResult.canClose).toBe(true);
        });

        it('opens ClosePollDialog without immediately dispatching closePoll action', () => {
            renderClosePoll('poll-1');

            closePollResult.closePoll();

            expect(mocks.openDialog).toHaveBeenCalledWith(
                'ClosePollDialog',
                ClosePollDialog,
                { onSubmit: expect.any(Function) }
            );
            expect(mocks.dispatch).toHaveBeenCalledTimes(1);
            expect(mocks.closePollAction).not.toHaveBeenCalled();
        });

        it('opens ClosePollDialog even when canClose is false (does not guard in callback)', () => {
            mocks.canClosePoll.mockReturnValue(false);
            renderClosePoll('poll-1');

            closePollResult.closePoll();

            expect(closePollResult.canClose).toBe(false);
            expect(mocks.openDialog).toHaveBeenCalledTimes(1);
        });

        it('dispatches closePoll action with pollId and returns true on confirmation', () => {
            renderClosePoll('poll-1');

            closePollResult.closePoll();

            const dialogProps = mocks.openDialog.mock.calls[0][2] as { onSubmit: () => boolean; };
            const shouldCloseDialog = dialogProps.onSubmit();

            expect(mocks.closePollAction).toHaveBeenCalledWith('poll-1');
            expect(mocks.dispatch).toHaveBeenLastCalledWith({ type: 'CLOSE_POLL_THUNK', pollId: 'poll-1' });
            expect(shouldCloseDialog).toBe(true);
        });

        it('uses the updated pollId after re-rendering with a new pollId', () => {
            renderClosePoll('poll-1');
            renderClosePoll('poll-2');

            closePollResult.closePoll();

            const dialogProps = mocks.openDialog.mock.calls[0][2] as { onSubmit: () => boolean; };

            dialogProps.onSubmit();

            expect(mocks.closePollAction).toHaveBeenCalledWith('poll-2');
        });
    });

    describe('useScrollToNewestPoll', () => {
        /**
         * Renders useScrollToNewestPoll via a stable component instance.
         *
         * @param {Array<string>} pollIds - Poll IDs in display order.
         * @param {Function} scrollToBottom - Scroll callback.
         * @returns {void}
         */
        function renderScroll(pollIds: string[], scrollToBottom: () => void) {
            hookCall = () => {
                useScrollToNewestPoll(pollIds, scrollToBottom);
            };

            flushSync(() => {
                root.render(<HookRunner />);
            });
        }

        it('scrolls on initial mount', () => {
            const scrollToBottom = vi.fn();

            renderScroll([ 'poll-1' ], scrollToBottom);

            expect(scrollToBottom).toHaveBeenCalledTimes(1);
        });

        it('scrolls when a new poll is appended', () => {
            const scrollToBottom = vi.fn();

            renderScroll([ 'poll-1' ], scrollToBottom);
            renderScroll([ 'poll-1', 'poll-2' ], scrollToBottom);

            expect(scrollToBottom).toHaveBeenCalledTimes(2);
        });

        it('does not scroll again when pollIds keep the same last pollId and callback is stable', () => {
            const scrollToBottom = vi.fn();
            const initialIds = [ 'poll-1', 'poll-2' ];

            renderScroll(initialIds, scrollToBottom);
            renderScroll(initialIds, scrollToBottom);
            renderScroll([ 'poll-1', 'poll-2' ], scrollToBottom);

            expect(scrollToBottom).toHaveBeenCalledTimes(1);
        });

        it('handles an empty poll list without scrolling again on re-render', () => {
            const scrollToBottom = vi.fn();

            renderScroll([], scrollToBottom);
            renderScroll([], scrollToBottom);

            expect(scrollToBottom).toHaveBeenCalledTimes(1);
        });

        it('scrolls again when the scrollToBottom callback reference changes', () => {
            const firstScroll = vi.fn();
            const secondScroll = vi.fn();
            const pollIds = [ 'poll-1' ];

            renderScroll(pollIds, firstScroll);
            renderScroll(pollIds, secondScroll);

            expect(firstScroll).toHaveBeenCalledTimes(1);
            expect(secondScroll).toHaveBeenCalledTimes(1);
        });
    });
});
