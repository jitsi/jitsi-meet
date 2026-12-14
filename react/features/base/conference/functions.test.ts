// @vitest-environment happy-dom
import { sha512_256 as sha512 } from 'js-sha512';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../../app/types';

import { setObfuscatedRoom } from './actions';
import { JITSI_CONFERENCE_URL_KEY } from './constants';
import {
    _addLocalTracksToConference,
    _handleParticipantError,
    forEachConference,
    getAnalyticsRoomName,
    getConferenceName,
    getConferenceNameForTitle,
    getConferenceOptions,
    getConferenceState,
    getConferenceTimestamp,
    getCurrentConference,
    getOrCreateObfuscatedRoomName,
    getRoomName,
    getVisitorOptions,
    isP2pActive,
    isRoomValid
} from './functions';

vi.mock('../../../../modules/UI/videolayout/LargeVideoManager', () => ({ default: {} }));
vi.mock('../../../../modules/UI/videolayout/VideoContainer', () => ({ default: {} }));
vi.mock('../environment/environment', () => ({
    isMobileBrowser: () => false
}));
vi.mock('../i18n/i18next', () => ({}));
vi.mock('../i18n/languageDetector', () => ({ default: {} }));
vi.mock('../lib-jitsi-meet', () => ({
    default: {
        util: {
            browser: { isFirefox: () => false }
        }
    },
    JitsiConferenceErrors: {},
    JitsiParticipantConnectionStatus: {},
    JitsiRecordingConstants: { status: { OFF: 'off', ON: 'on', PENDING: 'pending' } },
    JitsiTrackErrors: {},
    JitsiTrackEvents: {},
    browser: { isFirefox: () => false }
}));
vi.mock('../lib-jitsi-meet/_', () => ({
    default: {
        errors: {
            conference: {},
            connection: {}
        },
        events: {
            track: {}
        }
    }
}));

type IConferenceState = IReduxState['features/base/conference'];
type IJitsiConference = NonNullable<IConferenceState['conference']>;

const defaultConferenceState: Partial<IConferenceState> = {
    conference: undefined,
    joining: undefined,
    leaving: undefined,
    membersOnly: undefined,
    passwordRequired: undefined,
    room: undefined
};

const createState = (overrides: {
    'features/base/conference'?: Partial<IConferenceState>;
    'features/base/config'?: Partial<IReduxState['features/base/config']>;
    'features/base/connection'?: Partial<IReduxState['features/base/connection']>;
    'features/base/jwt'?: Partial<IReduxState['features/base/jwt']>;
    'features/base/participants'?: Partial<IReduxState['features/base/participants']>;
    'features/dynamic-branding'?: Partial<IReduxState['features/dynamic-branding']>;
} = {}): IReduxState => ({
    'features/base/conference': {
        ...defaultConferenceState,
        ...overrides['features/base/conference']
    },
    'features/base/config': {
        ...overrides['features/base/config']
    },
    'features/base/connection': {
        ...overrides['features/base/connection']
    },
    'features/base/jwt': {
        ...overrides['features/base/jwt']
    },
    'features/base/participants': {
        local: undefined,
        remote: new Map(),
        ...overrides['features/base/participants']
    },
    'features/dynamic-branding': {
        ...overrides['features/dynamic-branding']
    }
}) as unknown as IReduxState;

