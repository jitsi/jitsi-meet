// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getContextMenuStyle, getPopoverTrigger, setPopoverTrigger } from './functions.web';

const createBounds = (x: number, y: number, width: number, height: number) => ({
    height,
    width,
    x,
    y
}) as DOMRect;

describe('base/popover/functions.web', () => {
    describe('getContextMenuStyle', () => {
        const trigger = createBounds(400, 300, 40, 20);
        const dialog = createBounds(0, 0, 200, 100);

        beforeEach(() => {
            vi.stubGlobal('innerWidth', 1000);
            vi.stubGlobal('innerHeight', 800);
        });

        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it.each([
            [ 'top', { bottom: '500px', right: '480px' } ],
            [ 'top-start', { bottom: '500px', right: '594px' } ],
            [ 'top-end', { bottom: '500px', left: '434px' } ],
            [ 'bottom', { right: '480px', top: '320px' } ],
            [ 'bottom-start', { right: '594px', top: '320px' } ],
            [ 'bottom-end', { left: '434px', top: '320px' } ],
            [ 'left', { bottom: '440px', right: '600px' } ],
            [ 'left-start', { right: '600px', top: '300px' } ],
            [ 'left-end', { bottom: '480px', right: '600px' } ],
            [ 'right', { bottom: '440px', left: '440px' } ],
            [ 'right-start', { left: '440px', top: '300px' } ],
            [ 'right-end', { bottom: '480px', left: '440px' } ]
        ])('positions the menu for %s', (position, expected) => {
            expect(getContextMenuStyle(trigger, dialog, position)).toStrictEqual({
                position: 'fixed',
                ...expected
            });
        });

        it('falls back to left-end for an unknown position', () => {
            expect(getContextMenuStyle(trigger, dialog, 'unknown'))
                .toStrictEqual(getContextMenuStyle(trigger, dialog, 'left-end'));
        });

        it.each([ 'left-start', 'right-start' ])('keeps the menu above the bottom edge for %s', position => {
            const lowTrigger = createBounds(400, 750, 40, 20);

            expect(getContextMenuStyle(lowTrigger, dialog, position)).toHaveProperty('top', '680px');
        });

        it.each([ 'left-end', 'right-end' ])('keeps the menu below the top edge for %s', position => {
            const highTrigger = createBounds(400, 10, 40, 20);

            expect(getContextMenuStyle(highTrigger, dialog, position)).toHaveProperty('bottom', '700px');
        });
    });

    describe('getPopoverTrigger', () => {
        const createPopover = (triggerHtml: string) => {
            const portal = document.createElement('div');
            const wrapper = document.createElement('div');

            portal.innerHTML = '<div><span></span></div>';
            wrapper.innerHTML = triggerHtml;

            return {
                content: portal.querySelector('span'),
                portal,
                trigger: wrapper.firstElementChild as HTMLElement
            };
        };

        it.each([
            '<button></button>',
            '<div tabindex="0"></div>'
        ])('returns the focusable trigger %s for nested content', html => {
            const { content, portal, trigger } = createPopover(html);

            setPopoverTrigger(portal, trigger);

            expect(getPopoverTrigger(content)).toBe(trigger);
            expect(getPopoverTrigger(portal)).toBe(trigger);
        });

        it('returns the first focusable descendant of a trigger which is not focusable', () => {
            const { content, portal, trigger }
                = createPopover('<div tabindex="-1"><i tabindex="-1"></i><i tabindex="0"></i><button></button></div>');

            setPopoverTrigger(portal, trigger);

            expect(getPopoverTrigger(content)).toBe(trigger.children[1]);
        });

        it('returns undefined when nothing in the trigger is focusable', () => {
            const { content, portal, trigger } = createPopover('<div><span></span></div>');

            setPopoverTrigger(portal, trigger);

            expect(getPopoverTrigger(content)).toBeUndefined();
        });

        it.each([ undefined, null ])('forgets the trigger when it is set to %s', cleared => {
            const { content, portal, trigger } = createPopover('<button></button>');

            setPopoverTrigger(portal, trigger);
            setPopoverTrigger(portal, cleared);

            expect(getPopoverTrigger(content)).toBeUndefined();
        });

        it('returns undefined for a missing element or one outside of a popover', () => {
            expect(getPopoverTrigger()).toBeUndefined();
            expect(getPopoverTrigger(null)).toBeUndefined();
            expect(getPopoverTrigger(document.createElement('div'))).toBeUndefined();
        });
    });
});
