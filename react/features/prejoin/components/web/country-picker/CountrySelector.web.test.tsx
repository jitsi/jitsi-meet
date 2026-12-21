// @vitest-environment happy-dom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import CountrySelector from './CountrySelector';

vi.mock('tss-react/mui', () => {
    return {
        makeStyles: () => () => () => {
            return {
                classes: {
                    container: 'container',
                    flag: 'flag',
                    text: 'text'
                },
                cx: (...args: Array<string | false | undefined>) => args.filter(Boolean).join(' ')
            };
        }
    };
});

vi.mock('react-i18next', () => {
    return {
        useTranslation: () => {
            return {
                t: (key: string, opts?: { dialCode: string; }) => `${key}:${opts?.dialCode ?? ''}`
            };
        }
    };
});

vi.mock('../../../../base/icons/components/Icon', () => {
    return { default: () => null };
});

const country = {
    code: 'in',
    dialCode: '91',
    name: 'India'
};

const noop = () => { /* no-op */ };

describe('CountrySelector', () => {
    let container: HTMLDivElement;

    beforeEach(() => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    const render = (expanded = false, onClick: () => void = noop) => {
        act(() => {
            createRoot(container).render(
                <CountrySelector
                    country = { country }
                    expanded = { expanded }
                    onClick = { onClick } />
            );
        });

        return container.querySelector('button[type="button"]') as HTMLButtonElement;
    };

    it('renders a button so Tab reaches the trigger', () => {
        expect(render()).not.toBeNull();
    });

    it('calls onClick when the trigger is activated', () => {
        const onClick = vi.fn();
        const trigger = render(false, onClick);

        act(() => {
            trigger.click();
        });

        expect(onClick).toHaveBeenCalled();
    });

    it('tells assistive technology that it opens a listbox', () => {
        expect(render().getAttribute('aria-haspopup')).toBe('listbox');
    });

    it('reports the open state of the dropdown', () => {
        expect(render(false).getAttribute('aria-expanded')).toBe('false');
        expect(render(true).getAttribute('aria-expanded')).toBe('true');
    });

    it('names the control, since the dial code alone does not say what it is', () => {
        expect(render().getAttribute('aria-label')).toBe('prejoin.countryCode:91');
    });

    it('contains only phrasing content, so the button stays valid HTML', () => {
        expect(render().querySelector('div')).toBeNull();
    });

    it('still shows the dial code', () => {
        expect(render().textContent).toContain('+91');
    });
});
