// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest';

let isKeyboardNavigation: () => boolean;

const keydown = (key: string, init: KeyboardEventInit = {}, target: EventTarget = document) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
const pointerdown = () => document.dispatchEvent(new Event('pointerdown'));

describe('isKeyboardNavigation', () => {
    beforeEach(async () => {
        // A fresh module per test, so the shared flag does not leak between tests.
        vi.resetModules();
        ({ isKeyboardNavigation } = await import('./keyboardNavigation.web'));
        document.body.innerHTML = '';
    });

    it('starts in keyboard mode, for screen reader cursors that send no key events', () => {
        expect(isKeyboardNavigation()).toBe(true);
    });

    it('turns off on pointerdown and back on with Tab or Shift+Tab', () => {
        pointerdown();
        expect(isKeyboardNavigation()).toBe(false);

        keydown('Tab');
        expect(isKeyboardNavigation()).toBe(true);

        pointerdown();
        keydown('Tab', { shiftKey: true });
        expect(isKeyboardNavigation()).toBe(true);
    });

    it('turns on with arrow keys, Home and End', () => {
        for (const key of [ 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End' ]) {
            pointerdown();
            keydown(key);
            expect(isKeyboardNavigation()).toBe(true);
        }
    });

    it('ignores shortcuts and modified keys', () => {
        pointerdown();
        keydown('v');
        keydown('Escape');
        keydown('Tab', { altKey: true });
        keydown('Tab', { ctrlKey: true });
        keydown('Tab', { metaKey: true });
        expect(isKeyboardNavigation()).toBe(false);
    });

    it('ignores arrow keys, Home and End in editable fields', () => {
        document.body.innerHTML = '<input id="text"><textarea id="area"></textarea><select id="sel"></select>'
            + '<div id="rich" contenteditable="true"><span id="inner"></span></div>';

        for (const id of [ 'text', 'area', 'sel', 'inner' ]) {
            pointerdown();
            keydown('ArrowLeft', {}, document.getElementById(id)!);
            keydown('Home', {}, document.getElementById(id)!);
            expect(isKeyboardNavigation()).toBe(false);
        }
    });

    it('counts Tab in editable fields and arrow keys in radio groups', () => {
        document.body.innerHTML = '<input id="text"><input id="radio" type="radio">';

        pointerdown();
        keydown('Tab', {}, document.getElementById('text')!);
        expect(isKeyboardNavigation()).toBe(true);

        pointerdown();
        keydown('ArrowDown', {}, document.getElementById('radio')!);
        expect(isKeyboardNavigation()).toBe(true);
    });
});
