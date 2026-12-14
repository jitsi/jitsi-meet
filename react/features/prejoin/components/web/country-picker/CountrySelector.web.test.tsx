import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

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
                cx: (...args: any[]) => args.filter(Boolean).join(' ')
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
    const html = (expanded: boolean) => renderToStaticMarkup(
        <CountrySelector
            country = { country }
            expanded = { expanded }
            onClick = { noop } />
    );

    it('renders a button so Tab reaches the trigger', () => {
        expect(html(false)).toContain('<button');
        expect(html(false)).toContain('type="button"');
    });

    it('tells assistive technology that it opens a popup', () => {
        expect(html(false)).toContain('aria-haspopup="true"');
    });

    it('reports the open state of the dropdown', () => {
        expect(html(false)).toContain('aria-expanded="false"');
        expect(html(true)).toContain('aria-expanded="true"');
    });

    it('still shows the dial code', () => {
        expect(html(false)).toContain('+91');
    });
});
