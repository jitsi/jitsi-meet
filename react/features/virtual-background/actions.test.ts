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

function makeStore(prevBackground: Object = { backgroundEffectEnabled: false, selectedThumbnail: 'none' }) {
    const getStoreState = () => {
        return { 'features/virtual-background': prevBackground };
    };
    const dispatch: any = vi.fn(action => (typeof action === 'function' ? action(dispatch, getStoreState) : action));

    return { dispatch, getState: getStoreState } as unknown as IStore;
}

const actionsOf = (store: IStore): any[] => vi.mocked(store.dispatch).mock.calls.map(([ action ]) => action);
const lastBackground = (store: IStore) => actionsOf(store).filter(a => a.type === SET_VIRTUAL_BACKGROUND).pop();
const lastEnabled = (store: IStore) =>
    actionsOf(store).filter(a => a.type === BACKGROUND_ENABLED).pop()?.backgroundEffectEnabled;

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
    ])('restores the previous background and leaves the track alone when the effect factory %s', async (_name, setup) => {
        setup();
        const store = makeStore({ backgroundEffectEnabled: true, backgroundType: 'image', selectedThumbnail: 'a' });
        const track = { setEffect: vi.fn() };

        await store.dispatch(toggleBackgroundEffect({
            backgroundEffectEnabled: true,
            backgroundType: VIRTUAL_BACKGROUND_TYPE.IMAGE,
            selectedThumbnail: 'b',
            virtualSource: 'data:image/jpeg;base64,'
        }, track));

        expect(lastBackground(store)).toEqual(expect.objectContaining({ selectedThumbnail: 'a' }));
        expect(lastEnabled(store)).toBe(true);
        expect(mocks.showWarningNotification).toHaveBeenCalledTimes(1);
        expect(track.setEffect).not.toHaveBeenCalled();
    });

    it.each([
        [ 'the camera track', true, { backgroundEffectEnabled: false, selectedThumbnail: 'none' } ],
        [ 'a preview track', false, { backgroundEffectEnabled: true, selectedThumbnail: 'a' } ]
    ])('clears a rejected effect on %s and matches the state to it', async (_name, isCamera, expected) => {
        const store = makeStore({ backgroundEffectEnabled: true, backgroundType: 'image', selectedThumbnail: 'a' });
        const track = { setEffect: vi.fn((e?: Object) => (e ? Promise.reject(new Error('rejected')) : Promise.resolve())) };

        mocks.getLocalJitsiVideoTrack.mockReturnValue(isCamera ? track : {});

        await store.dispatch(toggleBackgroundEffect({
            backgroundEffectEnabled: true,
            backgroundType: VIRTUAL_BACKGROUND_TYPE.IMAGE,
            selectedThumbnail: 'b'
        }, track));

        expect(lastEnabled(store)).toBe(expected.backgroundEffectEnabled);
        expect(lastBackground(store)).toEqual(expect.objectContaining({ selectedThumbnail: expected.selectedThumbnail }));
        expect(track.setEffect).toHaveBeenLastCalledWith(undefined);
        expect(mocks.showWarningNotification).toHaveBeenCalledTimes(1);
    });
});
