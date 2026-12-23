// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import AbstractPollsPane, { AbstractProps } from './AbstractPollsPane';

let polls: Object;
let props: AbstractProps;

vi.mock('react-redux', () => ({
    useSelector: (selector: Function) => selector({ 'features/polls': { polls } })
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: vi.fn() }) }));
vi.mock('../functions', () => ({
    getEditingPoll: (state: any) => Object.values(state['features/polls'].polls).find((poll: any) => poll.editing),
    isCreatePollDisabled: () => false
}));

const PollsPane = AbstractPollsPane(current => {
    props = current;

    return null;
});

/**
 * Renders the pane and returns whether it opened on the create form.
 *
 * @returns {boolean}
 */
function opensInCreateMode() {
    const root = createRoot(document.createElement('div'));

    flushSync(() => root.render(<PollsPane />));
    root.unmount();

    return props.createMode;
}

describe('AbstractPollsPane', () => {
    it('opens on the edit form when a poll is still being edited', () => {
        polls = { 'poll-1': { editing: true } };

        expect(opensInCreateMode()).toBe(true);
    });

    it('opens on the polls list when no poll is being edited', () => {
        polls = { 'poll-1': { editing: false } };

        expect(opensInCreateMode()).toBe(false);
    });
});
