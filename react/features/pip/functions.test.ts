// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import '../base/participants/testMocks';
import { browser } from '../base/lib-jitsi-meet';
import { ITrack } from '../base/tracks/types';

import {
    drawDisplayName,
    initPiPWindow,
    isBrowserPiPConfigurable,
    isBrowserPiPTurnedOn,
    shouldShowPiP,
    shouldShowPiPAvatar
} from './functions';

vi.mock('../base/lib-jitsi-meet', () => ({
    JitsiTrackStreamingStatus: { ACTIVE: 'active' },
    browser: {
        isElectron: vi.fn(() => false)
    }
}));
vi.mock('../base/conference/actions', () => ({ leaveConference: vi.fn() }));
vi.mock('../base/tracks/functions.web', () => ({ getVideoTrackByParticipant: vi.fn() }));
vi.mock('./actions', () => ({
    toggleAudioFromPiP: vi.fn(),
    toggleVideoFromPiP: vi.fn()
}));
vi.mock('./logger', () => ({
    default: {
        warn: vi.fn()
    }
}));

const createState = ({ pip, showPrejoin = false, userChoice }: {
    pip?: object;
    showPrejoin?: boolean;
    userChoice?: unknown;
} = {}) => ({
    'features/base/config': { pip },
    'features/base/settings': {
        userSelectedConfig: { browserPiP: userChoice }
    },
    'features/prejoin': { showPrejoin }
}) as unknown as IReduxState;

const setElectron = () => {
    vi.mocked(browser.isElectron).mockReturnValue(true);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Electron/30');
};

describe('pip/functions', () => {
    beforeEach(() => {
        vi.mocked(browser.isElectron).mockReturnValue(false);
        vi.stubGlobal('documentPictureInPicture', {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    describe('shouldShowPiPAvatar', () => {
        it.each([
            [ 'there is no track', undefined, true ],
            [ 'the track is muted', { local: true, muted: true }, true ],
            [ 'a remote track is not streaming', { muted: false, streamingStatus: 'inactive' }, true ],
            [ 'a remote track is streaming', { muted: false, streamingStatus: 'active' }, false ],
            [ 'a local track has no streaming status', { local: true, muted: false }, false ]
        ])('handles the case when %s', (_, track, expected) => {
            expect(shouldShowPiPAvatar(track as ITrack | undefined)).toBe(expected);
        });
    });

    describe('isBrowserPiPTurnedOn', () => {
        it.each([
            [ undefined, undefined, false ],
            [ undefined, true, true ],
            [ undefined, 'true', false ],
            [ true, false, true ],
            [ false, true, false ]
        ])('resolves the config value %j and the user choice %j to %s', (enableBrowserPiP, userChoice, expected) => {
            expect(isBrowserPiPTurnedOn(createState({
                pip: { enableBrowserPiP },
                userChoice
            }))).toBe(expected);
        });

        it('uses the choice of the user without a pip config', () => {
            expect(isBrowserPiPTurnedOn(createState({ userChoice: true }))).toBe(true);
        });
    });

    describe('shouldShowPiP', () => {
        it('is opt-in for browsers', () => {
            expect(shouldShowPiP(createState())).toBe(false);
            expect(shouldShowPiP(createState({ userChoice: true }))).toBe(true);
            expect(shouldShowPiP(createState({ pip: { enableBrowserPiP: true } }))).toBe(true);
        });

        it('requires support from the browser', () => {
            vi.unstubAllGlobals();

            expect(shouldShowPiP(createState({ pip: { enableBrowserPiP: true } }))).toBe(false);
        });

        it('ignores the browser flag on Electron', () => {
            setElectron();

            expect(shouldShowPiP(createState())).toBe(true);
            expect(shouldShowPiP(createState({ pip: { enableBrowserPiP: false } }))).toBe(true);
        });

        it('can be disabled everywhere', () => {
            const state = createState({
                pip: {
                    disabled: true,
                    enableBrowserPiP: true
                }
            });

            expect(shouldShowPiP(state)).toBe(false);
            setElectron();
            expect(shouldShowPiP(state)).toBe(false);
        });

        it.each([
            [ undefined, false ],
            [ false, false ],
            [ true, true ]
        ])('respects showOnPrejoin set to %j on the prejoin page', (showOnPrejoin, expected) => {
            expect(shouldShowPiP(createState({
                pip: {
                    enableBrowserPiP: true,
                    showOnPrejoin
                },
                showPrejoin: true
            }))).toBe(expected);
        });
    });

    describe('isBrowserPiPConfigurable', () => {
        it('is configurable when the config leaves the choice to the user', () => {
            expect(isBrowserPiPConfigurable(createState())).toBe(true);
            expect(isBrowserPiPConfigurable(createState({ pip: { disabled: false } }))).toBe(true);
        });

        it.each([
            { disabled: true },
            { enableBrowserPiP: true },
            { enableBrowserPiP: false }
        ])('is not configurable with %j', pip => {
            expect(isBrowserPiPConfigurable(createState({ pip }))).toBe(false);
        });

        it('is not configurable on Electron or without browser support', () => {
            setElectron();
            expect(isBrowserPiPConfigurable(createState())).toBe(false);

            vi.mocked(browser.isElectron).mockReturnValue(false);
            vi.unstubAllGlobals();
            expect(isBrowserPiPConfigurable(createState())).toBe(false);
        });
    });

    describe('drawDisplayName', () => {
        it.each([
            [ 'a'.repeat(25), 'a'.repeat(25) ],
            [ 'a'.repeat(26), `${'a'.repeat(25)}...` ]
        ])('draws %s as %s', (name, expected) => {
            const fillText = vi.fn();

            drawDisplayName({ fillText } as unknown as CanvasRenderingContext2D, name, 10, 20, 'Inter', 'white');

            expect(fillText).toHaveBeenCalledExactlyOnceWith(expected, 10, 20);
        });
    });

    describe('initPiPWindow', () => {
        afterEach(() => {
            document.head.innerHTML = '';
        });

        it('copies the styles in order and creates the container', () => {
            document.head.innerHTML = '<style>a { color: red; }</style>'
                + '<link rel="stylesheet" type="" media="print" href="https://example.com/all.css">'
                + '<link rel="stylesheet">'
                + '<link rel="icon" href="https://example.com/icon.png">';

            const pipDocument = document.implementation.createHTMLDocument();

            pipDocument.head.innerHTML = '';
            initPiPWindow({ document: pipDocument } as unknown as Window);

            const [ style, link, ...others ] = Array.from(pipDocument.head.children);

            expect(others).toStrictEqual([]);
            expect(style.textContent).toBe('a { color: red; }');
            expect(link.getAttribute('href')).toBe('https://example.com/all.css');
            expect(link.getAttribute('media')).toBe('print');
            expect(link.hasAttribute('type')).toBe(false);
            expect(pipDocument.body.style.overflow).toBe('hidden');
            expect(pipDocument.getElementById('pip-root')?.parentElement).toBe(pipDocument.body);

            // The originating document keeps its own styles.
            expect(document.head.children).toHaveLength(4);
        });
    });
});
