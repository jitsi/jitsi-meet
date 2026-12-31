import base64js from 'base64-js';

import { IStore } from '../../app/types';
import { isEmbedded } from '../../base/util/embedUtils';
import { SET_CALENDAR_INTEGRATION } from '../actionTypes';
import { setCalDavAccount } from '../actions.web';
import { CALENDAR_TYPE, ERRORS } from '../constants';
import logger from '../logger';

import { parseEvents } from './iCalendar';

export interface ICalDavCredentials {
    password: string;
    serverUrl: string;
    username: string;
}

interface IConnection {
    authorization: string;
    calendars: string[];
    username: string;
}

interface IResource {
    href: string;
    props: Element[];
}

const CALDAV_NAMESPACE = 'urn:ietf:params:xml:ns:caldav';
const DAV_NAMESPACE = 'DAV:';
const NAMESPACES = `xmlns:D="${DAV_NAMESPACE}" xmlns:C="${CALDAV_NAMESPACE}"`;

const DAY = 24 * 60 * 60 * 1000;

/**
 * Milliseconds after which a request is aborted.
 */
const REQUEST_TIMEOUT = 15000;

/**
 * The connected account. It is kept only here because it contains the password: the redux state is visible to the
 * redux dev tools and parts of it are persisted.
 */
let connection: IConnection | undefined;

/**
 * Identifies the last sign in, so one that is still pending has no effect after disconnecting.
 */
let signInAttempt: symbol | undefined;

/**
 * A collection of action creators that implements the expected interface for reading events from a CalDAV server
 * (RFC 4791).
 *
 * Errors contain only a code and the response status. The errors of the browser can contain the URL, and errors are
 * logged and stored in redux.
 *
 * @type {Object}
 */
