import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { checkVirtualBackgroundEnabled, toDataURL } from './functions';

describe('Virtual Background Functions Unit Tests', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('checkVirtualBackgroundEnabled', () => {
        it('returns true when virtualBackground.disabled is not true', () => {
            expect(checkVirtualBackgroundEnabled({
                'features/base/config': {}
            } as unknown as IReduxState)).toBe(true);

            expect(checkVirtualBackgroundEnabled({
                'features/base/config': { virtualBackground: { disabled: false } }
            } as unknown as IReduxState)).toBe(true);
        });

        it('returns false when virtualBackground.disabled is true', () => {
            expect(checkVirtualBackgroundEnabled({
                'features/base/config': { virtualBackground: { disabled: true } }
            } as unknown as IReduxState)).toBe(false);
        });
    });

    describe('checkBlurSupport', () => {
        it('detects canvas 2d filter support and caches the result', async () => {
            vi.resetModules();
            const remove = vi.fn();
            const createElement = vi.fn(() => ({
                getContext: () => ({ filter: 'none' }),
                remove
            }));

            vi.stubGlobal('document', { createElement });
            const { checkBlurSupport: check } = await import('./functions');

            expect(check()).toBe(true);
            expect(check()).toBe(true);
            expect(createElement).toHaveBeenCalledTimes(1);
            expect(remove).toHaveBeenCalledTimes(1);
        });

        it('returns false when context has no filter property', async () => {
            vi.resetModules();
            const remove = vi.fn();

            vi.stubGlobal('document', {
                createElement: vi.fn(() => ({
                    getContext: () => ({}),
                    remove
                }))
            });
            const { checkBlurSupport: check } = await import('./functions');

            expect(check()).toBe(false);
            expect(remove).toHaveBeenCalledTimes(1);
        });

        it('returns false when getContext returns null', async () => {
            vi.resetModules();
            const remove = vi.fn();

            vi.stubGlobal('document', {
                createElement: vi.fn(() => ({
                    getContext: () => null,
                    remove
                }))
            });
            const { checkBlurSupport: check } = await import('./functions');

            expect(check()).toBe(false);
            expect(remove).toHaveBeenCalledTimes(1);
        });
    });

    describe('toDataURL', () => {
        it('fetches the given URL and passes the blob to FileReader', async () => {
            const fakeBlob = new Blob([ 'img' ], { type: 'image/png' });
            const fetchMock = vi.fn().mockResolvedValue({
                blob: () => Promise.resolve(fakeBlob)
            });
            const readAsDataURLSpy = vi.fn();

            vi.stubGlobal('fetch', fetchMock);

            class MockFileReader {
                onloadend: (() => void) | null = null;
                result = 'data:image/png;base64,aW1n';
                readAsDataURL(blob: Blob) {
                    readAsDataURLSpy(blob);
                    this.onloadend?.();
                }
            }

            vi.stubGlobal('FileReader', MockFileReader);

            await expect(toDataURL('https://example.com/bg.png')).resolves.toBe('data:image/png;base64,aW1n');
            expect(fetchMock).toHaveBeenCalledWith('https://example.com/bg.png');
            expect(readAsDataURLSpy).toHaveBeenCalledWith(fakeBlob);
        });
    });
});
