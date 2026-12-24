// @vitest-environment jsdom

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { refuseLinkDrop } from './functions.web';

const LINK = [ 'text/uri-list', 'text/plain' ];

/**
 * Runs a drag over of data of the given types on the first element of some markup.
 *
 * @param {string} markup - The markup that is dragged over.
 * @param {string[]} types - The types of the dragged data.
 * @param {boolean} accepted - Whether an inner element has already accepted the drag.
 * @returns {Object} The event.
 */
function dragOver(markup: string, types: string[], accepted = false) {
    document.body.innerHTML = markup;

    const event = {
        dataTransfer: {
            dropEffect: 'copy',
            types
        },
        isDefaultPrevented: () => accepted,
        preventDefault: vi.fn(),
        target: document.body.firstElementChild as Element
    };

    refuseLinkDrop(event as unknown as React.DragEvent);

    return event;
}

afterEach(() => {
    document.body.innerHTML = '';
});

describe('refuseLinkDrop', () => {
    it.each([
        '<div></div>',
        '<input type="checkbox">',
        '<textarea readonly></textarea>',
        '<div contenteditable="false"></div>'
    ])('refuses a link over %s', markup => {
        const event = dragOver(markup, LINK);

        expect(event.preventDefault).toHaveBeenCalled();
        expect(event.dataTransfer.dropEffect).toBe('none');
    });

    it.each([
        '<textarea></textarea>',
        '<input>',
        '<input type="text">',
        '<div contenteditable="true"></div>'
    ])('lets a link be dropped into %s', markup => {
        const event = dragOver(markup, LINK);

        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(event.dataTransfer.dropEffect).toBe('copy');
    });

    it('leaves a drag that an inner element accepted', () => {
        const event = dragOver('<div></div>', LINK, true);

        expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it('refuses plain text, which can be a web address, outside a text field', () => {
        const event = dragOver('<div></div>', [ 'text/plain' ]);

        expect(event.preventDefault).toHaveBeenCalled();
        expect(event.dataTransfer.dropEffect).toBe('none');
    });

    it('lets plain text be dropped into a text field', () => {
        const event = dragOver('<textarea></textarea>', [ 'text/plain' ]);

        expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it('leaves a drag of a whiteboard library item', () => {
        const event = dragOver('<div></div>', [ 'application/vnd.excalidrawlib+json' ]);

        expect(event.preventDefault).not.toHaveBeenCalled();
    });
});
