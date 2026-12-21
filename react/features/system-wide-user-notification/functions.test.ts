// @vitest-environment happy-dom
import { jitsiLocalStorage } from '@jitsi/js-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import i18next from '../base/i18n/i18next';

import { SYSTEM_WIDE_USER_NOTIFICATION_KEYS } from './constants';
import {
    addLabelsToLanguageBundles,
    getSystemWideUserNotification,
    getTextKeys,
    hide,
    isHidden
} from './functions';

vi.mock('../base/i18n/i18next', () => ({
    default: {
        addResourceBundle: vi.fn()
    }
}));

describe('System Wide User Notification Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        jitsiLocalStorage.clear();
    });

    describe('getSystemWideUserNotification', () => {
        it('returns config when both url and labels are set', () => {
            const config = { url: 'https://example.com', labels: {} };
            const state = {
                'features/base/config': {
                    systemWideUserNotification: config
                }
            } as unknown as IReduxState;

            expect(getSystemWideUserNotification(state)).toBe(config);
        });

        it('returns undefined when config, url, or labels is missing', () => {
            expect(getSystemWideUserNotification({
                'features/base/config': {}
            } as unknown as IReduxState)).toBeUndefined();

            expect(getSystemWideUserNotification({
                'features/base/config': {
                    systemWideUserNotification: { labels: {} }
                }
            } as unknown as IReduxState)).toBeUndefined();

            expect(getSystemWideUserNotification({
                'features/base/config': {
                    systemWideUserNotification: { url: 'https://example.com' }
                }
            } as unknown as IReduxState)).toBeUndefined();
        });
    });

    describe('getTextKeys', () => {
        it('returns undefined titleKey and descriptionKey when no language has that text, while keeping button keys', () => {
            expect(getTextKeys({
                url: 'https://example.com',
                labels: {
                    en: {}
                }
            })).toStrictEqual({
                buttonKey: SYSTEM_WIDE_USER_NOTIFICATION_KEYS.button,
                descriptionKey: undefined,
                dontShowAgainKey: SYSTEM_WIDE_USER_NOTIFICATION_KEYS.dontShowAgain,
                titleKey: undefined
            });
        });

        it('returns titleKey and descriptionKey when at least one language provides them', () => {
            expect(getTextKeys({
                url: 'https://example.com',
                labels: {
                    en: { title: 'Title' },
                    fr: { description: 'Desc' }
                }
            })).toStrictEqual({
                buttonKey: SYSTEM_WIDE_USER_NOTIFICATION_KEYS.button,
                descriptionKey: SYSTEM_WIDE_USER_NOTIFICATION_KEYS.description,
                dontShowAgainKey: SYSTEM_WIDE_USER_NOTIFICATION_KEYS.dontShowAgain,
                titleKey: SYSTEM_WIDE_USER_NOTIFICATION_KEYS.title
            });
        });
    });

    describe('addLabelsToLanguageBundles', () => {
        it('calls i18next.addResourceBundle for each language with the main namespace', () => {
            const enLabels = { title: 'Title' };
            const deLabels = { title: 'Titel' };

            addLabelsToLanguageBundles({
                url: 'https://example.com',
                labels: {
                    en: enLabels,
                    de: deLabels
                }
            });

            expect(i18next.addResourceBundle).toHaveBeenCalledTimes(2);
            expect(i18next.addResourceBundle).toHaveBeenCalledWith(
                'en',
                'main',
                { systemWideUserNotification: enLabels },
                true,
                true
            );
            expect(i18next.addResourceBundle).toHaveBeenCalledWith(
                'de',
                'main',
                { systemWideUserNotification: deLabels },
                true,
                true
            );
        });
    });

    describe('hide and isHidden', () => {
        it('keeps a hidden notification hidden and shows it again when its id changes', () => {
            const configV1 = { id: 'notif-1', url: 'https://example.com', labels: {} };
            const configV2 = { id: 'notif-2', url: 'https://example.com', labels: {} };

            expect(isHidden(configV1)).toBe(false);

            hide(configV1);

            expect(isHidden(configV1)).toBe(true);
            expect(isHidden(configV2)).toBe(false);
        });

        it('uses url when id is not set', () => {
            const configA = { url: 'https://example.com/a', labels: {} };
            const configB = { url: 'https://example.com/b', labels: {} };

            hide(configA);

            expect(isHidden(configA)).toBe(true);
            expect(isHidden(configB)).toBe(false);
        });
    });
});