export const calDavCalendarApi = {
    /**
     * Retrieves the current calendar events.
     *
     * @param {number} fetchStartDays - The number of days to go back when fetching.
     * @param {number} fetchEndDays - The number of days to fetch.
     * @returns {function(Dispatch<any>, Function): Promise<Object>} The events, and an error if some are missing.
     */
    getCalendarEntries(fetchStartDays = 0, fetchEndDays = 0) {
        return async (dispatch: IStore['dispatch'], getState: IStore['getState']): Promise<any> => {
            const current = connection;

            if (!current) {
                return _fail(ERRORS.AUTH_FAILED);
            }

            const start = new Date(Date.now() + (fetchStartDays * DAY));
            const end = new Date(Date.now() + (fetchEndDays * DAY));

            // A server can refuse the whole calendar because of a single event, which must not hide the other calendars.
            const results = await Promise.allSettled(
                current.calendars.map(url => _fetchEvents(url, current.authorization, start, end)));
            const calendars = results.flatMap(result => result.status === 'fulfilled' ? [ result.value ] : []);
            const failures = results.flatMap(result => result.status === 'rejected' ? [ result.reason ] : []);

            if (failures.some(({ error }) => error === ERRORS.AUTH_FAILED)) {
                // The user may have connected again in the meantime.
                if (connection === current
                        && getState()['features/calendar-sync'].integrationType === CALENDAR_TYPE.CALDAV) {
                    connection = undefined;

                    // Makes the settings show the form again.
                    dispatch({
                        type: SET_CALENDAR_INTEGRATION,
                        integrationReady: false,
                        integrationType: CALENDAR_TYPE.CALDAV
                    });
                }

                return _fail(ERRORS.AUTH_FAILED);
            }

            if (!calendars.length) {
                return Promise.reject(failures[0]);
            }

            failures.length && logger.warn('Some CalDAV calendars could not be read.', failures);

            const events = calendars.flatMap(calendar => calendar.events);
            const skipped = calendars.reduce((sum, calendar) => sum + calendar.skipped, 0);

            skipped && logger.warn('CalDAV events which repeat or have an unknown time were skipped.', skipped);

            return {
                error: failures[0] ?? (skipped ? { error: ERRORS.CALDAV_UNREADABLE } : undefined),
                events
            };
        };
    },

    /**
     * Returns the username, CalDAV servers do not have to provide an email address.
     *
     * @returns {function(): Promise<string>}
     */
    getCurrentEmail() {
        return () => Promise.resolve(connection?.username ?? '');
    },

    /**
     * There is nothing to load.
     *
     * @returns {function(): Promise<void>}
     */
    load() {
        return () => Promise.resolve();
    },

    /**
     * Finds the calendars of the user, which also checks the password.
     *
     * @param {ICalDavCredentials} credentials - The server address and the account.
     * @returns {function(Dispatch<any>, Function): Promise<void>}
     */
    signIn(credentials?: ICalDavCredentials) {
        return async (dispatch: IStore['dispatch'], getState: IStore['getState']): Promise<any> => {
            if (!credentials) {
                return _fail(ERRORS.AUTH_FAILED);
            }

            const { password, username } = credentials;
            const serverUrl = _parseServerUrl(credentials.serverUrl);

            if (!serverUrl) {
                return _fail(ERRORS.CALDAV_INVALID_ADDRESS);
            }

            const attempt = signInAttempt = Symbol();
            const { integrationReady } = getState()['features/calendar-sync'];
            const authorization
                = `Basic ${base64js.fromByteArray(new TextEncoder().encode(`${username}:${password}`))}`;
            const calendars = await _findCalendars(serverUrl, authorization);

            // The user disconnected, tried again or connected another calendar.
            if (attempt !== signInAttempt
                    || integrationReady !== getState()['features/calendar-sync'].integrationReady) {
                return _fail(ERRORS.CALDAV_CANCELLED);
            }

            connection = {
                authorization,
                calendars,
                username
            };

            // The storage can belong to the page which embeds the meeting.
            isEmbedded() || dispatch(setCalDavAccount({
                serverUrl,
                username
            }));
        };
    },

    /**
     * Returns whether or not the user is currently signed in.
     *
     * @returns {function(): Promise<boolean>}
     */
    _isSignedIn() {
        return () => Promise.resolve(Boolean(connection));
    },

    /**
     * The integration is read-only. The entries have no calendar id, so the button for adding a link is not displayed.
     *
     * @returns {function(): Promise<never>}
     */
    updateCalendarEvent() {
        return () => Promise.reject('CalDAV calendars are read-only.');
    }
};

/**
 * Forgets the password and cancels a pending sign in.
 *
 * @returns {void}
 */
export function signOut() {
    connection = undefined;
    signInAttempt = undefined;
}

/**
 * Returns a rejected promise with an error which is safe to be logged and stored.
 *
 * @param {string} error - One of {@link ERRORS}.
 * @param {number} status - The response status, if there is one.
 * @returns {Promise<never>}
 */
function _fail(error: string, status?: number): Promise<never> {
    return Promise.reject(status ? {
        error,
        status
    } : { error });
}

/**
 * Validates the server address.
 *
 * @param {string} address - The address entered by the user.
 * @returns {string|undefined} The URL, or undefined if the password must not be sent to the address.
 */
function _parseServerUrl(address: string) {
    try {
        const { hostname, href, password, protocol, username } = new URL(address.trim());
        const isLocal = [ 'localhost', '127.0.0.1', '[::1]' ].includes(hostname);

        // The address is persisted, so it must not contain a password.
        if (!username && !password && (protocol === 'https:' || (protocol === 'http:' && isLocal))) {
            return href;
        }
    } catch {
        // Not a URL.
    }
}

/**
 * Finds the calendars with events.
 *
 * There is no discovery with /.well-known/caldav (RFC 6764). It is a redirect, and browsers do not follow redirects of
 * a CORS preflight request.
 *
 * @param {string} serverUrl - The CalDAV address.
 * @param {string} authorization - The Authorization header.
 * @returns {Promise<Array<string>>} The URLs of the calendars.
 */
