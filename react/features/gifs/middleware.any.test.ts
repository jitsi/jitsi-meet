import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';

import { addGif, hideGif, removeGif, showGif } from './actions';
import { GIF_DEFAULT_TIMEOUT } from './constants';
import './middleware.any';

vi.mock('../base/redux/MiddlewareRegistry', () => ({ default: { register: vi.fn() } }));

const middleware = vi.mocked(MiddlewareRegistry.register).mock.lastCall?.[0] as Function;

describe('gifs/middleware.any', () => {
    let dispatch: ReturnType<typeof vi.fn>;
    let gifList: Map<string, { timeoutID?: number; }>;
    let tileTime: number | undefined;

    // Stores the timeout like the reducer does, so the next action finds it.
    const run = (action: any) => {
        const next = vi.fn(a => {
            gifList.set(a.participantId, { timeoutID: a.timeoutID });

            return a;
        });

        expect(middleware({
            dispatch,
            getState: () => {
                return {
                    'features/base/config': {
                        giphy: {
                            enabled: true,
                            sdkKey: 'key',
                            tileTime
                        }
                    },
                    'features/gifs': { gifList }
                };
            }
        })(next)(action)).toBe(action);
        expect(next).toHaveBeenCalledExactlyOnceWith(action);
    };

    beforeEach(() => {
        vi.useFakeTimers();
        dispatch = vi.fn();
        gifList = new Map();
        tileTime = undefined;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it.each([
        [ undefined, GIF_DEFAULT_TIMEOUT ],
        [ 0, GIF_DEFAULT_TIMEOUT ],
        [ 100, 100 ]
    ])('removes a GIF after the configured tile time %j', (configured, expected) => {
        tileTime = configured;
        run(addGif('alice', 'url'));

        vi.advanceTimersByTime(expected - 1);
        expect(dispatch).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(dispatch).toHaveBeenCalledExactlyOnceWith(removeGif('alice'));
    });

    it('restarts the timeout when the participant sends another GIF', () => {
        run(addGif('alice', 'url-1'));
        vi.advanceTimersByTime(GIF_DEFAULT_TIMEOUT - 1);
        run(addGif('alice', 'url-2'));

        vi.advanceTimersByTime(GIF_DEFAULT_TIMEOUT - 1);
        expect(dispatch).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(dispatch).toHaveBeenCalledTimes(1);
    });

    it('keeps the GIF while it is shown and restarts the timeout once it is hidden', () => {
        run(addGif('alice', 'url'));
        run(showGif('alice'));
        vi.advanceTimersByTime(10 * GIF_DEFAULT_TIMEOUT);
        expect(dispatch).not.toHaveBeenCalled();

        run(hideGif('alice'));
        vi.advanceTimersByTime(GIF_DEFAULT_TIMEOUT);
        expect(dispatch).toHaveBeenCalledExactlyOnceWith(removeGif('alice'));
    });

    it('tracks the timeouts of the participants separately', () => {
        run(addGif('alice', 'url'));
        run(addGif('bob', 'url'));
        run(showGif('alice'));
        vi.advanceTimersByTime(GIF_DEFAULT_TIMEOUT);

        expect(dispatch).toHaveBeenCalledExactlyOnceWith(removeGif('bob'));
    });

    it('tolerates a participant without a GIF', () => {
        expect(() => run(showGif('alice'))).not.toThrow();
        expect(vi.getTimerCount()).toBe(0);
    });
});
