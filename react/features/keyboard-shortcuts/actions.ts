import { batch } from 'react-redux';
import { AnyAction } from 'redux';

import { ACTION_SHORTCUT_PRESSED, ACTION_SHORTCUT_RELEASED, createShortcutEvent } from '../analytics/AnalyticsEvents';
import { sendAnalytics } from '../analytics/functions';
import { IStore } from '../app/types';
import { clickOnVideo } from '../filmstrip/actions.web';
import { openSettingsDialog } from '../settings/actions.web';
import { SETTINGS_TABS } from '../settings/constants';
import { iAmVisitor } from '../visitors/functions';

import {
    DISABLE_KEYBOARD_SHORTCUTS,
    ENABLE_KEYBOARD_SHORTCUTS,
    REGISTER_KEYBOARD_SHORTCUT,
    SET_CTRL_ALT_REACTION_SHORTCUTS_ENABLED,
    UNREGISTER_KEYBOARD_SHORTCUT
} from './actionTypes';
import { areKeyboardShortcutsEnabled, getKeyboardShortcuts } from './functions';
import logger from './logger';
import { IKeyboardShortcut } from './types';
import { getKeyboardKey, getPriorityFocusedElement, isPriorityElement } from './utils';

/**
 * Action to register a new shortcut.
 *
 * @param {IKeyboardShortcut} shortcut - The shortcut to register.
 * @returns {AnyAction}
*/
export const registerShortcut = (shortcut: IKeyboardShortcut): AnyAction => {
    return {
        type: REGISTER_KEYBOARD_SHORTCUT,
        shortcut
    };
};

/**
* Action to unregister a shortcut.
*
* @param {string} character - The character of the shortcut to unregister.
* @param {boolean} altKey - Whether the shortcut used altKey.
* @param {boolean} ctrlKey - Whether the shortcut used ctrlKey.
* @returns {AnyAction}
*/
export const unregisterShortcut = (character: string, altKey = false, ctrlKey = false): AnyAction => {
    return {
        alt: altKey,
        ctrl: ctrlKey,
        type: UNREGISTER_KEYBOARD_SHORTCUT,
        character
    };
};

/**
 * Sets whether Ctrl+Alt aliases for reaction shortcuts are enabled.
 *
 * @param {boolean} enabled - Whether the aliases should be enabled.
 * @returns {AnyAction}
 */
export const setCtrlAltReactionShortcutsEnabled = (enabled: boolean): AnyAction => {
    return {
        type: SET_CTRL_ALT_REACTION_SHORTCUTS_ENABLED,
        enabled
    };
};

/**
 * Action to enable keyboard shortcuts.
 *
 * @returns {AnyAction}
 */
export const enableKeyboardShortcuts = (): AnyAction => {
    return {
        type: ENABLE_KEYBOARD_SHORTCUTS
    };
};


/**
 * Action to enable keyboard shortcuts.
 *
 * @returns {AnyAction}
 */
export const disableKeyboardShortcuts = (): AnyAction => {
    return {
        type: DISABLE_KEYBOARD_SHORTCUTS
    };
};

type KeyHandler = ((e: KeyboardEvent) => void) | undefined;

let keyDownHandler: KeyHandler;
let keyUpHandler: KeyHandler;
let blurHandler: (() => void) | undefined;

/**
 * Initialise global shortcuts.
 * Global shortcuts are shortcuts for features that don't have a button or
 * link associated with the action. In other words they represent actions
 * triggered _only_ with a shortcut.
 *
 * @param {Function} dispatch - The redux dispatch function.
 * @returns {void}
 */
function initGlobalKeyboardShortcuts(dispatch: IStore['dispatch']) {
    batch(() => {
        dispatch(registerShortcut({
            character: '?',
            helpDescription: 'keyboardShortcuts.toggleShortcuts',
            handler: () => {
                sendAnalytics(createShortcutEvent('help'));
                dispatch(openSettingsDialog(SETTINGS_TABS.SHORTCUTS, false));
            }
        }));

        // register SPACE shortcut in two steps to insure visibility of help message
        dispatch(registerShortcut({
            character: ' ',
            helpCharacter: 'SPACE',
            helpDescription: 'keyboardShortcuts.pushToTalk',
            handler: () => {
                // Handled directly on the global handler.
            }
        }));

        dispatch(registerShortcut({
            character: '0',
            helpDescription: 'keyboardShortcuts.focusLocal',
            handler: () => {
                dispatch(clickOnVideo(0));
            }
        }));

        for (let num = 1; num < 10; num++) {
            dispatch(registerShortcut({
                character: `${num}`,
                helpCharacter: '1-9',
                helpDescription: 'keyboardShortcuts.focusRemote',
                handler: () => {
                    dispatch(clickOnVideo(num));
                }
            }));
        }
    });
}

/**
 * Unregisters global shortcuts.
 *
 * @param {Function} dispatch - The redux dispatch function.
 * @returns {void}
 */
function unregisterGlobalKeyboardShortcuts(dispatch: IStore['dispatch']) {
    batch(() => {
        dispatch(unregisterShortcut('?'));

        // register SPACE shortcut in two steps to insure visibility of help message
        dispatch(unregisterShortcut(' '));

        dispatch(unregisterShortcut('0'));

        for (let num = 1; num < 10; num++) {
            dispatch(unregisterShortcut(`${num}`));
        }
    });
}

