import { beforeEach, describe, expect, it, vi } from 'vitest';

type Action = {
    [key: string]: unknown;
    type: string;
};

type FilmstripState = import('./reducer').IFilmstripState;

type TestState = {
    'features/filmstrip': FilmstripState;
};

type TestStore = {
    dispatch: (action: Action) => unknown;
    getState: () => TestState;
};

type FilmstripMiddleware = (store: TestStore) => (next: (action: Action) => unknown) => (action: Action) => unknown;

type FilmstripReducer = (state: FilmstripState | undefined, action: Action) => FilmstripState;

const mocks = vi.hoisted(() => {
    return {
        refreshLayout: vi.fn(),
        registeredMiddleware: undefined as FilmstripMiddleware | undefined,
        registeredReducer: undefined as FilmstripReducer | undefined
    };
});

vi.mock('react-redux', () => ({ batch: (fn: () => void) => fn() }));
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
        register: (middleware: FilmstripMiddleware) => {
            mocks.registeredMiddleware = middleware;
        }
    }
}));
vi.mock('../base/redux/ReducerRegistry', () => ({
    default: {
        register: (name: string, reducer: FilmstripReducer) => {
            if (name === 'features/filmstrip') {
                mocks.registeredReducer = reducer;
            }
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
    if (!mocks.registeredReducer || !mocks.registeredMiddleware) {
        throw new Error('Filmstrip reducer or middleware was not registered');
    }

    const reducer = mocks.registeredReducer;
    const middleware = mocks.registeredMiddleware;
    let filmstripState = reducer(undefined, { type: '@@INIT' });

    const getState = (): TestState => ({
        'features/filmstrip': filmstripState
    });

    const next = (action: Action) => {
        filmstripState = reducer(filmstripState, action);

        return action;
    };

    const dispatch = (action: Action): unknown => middleware({ dispatch, getState })(next)(action);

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
