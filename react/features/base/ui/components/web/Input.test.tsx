// @vitest-environment happy-dom
import React, { ReactElement } from 'react';
import { Root, createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => {
    return {
        useTranslation: () => {
            return {
                t: (key: string) => key
            };
        }
    };
});

vi.mock('tss-react/mui', () => {
    return {
        makeStyles: () => () => () => {
            return {
                classes: {
                    bottomLabel: 'bottomLabel',
                    clearButton: 'clearButton',
                    fieldContainer: 'fieldContainer',
                    icon: 'icon',
                    iconClickable: 'iconClickable',
                    input: 'input',
                    inputContainer: 'inputContainer',
                    label: 'label'
                },
                cx: (...args: Array<string | false | undefined>) => args.filter(Boolean).join(' ')
            };
        }
    };
});

vi.mock('../../../icons/svg', () => {
    return {
        IconCloseCircle: () => null
    };
});

import Input from './Input';

// @types/react is still on 17, which does not declare act.
const { act } = React as unknown as { act: (callback: () => void) => void; };

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean; }).IS_REACT_ACT_ENVIRONMENT = true;

function IconGlyph(props: React.SVGProps<SVGSVGElement>) {
    return (
        <svg { ...props } />
    );
}

const onIconClick = vi.fn();

let container: HTMLDivElement;
let root: Root;

function renderInput(element: ReactElement) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
        root.render(element);
    });
}

afterEach(() => {
    act(() => {
        root.unmount();
    });
    container.remove();
});

describe('Input icon accessibility', () => {
    it('gives a clickable icon a button role, tab index and label', () => {
        renderInput(
            <Input
                icon = { IconGlyph }
                iconAccessibilityLabel = 'Open emoji picker'
                iconAriaExpanded = { false }
                iconClick = { onIconClick }
                id = 'field'
                value = '' />
        );

        const button = container.querySelector('[role="button"]');

        expect(button?.getAttribute('aria-label')).toBe('Open emoji picker');
        expect(button?.getAttribute('aria-expanded')).toBe('false');
        expect(button?.getAttribute('tabindex')).toBe('0');
    });

    it('keeps a non-clickable icon hidden from assistive tech', () => {
        renderInput(
            <Input
                icon = { IconGlyph }
                id = 'field'
                value = '' />
        );

        const icon = container.querySelector('.jitsi-icon');

        expect(container.querySelector('[role="button"]')).toBeNull();
        expect(icon?.getAttribute('tabindex')).toBeNull();
        expect(icon?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    });
});

describe('Input clear button', () => {
    // Feeds the new value back like the parent of a controlled input does.
    const onChange = vi.fn((value: string) => root.render(getSearchField(value)));

    function getSearchField(value: string) {
        return (
            <Input
                clearable = { true }
                id = 'field'
                onChange = { onChange }
                value = { value } />
        );
    }

    afterEach(() => {
        onChange.mockClear();
    });

    it('clears the input once and gives it the focus', () => {
        renderInput(getSearchField('Alice'));

        const input = container.querySelector('input');
        const button = container.querySelector<HTMLElement>('[aria-label="inputAction.deleteInput"]');

        button?.focus();
        expect(document.activeElement).toBe(button);
        act(() => button?.click());

        expect(onChange).toHaveBeenCalledTimes(1);
        expect(input?.value).toBe('');
        expect(container.querySelector('button')).toBeNull();
        expect(document.activeElement).toBe(input);
    });

    it('leaves Enter and Space to the native button', () => {
        renderInput(getSearchField('Alice'));

        const button = container.querySelector('button');

        [ 'Enter', ' ' ].forEach(key => {
            const event = new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key
            });

            act(() => {
                button?.dispatchEvent(event);
            });
            expect(event.defaultPrevented).toBe(false);
        });

        expect(onChange).not.toHaveBeenCalled();
    });

    it('does not submit an enclosing form when clearing the input', () => {
        const onSubmit = vi.fn((e: React.FormEvent<HTMLFormElement>) => e.preventDefault());

        renderInput(
            <form onSubmit = { onSubmit }>
                <Input
                    clearable = { true }
                    id = 'field'
                    onChange = { onChange }
                    value = 'Alice' />
            </form>
        );

        const button = container.querySelector('button');

        expect(button?.getAttribute('type')).toBe('button');

        act(() => {
            button?.click();
        });

        expect(onChange).toHaveBeenCalledWith('');
        expect(onSubmit).not.toHaveBeenCalled();
    });
});

describe('Input onChange', () => {
    it('calls the latest onChange handler after re-render', () => {
        const firstOnChange = vi.fn();
        const secondOnChange = vi.fn();

        renderInput(
            <Input
                id = 'field'
                onChange = { firstOnChange }
                value = '' />
        );

        act(() => {
            root.render(
                <Input
                    id = 'field'
                    onChange = { secondOnChange }
                    value = '' />
            );
        });

        const input = container.querySelector('input');
        const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

        act(() => {
            valueSetter?.call(input, 'hello');
            input?.dispatchEvent(new Event('input', { bubbles: true }));
        });

        expect(firstOnChange).not.toHaveBeenCalled();
        expect(secondOnChange).toHaveBeenCalledTimes(1);
        expect(secondOnChange).toHaveBeenCalledWith('hello');
    });
});
