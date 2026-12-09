// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';

import { isKeyboardNavigation } from './keyboardNavigation.web';

const keydown = (key: string, init: KeyboardEventInit = {}) =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key, ...init }));
const pointerdown = () => document.dispatchEvent(new Event('pointerdown'));

describe('isKeyboardNavigation', () => {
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
});
