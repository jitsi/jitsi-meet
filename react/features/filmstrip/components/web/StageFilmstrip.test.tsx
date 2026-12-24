// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { expect, it, vi } from 'vitest';

import { LAYOUTS } from '../../../video-layout/constants';

import Filmstrip from './Filmstrip';
import StageFilmstrip from './StageFilmstrip';

vi.mock('./Filmstrip', () => ({
    default: vi.fn(({ _remoteParticipants }: { _remoteParticipants: string[]; }) => (
        <span>{_remoteParticipants.join(',')}</span>
    ))
}));
vi.mock('../../../video-layout/functions.web', () => ({ getCurrentLayout: () => LAYOUTS.STAGE_FILMSTRIP_VIEW }));
vi.mock('../../../base/participants/functions', () => ({ getParticipantCount: () => 3 }));
vi.mock('../../../base/tracks/functions', () => ({}));
vi.mock('../../../connection-indicator/functions', () => ({}));
vi.mock('../../../shared-video/functions', () => ({}));

const initialState = {
    'features/base/config': { filmstrip: { disableResizable: true } },
    'features/base/responsive-ui': { clientHeight: 720 },
    'features/filmstrip': {
        activeParticipants: [ { participantId: 'b' }, { participantId: 'a' } ],
        stageFilmstripDimensions: { filmstripHeight: 360 }
    },
    'features/toolbox': {},
    'features/video-layout': { remoteScreenShares: [] }
};

it('only renders the stage filmstrip again when the participants on stage change', () => {
    const store = createStore((state: typeof initialState = initialState, action: AnyAction) => ({
        ...state,
        ...action.payload
    }));
    const update = (payload: Partial<typeof initialState>) =>
        flushSync(() => store.dispatch({ type: 'UPDATE_STATE', payload }));
    const container = document.createElement('div');
    const root = createRoot(container);

    try {
        flushSync(() => root.render(
            <Provider store = { store }>
                <StageFilmstrip />
            </Provider>
        ));
        expect(Filmstrip).toHaveBeenCalledTimes(1);
        expect(container.textContent).toBe('b,a');

        for (let i = 0; i < 10; i++) {
            flushSync(() => store.dispatch({ type: 'UNRELATED_ACTION' }));
        }
        expect(Filmstrip).toHaveBeenCalledTimes(1);

        update({
            'features/filmstrip': {
                ...initialState['features/filmstrip'],
                activeParticipants: [ { participantId: 'c' }, { participantId: 'a' } ]
            }
        });
        expect(Filmstrip).toHaveBeenCalledTimes(2);
        expect(container.textContent).toBe('c,a');
    } finally {
        root.unmount();
    }
});
