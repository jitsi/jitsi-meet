import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IStore } from '../app/types';

import { BACKGROUND_ENABLED, SET_VIRTUAL_BACKGROUND } from './actionTypes';
import { toggleBackgroundEffect } from './actions';
import { VIRTUAL_BACKGROUND_TYPE } from './constants';

const mocks = vi.hoisted(() => {
    return {
        createVirtualBackgroundEffect: vi.fn(),
        getLocalJitsiVideoTrack: vi.fn(),
        isBackgroundTypeSupported: vi.fn(),
        showWarningNotification: vi.fn(props => ({ type: 'SHOW_WARNING', props }))
    };
});

vi.mock('../base/tracks/functions.any', () => ({ getLocalJitsiVideoTrack: mocks.getLocalJitsiVideoTrack }));
vi.mock('../notifications/actions', () => ({ showWarningNotification: mocks.showWarningNotification }));
vi.mock('../stream-effects/virtual-background', () => {
    return { createVirtualBackgroundEffect: mocks.createVirtualBackgroundEffect };
});
vi.mock('./functions', () => ({ isBackgroundTypeSupported: mocks.isBackgroundTypeSupported }));
vi.mock('./logger', () => ({ default: { error: vi.fn(), warn: vi.fn() } }));

const getState = () => ({ 'features/virtual-background': {} }) as any;
const enable = (track: object) =>
    toggleBackgroundEffect({ backgroundEffectEnabled: true } as any, track)(vi.fn() as any, getState);

const A = { backgroundType: 'image', selectedThumbnail: 'a', virtualSource: 'a.jpg' };
const B = { backgroundType: 'image', selectedThumbnail: 'b', virtualSource: 'b.jpg' };

/**
 * A store that keeps the background state the way the reducer does.
 *
 * @param {Object} initial - The starting background state.
 * @returns {Object}
 */
function makeStore(initial: Object = { backgroundEffectEnabled: false, selectedThumbnail: 'none' }) {
    let background: any = { ...initial };
    const getStoreState = () => {
        return { 'features/virtual-background': background };
    };
    const dispatch: any = vi.fn(action => {
        if (typeof action === 'function') {
            return action(dispatch, getStoreState);
        }
        if (action.type === BACKGROUND_ENABLED) {
            background = { ...background, backgroundEffectEnabled: action.backgroundEffectEnabled };
        } else if (action.type === SET_VIRTUAL_BACKGROUND) {
            const { type: _type, ...rest } = action;

            background = { ...background, ...rest };
        }

        return action;
    });

    return { background: () => background, dispatch, getState: getStoreState } as unknown as IStore & {
        background: () => any;
    };
}

/**
 * A track that, like JitsiLocalTrack, rejects an effect change while another one is in progress.
 *
 * @param {Object} [running] - The background its current effect draws.
 * @returns {Object}
 */
function makeTrack(running?: Object) {
    const track: any = {
        _streamEffect: running && { virtualBackground: running },
        busy: false,
        setEffect: vi.fn(async (e?: Object) => {
            if (track.busy) {
                throw new Error('setEffect already in progress!');
            }
            track.busy = true;
            await new Promise(r => setTimeout(r, 5));
            track._streamEffect = e;
            track.busy = false;
        })
    };

    return track;
}

const effectFor = (virtualBackground: Object) => {
    return {
        dispose: vi.fn(),
        initPromise: Promise.resolve(),
        onInferenceFailure: null,
        virtualBackground
    };
};

