import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_WILL_MOUNT } from '../base/app/actionTypes';
import { CONFERENCE_WILL_LEAVE, SET_ROOM } from '../base/conference/actionTypes';
import { JITSI_CONFERENCE_URL_KEY } from '../base/conference/constants';
import { addKnownDomains } from '../base/known-domains/actions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { isEmbedded } from '../base/util/embedUtils';

import { _storeCurrentConference, _updateConferenceDuration } from './actions';
import './middleware';

vi.mock('../base/redux/MiddlewareRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('../base/util/embedUtils', () => ({ isEmbedded: vi.fn() }));

const middleware = vi.mocked(MiddlewareRegistry.register).mock.lastCall?.[0] as Function;
const locationURL = new URL('https://meet.example.com/room');

describe('recent-list/middleware', () => {
    let order: string[];

    const run = (action: object, { doNotStoreRoom, location = locationURL, recentList = [] }: {
        doNotStoreRoom?: boolean;
        location?: URL | null;
        recentList?: Array<{ conference: string; }>;
    } = {}) => {
        const dispatch = vi.fn(() => {
            order.push('dispatch');
        });
        const next = vi.fn(a => {
            order.push('next');

            return a;
        });

        expect(middleware({
            dispatch,
            getState: () => ({
                'features/base/config': { doNotStoreRoom },
                'features/base/connection': { locationURL: location },
                'features/recent-list': recentList
            })
        })(next)(action)).toBe(action);
        expect(next).toHaveBeenCalledExactlyOnceWith(action);

        return dispatch;
    };

    beforeEach(() => {
        order = [];
        vi.mocked(isEmbedded).mockReturnValue(false);
        vi.stubGlobal('interfaceConfig', { RECENT_LIST_ENABLED: true });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('APP_WILL_MOUNT', () => {
        it('adds the hosts of the stored conferences to the known domains', () => {
            expect(run({ type: APP_WILL_MOUNT }, {
                recentList: [
                    { conference: 'https://a.example.com/one' },
                    { conference: 'https://b.example.com:8443/tenant/two' }
                ]
            })).toHaveBeenCalledExactlyOnceWith(addKnownDomains([ 'a.example.com', 'b.example.com:8443' ]));
            expect(order).toStrictEqual([ 'next', 'dispatch' ]);
        });

        it('does nothing for an empty list', () => {
            expect(run({ type: APP_WILL_MOUNT })).not.toHaveBeenCalled();
        });
    });

    describe('SET_ROOM', () => {
        const action = {
            room: 'room',
            type: SET_ROOM
        };

        it('stores the conference and its domain before the room changes', () => {
            expect(run(action).mock.calls).toStrictEqual([
                [ _storeCurrentConference(locationURL) ],
                [ addKnownDomains('meet.example.com') ]
            ]);
            expect(order).toStrictEqual([ 'dispatch', 'dispatch', 'next' ]);
        });

        it.each([ undefined, '' ])('does nothing when the room is %j', room => {
            expect(run({
                ...action,
                room
            })).not.toHaveBeenCalled();
        });

        it('does nothing without a location', () => {
            expect(run(action, { location: null })).not.toHaveBeenCalled();
        });
    });

    describe('CONFERENCE_WILL_LEAVE', () => {
        const conferenceURL = new URL('https://meet.example.com/left');
        const action = {
            conference: { [JITSI_CONFERENCE_URL_KEY]: conferenceURL },
            type: CONFERENCE_WILL_LEAVE
        };

        it('uses the location of the connection on web', () => {
            vi.stubGlobal('APP', {});

            expect(run(action)).toHaveBeenCalledExactlyOnceWith(_updateConferenceDuration(locationURL));
            expect(order).toStrictEqual([ 'dispatch', 'next' ]);
        });

        it('uses the URL of the conference which is left on mobile', () => {
            expect(run(action)).toHaveBeenCalledExactlyOnceWith(_updateConferenceDuration(conferenceURL));
        });

        it('tolerates a missing conference on mobile', () => {
            expect(run({ type: CONFERENCE_WILL_LEAVE })).toHaveBeenCalledExactlyOnceWith({
                ..._updateConferenceDuration(locationURL),
                locationURL: undefined
            });
        });
    });

    describe.each([
        { room: 'room', type: SET_ROOM },
        { type: CONFERENCE_WILL_LEAVE }
    ])('privacy on $type', action => {
        it('does not record the room when the config forbids it', () => {
            expect(run(action, { doNotStoreRoom: true })).not.toHaveBeenCalled();
        });

        it('does not record the room in an embedded meeting', () => {
            vi.mocked(isEmbedded).mockReturnValue(true);

            expect(run(action)).not.toHaveBeenCalled();
        });
    });

    it.each([
        { type: APP_WILL_MOUNT },
        { room: 'room', type: SET_ROOM },
        { type: CONFERENCE_WILL_LEAVE }
    ])('ignores $type when the feature is disabled', action => {
        vi.stubGlobal('interfaceConfig', { RECENT_LIST_ENABLED: false });

        expect(run(action, { recentList: [ { conference: 'https://a.example.com/one' } ] })).not.toHaveBeenCalled();
    });
});
