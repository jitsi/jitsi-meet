// @vitest-environment happy-dom
import React from 'react';
import { Root, createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { toDataURLMock } = vi.hoisted(() => ({
    toDataURLMock: vi.fn()
}));

let latestUploadSetOptions: ((options: Record<string, unknown>) => void) | null = null;

vi.mock('../../notifications/actions', () => ({
    showWarningNotification: vi.fn()
}));

vi.mock('../logger', () => ({
    default: {
        error: vi.fn(),
        info: vi.fn()
    }
}));

vi.mock('../../base/i18n/functions', () => ({
    translate: (component: unknown) => component
}));

vi.mock('react-redux', () => ({
    connect: () => (component: unknown) => component
}));

vi.mock('../../base/icons/components/Icon', () => ({
    default: () => null
}));

vi.mock('../../base/tooltip/components/Tooltip', () => ({
    default: ({ children }: { children: React.ReactNode; }) => <>{children}</>
}));

vi.mock('../../base/ui/components/web/Spinner', () => ({
    default: () => null
}));

vi.mock('./UploadImageButton', () => ({
    default: ({ setOptions }: { setOptions: (options: Record<string, unknown>) => void; }) => {
        latestUploadSetOptions = setOptions;

        return null;
    }
}));

vi.mock('./VirtualBackgroundPreview', () => ({
    default: () => null
}));

vi.mock('../functions', () => ({
    isBackgroundTypeSupported: () => true,
    toDataURL: toDataURLMock
}));

import { IMAGES, VIRTUAL_BACKGROUND_TYPE } from '../constants';

import VirtualBackgrounds from './VirtualBackgrounds';

const VirtualBackgroundsComponent = VirtualBackgrounds as unknown as React.ComponentType<Record<string, unknown>>;

function t(key: string) {
    return key;
}

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(res => {
        resolve = res;
    });

    return {
        promise,
        resolve
    };
}

