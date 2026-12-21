/**
 * Keys that move the focus. Other keys (e.g. shortcuts) do not count: the focus-visible polyfill class is added
 * on any key press, also after a mouse click.
 */
const NAVIGATION_KEYS = new Set([ 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End' ]);

/**
 * Fields where arrows, Home and End edit the value or move the caret instead of the focus. Radio groups move the focus.
 */
const EDITABLE_SELECTOR = 'input:not([type="radio"]), textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * Starts as true, like the polyfill: screen reader cursors can move the focus with no key event on the page.
 */
let keyboardNavigation = true;

if (typeof document !== 'undefined') {
    document.addEventListener('keydown', e => {
        if (!NAVIGATION_KEYS.has(e.key) || e.altKey || e.ctrlKey || e.metaKey) {
            return;
        }

        if (e.key === 'Tab' || !(e.target instanceof Element && e.target.closest(EDITABLE_SELECTOR))) {
            keyboardNavigation = true;
        }
    }, true);
    document.addEventListener('pointerdown', () => {
        keyboardNavigation = false;
    }, true);
}

/**
 * Returns true unless a pointer was used after the last navigation key.
 *
 * @returns {boolean}
 */
export function isKeyboardNavigation() {
    return keyboardNavigation;
}
