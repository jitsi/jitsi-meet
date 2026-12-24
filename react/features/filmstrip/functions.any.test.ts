import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { setRemoteParticipants } from './actions.any';
import { updateRemoteParticipants } from './functions.any';

vi.mock('./actions', () => import('./actions.any'));
vi.mock('./functions', () => ({ isFilmstripScrollVisible: () => true }));
vi.mock('../base/participants/functions', () => ({
    getParticipantById: (_state: IReduxState, id: string) => ({ id, name: id }),
    getVirtualScreenshareParticipantOwnerId: (id: string) => id.split('-')[0]
}));

describe('updateRemoteParticipants', () => {
    const ids = Array.from({ length: 100 }, (_, i) => `p${String(i).padStart(2, '0')}`);

    const createStore = (dominantSpeaker: string, previousSpeaker: string) => ({
        dispatch: vi.fn(),
        getState: () => ({
            'features/base/participants': {
                activeSpeakers: new Set([ previousSpeaker ]),
                dominantSpeaker,
                sortedRemoteParticipants: new Map(ids.map(id => [ id, { id } ])),
                sortedRemoteVirtualScreenshareParticipants: new Map()
            },
            'features/filmstrip': {
                fullyVisibleRemoteParticipantsCount: 2,
                remoteParticipants: ids
            }
        } as unknown as IReduxState)
    });

    it('skips dispatch when the two visible speakers trade turns without changing tile order', () => {
        const store = createStore('p01', 'p00');

        updateRemoteParticipants(store);

        expect(store.dispatch).not.toHaveBeenCalled();
    });

    it('still promotes a speaker outside the visible tiles', () => {
        const store = createStore('p99', 'p00');

        updateRemoteParticipants(store);

        expect(store.dispatch).toHaveBeenCalledWith(setRemoteParticipants([ 'p00', 'p99', ...ids.slice(1, -1) ]));
    });
});