/**
 * Initializes keyboard shortcuts.
 *
 * @returns {Function}
*/
export function initKeyboardShortcuts() {
    return (dispatch: IStore['dispatch'], getState: IStore['getState']) => {
        initGlobalKeyboardShortcuts(dispatch);

        const pttDelay = 50;
        let pttTimeout: number | undefined;

        // Used to chain the push to talk operations in order to fix an issue when on press we actually need to create
        // a new track and the release happens before the track is created. In this scenario the release is ignored.
        // The chaining would also prevent creating multiple new tracks if the space bar is pressed and released
        // multiple times before the new track creation finish.
        // TODO: Revisit the fix once we have better track management in LJM. It is possible that we would not need the
        // chaining at all.
        let mutePromise = Promise.resolve();

        // Whether the microphone was unmuted by a push to talk press which has not been released yet. Once set, the
        // release has to mute again whatever happened in between: the shortcuts may have been disabled or another
        // element may have taken the focus while the space bar was held.
        let pttActive = false;

        // The shortcut of every key which is held down, taken when the key was pressed. The shortcuts run on release,
        // but by then the modifiers may be released already (Ctrl+C would become C), and the key may have been pressed
        // in another tab or application.
        const pressedShortcuts = new Map<string, string>();

        const releasePushToTalk = () => {
            clearTimeout(pttTimeout);
            pttTimeout = undefined;

            if (!pttActive) {
                return;
            }

            pttActive = false;
            sendAnalytics(createShortcutEvent('push.to.talk', ACTION_SHORTCUT_RELEASED));
            logger.log('Talk shortcut released');
            mutePromise = mutePromise.then(() =>
                APP.conference.muteAudio(true).catch(() => { /* nothing to be done */ }));
        };

        keyUpHandler = (e: KeyboardEvent) => {
            const pressedKey = e.code || e.key;
            const shortcut = pressedShortcuts.get(pressedKey);

            pressedShortcuts.delete(pressedKey);

            // Don't use getKeyboardKey(), it adds a prefix when Ctrl or Alt is held. Some devices and tools send no usable
            // code for the space bar, so accept the key as well.
            if (pttActive && (e.code === 'Space' || e.key === ' ')) {
                clearTimeout(pttTimeout);
                pttTimeout = window.setTimeout(releasePushToTalk, pttDelay);
            }

            const state = getState();
            const enabled = areKeyboardShortcutsEnabled(state);
            const shortcuts = getKeyboardShortcuts(state);

            if (!enabled || getPriorityFocusedElement()) {
                return;
            }

            if (shortcut) {
                shortcuts.get(shortcut)?.handler(e);
            }
        };

        keyDownHandler = (e: KeyboardEvent) => {
            const state = getState();
            const enabled = areKeyboardShortcutsEnabled(state);

            if (!enabled) {
                return;
            }

            const focusedElement = getPriorityFocusedElement();
            const hasPriorityElement = Boolean(focusedElement) || isPriorityElement(e.target);
            const key = getKeyboardKey(e).toUpperCase();

            // No shortcut uses the Meta key (Windows or Command), those combinations belong to the system.
            if (!e.repeat && !e.metaKey && !hasPriorityElement) {
                pressedShortcuts.set(e.code || e.key, key);
            }

            if (iAmVisitor(state)) {
                return;
            }

            if (key === ' ' && !hasPriorityElement) {
                clearTimeout(pttTimeout);

                if (e.repeat) {
                    return;
                }

                pttActive = true;
                sendAnalytics(createShortcutEvent('push.to.talk', ACTION_SHORTCUT_PRESSED));
                logger.log('Talk shortcut pressed');
                mutePromise = mutePromise.then(() =>
                    APP.conference.muteAudio(false).catch(() => { /* nothing to be done */ }));
            } else if (key === 'ESCAPE') {
                focusedElement?.blur();
            }
        };

        // The window gets no keyup for a key released after it lost the focus (switching to another application or
        // tab, or clicking into an iframe), which would leave the microphone open, so end push to talk right away.
        blurHandler = () => {
            pressedShortcuts.clear();
            releasePushToTalk();
        };

        window.addEventListener('keyup', keyUpHandler);
        window.addEventListener('keydown', keyDownHandler);
        window.addEventListener('blur', blurHandler);
    };
}

/**
 * Unregisters the global shortcuts and removes the global keyboard listeners.
 *
 * @returns {Function}
 */
export function disposeKeyboardShortcuts() {
    return (dispatch: IStore['dispatch']) => {
        // The components that are registering shortcut should take care of unregistering them.
        unregisterGlobalKeyboardShortcuts(dispatch);

        // End a pending push to talk: its release cannot be handled once the listeners are removed.
        blurHandler?.();

        keyUpHandler && window.removeEventListener('keyup', keyUpHandler);
        keyDownHandler && window.removeEventListener('keydown', keyDownHandler);
        blurHandler && window.removeEventListener('blur', blurHandler);
        keyDownHandler = keyUpHandler = blurHandler = undefined;
    };
}
