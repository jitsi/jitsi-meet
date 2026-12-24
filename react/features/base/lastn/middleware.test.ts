import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED } from '../../video-layout/actionTypes';
import { CONFERENCE_JOINED, CONFERENCE_WILL_JOIN } from '../conference/actionTypes';
import { SET_LOW_BANDWIDTH_MODE } from '../low-bandwidth-mode/actionTypes';
import MiddlewareRegistry from '../redux/MiddlewareRegistry';
import ReducerRegistry from '../redux/ReducerRegistry';

import { setLastN } from './actions';
import '../../video-layout/reducer';
import '../low-bandwidth-mode/reducer';
import './middleware';
import './reducer';

vi.mock('../participants/functions', () => ({ getParticipantById: () => ({ local: false }) }));
vi.mock('./logger', () => ({ default: { debug: vi.fn() } }));

const createMeeting = (startLastN?: number) => {
    const { dispatch, getState } = createStore(ReducerRegistry.combineReducers({
        'features/base/conference': () => ({ conference: {} }),
        'features/base/config': () => ({ channelLastN: -1, startLastN }),
        'features/filmstrip': () => ({ enabled: true }),
        'features/large-video': () => ({ participantId: 'screen' })
    }), MiddlewareRegistry.applyMiddleware());

    dispatch({ type: CONFERENCE_JOINED });
    vi.advanceTimersByTime(1000);

    return { dispatch, lastN: () => getState()['features/base/lastn'].lastN };
};

describe('LastN middleware', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('navigator', { product: 'Gecko' });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('keeps the slider selection when a remote screen share starts and stops', () => {
        const { dispatch, lastN } = createMeeting();

        expect(lastN()).toBe(-1);
        dispatch(setLastN(5, /* userSelected */ true));

        for (const participantIds of [ [ 'screen' ], [] ]) {
            dispatch({ type: VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED, participantIds });
            vi.advanceTimersByTime(1000);
            expect(lastN()).toBe(5);
        }
    });

    it('keeps the new slider selection after leaving low bandwidth mode', () => {
        const { dispatch, lastN } = createMeeting();

        dispatch({ type: SET_LOW_BANDWIDTH_MODE, lowBandwidthMode: true });
        vi.advanceTimersByTime(1000);
        expect(lastN()).toBe(0);

        dispatch({ type: SET_LOW_BANDWIDTH_MODE, lowBandwidthMode: false });
        dispatch(setLastN(5, /* userSelected */ true));
        vi.advanceTimersByTime(1000);
        expect(lastN()).toBe(5);
    });

    it('temporarily allows a pinned share in low bandwidth mode and resets the selection for a new room', () => {
        const { dispatch, lastN } = createMeeting(2);

        expect(lastN()).toBe(2);
        dispatch(setLastN(5, /* userSelected */ true));
        dispatch({ type: SET_LOW_BANDWIDTH_MODE, lowBandwidthMode: true });
        dispatch({ type: VIRTUAL_SCREENSHARE_REMOTE_PARTICIPANTS_UPDATED, participantIds: [ 'screen' ] });
        vi.advanceTimersByTime(1000);
        expect(lastN()).toBe(1);

        dispatch({ type: SET_LOW_BANDWIDTH_MODE, lowBandwidthMode: false });
        vi.advanceTimersByTime(1000);
        expect(lastN()).toBe(5);

        dispatch({ type: CONFERENCE_WILL_JOIN });
        dispatch({ type: CONFERENCE_JOINED });
        vi.advanceTimersByTime(1000);
        expect(lastN()).toBe(2);
    });
});
