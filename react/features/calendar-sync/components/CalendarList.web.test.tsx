// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CALENDAR_TYPE, ERRORS } from '../constants';

import CalendarList from './CalendarList.web';

vi.mock('../../analytics/functions', () => ({ sendAnalytics: vi.fn() }));
vi.mock('../../base/i18n/functions', () => {
    const t = (key: string) => key;

    return {
        translate: (C: React.ComponentType<any>) => (props: any) => <C { ...{ ...props, t } } />
    };
});
vi.mock('../../base/icons/components/Icon', () => ({ default: () => <span /> }));
vi.mock('../../base/icons/svg', () => ({ IconCalendar: 'IconCalendar' }));
vi.mock('../../base/ui/components/web/Spinner', () => ({ default: () => <span /> }));
vi.mock('../../settings/actions.web', () => ({ openSettingsDialog: vi.fn() }));
vi.mock('../actions.web', () => ({
    refreshCalendar: vi.fn(),
    signIn: vi.fn()
}));
vi.mock('../web/microsoftCalendar', () => ({ MicrosoftPopupBlockedError: Error }));
vi.mock('./CalendarListContent.web', () => ({
    default: ({ listEmptyComponent }: { listEmptyComponent: React.ReactNode; }) => listEmptyComponent
}));

let container: HTMLDivElement;
let root: Root;

/**
 * Returns the texts displayed for an error.
 *
 * @param {string} integrationType - The selected calendar.
 * @param {string} error - The error code.
 * @param {boolean} integrationReady - Whether the user is signed in.
 * @returns {Array<string>}
 */
function getTexts(integrationType: string, error?: string, integrationReady = true) {
    const store = createStore(() => ({
        'features/calendar-sync': {
            error: error && { error },
            events: [],
            integrationReady,
            integrationType
        }
    }));

    flushSync(() => root.render(<Provider store = { store }><CalendarList /></Provider>));

    return Array.from(container.querySelectorAll('.description, .button')).map(element => element.textContent);
}

beforeEach(() => {
    container = document.createElement('div');
    root = createRoot(container);
});

afterEach(() => flushSync(() => root.unmount()));

describe('CalendarList errors', () => {
    it('opens the settings to enter the CalDAV password', () => {
        expect(getTexts(CALENDAR_TYPE.CALDAV, ERRORS.AUTH_FAILED)).toEqual(
            [ 'calendarSync.signInAgainMessage', 'calendarSync.permissionButton' ]);
    });

    it('asks for the CalDAV password after a reload, before anything is fetched', () => {
        expect(getTexts(CALENDAR_TYPE.CALDAV, undefined, false)).toEqual(
            [ 'calendarSync.signInAgainMessage', 'calendarSync.permissionButton' ]);
        expect(getTexts(CALENDAR_TYPE.CALDAV)).toEqual([ 'calendarSync.noEvents', 'calendarSync.refresh' ]);
        expect(getTexts(CALENDAR_TYPE.GOOGLE, undefined, false)).toEqual(
            [ 'calendarSync.noEvents', 'calendarSync.refresh' ]);
    });

    it.each([ CALENDAR_TYPE.GOOGLE, CALENDAR_TYPE.MICROSOFT ])('offers to sign in to %s again', type => {
        expect(getTexts(type, ERRORS.AUTH_FAILED)).toEqual(
            [ 'calendarSync.signInAgainMessage', 'calendarSync.signInAgain', 'calendarSync.permissionButton' ]);
    });

    it.each([
        [ ERRORS.CALDAV_UNREACHABLE, 'calendarSync.error.calDavUnreachable' ],
        [ ERRORS.CALDAV_UNREADABLE, 'calendarSync.error.calDavUnreadable' ],
        [ 'unknown', 'calendarSync.error.generic' ]
    ])('explains the error %s', (error, message) => {
        expect(getTexts(CALENDAR_TYPE.CALDAV, error)).toEqual(
            [ message, 'calendarSync.permissionButton', 'calendarSync.refresh' ]);
    });
});