describe('toggleBackgroundEffect', () => {
    const effect = { dispose: vi.fn(), initPromise: Promise.resolve(), onInferenceFailure: null };

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.createVirtualBackgroundEffect.mockResolvedValue(effect);
        mocks.isBackgroundTypeSupported.mockReturnValue(true);
    });

    it('leaves an applied effect to its track', async () => {
        const track = { setEffect: vi.fn(() => Promise.resolve()) };

        await enable(track);

        expect(track.setEffect).toHaveBeenCalledExactlyOnceWith(effect);
        expect(effect.dispose).not.toHaveBeenCalled();
    });

    it('disposes an effect that the track rejects', async () => {
        await enable({ setEffect: vi.fn(() => Promise.reject(new Error('setEffect already in progress!'))) });

        expect(effect.dispose).toHaveBeenCalledTimes(1);
    });

    it('disposes the effect when the track was disposed while the effect was loading', async () => {
        const track = { disposed: false, setEffect: vi.fn() };

        mocks.createVirtualBackgroundEffect.mockImplementation(() => {
            track.disposed = true;

            return Promise.resolve(effect);
        });

        await enable(track);

        expect(track.setEffect).not.toHaveBeenCalled();
        expect(effect.dispose).toHaveBeenCalledTimes(1);
    });

    it('keeps the running effect when the same background is applied again', async () => {
        const store = makeStore({ ...A, backgroundEffectEnabled: true });
        const camera = makeTrack({ ...A, backgroundEffectEnabled: true });
        const running = camera._streamEffect;

        mocks.createVirtualBackgroundEffect.mockImplementation(vb => Promise.resolve(effectFor(vb)));

        await store.dispatch(toggleBackgroundEffect({ ...A, backgroundEffectEnabled: true }, camera));

        expect(mocks.createVirtualBackgroundEffect).not.toHaveBeenCalled();
        expect(camera._streamEffect).toBe(running);

        await store.dispatch(toggleBackgroundEffect({ ...B, backgroundEffectEnabled: true }, camera));

        expect(camera._streamEffect.virtualBackground).toEqual(expect.objectContaining(B));
    });

    it('rejects a background this browser cannot draw without touching the state or the track', async () => {
        mocks.isBackgroundTypeSupported.mockReturnValue(false);
        const store = makeStore();
        const track = { setEffect: vi.fn() };

        await store.dispatch(toggleBackgroundEffect({
            backgroundEffectEnabled: true,
            backgroundType: VIRTUAL_BACKGROUND_TYPE.BLUR,
            blurValue: 25
        }, track));

        const dispatched = vi.mocked(store.dispatch).mock.calls.map(([ action ]) => action);

        expect(mocks.isBackgroundTypeSupported).toHaveBeenCalledWith(expect.anything(), VIRTUAL_BACKGROUND_TYPE.BLUR);
        expect(dispatched).not.toContainEqual(expect.objectContaining({ type: BACKGROUND_ENABLED }));
        expect(dispatched).not.toContainEqual(expect.objectContaining({ type: SET_VIRTUAL_BACKGROUND }));
        expect(mocks.showWarningNotification).toHaveBeenCalledTimes(1);
        expect(mocks.createVirtualBackgroundEffect).not.toHaveBeenCalled();
        expect(track.setEffect).not.toHaveBeenCalled();
    });

    it('turns the background off without a support check', async () => {
        mocks.isBackgroundTypeSupported.mockReturnValue(false);
        const store = makeStore();
        const track = { setEffect: vi.fn().mockResolvedValue(undefined) };

        await store.dispatch(toggleBackgroundEffect({ backgroundEffectEnabled: false }, track));

        expect(track.setEffect).toHaveBeenCalledWith(undefined);
        expect(mocks.showWarningNotification).not.toHaveBeenCalled();
    });

    it.each([
        [ 'fails', () => mocks.createVirtualBackgroundEffect.mockRejectedValue(new Error('unsupported')) ],
        [ 'returns no effect', () => mocks.createVirtualBackgroundEffect.mockResolvedValue(undefined) ]
    ])('keeps the background the camera runs when the effect factory %s', async (_name, setup) => {
        setup();
        const store = makeStore({ ...A, backgroundEffectEnabled: true });
        const camera = makeTrack(A);

        mocks.getLocalJitsiVideoTrack.mockReturnValue(camera);

        await store.dispatch(toggleBackgroundEffect({ ...B, backgroundEffectEnabled: true }, camera));

        expect(store.background()).toEqual(expect.objectContaining({ backgroundEffectEnabled: true, selectedThumbnail: 'a' }));
        expect(camera.setEffect).not.toHaveBeenCalled();
        expect(mocks.showWarningNotification).toHaveBeenCalledTimes(1);
    });

    it('follows the camera when a background confirmed in the dialog fails to build', async () => {
        // The dialog preview has already stored B, so the state before the toggle is B too.
        mocks.createVirtualBackgroundEffect.mockRejectedValue(new Error('init failed'));
        const store = makeStore({ ...B, backgroundEffectEnabled: true });
        const camera = makeTrack();

        mocks.getLocalJitsiVideoTrack.mockReturnValue(camera);

        await store.dispatch(toggleBackgroundEffect({ ...B, backgroundEffectEnabled: true }, camera));

        expect(store.background()).toEqual(expect.objectContaining({ backgroundEffectEnabled: false, selectedThumbnail: 'none' }));
    });

    it.each([
        [ 'the camera track', true, { backgroundEffectEnabled: false, selectedThumbnail: 'none' } ],
        [ 'a preview track', false, { backgroundEffectEnabled: true, selectedThumbnail: 'a' } ]
    ])('clears a rejected effect on %s and matches the state to the camera', async (_name, isCamera, expected) => {
        const store = makeStore({ ...A, backgroundEffectEnabled: true });
        const camera = makeTrack(A);
        const track = isCamera ? camera : makeTrack();

        mocks.createVirtualBackgroundEffect.mockImplementation(vb => Promise.resolve(effectFor(vb)));
        mocks.getLocalJitsiVideoTrack.mockReturnValue(camera);
        track.setEffect.mockImplementation(async (e?: Object) => {
            if (e) {
                throw new Error('rejected');
            }
            track._streamEffect = undefined;
        });

        await store.dispatch(toggleBackgroundEffect({ ...B, backgroundEffectEnabled: true }, track));

        expect(store.background()).toEqual(expect.objectContaining(expected));
        expect(track.setEffect).toHaveBeenLastCalledWith(undefined);
        expect(mocks.showWarningNotification).toHaveBeenCalledTimes(1);
    });

    it('applies two quick changes in order instead of rejecting the second', async () => {
        const store = makeStore();
        const camera = makeTrack();

        mocks.createVirtualBackgroundEffect.mockImplementation(vb => Promise.resolve(effectFor(vb)));
        mocks.getLocalJitsiVideoTrack.mockReturnValue(camera);

        await Promise.all([
            store.dispatch(toggleBackgroundEffect({ ...A, backgroundEffectEnabled: true }, camera)),
            store.dispatch(toggleBackgroundEffect({ ...B, backgroundEffectEnabled: true }, camera))
        ]);

        expect(camera._streamEffect.virtualBackground).toEqual(expect.objectContaining({ selectedThumbnail: 'b' }));
        expect(store.background()).toEqual(expect.objectContaining({ backgroundEffectEnabled: true, selectedThumbnail: 'b' }));
        expect(mocks.showWarningNotification).not.toHaveBeenCalled();
    });
});
