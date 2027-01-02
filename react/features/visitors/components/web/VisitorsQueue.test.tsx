// @vitest-environment jsdom

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    dispatch: vi.fn(),
    hangup: vi.fn(() => ({ type: 'HANGUP' })),
    setInVisitorsQueue: vi.fn((value: boolean) => ({ type: 'SET_IN_VISITORS_QUEUE', value }))
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('react-redux', () => ({ useDispatch: () => mocks.dispatch }));
vi.mock('tss-react/mui', () => ({
    makeStyles: () => () => () => ({
        classes: {
            container: '',
            content: '',
            contentControls: '',
            roomName: '',
            spinner: ''
        }
    })
}));
vi.mock('../../../base/connection/actions.web', () => ({ hangup: mocks.hangup }));
vi.mock('../../../base/ui/components/web/Button', () => ({
    default: ({ onClick, testId }: { onClick: () => void; testId: string; }) => (
        <button
            data-testid = { testId }
            onClick = { onClick } />
    )
}));
vi.mock('../../../base/ui/components/web/Spinner', () => ({ default: () => null }));
vi.mock('../../actions', () => ({ setInVisitorsQueue: mocks.setInVisitorsQueue }));

import VisitorsQueue from './VisitorsQueue';

afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

it('leaves the visitors queue before hanging up when Leave is clicked', () => {
    const container = document.createElement('div');
    const root = createRoot(container);

    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    try {
        act(() => root.render(<VisitorsQueue />));

        const button = container.querySelector('button');

        expect(button).not.toBeNull();
        act(() => button?.click());

        expect(mocks.setInVisitorsQueue).toHaveBeenCalledWith(false);
        expect(mocks.hangup).toHaveBeenCalledTimes(1);
        expect(mocks.dispatch.mock.calls).toEqual([
            [ { type: 'SET_IN_VISITORS_QUEUE', value: false } ],
            [ { type: 'HANGUP' } ]
        ]);
    } finally {
        act(() => root.unmount());
    }
});
