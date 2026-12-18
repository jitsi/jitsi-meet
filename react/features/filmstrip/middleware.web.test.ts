import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
    return {
        refreshLayout: vi.fn(),
        registeredMiddleware: undefined as any,
        registeredReducer: undefined as any
    };
});

vi.mock('react-redux', () => ({ batch: (fn: Function) => fn() }));
vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({
    default: {
        refreshLayout: mocks.refreshLayout
    }
}));
vi.mock('../base/participants/functions', () => ({
    getDominantSpeakerParticipant: vi.fn(),
    getLocalParticipant: vi.fn(),
    getLocalScreenShareParticipant: vi.fn(),
    isScreenShareParticipant: vi.fn(() => false)
}));
vi.mock('../base/redux/MiddlewareRegistry', () => ({
    default: {
        register: (middleware: any) => {
            mocks.registeredMiddleware = middleware;
        }
    }
}));
vi.mock('../base/redux/ReducerRegistry', () => ({
    default: {
        register: (_name: string, reducer: any) => {
            mocks.registeredReducer = reducer;
        }
    }
}));
vi.mock('../video-layout/actions.web', () => ({ setTileView: vi.fn() }));
vi.mock('../video-layout/constants', () => ({ LAYOUTS: { STAGE_FILMSTRIP_VIEW: 'stage-filmstrip-view' } }));
vi.mock('../video-layout/functions.web', () => ({ getCurrentLayout: vi.fn() }));
vi.mock('../whiteboard/constants', () => ({ WHITEBOARD_ID: 'whiteboard' }));
vi.mock('../whiteboard/functions', () => ({ isWhiteboardVisible: vi.fn(() => false) }));
vi.mock('./functions.web', () => ({
    getActiveParticipantsIds: vi.fn(() => []),
    getPinnedActiveParticipants: vi.fn(() => []),
    isFilmstripResizable: vi.fn(() => true),
    isStageFilmstripAvailable: vi.fn(() => false),
    isStageFilmstripTopPanel: vi.fn(() => false),
    updateRemoteParticipants: vi.fn(),
    updateRemoteParticipantsOnLeave: vi.fn()
}));
vi.mock('./subscriber.web', () => ({}));

import { CLIENT_RESIZED } from '../base/responsive-ui/actionTypes';

import { resizeFilmStrip } from './actions.web';
import { MIN_STAGE_VIEW_WIDTH } from './constants';
import './reducer';
import './middleware.web';

/**
 * Creates a minimal Redux store wired with the real filmstrip reducer and middleware.
 *
 * @returns {Object} Store helpers.
 */
function createStore() {
    let filmstripState = mocks.registeredReducer(undefined, { type: '@@INIT' });

    const getState = () => ({
        'features/filmstrip': filmstripState
    });

    const next = (action: any) => {
        filmstripState = mocks.registeredReducer(filmstripState, action);

        return action;
    };

    const dispatch = (action: any) => mocks.registeredMiddleware({ dispatch, getState })(next)(action);

    return { dispatch, getState };
}

describe('filmstrip middleware RESIZE_FILMSTRIP', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('preserves width set via resizeFilmStrip across CLIENT_RESIZED', () => {
        const { dispatch, getState } = createStore();

        dispatch(resizeFilmStrip(350));

        expect(getState()['features/filmstrip'].width).toEqual({
            current: 350,
            userSet: 350
        });
        expect(mocks.refreshLayout).toHaveBeenCalledTimes(1);

        dispatch({
            clientHeight: 800,
            type: CLIENT_RESIZED,
            videoSpaceWidth: 1200
        });

        expect(getState()['features/filmstrip'].width).toEqual({
            current: 350,
            userSet: 350
        });
    });

    it('clamps width on narrow viewport and restores resizeFilmStrip width when space returns', () => {
        const { dispatch, getState } = createStore();

        dispatch(resizeFilmStrip(350));

        // Narrow viewport where videoSpaceWidth - MIN_STAGE_VIEW_WIDTH (200) < 350.
        dispatch({
            clientHeight: 800,
            type: CLIENT_RESIZED,
            videoSpaceWidth: MIN_STAGE_VIEW_WIDTH + 200
        });

        expect(getState()['features/filmstrip'].width).toEqual({
            current: 200,
            userSet: 350
        });

        // Viewport widens again: width should restore to 350.
        dispatch({
            clientHeight: 800,
            type: CLIENT_RESIZED,
            videoSpaceWidth: MIN_STAGE_VIEW_WIDTH + 600
        });

        expect(getState()['features/filmstrip'].width).toEqual({
            current: 350,
            userSet: 350
        });
    });

    it('allows width 0 via resizeFilmStrip and keeps it 0 across CLIENT_RESIZED', () => {
        const { dispatch, getState } = createStore();

        dispatch(resizeFilmStrip(350));
        dispatch(resizeFilmStrip(0));

        expect(getState()['features/filmstrip'].width).toEqual({
            current: 0,
            userSet: 0
        });

        dispatch({
            clientHeight: 800,
            type: CLIENT_RESIZED,
            videoSpaceWidth: 1200
        });

        expect(getState()['features/filmstrip'].width).toEqual({
            current: 0,
            userSet: 0
        });
    });

    it('resets width to 0 when resizeFilmStrip is called without width', () => {
        const { dispatch, getState } = createStore();

        dispatch(resizeFilmStrip(350));
        dispatch(resizeFilmStrip(undefined as unknown as number));

        expect(getState()['features/filmstrip'].width).toEqual({
            current: 0,
            userSet: 0
        });
    });
});
