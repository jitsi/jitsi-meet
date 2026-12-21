import { Reducer } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    DELETE_RECENT_LIST_ENTRY,
    _STORE_CURRENT_CONFERENCE,
    _UPDATE_CONFERENCE_DURATION
} from './actionTypes';
import { MAX_LIST_SIZE } from './reducer';

const mocks = vi.hoisted(() => ({
    isRecentListEnabled: vi.fn(),
    persistenceRegisterCalls: [] as string[]
}));

vi.mock('../base/redux/PersistenceRegistry', () => ({
    default: {
        register: (name: string) => {
            mocks.persistenceRegisterCalls.push(name);
        }
    }
}));

vi.mock('./functions', () => ({
    isRecentListEnabled: mocks.isRecentListEnabled
}));

type IRecentListState = IReduxState['features/recent-list'];

const freeze = (state: IRecentListState) => Object.freeze(state) as IRecentListState;

describe('Recent List Reducer Unit Tests', () => {
    const reducer: Reducer<IRecentListState> = ReducerRegistry._elements['features/recent-list'];

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.isRecentListEnabled.mockReturnValue(true);
    });

    it('registers persistence, returns default state, and ignores actions when disabled', () => {
        expect(mocks.persistenceRegisterCalls).toContain('features/recent-list');

        const initial = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(initial).toStrictEqual([]);

        mocks.isRecentListEnabled.mockReturnValueOnce(false);
        const state = freeze([ { conference: 'https://meet.example.com/r1', date: 1000, duration: 10 } ]);

        expect(reducer(state, {
            type: DELETE_RECENT_LIST_ENTRY,
            entryId: { date: 1000, url: 'https://meet.example.com/r1' }
        })).toBe(state);
    });

    it('handles _STORE_CURRENT_CONFERENCE, deduplicates URLs, and caps at MAX_LIST_SIZE', () => {
        let state: IRecentListState = freeze([]);

        for (let i = 0; i < MAX_LIST_SIZE + 2; i++) {
            state = reducer(freeze(state), {
                type: _STORE_CURRENT_CONFERENCE,
                locationURL: { href: `https://meet.example.com/room-${i}?jwt=secret` }
            });
        }

        expect(state).toHaveLength(MAX_LIST_SIZE);
        expect(state[0].conference).toBe('https://meet.example.com/room-2');
        expect(state[MAX_LIST_SIZE - 1].conference).toBe(`https://meet.example.com/room-${MAX_LIST_SIZE + 1}`);
        expect(state[MAX_LIST_SIZE - 1].duration).toBe(0);

        const deduplicated = reducer(freeze(state), {
            type: _STORE_CURRENT_CONFERENCE,
            locationURL: { href: `https://meet.example.com/room-${MAX_LIST_SIZE}` }
        });

        expect(deduplicated).toHaveLength(MAX_LIST_SIZE);
        expect(deduplicated[0].conference).toBe('https://meet.example.com/room-2');
        expect(deduplicated[MAX_LIST_SIZE - 1].conference).toBe(`https://meet.example.com/room-${MAX_LIST_SIZE}`);
    });

    it('handles _UPDATE_CONFERENCE_DURATION for matching conference URL', () => {
        const initial: IRecentListState = freeze([
            { conference: 'https://meet.example.com/r2', date: 900, duration: 500 },
            { conference: 'https://meet.example.com/r1', date: 1000, duration: 0 }
        ]);
        const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(6000);

        try {
            const updated = reducer(initial, {
                type: _UPDATE_CONFERENCE_DURATION,
                locationURL: { href: 'https://meet.example.com/r1?foo=bar' }
            });

            expect(updated[0]).toEqual(initial[0]);
            expect(updated[1].conference).toBe('https://meet.example.com/r1');
            expect(updated[1].duration).toBe(5000);
        } finally {
            dateNowSpy.mockRestore();
        }
    });

    it('handles DELETE_RECENT_LIST_ENTRY by matching url and date', () => {
        const initial: IRecentListState = freeze([
            { conference: 'https://meet.example.com/r1', date: 1000, duration: 10 },
            { conference: 'https://meet.example.com/r1', date: 2000, duration: 20 },
            { conference: 'https://meet.example.com/r2', date: 1000, duration: 30 }
        ]);
        const updated = reducer(initial, {
            type: DELETE_RECENT_LIST_ENTRY,
            entryId: { date: 1000, url: 'https://meet.example.com/r1' }
        });

        expect(updated).toStrictEqual([
            { conference: 'https://meet.example.com/r1', date: 2000, duration: 20 },
            { conference: 'https://meet.example.com/r2', date: 1000, duration: 30 }
        ]);
    });
});
