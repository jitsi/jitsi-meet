import { UI_SECOND_SCREEN_ID_PREFIX } from './constants';
import { ISecondScreenEntry } from './types';

/**
 * Computes the column and row counts for a gallery grid that stays roughly
 * square without exceeding {@code maxColumns}.
 *
 * @param {number} count - The number of participants to lay out.
 * @param {number} maxColumns - The maximum number of columns allowed.
 * @returns {Object} The grid dimensions as { columns, rows }.
 */
export function getGalleryGridDimensions(count: number, maxColumns: number): { columns: number; rows: number; } {
    if (count <= 0) {
        return { columns: 1, rows: 1 };
    }

    const columns = Math.min(Math.ceil(Math.sqrt(count)), maxColumns, count);
    const rows = Math.ceil(count / columns);

    return { columns, rows };
}

/**
 * The indices of the screens the meeting window is not on, in the order the
 * Window Management API reports them.
 *
 * @param {ScreenDetails} details - The screen details.
 * @returns {number[]}
 */
export function getExternalScreenIndices(details: ScreenDetails): number[] {
    const { currentScreen } = details;

    return details.screens
        .map((screen, index) => ({ screen,
            index }))
        .filter(({ screen }) => screen.left !== currentScreen.left || screen.top !== currentScreen.top)
        .map(({ index }) => index);
}

/**
 * Mints a fresh id for a window opened by an in-app trigger.
 *
 * @param {Object} screens - The second-screen entries.
 * @returns {string}
 */
export function mintSecondScreenId(screens: { [id: string]: ISecondScreenEntry; }): string {
    let n = 0;

    while (screens[`${UI_SECOND_SCREEN_ID_PREFIX}${n}`]) {
        n++;
    }

    return `${UI_SECOND_SCREEN_ID_PREFIX}${n}`;
}

/**
 * Picks the target screen for a second-screen window: the requested index if
 * present, otherwise the first external screen, falling back to the current
 * screen.
 *
 * @param {ScreenDetails} details - The screen details.
 * @param {number} screenId - Optional target screen index.
 * @returns {ScreenDetailed}
 */
export function getTargetScreen(details: ScreenDetails, screenId?: number): ScreenDetailed {
    return (typeof screenId === 'number' && details.screens[screenId])
        || details.screens.find(s => s.left !== details.currentScreen.left || s.top !== details.currentScreen.top)
        || details.currentScreen;
}

/**
 * Computes the {@code window.open} features string, placing the window on a
 * physical screen via the Window Management API.
 *
 * @param {ScreenDetails} details - The screen details.
 * @param {number} screenId - Optional target screen index.
 * @returns {string}
 */
export function computeFeatures(details: ScreenDetails, screenId?: number): string {
    const target = getTargetScreen(details, screenId);

    // No avail* offsets: the window is auto-fullscreened, so the full screen bounds are what matter.
    return `popup,left=${target.left},top=${target.top},width=${target.width},height=${target.height}`;
}

/**
 * Moves an already-open second-screen window onto its target screen.
 *
 * @param {Window} win - The window to place.
 * @param {ScreenDetails} details - The screen details.
 * @param {number} screenId - Optional target screen index.
 * @returns {void}
 */
export function placeSecondScreenWindow(win: Window, details: ScreenDetails, screenId?: number) {
    const target = getTargetScreen(details, screenId);

    win.moveTo(target.left, target.top);
    win.resizeTo(target.width, target.height);
}
