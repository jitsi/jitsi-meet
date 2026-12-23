// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Checkbox from './Checkbox';

vi.mock('../../../environment/utils', () => ({ isMobileBrowser: () => false }));
vi.mock('../../../icons/components/Icon', () => ({ default: () => null }));

describe('Checkbox', () => {
    let container: HTMLDivElement;
    let root: Root;
    const onChange = vi.fn();

    /**
     * Renders the checkbox and returns its input.
     *
     * @param {Object} props - Additional props of the checkbox.
     * @returns {HTMLInputElement}
     */
    function render(props = {}) {
        flushSync(() => root.render(
            <Checkbox
                checked = { false }
                label = 'Option'
                onChange = { onChange }
                { ...props } />
        ));

        return container.querySelector('input') as HTMLInputElement;
    }

    beforeEach(() => {
        onChange.mockClear();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('labels the input without an id', () => {
        const labels = render().labels;

        expect(labels).toHaveLength(1);
        expect(labels?.[0].textContent).toBe('Option');
    });

    it.each([
        [ 'the input', (input: HTMLElement) => input ],
        [ 'the area around the input', (input: HTMLElement) => input.parentElement ],
        [ 'the row', (input: HTMLElement) => input.closest('label') ],
        [ 'the text', (input: HTMLElement) => input.closest('label')?.lastElementChild ]
    ])('toggles once on a click on %s', (_name, getTarget) => {
        (getTarget(render()) as HTMLElement).click();

        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('does not toggle when it is disabled', () => {
        (render({ disabled: true }).parentElement as HTMLElement).click();

        expect(onChange).not.toHaveBeenCalled();
    });
});