async function _findCalendars(serverUrl: string, authorization: string) {
    const findUrls = async (url: string, namespace: string, name: string) => {
        const prop = `<P:${name} xmlns:P="${namespace}"/>`;
        const resources = await _propfind(url, authorization, 0, prop);
        const hrefs = resources.flatMap(({ props }) => props)
            .flatMap(element => _getChildren(element, namespace, name))
            .flatMap(element => _getChildren(element, DAV_NAMESPACE, 'href'));

        return Promise.all(hrefs.map(({ textContent }) => _resolve(textContent ?? '', url)));
    };

    const [ principal = serverUrl ] = await findUrls(serverUrl, DAV_NAMESPACE, 'current-user-principal');
    const homeSets = await findUrls(principal, CALDAV_NAMESPACE, 'calendar-home-set');
    const calendars = await Promise.all(homeSets.map(async homeSet => {
        const resources = await _propfind(
            homeSet, authorization, 1, '<D:resourcetype/><C:supported-calendar-component-set/>');

        return Promise.all(resources.filter(_isEventCalendar).map(({ href }) => _resolve(href, homeSet)));
    }));
    const urls = Array.from(new Set(calendars.flat()));

    return urls.length ? urls : _fail(ERRORS.CALDAV_NO_CALENDAR);
}

/**
 * Whether a resource is a calendar which can contain events. The home set also contains other collections, such as
 * the scheduling inbox or task lists.
 *
 * @param {IResource} resource - The resource.
 * @returns {boolean}
 */
function _isEventCalendar({ props }: IResource) {
    const isCalendar = props.flatMap(element => _getChildren(element, DAV_NAMESPACE, 'resourcetype'))
        .some(element => _getChildren(element, CALDAV_NAMESPACE, 'calendar').length);
    const componentSets = props.flatMap(element =>
        _getChildren(element, CALDAV_NAMESPACE, 'supported-calendar-component-set'));

    // The property is optional.
    return isCalendar && (!componentSets.length || componentSets.some(element =>
        _getChildren(element, CALDAV_NAMESPACE, 'comp').some(comp => comp.getAttribute('name') === 'VEVENT')));
}

/**
 * Fetches the events of a calendar.
 *
 * @param {string} url - The URL of the calendar.
 * @param {string} authorization - The Authorization header.
 * @param {Date} start - The start of the range.
 * @param {Date} end - The end of the range.
 * @returns {Promise<Object>} The result of {@link parseEvents} for all events of the calendar.
 */
async function _fetchEvents(url: string, authorization: string, start: Date, end: Date) {
    const [ from, to ] = [ start, end ].map(date => date.toISOString().replace(/[-:]|\.\d+/g, ''));

    // With expand the server returns each occurrence of a repeating event as an event of its own.
    const resources = await _request('REPORT', url, authorization, 1, `<C:calendar-query ${NAMESPACES}>
        <D:prop><C:calendar-data><C:expand start="${from}" end="${to}"/></C:calendar-data></D:prop>
        <C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VEVENT">
            <C:time-range start="${from}" end="${to}"/>
        </C:comp-filter></C:comp-filter></C:filter>
    </C:calendar-query>`);

    // The events of all objects are read at once, an iCalendar stream can contain any number of them.
    return parseEvents(
        resources.flatMap(({ props }) => props)
            .flatMap(element => _getChildren(element, CALDAV_NAMESPACE, 'calendar-data'))
            .map(({ textContent }) => textContent?.trim())
            .join('\n'),
        start,
        end);
}

/**
 * Requests properties of a resource.
 *
 * @param {string} url - The URL of the resource.
 * @param {string} authorization - The Authorization header.
 * @param {number} depth - 0 for the resource itself, 1 to include its children.
 * @param {string} props - The requested properties as XML.
 * @returns {Promise<Array<IResource>>}
 */
