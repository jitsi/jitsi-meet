// @vitest-environment happy-dom
import React from 'react';
import { flushSync } from 'react-dom';
import { Root, createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CountryPicker from './CountryPicker';

vi.mock('react-i18next', () => {
    return {
        useTranslation: () => {
            return { t: (key: string) => key };
        }
    };
});
vi.mock('tss-react/mui', () => {
    return {
        makeStyles: () => () => () => {
            return { classes: {} };
        }
    };
});
vi.mock('../../../../base/popover/components/Popover.web', () => {
    return { default: ({ children }: { children: React.ReactNode; }) => <div>{ children }</div> };
});
vi.mock('../../../actions.web', () => {
    return {
        setDialOutCountry: vi.fn(),
        setDialOutNumber: vi.fn()
    };
});
vi.mock('../../../functions', () => {
    return {
        getDialOutCountry: () => {
            return {
                code: 'us',
                dialCode: '1',
                name: 'United States'
            };
        },
        getDialOutNumber: () => '5550100'
    };
});
vi.mock('./CountryDropdown', () => {
    return { default: () => null };
});
vi.mock('./CountrySelector', () => {
    return { default: () => <button type = 'button' /> };
});

describe('CountryPicker', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        flushSync(() => root.render(
            <Provider store = { createStore(() => ({})) }>
                <CountryPicker />
            </Provider>
        ));
    });

    afterEach(() => {
        root.unmount();
        container.remove();
    });

    it('names the phone number field', () => {
        const input = container.querySelector('input');

        expect(input?.value).toBe('5550100');
        expect(input?.getAttribute('aria-label')).toBe('prejoin.callMeAtNumber');
    });
});
