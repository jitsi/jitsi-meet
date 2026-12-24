// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { isComposingKeyEvent, operatesWithEnterKey } from './functions.web';

const element = (html: string) => {
    const host = document.createElement('div');

    host.innerHTML = html;

    return host.firstElementChild as Element;
};

describe('isComposingKeyEvent', () => {
    it.each([
        [ { isComposing: true }, true ],
        [ { keyCode: 229 }, true ],
        [ { keyCode: 13 }, false ]
    ])('checks a native event with %o', (init, expected) => {
        expect(isComposingKeyEvent(new KeyboardEvent('keydown', { ...init, key: 'Enter' }))).toBe(expected);
    });
});

describe('operatesWithEnterKey', () => {
    it('reports the elements that act on Enter themselves', () => {
        expect(operatesWithEnterKey(element('<a href="#">link</a>'))).toBe(true);
        expect(operatesWithEnterKey(element('<select></select>'))).toBe(true);
        expect(operatesWithEnterKey(element('<textarea></textarea>'))).toBe(true);
        expect(operatesWithEnterKey(element('<summary>x</summary>'))).toBe(true);
    });

    it('reports a native button, which clicks on Enter whatever role it carries', () => {
        expect(operatesWithEnterKey(element('<button type="button">x</button>'))).toBe(true);
        expect(operatesWithEnterKey(element('<button role="button">x</button>'))).toBe(true);
        expect(operatesWithEnterKey(element('<button role="option">x</button>'))).toBe(true);
    });

    it('leaves a plain input to submit the dialog', () => {
        expect(operatesWithEnterKey(element('<input type="text" />'))).toBe(false);
        expect(operatesWithEnterKey(element('<div role="button">x</div>'))).toBe(false);
    });
});
