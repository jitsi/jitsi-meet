import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { describe, expect, it, vi } from 'vitest';

import mainLang from '../../../../lang/main.json';

import NoMobileApp from './NoMobileApp.web';

vi.mock('../../analytics/AnalyticsEvents', () => {
    return {};
});
vi.mock('../../analytics/functions', () => {
    return {};
});
vi.mock('../../base/i18n/functions', () => {
    const t = (key: string, options?: { app?: string; }) => (options ? `${key}(${options.app})` : key);

    return {
        translate: (Component: React.ComponentType<any>) => (props: object) =>
            React.createElement(Component, {
                ...props,
                t
            })
    };
});

describe('NoMobileApp', () => {
    it('translates the title and passes the app name to the description', () => {
        const store = createStore(() => {
            return {
                'features/base/config': {
                    deeplinking: {
                        desktop: { appName: 'Jitsi Meet' }
                    }
                }
            };
        });
        const html = renderToStaticMarkup(
            <Provider store = { store }>
                <NoMobileApp />
            </Provider>
        );

        expect(html).toContain('deepLinking.noMobileAppTitle');
        expect(html).toContain('deepLinking.noMobileAppDescription(Jitsi Meet)');
        expect(html).not.toContain('Video chat isn&#x27;t available on mobile.');
    });

    it('has English strings for the page', () => {
        expect(mainLang.deepLinking.noMobileAppTitle).toBe('Video chat isn\'t available on mobile.');
        expect(mainLang.deepLinking.noMobileAppDescription).toContain('{{app}}');
    });
});
