import { findIana } from 'windows-iana';

interface IProperty {
    params: string;
    value: string;
}

interface ICalendarEvent {
    allDay: boolean;
    attendees: string[];
    description?: string;
    endDate: string;
    id: string;
    location?: string;
    startDate: string;
    title?: string;
    url?: string;
}

/**
 * Reads the events of an iCalendar (RFC 5545) object which happen in the given range. Only the fields needed for the
 * calendar list are read.
 *
 * @param {string} text - The iCalendar object.
 * @param {Date} rangeStart - The start of the range.
 * @param {Date} rangeEnd - The end of the range.
 * @returns {Object} The events, and the number of events skipped because the server did not expand a repeating event or
 * because their time is not certain.
 */
export function parseEvents(text: string, rangeStart: Date, rangeEnd: Date) {
    const events: ICalendarEvent[] = [];
    let skipped = 0;

    for (const event of _readEvents(text)) {
        const { ATTENDEE = [], DESCRIPTION, DTSTART, LOCATION, STATUS, SUMMARY, UID, URL: url } = event;

        if (STATUS?.[0].value.trim().toUpperCase() === 'CANCELLED') {
            continue;
        }

        // An expanded event has none of these. The start is the one of the first occurrence, which can be years ago.
        if (event.RRULE || event.RDATE || event.EXRULE) {
            skipped++;
            continue;
        }

        const start = DTSTART && _parseTime(DTSTART[0]);
        const end = start && _getEnd(event);

        // Do not guess, a wrong time is worse than a missing event.
        if (!start || !end) {
            skipped++;
            continue;
        }

        // A server which does not expand events also returns the changed occurrences outside of the range.
        if (end < rangeStart || start >= rangeEnd) {
            continue;
        }

        const startDate = start.toISOString();

        events.push({
            allDay: _isDate(DTSTART[0]),
            attendees: ATTENDEE.map(({ value }) => value),
            description: _unescape(DESCRIPTION),
            endDate: end.toISOString(),

            // The occurrences of a repeating event share the UID.
            id: `${UID?.[0].value}-${startDate}`,
            location: _unescape(LOCATION),
            startDate,
            title: _unescape(SUMMARY),
            url: url?.[0].value
        });
    }

    return {
        events,
        skipped
    };
}

/**
 * Splits an iCalendar object into the properties of its events.
 *
 * @param {string} text - The iCalendar object.
 * @returns {Array<Object>} The properties of each event by name.
 */
function _readEvents(text: string) {
    const components: string[] = [];
    const events: Array<Partial<Record<string, IProperty[]>>> = [];

    // Long lines are folded, a line break followed by a space or a tab is not part of the value.
    for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
        // A quoted parameter can contain a colon.
        const [ , rawName, params, value ] = /^([\w-]+)((?:;(?:"[^"]*"|[^":])*)?):([\s\S]*)$/.exec(line) ?? [];
        const name = rawName?.toUpperCase();

        if (name === 'BEGIN') {
            const component = value.trim().toUpperCase();

            components.push(component);
            component === 'VEVENT' && events.push({});
        } else if (name === 'END') {
            components.pop();
        } else if (name && components[components.length - 1] === 'VEVENT') {
            // Alarms are nested in the event and have a description of their own, so only the direct properties count.
            const event = events[events.length - 1];

            (event[name] ??= []).push({
                params,
                value
            });
        }
    }

    return events;
}

/**
 * Returns the end of an event.
 *
 * @param {Object} event - The properties of the event.
 * @returns {Date|undefined} The end, or undefined if it can't be read.
 */
function _getEnd({ DTEND, DTSTART, DURATION }: Partial<Record<string, IProperty[]>>) {
    if (DTEND) {
        return _parseTime(DTEND[0]);
    }

    const duration = DURATION?.[0].value.trim() ?? (_isDate(DTSTART![0]) ? 'P1D' : 'PT0S');

    // The number of digits is limited, because the end has to be a valid date.
    const match = /^\+?P(?:(\d{1,7})W)?(?:(\d{1,7})D)?(?:T(?:(\d{1,7})H)?(?:(\d{1,7})M)?(?:(\d{1,7})S)?)?$/
        .exec(duration);

    if (!match) {
        return;
    }

    const [ weeks, days, hours, minutes, seconds ] = match.slice(1).map(part => Number(part ?? 0));

    // A day is not always 24 hours long in the time zone of the event.
    const end = _parseTime(DTSTART![0], (weeks * 7) + days);

    return end && new Date(end.getTime() + (((((hours * 60) + minutes) * 60) + seconds) * 1000));
}

