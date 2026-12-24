export type TabFocusDirection = 'first' | 'last';

export const TOOLBAR_TIMEOUT = 4000;

const FOCUSABLE_CONTROL_SELECTOR = '[role="button"][tabindex="0"]';

/**
 * Blurs the currently active element if it resides inside the given toolbar.
 *
 * @param {HTMLElement | null} toolbar - The toolbar root element.
 * @returns {void}
 */
export function blurToolbarControl(toolbar: HTMLElement | null): void {
    const ownerDoc = toolbar?.ownerDocument;
    const ownerWindow = ownerDoc?.defaultView as { HTMLElement?: typeof HTMLElement; } | null;
    const HTMLElementCtor = ownerWindow?.HTMLElement ?? HTMLElement;
    const active = ownerDoc?.activeElement;

    if (toolbar && active instanceof HTMLElementCtor && toolbar.contains(active)) {
        active.blur();
    }
}

/**
 * Resolves the toolbar control element that contains {@code target}, or {@code null} if none.
 *
 * @param {HTMLElement | null} toolbar - The toolbar root element.
 * @param {EventTarget | null} target - The event target from a focus event.
 * @returns {HTMLElement | null}
 */
export function getToolbarControlFromTarget(
        toolbar: HTMLElement | null,
        target: EventTarget | null
): HTMLElement | null {
    const ownerWindow = toolbar?.ownerDocument.defaultView as {
        Element?: typeof Element;
        HTMLElement?: typeof HTMLElement;
    } | null;
    const ElementCtor = ownerWindow?.Element ?? Element;
    const HTMLElementCtor = ownerWindow?.HTMLElement ?? HTMLElement;

    if (!toolbar || !(target instanceof ElementCtor)) {
        return null;
    }

    const control = target.closest(FOCUSABLE_CONTROL_SELECTOR);

    return control instanceof HTMLElementCtor && toolbar.contains(control) ? control : null;
}

/**
 * Focuses the last selected control if still in the toolbar, or falls back to the first/last control.
 *
 * @param {HTMLElement | null} toolbar - The toolbar root element.
 * @param {TabFocusDirection} direction - Fallback direction when no prior control was focused.
 * @param {HTMLElement | null} [lastFocused] - The control last focused while the toolbar was visible.
 * @returns {void}
 */
export function focusToolbarControl(
        toolbar: HTMLElement | null,
        direction: TabFocusDirection,
        lastFocused?: HTMLElement | null
): void {
    if (lastFocused && lastFocused.isConnected && toolbar?.contains(lastFocused)) {
        lastFocused.focus();

        return;
    }

    const controls = toolbar?.querySelectorAll<HTMLElement>(FOCUSABLE_CONTROL_SELECTOR);

    if (!controls?.length) {
        return;
    }

    const target = direction === 'last' ? controls[controls.length - 1] : controls[0];

    target.focus();
}

/**
 * Returns which toolbar control should be focused when {@code Tab} or {@code Shift+Tab} is pressed
 * while the toolbar is hidden, or {@code null} if normal tab handling should proceed.
 *
 * @param {KeyboardEvent} event - The keydown event.
 * @param {boolean} toolbarVisible - Whether the toolbar is currently visible.
 * @returns {TabFocusDirection | null}
 */
export function getTabFocusDirection(event: KeyboardEvent, toolbarVisible: boolean): TabFocusDirection | null {
    if (toolbarVisible || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) {
        return null;
    }

    return event.shiftKey ? 'last' : 'first';
}
