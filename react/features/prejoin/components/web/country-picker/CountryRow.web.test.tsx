// @vitest-environment happy-dom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import CountryRow from './CountryRow';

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

const country = {
    code: 'in',
    dialCode: '91',
    name: 'India'
};

const noop = () => { /* no-op */ };

describe('CountryRow', () => {
    let container: HTMLDivElement;

    beforeEach(() => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    const render = (props: Partial<React.ComponentProps<typeof CountryRow>> = {}) => {
        act(() => {
            createRoot(container).render(
                <CountryRow
                    country = { country }
                    onEntryClick = { noop }
                    selected = { false }
                    tabIndex = { 0 }
                    { ...props } />
            );
        });

        return container.querySelector('button[type="button"]') as HTMLButtonElement;
    };

    it('renders a button so the row can be activated with a keyboard', () => {
        expect(render()).not.toBeNull();
    });

    it('calls onEntryClick with the country when the row is activated', () => {
        const onEntryClick = vi.fn();
        const row = render({ onEntryClick });

        act(() => {
            row.click();
        });

        expect(onEntryClick).toHaveBeenCalledWith(country);
    });

    it('is an option of the listbox and reports whether it is the selected one', () => {
        expect(render().getAttribute('role')).toBe('option');
        expect(render({ selected: false }).getAttribute('aria-selected')).toBe('false');
        expect(render({ selected: true }).getAttribute('aria-selected')).toBe('true');
    });

    it('leaves the tab order when it is not the active row', () => {
        expect(render({ tabIndex: -1 }).tabIndex).toBe(-1);
        expect(render({ tabIndex: 0 }).tabIndex).toBe(0);
    });

    it('contains only phrasing content, so the button stays valid HTML', () => {
        expect(render().querySelector('div')).toBeNull();
    });

    it('still shows the country name and its dial code', () => {
        expect(render().textContent).toContain('India (+91)');
    });
});
