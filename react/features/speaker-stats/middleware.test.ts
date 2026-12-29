import { AnyAction, Reducer, createStore } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import { initSearch } from './actions.any';
import './middleware';
import type { ISpeakerStats, ISpeakerStatsState } from './reducer';
// eslint-disable-next-line no-duplicate-imports
import './reducer';

vi.mock('../base/conference/functions', () => ({ getConferenceTimestamp: vi.fn() }));
vi.mock('../base/participants/functions', () => ({ getParticipantById: vi.fn() }));

const reducer: Reducer<ISpeakerStatsState> = ReducerRegistry._elements['features/speaker-stats'];

describe('speaker stats search', () => {
    it('filters by the text that was just entered', () => {
        const stats = Object.fromEntries([ 'Alice', 'Bob' ].map(name => [ name, {
            _isLocalStats: false,
            getDisplayName: () => name,
            hidden: false
        } ])) as unknown as ISpeakerStats;
        const store = createStore(
            (state: IReduxState | undefined, action: AnyAction) => ({
                'features/speaker-stats': reducer(state?.['features/speaker-stats'], action)
            } as IReduxState),
            {
                'features/speaker-stats': { ...reducer(undefined, { type: 'INIT' }), stats }
            } as IReduxState,
            MiddlewareRegistry.applyMiddleware()
        );
        const search = (criteria: string) => {
            store.dispatch(initSearch(criteria));

            return Object.entries(store.getState()['features/speaker-stats'].stats)
                .filter(([ , { hidden } ]) => !hidden)
                .map(([ name ]) => name);
        };

        expect(search('Alice')).toEqual([ 'Alice' ]);
        expect(search('Bob')).toEqual([ 'Bob' ]);
        expect(search('')).toEqual([ 'Alice', 'Bob' ]);
    });
});
