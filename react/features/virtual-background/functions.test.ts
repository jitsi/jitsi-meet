import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { checkVirtualBackgroundEnabled, timeout, toDataURL } from './functions';

const mocks = vi.hoisted(() => {
    return { isMobileBrowser: vi.fn(() => false) };
});

vi.mock('../base/environment/utils', () => ({ isMobileBrowser: mocks.isMobileBrowser }));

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

    describe('isBackgroundTypeSupported', () => {
        beforeEach(() => {
            mocks.isMobileBrowser.mockReturnValue(false);
        });

        const state = (virtualBackground?: Object) =>
            ({ 'features/base/config': { virtualBackground } }) as unknown as IReduxState;

        async function load(hasFilter: boolean) {
            vi.resetModules();
            vi.stubGlobal('document', {
                createElement: vi.fn(() => ({
                    getContext: () => (hasFilter ? { filter: 'none' } : {}),
                    remove: vi.fn()
                }))
            });

            return import('./functions');
        }

        it('allows images but not blur on V2 without the canvas filter', async () => {
            const { isBackgroundTypeSupported, isVirtualBackgroundSupported } = await load(false);

            expect(isVirtualBackgroundSupported(state())).toBe(true);
            expect(isBackgroundTypeSupported(state(), 'image')).toBe(true);
            expect(isBackgroundTypeSupported(state(), 'blur')).toBe(false);
        });

        it('allows nothing on V1 without the canvas filter', async () => {
            const { isBackgroundTypeSupported, isVirtualBackgroundSupported } = await load(false);
            const v1 = state({ enableV2: false });

            expect(isVirtualBackgroundSupported(v1)).toBe(false);
            expect(isBackgroundTypeSupported(v1, 'image')).toBe(false);
            expect(isBackgroundTypeSupported(v1, 'blur')).toBe(false);
        });

        it('allows nothing on a mobile browser', async () => {
            const { isBackgroundTypeSupported, isVirtualBackgroundSupported } = await load(true);

            mocks.isMobileBrowser.mockReturnValue(true);

            expect(isVirtualBackgroundSupported(state())).toBe(false);
            expect(isBackgroundTypeSupported(state(), 'image')).toBe(false);
            expect(isBackgroundTypeSupported(state(), 'blur')).toBe(false);
        });

        it('allows everything with the canvas filter', async () => {
            const { isBackgroundTypeSupported } = await load(true);

            for (const config of [ undefined, { enableV2: false } ]) {
                expect(isBackgroundTypeSupported(state(config), 'image')).toBe(true);
                expect(isBackgroundTypeSupported(state(config), 'blur')).toBe(true);
            }
        });
    });

    describe('timeout', () => {
        const createDeferred = <T>() => {
            let resolve!: (value: T) => void;
            let reject!: (reason?: unknown) => void;

            const promise = new Promise<T>((res, rej) => {
                resolve = res;
                reject = rej;
            });

            return { promise, reject, resolve };
        };

        const trackOutcome = <T>(promise: Promise<T>) => {
            const state = {
                settled: false
            };
            const outcome = promise.then(
                value => {
                    state.settled = true;

                    return { ok: true as const, value };
                },
                error => {
                    state.settled = true;

                    return { error, ok: false as const };
                }
            );

            return {
                isSettled: () => state.settled,
                outcome
            };
        };

        beforeEach(() => {
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.restoreAllMocks();
            vi.useRealTimers();
        });

        it('resolves with original value and clears timer on early resolution', async () => {
            const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
            const deferred = createDeferred<{ id: string; }>();
            const resolvedValue = { id: 'tflite-module' };
            const pending = timeout(1000, deferred.promise);

            expect(vi.getTimerCount()).toBe(1);

            await vi.advanceTimersByTimeAsync(500);
            expect(vi.getTimerCount()).toBe(1);

            deferred.resolve(resolvedValue);

            await expect(pending).resolves.toBe(resolvedValue);
            expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
            expect(vi.getTimerCount()).toBe(0);

            await vi.advanceTimersByTimeAsync(1000);
            expect(vi.getTimerCount()).toBe(0);
        });

        it('rejects with original reason and clears timer on early rejection', async () => {
            const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
            const deferred = createDeferred<unknown>();
            const rejectionReason = new Error('wasm load failed');
            const { outcome } = trackOutcome(timeout(1000, deferred.promise));

            expect(vi.getTimerCount()).toBe(1);

            await vi.advanceTimersByTimeAsync(400);
            expect(vi.getTimerCount()).toBe(1);

            deferred.reject(rejectionReason);

            const result = await outcome;

            expect(result).toEqual({ error: rejectionReason, ok: false });

            if (!result.ok) {
                expect(result.error).toBe(rejectionReason);
            }
            expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
            expect(vi.getTimerCount()).toBe(0);

            await vi.advanceTimersByTimeAsync(1000);
            expect(vi.getTimerCount()).toBe(0);
        });

        it('rejects with Error("408") when timeout fires before settlement', async () => {
            const deferred = createDeferred<string>();
            const { isSettled, outcome } = trackOutcome(timeout(1000, deferred.promise));

            await vi.advanceTimersByTimeAsync(999);
            expect(isSettled()).toBe(false);
            expect(vi.getTimerCount()).toBe(1);

            await vi.advanceTimersByTimeAsync(1);

            const result = await outcome;

            expect(isSettled()).toBe(true);
            expect(result.ok).toBe(false);

            if (!result.ok) {
                expect(result.error).toBeInstanceOf(Error);
                expect((result.error as Error).message).toBe('408');
            }
            expect(vi.getTimerCount()).toBe(0);
        });

        it.each([
            [ 'resolves', (d: ReturnType<typeof createDeferred<string>>) => d.resolve('late-value') ],
            [ 'rejects', (d: ReturnType<typeof createDeferred<string>>) => d.reject(new Error('late-rejection')) ]
        ])('keeps Error("408") when the original promise %s after timeout', async (_action, settleLate) => {
            const deferred = createDeferred<string>();
            const { outcome } = trackOutcome(timeout(1000, deferred.promise));

            await vi.advanceTimersByTimeAsync(1000);

            const timedOutResult = await outcome;

            expect(timedOutResult.ok).toBe(false);

            if (!timedOutResult.ok) {
                expect(timedOutResult.error).toBeInstanceOf(Error);
                expect((timedOutResult.error as Error).message).toBe('408');
            }

            settleLate(deferred);
            await Promise.resolve();
            await vi.runAllTimersAsync();

            await expect(outcome).resolves.toBe(timedOutResult);
            expect(vi.getTimerCount()).toBe(0);
        });
    });
});
