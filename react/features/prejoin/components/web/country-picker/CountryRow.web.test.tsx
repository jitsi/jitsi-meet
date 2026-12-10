import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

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
                cx: (...args: any[]) => args.filter(Boolean).join(' ')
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
    const html = () => renderToStaticMarkup(
        <CountryRow
            country = { country }
            onEntryClick = { noop } />
    );

    it('renders a button so the row can be reached and activated with a keyboard', () => {
        expect(html()).toContain('<button class="container" type="button">');
    });

    it('still shows the country name and its dial code', () => {
        expect(html()).toContain('India (+91)');
    });
});
