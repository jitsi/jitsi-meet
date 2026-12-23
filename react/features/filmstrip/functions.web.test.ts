import { Reducer } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    CLEAR_STAGE_PARTICIPANTS,
    REMOVE_STAGE_PARTICIPANT,
    SET_FILMSTRIP_VISIBLE,
    SET_STAGE_PARTICIPANTS
} from './actionTypes';
import { getPinnedActiveParticipants } from './functions.web';
import './reducer';

// functions.web imports these for its other selectors; the real modules need the whole app (i18next, interfaceConfig).
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../base/tracks/functions', () => ({}));
vi.mock('../connection-indicator/functions', () => ({}));
vi.mock('../shared-video/functions', () => ({}));
vi.mock('../video-layout/functions.web', () => ({}));

type IFilmstripState = IReduxState['features/filmstrip'];

const reducer: Reducer<IFilmstripState> = ReducerRegistry._elements['features/filmstrip'];

/**
 * Creates the redux state of a meeting where 'a' and 'c' are pinned to the stage and 'b' is on it unpinned.
 *
 * @returns {IReduxState}
 */
function createState() {
    return {
        'features/filmstrip': reducer(undefined, {
            type: SET_STAGE_PARTICIPANTS,
            queue: [
                {
                    participantId: 'a',
                    pinned: true
                },
                {
                    participantId: 'b',
                    pinned: false
                },
                {
                    participantId: 'c',
                    pinned: true
                }
            ]
        }),
        'features/other': { value: 0 }
    } as unknown as IReduxState;
}

/**
 * Applies an action to the filmstrip state, like the root reducer does.
 *
 * @param {IReduxState} state - The current state.
 * @param {Object} action - The action.
 * @returns {IReduxState}
 */
function reduce(state: IReduxState, action: { [key: string]: unknown; type: string; }) {
    return {
        ...state,
        'features/filmstrip': reducer(state['features/filmstrip'], action)
    };
}

describe('getPinnedActiveParticipants', () => {
    it('returns the pinned active participants in stage order', () => {
        expect(getPinnedActiveParticipants(createState())).toEqual([
            {
                participantId: 'a',
                pinned: true
            },
            {
                participantId: 'c',
                pinned: true
            }
        ]);
    });

    it('returns the same array while the state is unchanged', () => {
        const state = createState();

        expect(getPinnedActiveParticipants(state)).toBe(getPinnedActiveParticipants(state));
    });

    it('returns the same array after actions which leave the active participants unchanged', () => {
        const state = createState();
        const pinned = getPinnedActiveParticipants(state);
        const filmstripHidden = reduce(state, {
            type: SET_FILMSTRIP_VISIBLE,
            visible: false
        });
        const otherFeatureChanged = {
            ...filmstripHidden,
            'features/other': { value: 1 }
        } as IReduxState;

        expect(filmstripHidden['features/filmstrip']).not.toBe(state['features/filmstrip']);
        expect(getPinnedActiveParticipants(filmstripHidden)).toBe(pinned);
        expect(getPinnedActiveParticipants(otherFeatureChanged)).toBe(pinned);
    });

    it('follows pinning and unpinning', () => {
        const state = createState();
        const unpinned = reduce(state, {
            type: REMOVE_STAGE_PARTICIPANT,
            participantId: 'a'
        });

        expect(getPinnedActiveParticipants(unpinned)).toEqual([ {
            participantId: 'c',
            pinned: true
        } ]);

        const pinned = reduce(unpinned, {
            type: SET_STAGE_PARTICIPANTS,
            queue: [
                ...unpinned['features/filmstrip'].activeParticipants,
                {
                    participantId: 'd',
                    pinned: true
                }
            ]
        });

        expect(getPinnedActiveParticipants(pinned).map(p => p.participantId)).toEqual([ 'c', 'd' ]);

        const cleared = reduce(pinned, { type: CLEAR_STAGE_PARTICIPANTS });

        expect(getPinnedActiveParticipants(cleared)).toEqual([]);
        expect(getPinnedActiveParticipants(state).map(p => p.participantId)).toEqual([ 'a', 'c' ]);
    });
});
