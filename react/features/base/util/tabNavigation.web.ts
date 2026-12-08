/**
 * Whether the user moves the focus with Tab. The focus-visible polyfill class is not enough:
 * it is added on any key press, also after a mouse click.
 */
let tabNavigation = false;

if (typeof document !== 'undefined') {
    document.addEventListener('keydown', e => {
        if (e.key === 'Tab') {
            tabNavigation = true;
        }
    }, true);
    document.addEventListener('pointerdown', () => {
        tabNavigation = false;
    }, true);
}

/**
 * Returns true when the last focus move came from Tab and not from a pointer.
 *
 * @returns {boolean}
 */
export function isTabNavigation() {
    return tabNavigation;
}
