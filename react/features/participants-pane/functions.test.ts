// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { getSortedParticipantIds, participantMatchesSearch } from './functions';

vi.hoisted(() => {
    vi.stubGlobal('config', {});
    vi.stubGlobal('interfaceConfig', {});
});

vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => ({}));
vi.mock('../base/environment/environment', () => ({}));
vi.mock('../base/i18n/i18next', () => {
    return { default: { t: (key: string) => key } };
});
vi.mock('../base/i18n/languageDetector.web', () => {
    return { default: {} };
});
vi.mock('../base/lib-jitsi-meet/_', () => {
    return {
        default: {
            analytics: {},
            constants: {},
            errors: {
                conference: {},
                connection: {},
                track: {}
            },
            events: { track: {} },
            util: { browser: {} }
        }
    };
});
vi.mock('../base/lib-jitsi-meet/_.web', () => {
    return {
        default: {
            analytics: {},
            constants: {},
            errors: {
                conference: {},
                connection: {},
                track: {}
            },
            events: { track: {} },
            util: { browser: {} }
        }
    };
});
vi.mock('../base/lib-jitsi-meet', () => {
    return {
        default: {
            errors: {
                conference: {},
                connection: {}
            },
            util: { browser: {} }
        },
        JitsiConferenceErrors: {},
        JitsiConferenceEvents: {},
        JitsiConnectionErrors: {},
        JitsiE2ePingEvents: {},
        JitsiParticipantConnectionStatus: {},
        JitsiRecordingConstants: {
            mode: {},
            status: {
                OFF: 'off',
                ON: 'on',
                PENDING: 'pending'
            }
        },
        JitsiTrackErrors: {},
        JitsiTrackEvents: {},
        JitsiTrackStreamingStatus: {},
        browser: {}
    };
});

describe('getSortedParticipantIds', () => {
    /**
     * Creates the state of a meeting with two other people and an agent.
     *
     * @param {string} [dominantSpeaker] - The id of the dominant speaker.
     * @returns {IReduxState}
     */
    function createState(dominantSpeaker?: string) {
        const agent = {
            fakeParticipant: 'Agent',
            id: 'agent-1'
        };

        return {
            'features/base/participants': {
                dominantSpeaker,
                fakeParticipants: new Map([ [ 'agent-1', agent ] ]),
                local: { id: 'local' },
                raisedHandsQueue: [],
                remote: new Map<string, object>([
                    [ 'agent-1', agent ],
                    [ 'alice', { id: 'alice' } ],
                    [ 'bob', { id: 'bob' } ]
                ])
            },
            'features/filmstrip': {
                remoteParticipants: [ 'agent-1', 'alice', 'bob' ]
            }
        } as unknown as IReduxState;
    }

    it('leaves voice agents out', () => {
        expect(getSortedParticipantIds(createState())).toEqual([ 'local', 'alice', 'bob' ]);
    });

    it('leaves a voice agent out while it is the dominant speaker', () => {
        expect(getSortedParticipantIds(createState('agent-1'))).toEqual([ 'local', 'alice', 'bob' ]);
    });

    it('still puts a person who is the dominant speaker first', () => {
        expect(getSortedParticipantIds(createState('bob'))).toEqual([ 'bob', 'local', 'alice' ]);
    });
});

describe('participantMatchesSearch', () => {
    const jose = { name: 'José Álvarez' };

    it('matches every participant when the search is empty', () => {
        expect(participantMatchesSearch(jose, '')).toBe(true);
        expect(participantMatchesSearch(undefined, '')).toBe(true);
    });

    it.each([
        [ 'jose' ],
        [ 'José' ],
        [ 'JOSÉ' ],
        [ 'álv' ],
        [ 'é' ],
        [ 'josé álvarez' ]
    ])('matches "José Álvarez" when searching for "%s"', query => {
        expect(participantMatchesSearch(jose, query)).toBe(true);
    });

    it('matches an unaccented name when the search has accents', () => {
        expect(participantMatchesSearch({ name: 'Jose Alvarez' }, 'José')).toBe(true);
    });

    it('ignores spaces around the search', () => {
        expect(participantMatchesSearch(jose, '  jose  ')).toBe(true);
    });

    it('uses the display name when there is no name', () => {
        expect(participantMatchesSearch({ displayName: 'Zoë' }, 'zoe')).toBe(true);
    });

    it('does not match other names', () => {
        expect(participantMatchesSearch(jose, 'maria')).toBe(false);
        expect(participantMatchesSearch(undefined, 'josé')).toBe(false);
    });
});
