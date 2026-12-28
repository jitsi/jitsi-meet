// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
    mockCreateTranslationLink,
    mockIsSuboptimalBrowser,
    mockShowWarningNotification
} = vi.hoisted(() => ({
    mockCreateTranslationLink: vi.fn((url?: string) => ({ href: url })),
    mockIsSuboptimalBrowser: vi.fn(() => false),
    mockShowWarningNotification: vi.fn((props: any, timeout: string) => ({
        type: 'SHOW_WARNING_NOTIFICATION',
        props,
        timeout
    }))
}));

vi.mock('../base/environment/environment', () => ({
    isSuboptimalBrowser: mockIsSuboptimalBrowser
}));

vi.mock('../base/i18n/components/web/TranslationWithMarkup', () => ({
    default: 'TranslationWithMarkup'
}));

vi.mock('../base/i18n/functions', () => ({
    createTranslationLink: mockCreateTranslationLink
}));

vi.mock('../notifications/actions', () => ({
    showWarningNotification: mockShowWarningNotification
}));

import type { IReduxState } from '../app/types';
import { NOTIFICATION_TIMEOUT_TYPE } from '../notifications/constants';

import { IFRAME_DISABLED_TIMEOUT_MINUTES } from './constants';
import {
    arePollsDisabled,
    getDisabledIframeDescription,
    maybeShowSuboptimalExperienceNotification,
    shouldDisplayNotifications
} from './functions.web';

const createState = (overrides: {
    conference?: any;
    config?: Record<string, any>;
    invite?: Record<string, any>;
} = {}) => ({
    'features/base/conference': {
        conference: overrides.conference
    },
    'features/base/config': overrides.config ?? {},
    'features/invite': overrides.invite ?? { calleeInfoVisible: false }
}) as unknown as IReduxState;

describe('conference functions', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockIsSuboptimalBrowser.mockReturnValue(false);
    });

    describe('shouldDisplayNotifications', () => {
        it('returns false when calleeInfoVisible is true and true otherwise', () => {
            expect(shouldDisplayNotifications(createState({ invite: { calleeInfoVisible: true } }))).toBe(false);
            expect(shouldDisplayNotifications(() => createState({ invite: { calleeInfoVisible: false } }))).toBe(true);
        });
    });

    describe('arePollsDisabled', () => {
        it('returns true when conference or polls support is missing', () => {
            expect(arePollsDisabled(createState())).toBe(true);
            expect(arePollsDisabled(createState({
                conference: { getPolls: () => ({ isSupported: () => false }) },
                config: { disablePolls: false }
            }))).toBe(true);
        });

        it('respects config.disablePolls when polls are supported', () => {
            const supportedConf = { getPolls: () => ({ isSupported: () => true }) };

            expect(arePollsDisabled(createState({
                conference: supportedConf,
                config: { disablePolls: false }
            }))).toBe(false);

            expect(arePollsDisabled(createState({
                conference: supportedConf,
                config: { disablePolls: true }
            }))).toBe(true);
        });
    });

    describe('maybeShowSuboptimalExperienceNotification', () => {
        it('does nothing on optimal browsers and dispatches warning notification on suboptimal browsers', () => {
            const dispatch = vi.fn();

            maybeShowSuboptimalExperienceNotification(dispatch);
            expect(dispatch).not.toHaveBeenCalled();

            mockIsSuboptimalBrowser.mockReturnValue(true);
            maybeShowSuboptimalExperienceNotification(dispatch);

            expect(mockCreateTranslationLink).toHaveBeenCalledWith(
                `${window.location.origin}/static/recommendedBrowsers.html`
            );
            expect(mockShowWarningNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    titleKey: 'notify.suboptimalExperienceTitle'
                }),
                NOTIFICATION_TIMEOUT_TYPE.LONG
            );
            expect(dispatch).toHaveBeenCalledTimes(1);
        });
    });

    describe('getDisabledIframeDescription', () => {
        it('builds TranslationWithMarkup element with domain, timeout, and jaasDomain link', () => {
            const element = getDisabledIframeDescription(
                'notify.disabledIframe',
                'meet.example.com',
                'https://jaas.8x8.vc'
            );

            expect(mockCreateTranslationLink).toHaveBeenCalledWith('https://jaas.8x8.vc');
            expect(element.props).toEqual({
                components: [ { href: 'https://jaas.8x8.vc' } ],
                i18nKey: 'notify.disabledIframe',
                values: {
                    domain: 'meet.example.com',
                    timeout: IFRAME_DISABLED_TIMEOUT_MINUTES
                }
            });
        });
    });
});
