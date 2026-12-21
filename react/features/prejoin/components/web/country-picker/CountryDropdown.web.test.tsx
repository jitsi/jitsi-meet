// @vitest-environment happy-dom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import CountryDropdown from './CountryDropdown';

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
            return { t: (key: string) => key };
        }
    };
});

vi.mock('../../../utils', () => {
    return {
        countries: [
            { code: 'in',
                dialCode: '91',
                name: 'India' },
            { code: 'de',
                dialCode: '49',
                name: 'Germany' },
            { code: 'us',
                dialCode: '1',
                name: 'United States' }
        ]
    };
});

const noop = () => { /* no-op */ };

describe('CountryDropdown', () => {
    let container: HTMLDivElement;

    beforeEach(() => {
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    const render = (selectedCode?: string, focusActive = false) => {
        act(() => {
            createRoot(container).render(
                <CountryDropdown
                    focusActive = { focusActive }
                    onEntryClick = { noop }
                    selectedCode = { selectedCode } />
            );
        });

        const listbox = container.querySelector('[role="listbox"]') as HTMLDivElement;

        return {
            listbox,
            rows: Array.from(listbox.querySelectorAll('[role="option"]')) as HTMLButtonElement[],
            press: (key: string) => act(() => {
                listbox.dispatchEvent(new KeyboardEvent('keydown', {
                    bubbles: true,
                    cancelable: true,
                    key
                }));
            })
        };
    };

    it('exposes the rows as a listbox of options', () => {
        const { listbox, rows } = render();

        expect(listbox).not.toBeNull();
        expect(rows).toHaveLength(3);
    });

    it('holds a single tab stop, so Tab does not walk every country', () => {
        const { rows } = render();

        expect(rows.filter(row => row.tabIndex === 0)).toHaveLength(1);
    });

    it('starts on the country the picker already holds', () => {
        const { rows } = render('de');

        expect(rows[1].tabIndex).toBe(0);
        expect(rows[1].getAttribute('aria-selected')).toBe('true');
    });

    it('leaves the focus alone until the popover focus lock has settled', () => {
        const { rows } = render('de');

        expect(document.activeElement).not.toBe(rows[1]);
    });

    it('takes the focus to the active row once the lock has settled', () => {
        const { rows } = render('de', true);

        expect(document.activeElement).toBe(rows[1]);
    });

    it('falls back to the first row when the selected country is unknown', () => {
        const { rows } = render('zz');

        expect(rows[0].tabIndex).toBe(0);
    });

    it('moves the active row with ArrowDown and ArrowUp', () => {
        const { rows, press } = render('in');

        press('ArrowDown');
        expect(rows[1].tabIndex).toBe(0);
        expect(document.activeElement).toBe(rows[1]);

        press('ArrowUp');
        expect(rows[0].tabIndex).toBe(0);
        expect(document.activeElement).toBe(rows[0]);
    });

    it('stops at the ends of the list rather than wrapping', () => {
        const { rows, press } = render('in');

        press('ArrowUp');
        expect(rows[0].tabIndex).toBe(0);

        press('End');
        press('ArrowDown');
        expect(rows[2].tabIndex).toBe(0);
    });

    it('jumps to the first and last row with Home and End', () => {
        const { rows, press } = render('in');

        press('End');
        expect(rows[2].tabIndex).toBe(0);

        press('Home');
        expect(rows[0].tabIndex).toBe(0);
    });

    it('leaves other keys to the browser, so Escape still closes the popover', () => {
        const { listbox } = render('in');
        const event = new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: 'Escape'
        });

        act(() => {
            listbox.dispatchEvent(event);
        });

        expect(event.defaultPrevented).toBe(false);
    });

    it('marks only the selected country, not the active one', () => {
        const { rows, press } = render('in');

        press('ArrowDown');

        expect(rows[0].getAttribute('aria-selected')).toBe('true');
        expect(rows[1].getAttribute('aria-selected')).toBe('false');
    });
});
