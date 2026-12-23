// @vitest-environment happy-dom
import React from 'react';
import { Root, createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const tMock = (key: string) => key;

vi.mock('../../../i18n/functions', () => ({
    translate: (Component: React.ComponentType<any>) => (props: any) => (
        <Component
            { ...props }
            t = { tMock } />
    )
}));

interface IMultiSelectProps {
    error?: boolean;
    errorDialog?: React.ReactElement<{ onRetry: () => void; }> | null;
    isOpen?: boolean;
    items: Array<{ content: string; }>;
    onFilterChange: (value: string) => void;
}

let latestProps: IMultiSelectProps;

vi.mock('../../../ui/components/web/MultiSelect', () => ({
    default: (props: IMultiSelectProps) => {
        latestProps = props;

        return null;
    }
}));

import MultiSelectAutocomplete from './MultiSelectAutocomplete';

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });

    return {
        promise,
        reject,
        resolve
    };
}

describe('MultiSelectAutocomplete', () => {
    let container: HTMLDivElement;
    let root: Root | null;

    beforeEach(() => {
        vi.useFakeTimers();
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean; }).IS_REACT_ACT_ENVIRONMENT = true;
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
        vi.useRealTimers();
    });

    it('keeps current results when an older query fails', async () => {
        const firstQuery = createDeferred<Array<{ content: string; }>>();
        const secondQuery = createDeferred<Array<{ content: string; }>>();
        const makeQuery = vi.fn()
            .mockReturnValueOnce(firstQuery.promise)
            .mockReturnValueOnce(secondQuery.promise);

        await act(async () => {
            root?.render(
                <MultiSelectAutocomplete
                    id = 'test-autocomplete'
                    isDisabled = { false }
                    loadingMessage = 'Loading'
                    noMatchesFound = 'No matches'
                    onItemSelected = { vi.fn() }
                    onSelectionChange = { vi.fn() }
                    placeholder = 'Search'
                    resourceClient = {{
                        makeQuery,
                        parseResults: (r: Array<{ content: string; }>) => r
                    }}
                    shouldFitContainer = { true }
                    shouldFocus = { false }
                    showSupportLink = { false } />
            );
        });

        await act(async () => {
            latestProps.onFilterChange('a');
            vi.advanceTimersByTime(200);
        });

        await act(async () => {
            latestProps.onFilterChange('ab');
            vi.advanceTimersByTime(200);
        });

        await act(async () => {
            secondQuery.resolve([ { content: 'Alice' } ]);
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(latestProps.isOpen).toBe(true);
        expect(latestProps.items).toEqual([ { content: 'Alice' } ]);
        expect(latestProps.error).toBe(false);

        await act(async () => {
            firstQuery.reject(new Error('network error'));
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(latestProps.isOpen).toBe(true);
        expect(latestProps.items).toEqual([ { content: 'Alice' } ]);
        expect(latestProps.error).toBe(false);
    });

    it('shows error when the current query fails', async () => {
        const query = createDeferred<Array<{ content: string; }>>();
        const makeQuery = vi.fn().mockReturnValueOnce(query.promise);

        await act(async () => {
            root?.render(
                <MultiSelectAutocomplete
                    id = 'test-autocomplete'
                    isDisabled = { false }
                    loadingMessage = 'Loading'
                    noMatchesFound = 'No matches'
                    onItemSelected = { vi.fn() }
                    onSelectionChange = { vi.fn() }
                    placeholder = 'Search'
                    resourceClient = {{
                        makeQuery,
                        parseResults: (r: Array<{ content: string; }>) => r
                    }}
                    shouldFitContainer = { true }
                    shouldFocus = { false }
                    showSupportLink = { false } />
            );
        });

        await act(async () => {
            latestProps.onFilterChange('ab');
            vi.advanceTimersByTime(200);
        });

        await act(async () => {
            query.reject(new Error('network error'));
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(latestProps.isOpen).toBe(false);
        expect(latestProps.error).toBe(true);
    });

    it('keeps current results when an earlier query with the same text fails', async () => {
        const firstA = createDeferred<Array<{ content: string; }>>();
        const secondA = createDeferred<Array<{ content: string; }>>();
        const makeQuery = vi.fn()
            .mockReturnValueOnce(firstA.promise)
            .mockReturnValueOnce(secondA.promise);

        await act(async () => {
            root?.render(
                <MultiSelectAutocomplete
                    id = 'test-autocomplete'
                    isDisabled = { false }
                    loadingMessage = 'Loading'
                    noMatchesFound = 'No matches'
                    onItemSelected = { vi.fn() }
                    onSelectionChange = { vi.fn() }
                    placeholder = 'Search'
                    resourceClient = {{
                        makeQuery,
                        parseResults: (r: Array<{ content: string; }>) => r
                    }}
                    shouldFitContainer = { true }
                    shouldFocus = { false }
                    showSupportLink = { false } />
            );
        });

        await act(async () => {
            latestProps.onFilterChange('a');
            vi.advanceTimersByTime(200);
        });

        await act(async () => {
            latestProps.onFilterChange('ab');
        });

        await act(async () => {
            latestProps.onFilterChange('a');
            vi.advanceTimersByTime(200);
        });

        await act(async () => {
            secondA.resolve([ { content: 'Alice' } ]);
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(latestProps.isOpen).toBe(true);
        expect(latestProps.items).toEqual([ { content: 'Alice' } ]);
        expect(latestProps.error).toBe(false);

        await act(async () => {
            firstA.reject(new Error('network error'));
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(latestProps.isOpen).toBe(true);
        expect(latestProps.items).toEqual([ { content: 'Alice' } ]);
        expect(latestProps.error).toBe(false);
    });

    it('keeps list closed when field is cleared before 200ms debounce and query succeeds', async () => {
        const query = createDeferred<Array<{ content: string; }>>();
        const makeQuery = vi.fn().mockReturnValueOnce(query.promise);

        await act(async () => {
            root?.render(
                <MultiSelectAutocomplete
                    id = 'test-autocomplete'
                    isDisabled = { false }
                    loadingMessage = 'Loading'
                    noMatchesFound = 'No matches'
                    onItemSelected = { vi.fn() }
                    onSelectionChange = { vi.fn() }
                    placeholder = 'Search'
                    resourceClient = {{
                        makeQuery,
                        parseResults: (r: Array<{ content: string; }>) => r
                    }}
                    shouldFitContainer = { true }
                    shouldFocus = { false }
                    showSupportLink = { false } />
            );
        });

        await act(async () => {
            latestProps.onFilterChange('ab');
            vi.advanceTimersByTime(100);
            latestProps.onFilterChange('');
            vi.advanceTimersByTime(100);
        });

        await act(async () => {
            query.resolve([ { content: 'Alice' } ]);
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(latestProps.isOpen).toBe(false);
        expect(latestProps.error).toBe(false);
    });

    it('does not show error when field is cleared before 200ms debounce and query fails', async () => {
        const query = createDeferred<Array<{ content: string; }>>();
        const makeQuery = vi.fn().mockReturnValueOnce(query.promise);

        await act(async () => {
            root?.render(
                <MultiSelectAutocomplete
                    id = 'test-autocomplete'
                    isDisabled = { false }
                    loadingMessage = 'Loading'
                    noMatchesFound = 'No matches'
                    onItemSelected = { vi.fn() }
                    onSelectionChange = { vi.fn() }
                    placeholder = 'Search'
                    resourceClient = {{
                        makeQuery,
                        parseResults: (r: Array<{ content: string; }>) => r
                    }}
                    shouldFitContainer = { true }
                    shouldFocus = { false }
                    showSupportLink = { false } />
            );
        });

        await act(async () => {
            latestProps.onFilterChange('ab');
            vi.advanceTimersByTime(100);
            latestProps.onFilterChange('');
            vi.advanceTimersByTime(100);
        });

        await act(async () => {
            query.reject(new Error('network error'));
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(latestProps.isOpen).toBe(false);
        expect(latestProps.error).toBe(false);
    });

    it('shows the results of a retry after the current query fails', async () => {
        const firstQuery = createDeferred<Array<{ content: string; }>>();
        const retryQuery = createDeferred<Array<{ content: string; }>>();
        const makeQuery = vi.fn()
            .mockReturnValueOnce(firstQuery.promise)
            .mockReturnValueOnce(retryQuery.promise);

        await act(async () => {
            root?.render(
                <MultiSelectAutocomplete
                    id = 'test-autocomplete'
                    isDisabled = { false }
                    loadingMessage = 'Loading'
                    noMatchesFound = 'No matches'
                    onItemSelected = { vi.fn() }
                    onSelectionChange = { vi.fn() }
                    placeholder = 'Search'
                    resourceClient = {{
                        makeQuery,
                        parseResults: (r: Array<{ content: string; }>) => r
                    }}
                    shouldFitContainer = { true }
                    shouldFocus = { false }
                    showSupportLink = { false } />
            );
        });

        await act(async () => {
            latestProps.onFilterChange('ab');
            vi.advanceTimersByTime(200);
        });

        await act(async () => {
            firstQuery.reject(new Error('network error'));
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(latestProps.error).toBe(true);
        expect(latestProps.errorDialog).toBeTruthy();

        await act(async () => {
            latestProps.errorDialog?.props.onRetry();
            vi.advanceTimersByTime(200);
        });

        await act(async () => {
            retryQuery.resolve([ { content: 'Alice' } ]);
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(latestProps.isOpen).toBe(true);
        expect(latestProps.items).toEqual([ { content: 'Alice' } ]);
        expect(latestProps.error).toBe(false);
    });
});