/**
 * Whether a property is a date without a time, which is how all-day events are stored.
 *
 * @param {IProperty} property - The property.
 * @returns {boolean}
 */
function _isDate({ value }: IProperty) {
    return !value.includes('T');
}

/**
 * Parses a DATE or DATE-TIME property.
 *
 * @param {IProperty} property - The property.
 * @param {number} addDays - The number of days to add.
 * @returns {Date|undefined} The time, or undefined if it is invalid or in an unknown time zone.
 */
function _parseTime({ params, value }: IProperty, addDays = 0) {
    const match = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z?))?$/.exec(value.trim());

    if (!match) {
        return;
    }

    const [ year, month, day, hours, minutes, seconds ] = match.slice(1, 7).map(part => Number(part ?? 0));
    const utc = Date.UTC(year, month - 1, day + addDays, hours, minutes, seconds);

    if (match[7]) {
        return new Date(utc);
    }

    const [ , quoted, plain ] = /;TZID=(?:"([^"]*)"|([^;]*))/i.exec(params) ?? [];
    const tzid = quoted ?? plain;

    // Dates and floating times are the same wall clock time everywhere.
    if (!tzid || _isDate({ params, value })) {
        return new Date(year, month - 1, day + addDays, hours, minutes, seconds);
    }

    const timeZone = _getTimeZone(tzid);

    return timeZone ? _fromTimeZone(utc, timeZone) : undefined;
}

/**
 * Returns the IANA time zone for a TZID.
 *
 * @param {string} tzid - An IANA or Windows time zone name.
 * @returns {string|undefined} The time zone, or undefined if it is unknown.
 */
function _getTimeZone(tzid: string) {
    // Browsers also accept abbreviations such as IST or CST, but these stand for more than one time zone.
    const timeZone = tzid.includes('/')

        // Evolution adds a prefix, for example /freeassociation.sourceforge.net/Europe/Paris.
        ? tzid.replace(/^\/[^/]+\/(?:Tzfile\/|\d\w*\/)?/, '')
        : findIana(tzid as Parameters<typeof findIana>[0])?.[0];

    try {
        return timeZone && new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone;
    } catch {
        // Not a time zone known to the browser.
    }
}

/**
 * Converts a wall clock time in a time zone.
 *
 * @param {number} wallClock - The wall clock time as if it was in UTC.
 * @param {string} timeZone - The IANA time zone.
 * @returns {Date}
 */
function _fromTimeZone(wallClock: number, timeZone: string) {
    const format = new Intl.DateTimeFormat('en-US', {
        day: 'numeric',
        hour: 'numeric',
        hourCycle: 'h23',
        minute: 'numeric',
        month: 'numeric',
        second: 'numeric',
        timeZone,
        year: 'numeric'
    });
    const getOffset = (time: number) => {
        const parts: Record<string, number> = {};

        format.formatToParts(time).forEach(({ type, value }) => {
            parts[type] = Number(value);
        });

        return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - time;
    };
    const day = 24 * 60 * 60 * 1000;
    const before = wallClock - getOffset(wallClock - day);
    const after = wallClock - getOffset(wallClock + day);

    // When the clock changes, a time can happen twice or not at all. RFC 5545 uses the offset before the change for
    // both, so the later offset only counts if the time is really after the change.
    return new Date(before !== after
        && wallClock - getOffset(before) !== before
        && wallClock - getOffset(after) === after ? after : before);
}

/**
 * Returns the text of the first of the given properties.
 *
 * @param {Array<IProperty>} properties - The properties with the same name.
 * @returns {string|undefined}
 */
function _unescape(properties?: IProperty[]) {
    return properties?.[0].value.replace(/\\([\\;,n])/gi, (_match, character) =>
        character.toLowerCase() === 'n' ? '\n' : character);
}
