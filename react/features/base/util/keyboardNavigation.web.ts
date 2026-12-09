/**
 * Keys that move the focus. Other keys (e.g. shortcuts) do not count: the focus-visible polyfill class is added
 * on any key press, also after a mouse click.
 */
const NAVIGATION_KEYS = new Set([ 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End' ]);

/**
 * Starts as true, like the polyfill: screen reader cursors can move the focus with no key event on the page.
 */
let keyboardNavigation = true;

if (typeof document !== 'undefined') {
    document.addEventListener('keydown', e => {
        if (NAVIGATION_KEYS.has(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey) {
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
