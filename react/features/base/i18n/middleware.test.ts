import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SET_DYNAMIC_BRANDING_DATA } from '../../dynamic-branding/actionTypes';
import { APP_WILL_MOUNT } from '../app/actionTypes';
import { SET_CONFIG } from '../config/actionTypes';
import MiddlewareRegistry from '../redux/MiddlewareRegistry';

import { I18NEXT_INITIALIZED, LANGUAGE_CHANGED } from './actionTypes';
import { changeLanguageBundle, resolveConfigLanguage } from './functions';
import i18next from './i18next';
import logger from './logger';

import './middleware';

vi.mock('../redux/MiddlewareRegistry', () => ({ default: { register: vi.fn() } }));
vi.mock('../conference/functions', () => ({
    getConferenceState: (state: any) => state['features/base/conference']
}));
vi.mock('./functions', () => ({
    changeLanguageBundle: vi.fn(),
    resolveConfigLanguage: vi.fn()
}));
vi.mock('./i18next', () => ({
    SUPPORTED_NS: [ 'main', 'languages' ],
    default: {
        changeLanguage: vi.fn(),
        language: 'en'
    }
}));
vi.mock('./logger', () => ({ default: { log: vi.fn() } }));

const middleware = vi.mocked(MiddlewareRegistry.register).mock.lastCall?.[0] as Function;
const setTranscriptionLanguage = vi.fn();

const run = (action: object, { branding, conference = { setTranscriptionLanguage }, userSelectedLanguage }: {
    branding?: object;
    conference?: object;
    userSelectedLanguage?: string;
} = {}) => {
    const next = vi.fn(a => a);
    const getState = () => ({
        'features/base/conference': { conference },
        'features/base/settings': { userSelectedLanguage },
        'features/dynamic-branding': branding
    });

    expect(middleware({ getState })(next)(action)).toBe(action);
    expect(next).toHaveBeenCalledExactlyOnceWith(action);
};

describe('base/i18n/middleware', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        i18next.language = 'en';
        vi.mocked(i18next.changeLanguage).mockResolvedValue(undefined as any);
        vi.mocked(changeLanguageBundle).mockResolvedValue(undefined as any);
    });

    describe('APP_WILL_MOUNT', () => {
        it('restores the language the user picked', () => {
            run({ type: APP_WILL_MOUNT }, { userSelectedLanguage: 'fr' });

            expect(i18next.changeLanguage).toHaveBeenCalledExactlyOnceWith('fr');
        });

        it.each([ undefined, '', 'en' ])('keeps the language when the user picked %j', userSelectedLanguage => {
            run({ type: APP_WILL_MOUNT }, { userSelectedLanguage });

            expect(i18next.changeLanguage).not.toHaveBeenCalled();
        });
    });

    describe('SET_CONFIG', () => {
        it('applies the language resolved from the config', () => {
            vi.mocked(resolveConfigLanguage).mockReturnValue('de');
            run({
                config: { defaultLanguage: 'de' },
                type: SET_CONFIG
            });

            expect(resolveConfigLanguage).toHaveBeenCalledExactlyOnceWith('de');
            expect(i18next.changeLanguage).toHaveBeenCalledExactlyOnceWith('de');
        });

        it.each([
            [ 'the user picked a language', 'de', 'fr' ],
            [ 'the language is already active', 'en', undefined ],
            [ 'no language was resolved', undefined, undefined ]
        ])('keeps the current language when %s', (_, resolved, userSelectedLanguage) => {
            vi.mocked(resolveConfigLanguage).mockReturnValue(resolved as string);
            run({
                config: {},
                type: SET_CONFIG
            }, { userSelectedLanguage });

            expect(i18next.changeLanguage).not.toHaveBeenCalled();
        });

        it('supports a missing config', () => {
            run({ type: SET_CONFIG });

            expect(resolveConfigLanguage).toHaveBeenCalledExactlyOnceWith(undefined);
        });
    });

    it.each([
        [ APP_WILL_MOUNT, { userSelectedLanguage: 'fr' } ],
        [ SET_CONFIG, {} ]
    ])('logs a failure to change the language on %s', async (type, state) => {
        const error = new Error('failed');

        vi.mocked(resolveConfigLanguage).mockReturnValue('de');
        vi.mocked(i18next.changeLanguage).mockRejectedValue(error);
        run({ type }, state);

        await vi.waitFor(() => expect(logger.log).toHaveBeenCalledExactlyOnceWith(expect.any(String), error));
    });

    describe('dynamic branding labels', () => {
        const branding = {
            labels: {
                de: { title: 'Titel' },
                en: { title: 'Title' }
            },
            'labels-languages': { en: { fr: 'French' } },
            'labels-unknown': { en: { ignored: true } }
        };

        it.each([ I18NEXT_INITIALIZED, LANGUAGE_CHANGED ])('applies the labels from the store on %s', type => {
            run({ type }, { branding });

            expect(vi.mocked(changeLanguageBundle).mock.calls).toStrictEqual([
                [ 'en', { title: 'Title' } ],
                [ 'en', { fr: 'French' }, 'languages' ]
            ]);
        });

        it('prefers the labels of the action over the ones in the store', () => {
            run({
                type: SET_DYNAMIC_BRANDING_DATA,
                value: { labels: { en: { title: 'New' } } }
            }, { branding });

            expect(vi.mocked(changeLanguageBundle).mock.calls).toStrictEqual([ [ 'en', { title: 'New' } ] ]);
        });

        it('ignores labels of other languages and missing branding', () => {
            run({ type: LANGUAGE_CHANGED }, { branding: { labels: { de: {} } } });
            run({ type: LANGUAGE_CHANGED });

            expect(changeLanguageBundle).not.toHaveBeenCalled();
        });

        it('does nothing before a language is known', () => {
            i18next.language = undefined as unknown as string;
            run({ type: LANGUAGE_CHANGED }, { branding });

            expect(changeLanguageBundle).not.toHaveBeenCalled();
        });

        it('logs the failure of every bundle', async () => {
            const error = new Error('failed');

            vi.mocked(changeLanguageBundle).mockRejectedValue(error);
            run({ type: LANGUAGE_CHANGED }, { branding });

            await vi.waitFor(() => expect(logger.log).toHaveBeenCalledTimes(2));
            expect(logger.log).toHaveBeenCalledWith(expect.stringContaining('languages'), error);
        });
    });

    describe('transcription language', () => {
        it.each([ 'de-DE', '', null ])('forwards the branded value %j', defaultTranscriptionLanguage => {
            run({
                type: SET_DYNAMIC_BRANDING_DATA,
                value: { defaultTranscriptionLanguage }
            });

            expect(setTranscriptionLanguage).toHaveBeenCalledExactlyOnceWith(defaultTranscriptionLanguage);
        });

        it('is left alone when the branding does not define it', () => {
            run({
                type: SET_DYNAMIC_BRANDING_DATA,
                value: {}
            });

            expect(setTranscriptionLanguage).not.toHaveBeenCalled();
        });

        it('tolerates branding which arrives before the conference', () => {
            expect(() => run({
                type: SET_DYNAMIC_BRANDING_DATA,
                value: { defaultTranscriptionLanguage: 'de-DE' }
            }, { conference: null as any })).not.toThrow();
        });
    });
});
