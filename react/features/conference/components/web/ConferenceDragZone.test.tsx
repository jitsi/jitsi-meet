// @vitest-environment jsdom

import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { Provider } from 'react-redux';
import { AnyAction, createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ConferenceDragZone from './ConferenceDragZone';

const mocks = vi.hoisted(() => {
    return {
        actions: [] as AnyAction[],
        processFiles: vi.fn()
    };
});

vi.mock('../../../chat/actions.web', () => ({
    openChatTab: (tab: string) => ({
        type: 'OPEN_CHAT_TAB',
        tab
    })
}));
vi.mock('../../../chat/constants', () => ({ ChatTabs: { FILE_SHARING: 'files-tab' } }));
vi.mock('../../../base/i18n/dateUtil', () => ({ getLocalizedDateFormatter: vi.fn() }));
vi.mock('../../../base/jwt/functions', () => ({ isJwtFeatureEnabled: vi.fn() }));
vi.mock('../../../breakout-rooms/functions', () => ({ isInBreakoutRoom: vi.fn() }));
vi.mock('../../../notifications/actions', () => ({ showErrorNotification: vi.fn() }));
vi.mock('../../../visitors/functions', () => ({ iAmVisitor: vi.fn() }));
vi.mock('../../../file-sharing/actions', () => ({ uploadFiles: vi.fn() }));
vi.mock('../../../file-sharing/functions.any', async importOriginal => ({
    ...await importOriginal<typeof import('../../../file-sharing/functions.any')>(),
    isFileUploadingEnabled: () => true,
    processFiles: mocks.processFiles
}));
vi.mock('../../../prejoin/functions.web', () => ({ isPrejoinPageVisible: () => false }));

let root: Root | undefined;
let container: HTMLDivElement;

/**
 * Renders the drag zone of the meeting around a chat input.
 *
 * @returns {HTMLElement} The drag zone.
 */
function renderDragZone() {
    const store = createStore((state: object = {}, action: AnyAction) => {
        mocks.actions.push(action);

        return state;
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    flushSync(() => root?.render(
        <Provider store = { store }>
            <ConferenceDragZone>
                <textarea />
            </ConferenceDragZone>
        </Provider>
    ));

    return container.querySelector('[data-testid="conference-drag-zone"]') as HTMLElement;
}

/**
 * Fires a drag event of the given type, carrying data of the given types, on an element.
 *
 * @param {Element} element - Where the event is fired.
 * @param {string} type - The type of the event, such as dragenter.
 * @param {string[]} types - The types of the dragged data.
 * @returns {Event} The event, to check whether it was cancelled.
 */
function fireDrag(element: Element, type: string, types: string[]) {
    const event = new Event(type, {
        bubbles: true,
        cancelable: true
    });

    Object.defineProperty(event, 'dataTransfer', {
        value: {
            dropEffect: 'copy',
            files: [],
            types
        }
    });

    // A drag over is not a discrete event for React, so its state update waits for act to be applied.
    act(() => {
        element.dispatchEvent(event);
    });

    return event;
}

/**
 * Drags data of the given types into the meeting and over it twice, as the browser does.
 *
 * @param {Element} element - Where the data is dragged.
 * @param {string[]} types - The types of the dragged data.
 * @returns {Event} The last drag over event.
 */
function dragOver(element: Element, types: string[]) {
    fireDrag(element, 'dragenter', types);
    fireDrag(element, 'dragover', types);

    return fireDrag(element, 'dragover', types);
}

/**
 * Whether the Files tab was opened.
 *
 * @returns {boolean}
 */
function filesTabOpened() {
    return mocks.actions.some(action => action.type === 'OPEN_CHAT_TAB');
}

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    mocks.actions = [];
    mocks.processFiles.mockClear();
});

afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    container.remove();
});

describe('ConferenceDragZone', () => {
    it('opens the Files tab when files are dragged over the meeting', () => {
        const event = dragOver(renderDragZone(), [ 'Files' ]);

        expect(event.defaultPrevented).toBe(true);
        expect(filesTabOpened()).toBe(true);
    });

    it.each([
        [ 'a link', [ 'text/uri-list', 'text/plain' ] ],
        [ 'plain text', [ 'text/plain' ] ]
    ])('does not open the Files tab for %s, and refuses its drop on the meeting', (_, types) => {
        const event = dragOver(renderDragZone(), types);

        expect(filesTabOpened()).toBe(false);
        expect(event.defaultPrevented).toBe(true);
        expect((event as unknown as DragEvent).dataTransfer?.dropEffect).toBe('none');
    });

    it('lets a link be dropped into a text field', () => {
        const textarea = renderDragZone().querySelector('textarea') as HTMLTextAreaElement;
        const event = dragOver(textarea, [ 'text/uri-list', 'text/plain' ]);

        expect(filesTabOpened()).toBe(false);
        expect(event.defaultPrevented).toBe(false);
    });

    it('uploads dropped files but leaves a dropped text to the browser', () => {
        const zone = renderDragZone();
        const textDrop = fireDrag(zone, 'drop', [ 'text/plain' ]);

        expect(textDrop.defaultPrevented).toBe(false);
        expect(mocks.processFiles).not.toHaveBeenCalled();

        const fileDrop = fireDrag(zone, 'drop', [ 'Files' ]);

        expect(fileDrop.defaultPrevented).toBe(true);
    });
});
