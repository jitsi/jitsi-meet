// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { AnyAction, Store, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LAYOUTS } from '../../../video-layout/constants';

import ScreenshareFilmstrip from './ScreenshareFilmstrip';
import StageFilmstrip from './StageFilmstrip';

/**
 * How many times each type of filmstrip was rendered.
 */
const renders = vi.hoisted((): Record<string, number> => ({}));

vi.mock('./Filmstrip', () => ({
    default: ({ _remoteParticipants, filmstripType }: { _remoteParticipants: string[]; filmstripType: string; }) => {
        renders[filmstripType]++;

        return <span>{_remoteParticipants.join(',')}</span>;
    }
}));
vi.mock('../../../video-layout/functions.web', () => ({ getCurrentLayout: () => LAYOUTS.STAGE_FILMSTRIP_VIEW }));
vi.mock('../../../base/participants/functions', () => ({ getParticipantCount: () => 3 }));
vi.mock('../../../base/tracks/functions', () => ({}));
vi.mock('../../../connection-indicator/functions', () => ({}));
vi.mock('../../../shared-video/functions', () => ({}));

/**
 * A meeting with one participant on stage and two active screen shares, the first of which is selected.
 */
const initialState = {
    'features/base/config': { filmstrip: { disableResizable: true } },
    'features/base/responsive-ui': { clientHeight: 720 },
    'features/filmstrip': {
        activeParticipants: [ { participantId: 'a' } ],
        screenshareFilmstripDimensions: {},
        screenshareFilmstripParticipantId: 'share1',
        stageFilmstripDimensions: { filmstripHeight: 360 }
    },
    'features/toolbox': {},
    'features/video-layout': { remoteScreenShares: [ 'share1', 'share2' ] }
};

describe('ScreenshareFilmstrip', () => {
    let container: HTMLDivElement;
    let root: Root;
    let store: Store<typeof initialState>;

    const update = (payload: Partial<typeof initialState>) =>
        flushSync(() => store.dispatch({ type: 'UPDATE_STATE', payload }));
    const displayed = () => Array.from(container.children, child => child.textContent);

    // The stage filmstrip is rendered too, to check that it does not render again when only the screen share changes.
    beforeEach(() => {
        renders.screenshare = renders.stage = 0;
        store = createStore((state: typeof initialState = initialState, action: AnyAction) => ({
            ...state,
            ...action.payload
        }));
        container = document.createElement('div');
        root = createRoot(container);
        flushSync(() => root.render(
            <Provider store = { store }>
                <StageFilmstrip />
                <ScreenshareFilmstrip />
            </Provider>
        ));
        expect(displayed()).toEqual([ 'a', 'share1' ]);
        expect(renders).toEqual({ screenshare: 1, stage: 1 });
    });

    afterEach(() => root.unmount());

    it('does not render again when the screen share does not change', () => {
        // Actions which create a new state, but change nothing for the filmstrips.
        for (let i = 0; i < 10; i++) {
            update({});
        }
        expect(renders).toEqual({ screenshare: 1, stage: 1 });

        update({
            'features/filmstrip': {
                ...initialState['features/filmstrip'],
                activeParticipants: [ { participantId: 'b' } ]
            }
        });
        expect(displayed()).toEqual([ 'b', 'share1' ]);
        expect(renders).toEqual({ screenshare: 1, stage: 2 });
    });

    it('is the only filmstrip to render again when the user switches between two active screen shares', () => {
        const { remoteScreenShares } = store.getState()['features/video-layout'];

        update({
            'features/filmstrip': {
                ...initialState['features/filmstrip'],
                screenshareFilmstripParticipantId: 'share2'
            }
        });
        expect(store.getState()['features/video-layout'].remoteScreenShares).toBe(remoteScreenShares);
        expect(displayed()).toEqual([ 'a', 'share2' ]);
        expect(renders).toEqual({ screenshare: 2, stage: 1 });
    });

    it('follows the screen shares which start and end', () => {
        update({ 'features/video-layout': { remoteScreenShares: [ 'share3' ] } });
        expect(displayed()).toEqual([ 'a', 'share3' ]);
        expect(renders).toEqual({ screenshare: 2, stage: 1 });

        update({ 'features/video-layout': { remoteScreenShares: [] } });
        expect(displayed()).toEqual([ 'a' ]);

        update({ 'features/video-layout': { remoteScreenShares: [ 'share4' ] } });
        expect(displayed()).toEqual([ 'a', 'share4' ]);
        expect(renders).toEqual({ screenshare: 3, stage: 1 });
    });
});
