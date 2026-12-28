// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import '../base/participants/testMocks';
import { IGUMPendingState } from '../base/media/types';

import { THRESHOLDS, TOOLBAR_TIMEOUT } from './constants';
import {
    getToolbarTimeout,
    getVisibleButtons,
    getVisibleButtonsForReducedUI,
    isToolboxVisible,
    isVideoMuteButtonDisabled
} from './functions.web';
import { IGetVisibleButtonsParams, IToolboxButton, NOTIFY_CLICK_MODE } from './types';

// Reached through the prejoin selectors. Pulls in legacy modules which cannot be parsed in the unit tests.
vi.mock('../../../modules/UI/videolayout/VideoLayout', () => ({ default: {} }));

const createButtons = (...keys: string[]) =>
    Object.fromEntries(keys.map(key => [ key, { key } as IToolboxButton ]));

const getKeys = (buttons: IToolboxButton[]) => buttons.map(({ key }) => key);

const mainToolbarButtonsThresholds = [
    {
        order: [ 'microphone', 'camera', 'chat' ],
        width: 300
    },
    {
        order: [ 'microphone', 'camera' ],
        width: 200
    }
] as IGetVisibleButtonsParams['mainToolbarButtonsThresholds'];

const getVisibleKeys = (keys: string[], overrides: Partial<IGetVisibleButtonsParams> = {}) => {
    const { mainMenuButtons, overflowMenuButtons } = getVisibleButtons({
        allButtons: createButtons(...keys),
        buttonsWithNotifyClick: new Map(),
        clientWidth: 1000,
        jwtDisabledButtons: [],
        mainToolbarButtonsThresholds,
        toolbarButtons: keys,
        ...overrides
    });

    return {
        main: getKeys(mainMenuButtons),
        overflow: getKeys(overflowMenuButtons)
    };
};