function _propfind(url: string, authorization: string, depth: number, props: string) {
    return _request(
        'PROPFIND', url, authorization, depth, `<D:propfind ${NAMESPACES}><D:prop>${props}</D:prop></D:propfind>`);
}

/**
 * Sends a WebDAV request.
 *
 * @param {string} method - The request method.
 * @param {string} url - The URL. It must have the same origin as the address entered by the user.
 * @param {string} authorization - The Authorization header.
 * @param {number} depth - The Depth header.
 * @param {string} body - The request body.
 * @returns {Promise<Array<IResource>>} The resources with the properties which were found.
 */
async function _request(
        method: string, url: string, authorization: string, depth: number, body: string): Promise<IResource[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    let response, text;

    try {
        response = await fetch(url, {
            body: `<?xml version="1.0" encoding="utf-8"?>${body}`,
            credentials: 'omit',
            headers: {
                Authorization: authorization,
                'Content-Type': 'application/xml; charset=utf-8',
                Depth: String(depth)
            },
            method,

            // Older browsers send the password also to the origin they are redirected to.
            redirect: 'manual',
            signal: controller.signal
        });
        text = await response.text();
    } catch {
        // Browsers do not tell whether the server is down or does not allow this site.
        return _fail(ERRORS.CALDAV_UNREACHABLE);
    } finally {
        clearTimeout(timer);
    }

    const { ok, status, type } = response;

    if (type === 'opaqueredirect') {
        return _fail(ERRORS.CALDAV_REDIRECT);
    }

    if (status === 401) {
        return _fail(ERRORS.AUTH_FAILED, status);
    }

    if (!ok && status !== 404 && status !== 405) {
        return _fail(ERRORS.CALDAV_REQUEST_FAILED, status);
    }

    const xml = new DOMParser().parseFromString(text, 'application/xml');
    const [ multistatus ] = _getChildren(xml, DAV_NAMESPACE, 'multistatus');

    // Any other web page can answer with a success status too.
    if (status !== 207 || !multistatus || xml.getElementsByTagName('parsererror').length) {
        return _fail(ERRORS.CALDAV_NO_CALENDAR, status);
    }

    return _getChildren(multistatus, DAV_NAMESPACE, 'response').map(element => {
        return {
            href: _getChildren(element, DAV_NAMESPACE, 'href')[0]?.textContent ?? '',

            // The properties the server does not have are returned with another status.
            props: _getChildren(element, DAV_NAMESPACE, 'propstat')
                .filter(propstat =>
                    /^\s*\S+\s+200\b/.test(_getChildren(propstat, DAV_NAMESPACE, 'status')[0]?.textContent ?? ''))
                .flatMap(propstat => _getChildren(propstat, DAV_NAMESPACE, 'prop'))
        };
    });
}

/**
 * Resolves a link returned by the server.
 *
 * @param {string} href - The absolute or relative link.
 * @param {string} base - The URL of the request.
 * @returns {Promise<string>} The URL. Rejects if it has another origin, as the password must not be sent there.
 */
async function _resolve(href: string, base: string) {
    let url;

    try {
        url = new URL(href.trim(), base);
    } catch {
        return _fail(ERRORS.CALDAV_NO_CALENDAR);
    }

    return url.origin === new URL(base).origin ? url.href : _fail(ERRORS.CALDAV_OTHER_ORIGIN);
}

/**
 * Returns the children with the given name. The namespace prefix is chosen by the server.
 *
 * Descendants are not searched, as a small response with nested elements would then return the same event many times.
 *
 * @param {Document|Element} parent - The parent.
 * @param {string} namespace - The XML namespace.
 * @param {string} name - The name without a prefix.
 * @returns {Array<Element>}
 */
function _getChildren(parent: Document | Element, namespace: string, name: string): Element[] {
    return Array.from(parent.children).filter(({ localName, namespaceURI }) =>
        localName === name && namespaceURI === namespace);
}
