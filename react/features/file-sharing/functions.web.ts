import React from 'react';

// Fields and editable areas, where the browser inserts a dropped link as text instead of opening it.
const TEXT_DROP_TARGETS = [
    'textarea:not([readonly]):not(:disabled)',
    'input:not([type]):not([readonly]):not(:disabled)',
    ...[ 'email', 'number', 'password', 'search', 'tel', 'text', 'url' ]
        .map(type => `input[type="${type}"]:not([readonly]):not(:disabled)`),
    '[contenteditable]:not([contenteditable="false"])'
].join(',');

/**
 * Refuses a dragged link wherever nothing takes it, because the browser would open the dropped link and leave the
 * meeting. A drag over a text field, or one that an inner element has already accepted, is left alone.
 *
 * @param {React.DragEvent} e - The drag over event.
 * @returns {void}
 */
export function refuseLinkDrop(e: React.DragEvent): void {
    if (e.isDefaultPrevented() || !Array.from(e.dataTransfer?.types ?? []).includes('text/uri-list')) {
        return;
    }

    const node = e.target as Node;
    const element = node.nodeType === 1 ? node as Element : node.parentElement;

    if (element?.closest(TEXT_DROP_TARGETS)) {
        return;
    }

    e.preventDefault();
    e.dataTransfer.dropEffect = 'none';
}