describe('toolbox/functions.web', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('getVisibleButtons', () => {
        const keys = [ 'settings', 'chat', 'camera', 'microphone', 'invite' ];

        it.each([
            [ 301, [ 'microphone', 'camera', 'chat' ], [ 'settings', 'invite' ] ],
            [ 300, [ 'microphone', 'camera' ], [ 'settings', 'chat', 'invite' ] ],
            [ 100, [ 'microphone', 'camera' ], [ 'settings', 'chat', 'invite' ] ]
        ])('splits the buttons for a width of %d', (clientWidth, main, overflow) => {
            expect(getVisibleKeys(keys, { clientWidth })).toStrictEqual({
                main,
                overflow
            });
        });

        it('fills the free slots by priority', () => {
            expect(getVisibleKeys([ 'settings', 'custom', 'invite', 'microphone', 'security' ])).toStrictEqual({
                main: [ 'microphone', 'invite', 'security' ],
                overflow: [ 'settings', 'custom' ]
            });
        });

        it('places the buttons without a priority last', () => {
            expect(getVisibleKeys([ 'custom', 'settings', 'microphone' ])).toStrictEqual({
                main: [ 'microphone', 'settings', 'custom' ],
                overflow: []
            });
        });

        it('moves a single overflow button to the main toolbar', () => {
            expect(getVisibleKeys([ 'settings', 'microphone', 'camera', 'chat' ])).toStrictEqual({
                main: [ 'microphone', 'camera', 'chat', 'settings' ],
                overflow: []
            });
        });

        it('excludes the buttons which are disabled by the jwt or not configured', () => {
            expect(getVisibleKeys(keys, {
                jwtDisabledButtons: [ 'camera' ],
                toolbarButtons: [ 'camera', 'microphone', 'chat' ]
            })).toStrictEqual({
                main: [ 'microphone', 'chat' ],
                overflow: []
            });
        });

        it('keeps every enabled button exactly once with the default thresholds', () => {
            const allKeys = [ ...THRESHOLDS[2].order as string[], 'invite', 'security', 'settings' ];

            for (const clientWidth of [ 201, 371, 521, 566 ]) {
                const { main, overflow } = getVisibleKeys(allKeys, {
                    clientWidth,
                    mainToolbarButtonsThresholds: THRESHOLDS.slice(2) as typeof mainToolbarButtonsThresholds
                });

                expect([ ...main, ...overflow ].sort()).toStrictEqual([ ...allKeys ].sort());
            }
        });

        it('sets the notify mode only when the API is available', () => {
            const allButtons = createButtons('microphone', 'camera');
            const params = {
                allButtons,
                buttonsWithNotifyClick: new Map([ [ 'camera', NOTIFY_CLICK_MODE.ONLY_NOTIFY ] ]),
                clientWidth: 1000,
                jwtDisabledButtons: [],
                mainToolbarButtonsThresholds,
                toolbarButtons: [ 'microphone', 'camera' ]
            };

            getVisibleButtons(params);
            expect(allButtons).toStrictEqual(createButtons('microphone', 'camera'));

            vi.stubGlobal('APP', {});
            getVisibleButtons(params);
            expect(allButtons).toStrictEqual({
                camera: {
                    key: 'camera',
                    notifyMode: NOTIFY_CLICK_MODE.ONLY_NOTIFY
                },
                microphone: {
                    key: 'microphone',
                    notifyMode: undefined
                }
            });
        });
    });

    describe('getVisibleButtonsForReducedUI', () => {
        const getReducedKeys = (reducedUImainToolbarButtons?: string[], jwtDisabledButtons: string[] = []) =>
            getKeys(getVisibleButtonsForReducedUI({
                allButtons: createButtons('microphone', 'camera', 'chat'),
                buttonsWithNotifyClick: new Map(),
                jwtDisabledButtons,
                reducedUImainToolbarButtons
            }).mainMenuButtons);

        it.each([ [ undefined ], [ [] ] ])('uses the default buttons when %j is configured', buttons => {
            expect(getReducedKeys(buttons)).toStrictEqual([ 'microphone', 'camera' ]);
        });

        it('keeps the configured order and skips unknown and disabled buttons', () => {
            expect(getReducedKeys([ 'chat', 'unknown', 'camera', 'microphone' ], [ 'camera' ]))
                .toStrictEqual([ 'chat', 'microphone' ]);
        });
    });

    describe('isToolboxVisible', () => {
        const isVisible = ({ config = {}, largeVideo = {}, settings = {}, toolbox = {} }: {
            config?: object;
            largeVideo?: object;
            settings?: object;
            toolbox?: object;
        }) => isToolboxVisible({
            'features/base/config': config,
            'features/base/participants': { remote: new Map() },
            'features/large-video': largeVideo,
            'features/settings': settings,
            'features/toolbox': toolbox
        } as unknown as IReduxState);

        it('is hidden by default', () => {
            expect(isVisible({})).toBe(false);
        });

        it.each([
            [ 'it was shown', { toolbox: { visible: true } } ],
            [ 'the hide timeout is pending', { toolbox: { timeoutID: 1 } } ],
            [ 'it is always visible', { config: { toolbarConfig: { alwaysVisible: true } } } ],
            [ 'the audio settings are open', { settings: { audioSettingsVisible: true } } ],
            [ 'the video settings are open', { settings: { videoSettingsVisible: true } } ],
            [ 'the whiteboard is on stage', { largeVideo: { participantId: 'whiteboard' } } ]
        ])('is visible when %s', (_, state) => {
            expect(isVisible(state)).toBe(true);
        });

        it.each([ 'iAmRecorder', 'iAmSipGateway' ])('is always hidden for %s', flag => {
            expect(isVisible({
                config: {
                    [flag]: true,
                    toolbarConfig: { alwaysVisible: true }
                },
                toolbox: { visible: true }
            })).toBe(false);
        });
    });

    describe('isVideoMuteButtonDisabled', () => {
        const isDisabled = (video: object, videoInput: object[] = [ {} ]) => isVideoMuteButtonDisabled({
            'features/base/devices': { availableDevices: { videoInput } },
            'features/base/media': {
                video: {
                    gumPending: IGUMPendingState.NONE,
                    muted: false,
                    unmuteBlocked: false,
                    ...video
                }
            }
        } as unknown as IReduxState);

        it('is enabled when a camera can be toggled', () => {
            expect(isDisabled({})).toBe(false);
            expect(isDisabled({ muted: true })).toBe(false);
        });

        it('is disabled without a camera or while a permission request is pending', () => {
            expect(isDisabled({}, [])).toBe(true);
            expect(isDisabled({ gumPending: IGUMPendingState.PENDING_UNMUTE })).toBe(true);
        });

        it('allows only muting when unmuting is blocked', () => {
            expect(isDisabled({ unmuteBlocked: true })).toBe(false);
            expect(isDisabled({
                muted: true,
                unmuteBlocked: true
            })).toBe(true);
        });
    });

    describe('getToolbarTimeout', () => {
        it.each([
            [ undefined, TOOLBAR_TIMEOUT ],
            [ {}, TOOLBAR_TIMEOUT ],
            [ { timeout: 0 }, TOOLBAR_TIMEOUT ],
            [ { timeout: 100 }, 100 ]
        ])('resolves the timeout of %j to %d', (toolbarConfig, expected) => {
            expect(getToolbarTimeout({
                'features/base/config': { toolbarConfig }
            } as unknown as IReduxState)).toBe(expected);
        });
    });
});
