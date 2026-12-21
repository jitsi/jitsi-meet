import { AnyAction, createStore } from 'redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import { TRACK_ADDED } from '../base/tracks/actionTypes';

import './middleware.web';

const mocks = vi.hoisted(() => {
    return {
        backgroundEffectFailed: vi.fn(() => ({ type: 'BACKGROUND_EFFECT_FAILED' })),
        isBackgroundTypeSupported: vi.fn(),
        showWarningNotification: vi.fn(() => ({ type: 'SHOW_WARNING' }))
    };
});

vi.mock('./actions', () => ({ backgroundEffectFailed: mocks.backgroundEffectFailed }));
vi.mock('./functions', () => ({ isBackgroundTypeSupported: mocks.isBackgroundTypeSupported }));
vi.mock('./logger', () => ({ default: { warn: vi.fn() } }));
vi.mock('../notifications/actions', () => ({ showWarningNotification: mocks.showWarningNotification }));

const cameraTrack = (effect?: Object) => {
    return {
        jitsiTrack: { _streamEffect: effect },
        local: true,
        mediaType: 'video',
        videoType: 'camera'
    };
};

function addTrack(track: Object, backgroundEffectEnabled = true) {
    const state = {
        'features/virtual-background': { backgroundEffectEnabled, backgroundType: 'image' }
    };
    const actions: AnyAction[] = [];
    const store = createStore((s: typeof state = state, action: AnyAction) => {
        actions.push(action);

        return s;
    }, MiddlewareRegistry.applyMiddleware());

    store.dispatch({ type: TRACK_ADDED, track });

    return actions.map(a => a.type);
}

beforeEach(() => {
    vi.clearAllMocks();
    mocks.isBackgroundTypeSupported.mockReturnValue(true);
});

describe('virtual-background middleware', () => {
    it('warns and keeps the saved background when a camera track comes without its effect', () => {
        const types = addTrack(cameraTrack());

        expect(types).toContain('SHOW_WARNING');
        expect(mocks.backgroundEffectFailed).not.toHaveBeenCalled();
    });

    it('turns the background off when the browser cannot draw it', () => {
        mocks.isBackgroundTypeSupported.mockReturnValue(false);

        const types = addTrack(cameraTrack());

        expect(types).toContain('BACKGROUND_EFFECT_FAILED');
        expect(mocks.showWarningNotification).not.toHaveBeenCalled();
    });

    it.each([
        [ 'a camera track with its effect', cameraTrack({}), true ],
        [ 'a camera track while the background is off', cameraTrack(), false ],
        [ 'a screen share', { ...cameraTrack(), mediaType: 'screenshare', videoType: 'desktop' }, true ],
        [ 'a remote camera track', { ...cameraTrack(), local: false }, true ]
    ])('ignores %s', (_name, track, enabled) => {
        const types = addTrack(track, enabled);

        expect(types).not.toContain('SHOW_WARNING');
        expect(types).not.toContain('BACKGROUND_EFFECT_FAILED');
    });
});