describe('Base Conference Functions Unit Tests', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('getConferenceState', () => {
        it('returns features/base/conference slice', () => {
            const state = createState({ 'features/base/conference': { room: 'my-room' } });

            expect(getConferenceState(state)).toBe(state['features/base/conference']);
        });
    });

    describe('forEachConference', () => {
        it('iterates over conference instances, passes url arg, and stops when predicate returns false', () => {
            const url = new URL('https://meet.example.com/room');
            const confA = { [JITSI_CONFERENCE_URL_KEY]: url } as unknown as IJitsiConference;
            const confB = { myUserId: () => 'u1' } as unknown as IJitsiConference;
            const state = createState({
                'features/base/conference': {
                    conference: confA,
                    joining: confB,
                    room: 'ignored-string'
                }
            });

            const visited: Array<{ conf: IJitsiConference; url: URL; }> = [];

            expect(forEachConference(state, (conf, confUrl) => {
                visited.push({ conf, url: confUrl });

                return true;
            })).toBe(true);
            expect(visited).toEqual([
                { conf: confA, url },
                { conf: confB, url: undefined }
            ]);

            const shortCircuitVisited: Array<IJitsiConference> = [];
            const stopped = forEachConference(state, conf => {
                shortCircuitVisited.push(conf);

                return conf !== confA;
            });

            expect(stopped).toBe(false);
            expect(shortCircuitVisited).toEqual([ confA ]);
        });
    });

    describe('getConferenceName & getConferenceNameForTitle', () => {
        it('follows precedence: localSubject > pendingSubjectChange > subject > callDisplayName > callee.name > room', () => {
            expect(getConferenceName(createState())).toBe('');

            expect(getConferenceName(createState({
                'features/base/conference': { room: 'hello%20world' }
            }))).toBe('Hello World');

            expect(getConferenceName(createState({
                'features/base/conference': { room: 'hello' },
                'features/base/jwt': { callee: { name: 'Callee Name' } }
            }))).toBe('Callee Name');

            expect(getConferenceName(createState({
                'features/base/config': { callDisplayName: 'Call Display' },
                'features/base/jwt': { callee: { name: 'Callee Name' } }
            }))).toBe('Call Display');

            expect(getConferenceName(createState({
                'features/base/conference': { subject: 'Subject' },
                'features/base/config': { callDisplayName: 'Call Display' }
            }))).toBe('Subject');

            expect(getConferenceName(createState({
                'features/base/conference': { pendingSubjectChange: 'Pending', subject: 'Subject' }
            }))).toBe('Pending');

            expect(getConferenceName(createState({
                'features/base/conference': { localSubject: 'Local', pendingSubjectChange: 'Pending' }
            }))).toBe('Local');
        });

        it('formats room name for title', () => {
            expect(getConferenceNameForTitle(createState({
                'features/base/conference': { room: 'team%20sync' }
            }))).toBe('Team Sync');
            expect(getConferenceNameForTitle(createState())).toBe('');
        });
    });

    describe('getConferenceTimestamp', () => {
        it('returns conferenceTimestamp from state', () => {
            expect(getConferenceTimestamp(createState({
                'features/base/conference': { conferenceTimestamp: 123456 }
            }))).toBe(123456);
        });
    });

    describe('getCurrentConference', () => {
        it('returns conference unless it is leaving, otherwise falls back to joining/passwordRequired/membersOnly', () => {
            const conf = { id: 'c1' } as unknown as IJitsiConference;
            const joining = { id: 'j1' } as unknown as IJitsiConference;
            const passwordRequired = { id: 'p1' } as unknown as IJitsiConference;
            const membersOnly = { id: 'm1' } as unknown as IJitsiConference;

            expect(getCurrentConference(createState({
                'features/base/conference': { conference: conf, joining }
            }))).toBe(conf);

            expect(getCurrentConference(createState({
                'features/base/conference': { conference: conf, leaving: conf }
            }))).toBeUndefined();

            expect(getCurrentConference(createState({
                'features/base/conference': { conference: conf, joining, leaving: conf }
            }))).toBeUndefined();

            expect(getCurrentConference(createState({
                'features/base/conference': { joining, membersOnly, passwordRequired }
            }))).toBe(joining);

            expect(getCurrentConference(createState({
                'features/base/conference': { membersOnly, passwordRequired }
            }))).toBe(passwordRequired);

            expect(getCurrentConference(createState({
                'features/base/conference': { membersOnly }
            }))).toBe(membersOnly);
        });
    });

    describe('isP2pActive', () => {
        it('returns null when no conference is active and delegates to conference.isP2PActive otherwise', () => {
            expect(isP2pActive(createState())).toBeNull();

            const conf = { isP2PActive: () => true } as unknown as IJitsiConference;

            expect(isP2pActive(createState({
                'features/base/conference': { conference: conf }
            }))).toBe(true);
        });
    });

    describe('getRoomName & isRoomValid', () => {
        it('reads room name and validates non-empty strings', () => {
            expect(getRoomName(createState({ 'features/base/conference': { room: 'abc' } }))).toBe('abc');
            expect(isRoomValid('abc')).toBe(true);
            expect(isRoomValid('')).toBe(false);
            expect(isRoomValid(undefined)).toBe(false);
        });
    });

    describe('getOrCreateObfuscatedRoomName & getAnalyticsRoomName', () => {
        it('returns undefined when room is missing', () => {
            const dispatch = vi.fn();

            expect(getOrCreateObfuscatedRoomName(createState(), dispatch)).toBeUndefined();
            expect(dispatch).not.toHaveBeenCalled();
        });

        it('reuses cached obfuscatedRoom when obfuscatedRoomSource matches room', () => {
            const dispatch = vi.fn();
            const state = createState({
                'features/base/conference': {
                    obfuscatedRoom: 'cached-hash',
                    obfuscatedRoomSource: 'my-room',
                    room: 'my-room'
                }
            });

            expect(getOrCreateObfuscatedRoomName(state, dispatch)).toBe('cached-hash');
            expect(dispatch).not.toHaveBeenCalled();
        });

        it('computes sha512 and dispatches setObfuscatedRoom when missing or room changed', () => {
            const dispatch = vi.fn();
            const expected = sha512('new-room');
            const state = createState({
                'features/base/conference': {
                    obfuscatedRoom: 'old-hash',
                    obfuscatedRoomSource: 'old-room',
                    room: 'new-room'
                }
            });

            expect(getOrCreateObfuscatedRoomName(state, dispatch)).toBe(expected);
            expect(dispatch).toHaveBeenCalledWith(setObfuscatedRoom(expected, 'new-room'));
        });

        it('returns plain or obfuscated room name for analytics based on config', () => {
            const dispatch = vi.fn();

            expect(getAnalyticsRoomName(createState({
                'features/base/conference': { room: 'my-room' }
            }), dispatch)).toBe('my-room');

            expect(getAnalyticsRoomName(createState({
                'features/base/conference': { room: 'my-room' },
                'features/base/config': { analysis: { obfuscateRoomName: true } }
            }), dispatch)).toBe(sha512('my-room'));
            expect(dispatch).toHaveBeenCalledWith(setObfuscatedRoom(sha512('my-room'), 'my-room'));
        });
    });

    describe('_addLocalTracksToConference', () => {
        it('adds only tracks not already in the conference and skips duplicates', async () => {
            const existingTrack = { id: 't1' };
            const newTrack = { id: 't2' };
            const addTrack = vi.fn().mockResolvedValue(undefined);
            const conference = {
                addTrack,
                getLocalTracks: () => [ existingTrack ]
            } as unknown as IJitsiConference;

            await _addLocalTracksToConference(conference, [ existingTrack, newTrack ]);

            expect(addTrack).toHaveBeenCalledTimes(1);
            expect(addTrack).toHaveBeenCalledWith(newTrack);
        });

        it('propagates addTrack rejection', async () => {
            const err = new Error('addTrack failed');
            const conference = {
                addTrack: vi.fn().mockRejectedValue(err),
                getLocalTracks: () => []
            } as unknown as IJitsiConference;

            await expect(_addLocalTracksToConference(conference, [ { id: 't1' } ])).rejects.toBe(err);
        });
    });

    describe('getConferenceOptions', () => {
        it('populates siteID, statistics fields, confID, and strips third-party analytics when disabled', () => {
            vi.stubGlobal('interfaceConfig', { APP_NAME: 'Jitsi Meet' });

            const analytics = {
                amplitudeAPPKey: 'amp-key',
                rtcstatsEnabled: true,
                scriptURLs: [ 'https://example.com/a.js' ]
            };
            const state = createState({
                'features/base/config': {
                    analytics,
                    disableThirdPartyRequests: true,
                    enableDisplayNameInStats: true,
                    enableEmailInStats: true
                },
                'features/base/connection': {
                    locationURL: new URL('https://meet.example.com/my-room')
                },
                'features/base/jwt': { tenant: 'acme' },
                'features/base/participants': {
                    local: { email: 'alice@example.com', local: true, name: 'Alice' } as IReduxState['features/base/participants']['local']
                },
                'features/dynamic-branding': {
                    defaultTranscriptionLanguage: 'en-US'
                }
            });

            const options = getConferenceOptions(state);

            expect(options.applicationName).toBe('Jitsi Meet');
            expect(options.siteID).toBe('acme');
            expect(options.statisticsDisplayName).toBe('Alice');
            expect(options.statisticsId).toBe('alice@example.com');
            expect(options.confID).toBe('meet.example.com/my-room');
            expect(options.transcriptionLanguage).toBe('en-US');
            expect(options.analytics).toEqual({ rtcstatsEnabled: true });
            expect(analytics.scriptURLs).toEqual([ 'https://example.com/a.js' ]);
        });
    });

    describe('getVisitorOptions', () => {
        it('returns undefined when hosts config is missing', () => {
            expect(getVisitorOptions(createState(), 'v1', 'focus@example.com', 'user1')).toBeUndefined();
        });

        it('builds visitor config overrides and preserves oldConfig when vnode is provided', () => {
            const state = createState({
                'features/base/config': {
                    bosh: 'https://meet.example.com/http-bind',
                    focusUserJid: 'focus@auth.meet.example.com',
                    hosts: {
                        domain: 'meet.example.com',
                        muc: 'conference.meet.example.com'
                    },
                    p2p: { enabled: true },
                    websocket: 'wss://meet.example.com/xmpp-websocket'
                }
            });

            const result = getVisitorOptions(state, 'v1', 'focus@v1.meet.jitsi', 'user1');

            expect(result).toMatchObject({
                bosh: 'https://meet.example.com/http-bind?vnode=v1',
                disableFocus: true,
                disableLocalStatsBroadcast: true,
                focusUserJid: 'focus@v1.meet.jitsi',
                hosts: {
                    domain: 'v1.meet.jitsi',
                    muc: 'conference.v1.meet.jitsi'
                },
                oldConfig: {
                    hosts: {
                        domain: 'meet.example.com',
                        muc: 'conference.meet.example.com'
                    }
                },
                p2p: { enabled: false },
                websocket: 'wss://meet.example.com/xmpp-websocket?vnode=v1'
            });
        });

        it('restores oldConfig with customusername when vnode is empty', () => {
            const state = createState({
                'features/base/config': {
                    hosts: { domain: 'v1.meet.jitsi', muc: 'conference.v1.meet.jitsi' },
                    oldConfig: {
                        bosh: 'https://meet.example.com/http-bind',
                        focusUserJid: 'focus@auth.meet.example.com',
                        hosts: {
                            domain: 'meet.example.com',
                            muc: 'conference.meet.example.com'
                        },
                        p2p: { enabled: true },
                        websocket: 'wss://meet.example.com/xmpp-websocket'
                    }
                }
            });

            expect(getVisitorOptions(state, '', 'focus@main.meet.example.com', '')).toBeUndefined();

            const result = getVisitorOptions(state, '', 'focus@main.meet.example.com', 'alice');

            expect(result).toEqual({
                bosh: 'https://meet.example.com/http-bind?customusername=alice',
                disableLocalStatsBroadcast: false,
                focusUserJid: 'focus@main.meet.example.com',
                hosts: {
                    domain: 'meet.example.com',
                    muc: 'conference.meet.example.com'
                },
                oldConfig: undefined,
                p2p: { enabled: true },
                websocket: 'wss://meet.example.com/xmpp-websocket?customusername=alice'
            });
        });
    });

    describe('_handleParticipantError', () => {
        it('swallows data channel disabled error and rethrows others', () => {
            expect(() => _handleParticipantError(new Error('Data channels support is disabled!'))).not.toThrow();
            expect(() => _handleParticipantError(new Error('other error'))).toThrow('other error');
        });
    });
});
