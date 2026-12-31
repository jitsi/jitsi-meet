import { afterEach, describe, expect, it } from 'vitest';

import { parseEvents } from './iCalendar';

const RANGE_START = new Date('2026-01-01T00:00:00Z');
const RANGE_END = new Date('2027-01-01T00:00:00Z');
const TIME_ZONE = process.env.TZ;

/**
 * Parses an iCalendar object with the given events.
 *
 * @param {Array<Array<string>>} events - The lines of each event.
 * @returns {Object}
 */
function parse(...events: string[][]) {
    const lines = events.flatMap(event => [ 'BEGIN:VEVENT', 'UID:id', ...event, 'END:VEVENT' ]);

    return parseEvents([ 'BEGIN:VCALENDAR', ...lines, 'END:VCALENDAR' ].join('\r\n'), RANGE_START, RANGE_END);
}

/**
 * Returns the start and the end of a single event.
 *
 * @param {Array<string>} lines - The lines of the event.
 * @returns {Array<string>}
 */
function getTimes(...lines: string[]) {
    const { events: [ event ] } = parse(lines);

    return event && [ event.startDate, event.endDate ];
}

describe('iCalendar events', () => {
    afterEach(() => {
        if (TIME_ZONE === undefined) {
            delete process.env.TZ;
        } else {
            process.env.TZ = TIME_ZONE;
        }
    });

    it('reads the fields of an event', () => {
        expect(parse([
            'SUMMARY;LANGUAGE=en:Standup',
            'DTSTART:20260310T090000Z',
            'DTEND:20260310T093000Z',
            'LOCATION:https://meet.example.com/Room',
            'DESCRIPTION:Daily',
            'URL:https://example.com/a;b',
            'ATTENDEE;CN="Doe: Jane":mailto:jane@example.com',
            'ATTENDEE:mailto:joe@example.com'
        ])).toEqual({
            events: [ {
                allDay: false,
                attendees: [ 'mailto:jane@example.com', 'mailto:joe@example.com' ],
                description: 'Daily',
                endDate: '2026-03-10T09:30:00.000Z',
                id: 'id-2026-03-10T09:00:00.000Z',
                location: 'https://meet.example.com/Room',
                startDate: '2026-03-10T09:00:00.000Z',
                title: 'Standup',
                url: 'https://example.com/a;b'
            } ],
            skipped: 0
        });
    });

    it('unfolds lines and unescapes text', () => {
        const { events: [ event ] } = parse([
            'DTSTART:20260310T090000Z',
            'SUMMARY:Plan\\, build\\; ship C:\\\\new',
            'DESCRIPTION:Join\\nhttps://meet.exa',
            ' mple.com/Ro',
            '\tom\\NBye'
        ]);

        expect(event.title).toBe('Plan, build; ship C:\\new');
        expect(event.description).toBe('Join\nhttps://meet.example.com/Room\nBye');
    });

    it('ignores the properties of alarms', () => {
        const { events: [ event ] } = parse([
            'BEGIN:VALARM',
            'DESCRIPTION:Reminder',
            'DURATION:PT5M',
            'END:VALARM',
            'DTSTART:20260310T090000Z',
            'DESCRIPTION:Event'
        ]);

        expect(event).toMatchObject({
            description: 'Event',
            endDate: '2026-03-10T09:00:00.000Z'
        });
    });

    it('reads expanded occurrences and exceptions as events of their own', () => {
        const { events, skipped } = parse(
            [ 'RECURRENCE-ID:20260310T090000Z', 'DTSTART:20260310T090000Z', 'SUMMARY:Standup' ],
            [ 'RECURRENCE-ID:20260311T090000Z', 'DTSTART:20260311T140000Z', 'SUMMARY:Standup (moved)' ]);

        expect(events.map(({ startDate, title }) => [ startDate, title ])).toEqual([
            [ '2026-03-10T09:00:00.000Z', 'Standup' ],
            [ '2026-03-11T14:00:00.000Z', 'Standup (moved)' ]
        ]);
        expect(new Set(events.map(({ id }) => id)).size).toBe(2);
        expect(skipped).toBe(0);
    });

    it.each([ 'RRULE:FREQ=DAILY', 'RDATE:20260312T090000Z', 'EXRULE:FREQ=WEEKLY' ])(
        'skips an event with %s but keeps its changed occurrences in the range', rule => {
            const { events, skipped } = parse(
                [ 'DTSTART:20260310T090000Z', rule ],
                [ 'RECURRENCE-ID:20260311T090000Z', 'DTSTART:20260311T140000Z' ],
                [ 'RECURRENCE-ID:20270311T090000Z', 'DTSTART:20270311T140000Z' ],
                [ 'RECURRENCE-ID:20250311T090000Z', 'DTSTART:20250311T140000Z' ]);

            expect(events.map(({ startDate }) => startDate)).toEqual([ '2026-03-11T14:00:00.000Z' ]);
            expect(skipped).toBe(1);
        });

    it('skips cancelled events', () => {
        expect(parse([ 'DTSTART:20260310T090000Z', 'STATUS:CANCELLED' ])).toEqual({
            events: [],
            skipped: 0
        });
    });

    it.each([
        [ 'DTEND:20260310T100000Z', '2026-03-10T10:00:00.000Z' ],
        [ 'DURATION:PT1H30M', '2026-03-10T10:30:00.000Z' ],
        [ 'DURATION:P1W', '2026-03-17T09:00:00.000Z' ],
        [ 'DURATION:P1DT12H', '2026-03-11T21:00:00.000Z' ],
        [ 'SUMMARY:No end', '2026-03-10T09:00:00.000Z' ]
    ])('reads the end from %s', (line, end) => {
        process.env.TZ = 'UTC';
        expect(getTimes('DTSTART:20260310T090000Z', line)).toEqual([ '2026-03-10T09:00:00.000Z', end ]);
    });

    it.each([ 'UTC', 'Europe/Paris', 'America/New_York' ])(
        'adds days in the time zone of the event for a user in %s', zone => {
            process.env.TZ = zone;

            // The clock changes on 8 March in New York and on 29 March in Paris.
            expect(getTimes('DTSTART:20260307T170000Z', 'DURATION:P1D')[1]).toBe('2026-03-08T17:00:00.000Z');
            expect(getTimes('DTSTART:20260328T120000Z', 'DURATION:P1D')[1]).toBe('2026-03-29T12:00:00.000Z');
            expect(getTimes('DTSTART;TZID=America/New_York:20260307T120000', 'DURATION:P1D')[1])
                .toBe('2026-03-08T16:00:00.000Z');
            expect(getTimes('DTSTART;TZID=Europe/Paris:20260328T120000', 'DURATION:P1DT1H')[1])
                .toBe('2026-03-29T11:00:00.000Z');
        });

    describe.each([
        { midnight: '2026-03-09T18:30:00.000Z', next: '2026-03-10T18:30:00.000Z', nine: '03:30', zone: 'Asia/Kolkata' },
        { midnight: '2026-03-10T04:00:00.000Z', next: '2026-03-11T04:00:00.000Z', nine: '13:00',
            zone: 'America/New_York' }
    ])('for a user in $zone', ({ midnight, next, nine, zone }) => {
        it.each([ 'DTEND;VALUE=DATE:20260311', 'DURATION:P1D', 'SUMMARY:No end' ])(
            'starts and ends an all-day event with %s at midnight', line => {
                process.env.TZ = zone;
                expect(new Date(midnight).getHours()).toBe(0);
                expect(getTimes('DTSTART;VALUE=DATE:20260310', line)).toEqual([ midnight, next ]);
                expect(parse([ 'DTSTART;VALUE=DATE:20260310', line ]).events[0].allDay).toBe(true);
            });

        it('reads a floating time as the time of the user', () => {
            process.env.TZ = zone;
            expect(getTimes('DTSTART:20260310T090000')[0]).toBe(`2026-03-10T${nine}:00.000Z`);
        });

        it('does not read a time in another time zone as the time of the user', () => {
            process.env.TZ = zone;
            expect(getTimes('DTSTART;TZID=Europe/Paris:20260310T090000')[0]).toBe('2026-03-10T08:00:00.000Z');
        });
    });

    it.each([
        [ 'Europe/Paris', '20260328T120000', '2026-03-28T11:00:00.000Z' ],
        [ 'Europe/Paris', '20260329T120000', '2026-03-29T10:00:00.000Z' ],
        [ 'Europe/Paris', '20261024T120000', '2026-10-24T10:00:00.000Z' ],
        [ 'Europe/Paris', '20261025T120000', '2026-10-25T11:00:00.000Z' ],

        // Skipped and repeated hours, RFC 5545 section 3.3.5.
        [ 'Europe/Paris', '20260329T023000', '2026-03-29T01:30:00.000Z' ],
        [ 'Europe/Paris', '20261025T023000', '2026-10-25T00:30:00.000Z' ],
        [ 'America/New_York', '20260308T023000', '2026-03-08T07:30:00.000Z' ],
        [ 'America/New_York', '20260308T033000', '2026-03-08T07:30:00.000Z' ],
        [ 'America/New_York', '20261101T013000', '2026-11-01T05:30:00.000Z' ],
        [ 'America/New_York', '20261101T023000', '2026-11-01T07:30:00.000Z' ],
        [ 'Asia/Kolkata', '20260310T003000', '2026-03-09T19:00:00.000Z' ],

        // Outlook, a quoted parameter and Evolution.
        [ 'W. Europe Standard Time', '20260710T120000', '2026-07-10T10:00:00.000Z' ],
        [ '"Europe/Paris"', '20260710T120000', '2026-07-10T10:00:00.000Z' ],
        [ '/freeassociation.sourceforge.net/Europe/Paris', '20260710T120000', '2026-07-10T10:00:00.000Z' ],
        [ '/freeassociation.sourceforge.net/Tzfile/Europe/Paris', '20260710T120000', '2026-07-10T10:00:00.000Z' ]
    ])('converts %s %s', (zone, time, expected) => {
        expect(getTimes(`DTSTART;TZID=${zone}:${time}`)[0]).toBe(expected);
    });

    it.each([
        'DTSTART;TZID=Custom:20260310T090000',
        'DTSTART;TZID=Not/AZone:20260310T090000',

        // Israel, India or Ireland.
        'DTSTART;TZID=IST:20260310T090000',
        'DTSTART:2026-03-10',
        'SUMMARY:No start'
    ])('skips an event with an uncertain time (%s)', line => {
        expect(parse([ line ])).toEqual({
            events: [],
            skipped: 1
        });
    });

    it('skips an event with an unknown end', () => {
        expect(parse([ 'DTSTART:20260310T090000Z', 'DTEND;TZID=Custom:20260310T100000' ]).skipped).toBe(1);
        expect(parse([ 'DTSTART:20260310T090000Z', 'DURATION:-PT1H' ]).skipped).toBe(1);
    });

    it.each([ 'P999999999999D', 'PT999999999999999H' ])('keeps the other events if the duration is %s', duration => {
        const { events, skipped } = parse(
            [ 'DTSTART;TZID=Europe/Paris:20260310T090000', `DURATION:${duration}` ],
            [ 'DTSTART:20260310T090000Z' ]);

        expect(events).toHaveLength(1);
        expect(skipped).toBe(1);
    });

    it('accepts an object without events', () => {
        expect(parse().events).toEqual([]);
        expect(parseEvents('', RANGE_START, RANGE_END).events).toEqual([]);
    });
});
