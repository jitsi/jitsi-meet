import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SET_CUSTOM_PANEL_ADVISOR_AVAILABLE } from './actionTypes';
import { resolveCustomPanelAdvisor } from './actions.any';

const mocks = vi.hoisted(() => {
    return {
        doGetJSON: vi.fn(),
        getCurrentConference: vi.fn()
    };
});

vi.mock('../base/conference/functions', () => ({ getCurrentConference: mocks.getCurrentConference }));
vi.mock('../base/util/httpUtils', () => ({ doGetJSON: mocks.doGetJSON }));
vi.mock('./logger', () => ({ default: { warn: vi.fn() } }));

const AVAILABILITY_URL = 'https://advisor.example.com/advisor-resolve';
const MEETING_URL = 'https://meet.example.com/tenant/room';

describe('resolveCustomPanelAdvisor', () => {
    let dispatched: any[];
    let locationURL: URL | undefined;

    const getState = () => {
        return {
            'features/base/config': {
                customPanel: {
                    advisorAvailabilityUrl: AVAILABILITY_URL,
                    enabled: true,
                    url: 'https://advisor.example.com/panel'
                }
            },
            'features/base/connection': { locationURL },
            'features/base/jwt': { jwt: 'jwt' },
            'features/dynamic-branding': {}
        } as any;
    };
    const run = () => resolveCustomPanelAdvisor()((action: any) => dispatched.push(action), getState);
    const requestParams = () => new URL(mocks.doGetJSON.mock.calls[0][0]).searchParams;

    beforeEach(() => {
        dispatched = [];
        locationURL = new URL(`${MEETING_URL}?jwt=secret#config.startWithAudioMuted=true`);
        mocks.doGetJSON.mockReset().mockResolvedValue({ candidates: [], resolved: 7 });
        mocks.getCurrentConference.mockReset().mockReturnValue({ getMeetingUniqueId: () => 'meeting-id' });
    });

    it('asks the backend with the JWT, the meeting id and the meeting URL', async () => {
        await run();

        expect(mocks.doGetJSON).toHaveBeenCalledTimes(1);
        expect(requestParams().get('token')).toBe('jwt');
        expect(requestParams().get('sessionId')).toBe('meeting-id');
        expect(requestParams().get('meetingUrl')).toBe(MEETING_URL);
        expect(dispatched).toEqual([ { available: true, type: SET_CUSTOM_PANEL_ADVISOR_AVAILABLE } ]);
    });

    it('still asks when the meeting URL is not known', async () => {
        locationURL = undefined;

        await run();

        expect(requestParams().has('meetingUrl')).toBe(false);
        expect(requestParams().get('sessionId')).toBe('meeting-id');
    });
});
