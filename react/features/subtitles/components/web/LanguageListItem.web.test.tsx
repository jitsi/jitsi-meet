import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import LanguageListItem from './LanguageListItem';

vi.mock('../../../base/icons/components/Icon', () => {
    return {
        default: () => React.createElement('span', { 'data-testid': 'check-icon' })
    };
});

vi.mock('tss-react/mui', () => {
    return {
        makeStyles: () => () => () => {
            return {
                classes: {
                    itemContainer: 'itemContainer',
                    iconWrapper: 'iconWrapper',
                    activeItemContainer: 'activeItemContainer'
                },
                cx: (...args: any[]) => args.filter(Boolean).join(' ')
            };
        }
    };
});

vi.mock('../../../base/i18n/functions', () => {
    const t = (key: string) => key;

    return {
        translate: (Component: React.ComponentType<any>) => (props: object) =>
            React.createElement(Component, {
                ...props,
                t
            })
    };
});

const noop = () => { /* no-op */ };

describe('LanguageListItem', () => {
    const render = (selected: boolean) => renderToStaticMarkup(
        <LanguageListItem
            lang = 'languages:en'
            onLanguageSelected = { noop }
            selected = { selected } />
    );

    it('renders a button so the row can be reached and activated with a keyboard', () => {
        const html = render(false);

        expect(html).toContain('<button');
        expect(html).toContain('type="button"');
    });

    it('reports its selected state through aria-pressed', () => {
        expect(render(true)).toContain('aria-pressed="true"');
        expect(render(false)).toContain('aria-pressed="false"');
    });
});
