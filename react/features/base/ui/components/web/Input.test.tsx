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

describe('Input icon accessibility', () => {
    let container: HTMLDivElement;
    let root: Root;

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
    });

    function renderInput(element: ReactElement) {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        act(() => {
            root.render(element);
        });
    }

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