describe('VirtualBackgrounds', () => {
    let container: HTMLDivElement;
    let root: Root | null;

    beforeEach(() => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean; }).IS_REACT_ACT_ENVIRONMENT = true;
        toDataURLMock.mockReset();
        latestUploadSetOptions = null;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        if (root) {
            act(() => {
                root?.unmount();
            });
            root = null;
        }
        container.remove();
    });

    it('applies the selected image when toDataURL resolves without interruption', async () => {
        const imageDeferred = createDeferred<string>();

        toDataURLMock.mockReturnValueOnce(imageDeferred.promise);
        const onOptionsChange = vi.fn();

        await act(async () => {
            root?.render(
                <VirtualBackgroundsComponent
                    _blurSupported = { true }
                    _images = { IMAGES }
                    _showUploadButton = { true }
                    dispatch = { vi.fn() }
                    onOptionsChange = { onOptionsChange }
                    options = {{}}
                    t = { t } />
            );
        });

        const firstImage = container.querySelector(`[data-imageid="${IMAGES[0].id}"]`) as HTMLElement;

        await act(async () => {
            firstImage.click();
        });

        await act(async () => {
            imageDeferred.resolve('data:image/jpeg;base64,first');
            await Promise.resolve();
        });

        expect(onOptionsChange).toHaveBeenCalledTimes(1);
        expect(onOptionsChange).toHaveBeenCalledWith({
            backgroundEffectEnabled: true,
            backgroundType: VIRTUAL_BACKGROUND_TYPE.IMAGE,
            selectedThumbnail: IMAGES[0].id,
            virtualSource: 'data:image/jpeg;base64,first'
        });
    });

    it('ignores stale toDataURL resolution when user selects None while image is loading', async () => {
        const imageDeferred = createDeferred<string>();

        toDataURLMock.mockReturnValueOnce(imageDeferred.promise);
        const onOptionsChange = vi.fn();

        await act(async () => {
            root?.render(
                <VirtualBackgroundsComponent
                    _blurSupported = { true }
                    _images = { IMAGES }
                    _showUploadButton = { false }
                    dispatch = { vi.fn() }
                    onOptionsChange = { onOptionsChange }
                    options = {{}}
                    t = { t } />
            );
        });

        const firstImage = container.querySelector(`[data-imageid="${IMAGES[0].id}"]`) as HTMLElement;
        const noneButton = container.querySelector('[aria-label="virtualBackground.removeBackground"]') as HTMLElement;

        expect(firstImage).toBeTruthy();
        expect(noneButton).toBeTruthy();

        await act(async () => {
            firstImage.click();
        });

        await act(async () => {
            noneButton.click();
        });

        expect(onOptionsChange).toHaveBeenCalledTimes(1);
        expect(onOptionsChange).toHaveBeenCalledWith({
            backgroundEffectEnabled: false,
            selectedThumbnail: 'none'
        });

        await act(async () => {
            imageDeferred.resolve('data:image/jpeg;base64,stale');
            await Promise.resolve();
        });

        expect(onOptionsChange).toHaveBeenCalledTimes(1);
    });

    it('ignores stale toDataURL resolution when user selects Blur while image is loading', async () => {
        const imageDeferred = createDeferred<string>();

        toDataURLMock.mockReturnValueOnce(imageDeferred.promise);
        const onOptionsChange = vi.fn();

        await act(async () => {
            root?.render(
                <VirtualBackgroundsComponent
                    _blurSupported = { true }
                    _images = { IMAGES }
                    _showUploadButton = { false }
                    dispatch = { vi.fn() }
                    onOptionsChange = { onOptionsChange }
                    options = {{}}
                    t = { t } />
            );
        });

        const firstImage = container.querySelector(`[data-imageid="${IMAGES[0].id}"]`) as HTMLElement;
        const blurButton = container.querySelector('[aria-label="virtualBackground.blur"]') as HTMLElement;

        expect(blurButton).toBeTruthy();

        await act(async () => {
            firstImage.click();
        });

        await act(async () => {
            blurButton.click();
        });

        expect(onOptionsChange).toHaveBeenCalledTimes(1);
        expect(onOptionsChange).toHaveBeenCalledWith({
            backgroundEffectEnabled: true,
            backgroundType: VIRTUAL_BACKGROUND_TYPE.BLUR,
            blurValue: 25,
            selectedThumbnail: 'blur'
        });

        await act(async () => {
            imageDeferred.resolve('data:image/jpeg;base64,stale');
            await Promise.resolve();
        });

        expect(onOptionsChange).toHaveBeenCalledTimes(1);
    });

    it('ignores stale toDataURL resolution when user uploads an image while preset image is loading', async () => {
        const imageDeferred = createDeferred<string>();

        toDataURLMock.mockReturnValueOnce(imageDeferred.promise);
        const onOptionsChange = vi.fn();

        await act(async () => {
            root?.render(
                <VirtualBackgroundsComponent
                    _blurSupported = { true }
                    _images = { IMAGES }
                    _showUploadButton = { true }
                    dispatch = { vi.fn() }
                    onOptionsChange = { onOptionsChange }
                    options = {{}}
                    t = { t } />
            );
        });

        const firstImage = container.querySelector(`[data-imageid="${IMAGES[0].id}"]`) as HTMLElement;

        expect(latestUploadSetOptions).toBeTruthy();

        await act(async () => {
            firstImage.click();
        });

        await act(async () => {
            latestUploadSetOptions?.({
                backgroundEffectEnabled: true,
                backgroundType: VIRTUAL_BACKGROUND_TYPE.IMAGE,
                selectedThumbnail: 'uploaded-1',
                virtualSource: 'data:image/png;base64,uploaded'
            });
        });

        expect(onOptionsChange).toHaveBeenCalledTimes(1);
        expect(onOptionsChange).toHaveBeenCalledWith({
            backgroundEffectEnabled: true,
            backgroundType: VIRTUAL_BACKGROUND_TYPE.IMAGE,
            selectedThumbnail: 'uploaded-1',
            virtualSource: 'data:image/png;base64,uploaded'
        });

        await act(async () => {
            imageDeferred.resolve('data:image/jpeg;base64,stale');
            await Promise.resolve();
        });

        expect(onOptionsChange).toHaveBeenCalledTimes(1);
    });

    it('ignores stale toDataURL resolution when user selects another image while first image is loading', async () => {
        const firstDeferred = createDeferred<string>();
        const secondDeferred = createDeferred<string>();

        toDataURLMock
            .mockReturnValueOnce(firstDeferred.promise)
            .mockReturnValueOnce(secondDeferred.promise);
        const onOptionsChange = vi.fn();

        await act(async () => {
            root?.render(
                <VirtualBackgroundsComponent
                    _blurSupported = { true }
                    _images = { IMAGES }
                    _showUploadButton = { false }
                    dispatch = { vi.fn() }
                    onOptionsChange = { onOptionsChange }
                    options = {{}}
                    t = { t } />
            );
        });

        const firstImage = container.querySelector(`[data-imageid="${IMAGES[0].id}"]`) as HTMLElement;
        const secondImage = container.querySelector(`[data-imageid="${IMAGES[1].id}"]`) as HTMLElement;

        await act(async () => {
            firstImage.click();
        });

        await act(async () => {
            secondImage.click();
        });

        await act(async () => {
            secondDeferred.resolve('data:image/jpeg;base64,second');
            await Promise.resolve();
        });

        await act(async () => {
            firstDeferred.resolve('data:image/jpeg;base64,first');
            await Promise.resolve();
        });

        expect(onOptionsChange).toHaveBeenCalledTimes(1);
        expect(onOptionsChange).toHaveBeenCalledWith({
            backgroundEffectEnabled: true,
            backgroundType: VIRTUAL_BACKGROUND_TYPE.IMAGE,
            selectedThumbnail: IMAGES[1].id,
            virtualSource: 'data:image/jpeg;base64,second'
        });
    });
});
