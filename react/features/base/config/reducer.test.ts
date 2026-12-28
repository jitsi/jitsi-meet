// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

const { mockJitsiMeetJS } = vi.hoisted(() => {
    (globalThis as any).interfaceConfig = {};

    return {
        mockJitsiMeetJS: {
            errors: { conference: {}, connection: {} },
            events: { conference: {}, connection: {}, track: {} },
            isCollectingLocalStats: vi.fn(() => true),
            util: { browser: {} }
        }
    };
});

vi.mock('../../prejoin/functions', () => ({}));
vi.mock('../../prejoin/functions.web', () => ({}));
vi.mock('../../../../modules/UI/videolayout/LargeVideoManager', () => ({}));
vi.mock('../../../../modules/UI/videolayout/VideoContainer', () => ({}));

vi.mock('../environment/environment', () => ({}));

vi.mock('../i18n/i18next', () => ({
    default: {
        t: (k: string) => k,
        on: vi.fn(),
        changeLanguage: vi.fn()
    }
}));

vi.mock('../lib-jitsi-meet', () => ({
    default: mockJitsiMeetJS,
    JitsiRecordingConstants: {
        mode: { FILE: 'file', STREAM: 'stream' },
        status: { OFF: 'off', PENDING: 'pending', ON: 'on' }
    },
    JitsiTrackErrors: {
        CONSTRAINT_FAILED: 'gum.constraint_failed',
        NOT_FOUND: 'gum.not_found',
        PERMISSION_DENIED: 'gum.permission_denied'
    }
}));

vi.mock('../lib-jitsi-meet/_', () => ({ default: mockJitsiMeetJS }));
vi.mock('../lib-jitsi-meet/_.web', () => ({ default: mockJitsiMeetJS }));

import { CONNECTION_PROPERTIES_UPDATED } from '../connection/actionTypes';
import ReducerRegistry from '../redux/ReducerRegistry';

import {
    CONFIG_WILL_LOAD,
    LOAD_CONFIG_ERROR,
    OVERWRITE_CONFIG,
    SET_CONFIG,
    UPDATE_CONFIG
} from './actionTypes';
import './reducer';
// eslint-disable-next-line no-duplicate-imports
import type { IConfigState } from './reducer';

const reducer = ReducerRegistry._elements['features/base/config'];

describe('base/config reducer', () => {
    it('returns initial state for unknown action', () => {
        expect(reducer(undefined, { type: 'UNKNOWN' })).toEqual({});
    });

    it('handles CONFIG_WILL_LOAD by setting locationURL and clearing error', () => {
        const locationURL = new URL('https://meet.example.com/room1');
        const state: IConfigState = { error: new Error('old') };

        const next = reducer(state, { type: CONFIG_WILL_LOAD, locationURL });

        expect(next).toEqual({ error: undefined, locationURL });
    });

    describe('LOAD_CONFIG_ERROR', () => {
        it('sets error when locationURL matches state.locationURL', () => {
            const locationURL = new URL('https://meet.example.com/room1');
            const error = new Error('load failed');
            const state: IConfigState = { locationURL };

            const next = reducer(state, { type: LOAD_CONFIG_ERROR, locationURL, error });

            expect(next).toEqual({ error });
        });

        it('ignores error when locationURL does not match state.locationURL', () => {
            const state: IConfigState = { locationURL: new URL('https://meet.example.com/room1') };

            const next = reducer(state, {
                type: LOAD_CONFIG_ERROR,
                locationURL: new URL('https://meet.example.com/room2'),
                error: new Error('stale')
            });

            expect(next).toBe(state);
        });
    });

    describe('CONNECTION_PROPERTIES_UPDATED', () => {
        it('updates deploymentInfo when region or shard changes and is a no-op when unchanged', () => {
            const state: IConfigState = {
                deploymentInfo: { region: 'us-east', shard: 's1' }
            };

            const unchanged = reducer(state, {
                type: CONNECTION_PROPERTIES_UPDATED,
                properties: { region: 'us-east', shard: 's1' }
            });

            expect(unchanged).toBe(state);

            const updated = reducer(state, {
                type: CONNECTION_PROPERTIES_UPDATED,
                properties: { region: 'eu-west', shard: 's2' }
            });

            expect(updated.deploymentInfo).toEqual({ region: 'eu-west', shard: 's2' });
        });
    });

    it('handles OVERWRITE_CONFIG and UPDATE_CONFIG', () => {
        const state: IConfigState = { startWithAudioMuted: false, disableAP: false };

        const overwritten = reducer(state, {
            type: OVERWRITE_CONFIG,
            config: { startWithAudioMuted: true }
        });

        expect(overwritten.startWithAudioMuted).toBe(true);
        expect(overwritten.disableAP).toBe(false);

        const updated = reducer(overwritten, {
            type: UPDATE_CONFIG,
            config: { disableAP: true }
        });

        expect(updated.disableAP).toBe(true);
        expect(updated.startWithAudioMuted).toBe(true);
    });

    describe('SET_CONFIG', () => {
        it('enforces audio options when audioQuality.stereo is true', () => {
            const next = reducer({}, {
                type: SET_CONFIG,
                config: {
                    audioQuality: { stereo: true },
                    disableAP: false,
                    enableNoAudioDetection: true,
                    enableNoisyMicDetection: true,
                    enableTalkWhileMuted: true
                }
            });

            expect(next.disableAP).toBe(true);
            expect(next.enableNoAudioDetection).toBe(false);
            expect(next.enableNoisyMicDetection).toBe(false);
            expect(next.enableTalkWhileMuted).toBe(false);
        });

        it('disables alwaysShowResizeBar when filmstrip.disableResizable is true', () => {
            const next = reducer({}, {
                type: SET_CONFIG,
                config: {
                    filmstrip: {
                        alwaysShowResizeBar: true,
                        disableResizable: true
                    }
                }
            });

            expect(next.filmstrip?.alwaysShowResizeBar).toBe(false);
            expect(next.filmstrip?.disableResizable).toBe(true);
        });

        it('translates legacy hideConference* flags into conferenceInfo lists', () => {
            const next = reducer({}, {
                type: SET_CONFIG,
                config: {
                    hideConferenceTimer: true,
                    hideRecordingLabel: true
                }
            });

            expect(next.conferenceInfo?.alwaysVisible).not.toContain('recording');
            expect(next.conferenceInfo?.autoHide).not.toContain('conference-timer');
        });

        it('translates disableDeepLinking and populates deeplinking defaults', () => {
            const next = reducer({}, {
                type: SET_CONFIG,
                config: {
                    disableDeepLinking: true
                }
            });

            expect(next.deeplinking?.disabled).toBe(true);
            expect(next.deeplinking?.desktop?.appName).toBe('Jitsi Meet');
            expect(next.deeplinking?.android?.appPackage).toBe('org.jitsi.meet');
        });
    });
});
