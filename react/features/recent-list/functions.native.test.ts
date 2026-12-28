// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toDisplayableList } from './functions.native';
import { IRecentItem } from './types';

vi.mock('../base/i18n/i18next', () => ({
    default: { language: 'en' }
}));

// The rendering parts of NavigateSectionList depend on react-native.
vi.mock('../base/react/components/native/NavigateSectionListEmptyComponent', () => ({ default: () => null }));
vi.mock('../base/react/components/native/NavigateSectionListItem', () => ({ default: () => null }));
vi.mock('../base/react/components/native/NavigateSectionListSectionHeader', () => ({ default: () => null }));
vi.mock('../base/react/components/native/SectionList', () => ({ default: () => null }));

const SERVER_URL = 'https://meet.example.com';
const t = (key: string) => key;

const createItem = (date: Date, room = 'room', duration = 0): IRecentItem => Object.freeze({
    conference: `${SERVER_URL}/${room}`,
    date: date.getTime(),
    duration
});

const getSections = (...items: IRecentItem[]) =>
    toDisplayableList(Object.freeze(items) as IRecentItem[], t, SERVER_URL);

const getLines = (item: IRecentItem) => getSections(item)[0].data[0].lines;

describe('recent-list/functions.native', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 5, 15, 12, 0));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('returns no sections for an empty list', () => {
        expect(getSections()).toStrictEqual([]);
    });

    it('creates the displayable item', () => {
        const item = createItem(new Date(2026, 5, 15, 11, 0), 'My%20Room', 65000);

        expect(getSections(item)).toStrictEqual([ {
            data: [ {
                colorBase: null,
                id: {
                    date: item.date,
                    url: item.conference
                },
                key: `key-${item.conference}-${item.date}`,
                lines: [ 'an hour ago', '01:05', null ],
                title: 'My Room',
                url: item.conference
            } ],
            key: 'today',
            title: 'dateUtils.today'
        } ]);
    });

    it('shows the server only when it is not the default one', () => {
        const item = {
            ...createItem(new Date(2026, 5, 15, 11, 0)),
            conference: 'https://other.example.com/room'
        };
        const [ displayable ] = getSections(item)[0].data;

        expect(displayable.colorBase).toBe('other.example.com');
        expect(displayable.lines[2]).toBe('other.example.com');
    });

    it('groups the items by day with the most recent ones first', () => {
        const sections = getSections(
            createItem(new Date(2026, 5, 10, 9, 0), 'earlier-1'),
            createItem(new Date(2026, 5, 13, 23, 59, 59), 'earlier-2'),
            createItem(new Date(2026, 5, 14, 0, 0), 'yesterday-1'),
            createItem(new Date(2026, 5, 14, 23, 59, 59), 'yesterday-2'),
            createItem(new Date(2026, 5, 15, 0, 0), 'today-1'),
            createItem(new Date(2026, 5, 15, 11, 59), 'today-2')
        );

        expect(sections.map(({ data, key }) => [ key, data.map(({ title }) => title) ])).toStrictEqual([
            [ 'today', [ 'today-2', 'today-1' ] ],
            [ 'yesterday', [ 'yesterday-2', 'yesterday-1' ] ],
            [ 'earlier', [ 'earlier-2', 'earlier-1' ] ]
        ]);
    });

    it('omits the sections without items', () => {
        const sections = getSections(
            createItem(new Date(2026, 5, 1)),
            createItem(new Date(2026, 5, 15))
        );

        expect(sections.map(({ key }) => key)).toStrictEqual([ 'today', 'earlier' ]);
    });

    it.each([
        [ 'yesterday', new Date(2026, 5, 14, 9, 5), 'dateUtils.yesterday, 9:05 AM' ],
        [ 'this year', new Date(2026, 0, 2, 15, 30), 'Fri, January 02 3:30 PM' ],
        [ 'a previous year', new Date(2025, 11, 31, 15, 30), 'Wed, December 31 3:30 PM, 2025' ]
    ])('formats a date from %s', (_, date, expected) => {
        expect(getLines(createItem(date))[0]).toBe(expected);
    });

    it('handles yesterday being in the previous month and year', () => {
        vi.setSystemTime(new Date(2026, 0, 1, 12, 0));

        const [ section ] = getSections(createItem(new Date(2025, 11, 31, 9, 5)));

        expect(section.key).toBe('yesterday');
        expect(section.data[0].lines[0]).toBe('dateUtils.yesterday, 9:05 AM');
    });

    it('has no duration line for a call without a duration', () => {
        expect(getLines(createItem(new Date(2026, 5, 15), 'room', 0))[1]).toBeNull();
    });
});
