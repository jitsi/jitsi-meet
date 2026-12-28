// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import FileSharing from './FileSharing';

const mocks = vi.hoisted(() => {
    return {
        processFiles: vi.fn()
    };
});

vi.mock('react-i18next', async importOriginal => ({
    ...await importOriginal<typeof import('react-i18next')>(),
    useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('tss-react/mui', async importOriginal => ({
    ...await importOriginal<typeof import('tss-react/mui')>(),
    makeStyles: () => () => () => ({ classes: { dropZone: 'drop-zone' } })
}));
vi.mock('../../../base/i18n/dateUtil', () => ({ getLocalizedDateFormatter: vi.fn() }));
vi.mock('../../../base/icons/components/Icon', () => ({ default: () => null }));
vi.mock('../../../base/jwt/functions', () => ({ isJwtFeatureEnabled: vi.fn() }));
vi.mock('../../../base/tooltip/components/Tooltip', () => ({ default: () => null }));
vi.mock('../../../base/ui/components/web/Button', () => ({ default: () => null }));
vi.mock('../../../breakout-rooms/functions', () => ({ isInBreakoutRoom: vi.fn() }));
vi.mock('../../../notifications/actions', () => ({ showErrorNotification: vi.fn() }));
vi.mock('../../../visitors/functions', () => ({ iAmVisitor: vi.fn() }));
vi.mock('../../actions', () => ({
    downloadFile: vi.fn(),
    removeFile: vi.fn()
}));
vi.mock('../../functions.any', async importOriginal => ({
    ...await importOriginal<typeof import('../../functions.any')>(),
    isFileUploadingEnabled: () => true,
    processFiles: mocks.processFiles
}));
vi.mock('./FileItem', () => ({ default: () => null }));

let root: Root | undefined;
let container: HTMLDivElement;

/**
 * Renders the Files tab with no files yet.
 *
 * @returns {HTMLElement} The drop zone.
 */
function renderFileSharing() {
    const store = createStore(() => {
        return {
            'features/file-sharing': {
                files: new Map()
            }
        };
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    flushSync(() => root?.render(
        <Provider store = { store }>
            <FileSharing />
        </Provider>
    ));

    return container.querySelector('.drop-zone') as HTMLElement;
}

/**
 * Fires a drag event of the given type, carrying data of the given types, on an element.
 *
 * @param {HTMLElement} element - Where the event is fired.
 * @param {string} type - The type of the event, such as dragenter.
 * @param {string[]} types - The types of the dragged data.
 * @param {File[]} files - The dragged files.
 * @returns {Event} The event, to check whether it was cancelled.
 */
function fireDrag(element: HTMLElement, type: string, types: string[], files: File[] = []) {
    const event = new Event(type, {
        bubbles: true,
        cancelable: true
    });

    Object.defineProperty(event, 'dataTransfer', {
        value: {
            files,
            types
        }
    });
    // A drag over is not a discrete event for React, so its state update waits for act to be applied.
    act(() => {
        element.dispatchEvent(event);
    });

    return event;
}

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    mocks.processFiles.mockClear();
});

afterEach(() => {
    root?.unmount();
    root = undefined;
    container.remove();
});

describe('FileSharing', () => {
    it('shows the drop zone as active when files are dragged over it', () => {
        const dropZone = renderFileSharing();

        const event = fireDrag(dropZone, 'dragenter', [ 'Files' ]);

        expect(event.defaultPrevented).toBe(true);
        expect(dropZone.className).toContain('dragging');
    });

    it('leaves a drag of text to the browser', () => {
        const dropZone = renderFileSharing();

        const enter = fireDrag(dropZone, 'dragenter', [ 'text/plain' ]);
        const over = fireDrag(dropZone, 'dragover', [ 'text/plain' ]);

        expect(enter.defaultPrevented).toBe(false);
        expect(over.defaultPrevented).toBe(false);
        expect(dropZone.className).not.toContain('dragging');
    });

    it('leaves a drag of a link to the browser', () => {
        const dropZone = renderFileSharing();

        const event = fireDrag(dropZone, 'dragenter', [ 'text/uri-list', 'text/plain' ]);

        expect(event.defaultPrevented).toBe(false);
        expect(dropZone.className).not.toContain('dragging');
    });

    it('uploads dropped files', () => {
        const dropZone = renderFileSharing();
        const file = new File([ 'notes' ], 'notes.txt');

        fireDrag(dropZone, 'dragenter', [ 'Files' ]);
        const drop = fireDrag(dropZone, 'drop', [ 'Files' ], [ file ]);

        expect(drop.defaultPrevented).toBe(true);
        expect(mocks.processFiles).toHaveBeenCalledWith([ file ], expect.anything());
        expect(dropZone.className).not.toContain('dragging');
    });

    it('does not take a drop of text', () => {
        const dropZone = renderFileSharing();

        const drop = fireDrag(dropZone, 'drop', [ 'text/plain' ]);

        expect(drop.defaultPrevented).toBe(false);
        expect(mocks.processFiles).not.toHaveBeenCalled();
    });

    it('stays active while files are dragged over it after a drag of text left', () => {
        const dropZone = renderFileSharing();

        fireDrag(dropZone, 'dragenter', [ 'Files' ]);
        fireDrag(dropZone, 'dragleave', [ 'text/plain' ]);

        expect(dropZone.className).toContain('dragging');
    });
});
