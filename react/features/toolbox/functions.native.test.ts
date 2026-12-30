import { describe, expect, it, vi } from 'vitest';

import { NATIVE_THRESHOLDS, NATIVE_TOOLBAR_BUTTONS } from './constants';
import { getVisibleNativeButtons } from './functions.native';

vi.mock('../base/react/Platform', () => ({ default: { OS: 'android' } }));
vi.mock('../base/devices/functions.native', () => ({}));
vi.mock('../base/flags/functions', () => ({}));
vi.mock('../base/jwt/functions', () => ({}));
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../base/tracks/functions.native', () => ({}));
vi.mock('../visitors/functions', () => ({}));

const allButtons = Object.fromEntries(NATIVE_TOOLBAR_BUTTONS.map(key => [ key, {
    Content: () => null,
    group: 0,
    key
} ]));

function getButtons(clientWidth: number, toolbarButtons = NATIVE_TOOLBAR_BUTTONS) {
    const { compact, mainMenuButtons, overflowMenuButtons } = getVisibleNativeButtons({
        allButtons,
        clientWidth,
        iAmVisitor: false,
        mainToolbarButtonsThresholds: NATIVE_THRESHOLDS,
        toolbarButtons
    });

    return {
        compact,
        main: mainMenuButtons.map(button => button.key),
        overflow: overflowMenuButtons.map(button => button.key)
    };
}

describe('Android toolbar', () => {
    it.each([ 340, 360, 411, 440 ])('shows Raise hand at %i dp', width => {
        const { main, overflow } = getButtons(width);

        expect(main).toEqual([ 'microphone', 'camera', 'chat', 'raisehand', 'overflowmenu', 'hangup' ]);
        expect(overflow).not.toContain('raisehand');
    });

    it.each([ 280, 320, 339, 339.5 ])('keeps Raise hand reachable in overflow at %s dp', width => {
        const { main, overflow } = getButtons(width);

        expect(main).toContain('overflowmenu');
        expect(overflow).toContain('raisehand');
    });

    it.each([ 280, 303 ])('uses the missing More slot for Raise hand at %i dp on Framatalk', width => {
        const { main, overflow } = getButtons(width, NATIVE_TOOLBAR_BUTTONS.filter(key => key !== 'overflowmenu'));

        expect(main).toEqual(width === 280
            ? [ 'microphone', 'camera', 'raisehand', 'hangup' ]
            : [ 'microphone', 'camera', 'chat', 'raisehand', 'hangup' ]);
        expect(overflow).not.toContain('raisehand');
    });

    it.each([ 304, 320, 339 ])('fits screen sharing and Raise hand at %i dp on Framatalk', width => {
        const { compact, main, overflow } = getButtons(width,
            NATIVE_TOOLBAR_BUTTONS.filter(key => key !== 'overflowmenu'));

        expect(compact).toBe(true);
        expect(main).toEqual([ 'microphone', 'camera', 'chat', 'desktop', 'raisehand', 'hangup' ]);
        expect(overflow).toEqual([ 'tileview' ]);
    });

    it('respects the toolbar configuration when both More and Raise hand are omitted', () => {
        const { main } = getButtons(320, [ 'microphone', 'camera', 'chat', 'desktop', 'hangup' ]);

        expect(main).toEqual([ 'microphone', 'camera', 'chat', 'desktop', 'hangup' ]);
    });

    it('keeps the last overflow item in the menu when a seventh button would exceed the width', () => {
        const { main, overflow } = getButtons(360, NATIVE_TOOLBAR_BUTTONS.filter(key => key !== 'desktop'));

        expect(main).toHaveLength(6);
        expect(overflow).toEqual([ 'tileview' ]);
    });

    it('respects a disabled Raise hand button', () => {
        const { main, overflow } = getButtons(360, NATIVE_TOOLBAR_BUTTONS.filter(key => key !== 'raisehand'));

        expect([ ...main, ...overflow ]).not.toContain('raisehand');
    });

    it('keeps all eight buttons on wide screens', () => {
        expect(getButtons(720).main).toHaveLength(8);
    });
});
