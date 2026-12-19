import { afterEach, describe, expect, it } from 'vitest';

import { isRecentListEnabled, toDisplayableList } from './functions.web';

describe('Recent List Web Functions Unit Tests', () => {
    describe('toDisplayableList', () => {
        it('returns an empty array for an empty recent list', () => {
            expect(toDisplayableList([])).toEqual([]);
        });

        it('reverses the list without mutating the input and maps display fields', () => {
            const d1 = new Date('2026-01-01T10:00:00Z');
            const d2 = new Date('2026-01-02T12:30:00Z');
            const input = [
                {
                    conference: 'https://meet.jit.si/FirstRoom',
                    date: d1,
                    duration: 120
                },
                {
                    conference: 'https://meet.jit.si/Second%20Room',
                    date: d2,
                    duration: 300
                }
            ];

            const result = toDisplayableList(input);

            expect(result).toEqual([
                {
                    date: d2,
                    duration: 300,
                    time: [ d2 ],
                    title: 'Second Room',
                    url: 'https://meet.jit.si/Second%20Room'
                },
                {
                    date: d1,
                    duration: 120,
                    time: [ d1 ],
                    title: 'FirstRoom',
                    url: 'https://meet.jit.si/FirstRoom'
                }
            ]);

            // Ensure original array order was not mutated.
            expect(input[0].conference).toBe('https://meet.jit.si/FirstRoom');
            expect(input[1].conference).toBe('https://meet.jit.si/Second%20Room');
        });

        it('safely handles malformed percent-encoding and query/hash fragments', () => {
            const d1 = new Date('2026-01-03T00:00:00Z');
            const d2 = new Date('2026-01-04T00:00:00Z');

            const result = toDisplayableList([
                {
                    conference: 'https://meet.jit.si/RoomOne?foo=bar#baz',
                    date: d1,
                    duration: 0
                },
                {
                    conference: 'https://meet.jit.si/%E0%A4%A',
                    date: d2,
                    duration: 60
                }
            ]);

            expect(result).toEqual([
                {
                    date: d2,
                    duration: 60,
                    time: [ d2 ],
                    title: '%E0%A4%A',
                    url: 'https://meet.jit.si/%E0%A4%A'
                },
                {
                    date: d1,
                    duration: 0,
                    time: [ d1 ],
                    title: 'RoomOne',
                    url: 'https://meet.jit.si/RoomOne?foo=bar#baz'
                }
            ]);
        });
    });

    describe('isRecentListEnabled', () => {
        const originalInterfaceConfig = (globalThis as { interfaceConfig?: Record<string, unknown>; }).interfaceConfig;

        afterEach(() => {
            if (originalInterfaceConfig === undefined) {
                delete (globalThis as { interfaceConfig?: Record<string, unknown>; }).interfaceConfig;
            } else {
                (globalThis as { interfaceConfig?: Record<string, unknown>; }).interfaceConfig = originalInterfaceConfig;
            }
        });

        it('returns interfaceConfig.RECENT_LIST_ENABLED', () => {
            (globalThis as { interfaceConfig?: Record<string, unknown>; }).interfaceConfig = {
                RECENT_LIST_ENABLED: true
            };
            expect(isRecentListEnabled()).toBe(true);

            (globalThis as { interfaceConfig?: Record<string, unknown>; }).interfaceConfig = {
                RECENT_LIST_ENABLED: false
            };
            expect(isRecentListEnabled()).toBe(false);
        });
    });
});
