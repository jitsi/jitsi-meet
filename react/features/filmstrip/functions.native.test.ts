// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';
import '../base/participants/testMocks';
import Platform from '../base/react/Platform.native';
import { ASPECT_RATIO_NARROW, ASPECT_RATIO_WIDE } from '../base/responsive-ui/constants';

import {
    getColumnCount,
    getFilmstripDimensions,
    getTileViewParticipantCount,
    isFilmstripScrollVisible,
    isFilmstripVisible,
    shouldRemoteVideosBeVisible
} from './functions.native';

// These modules depend on react-native.
vi.mock('../base/react/Platform.native', () => ({ default: { OS: 'ios' } }));
vi.mock('../conference/components/native/styles', () => ({ default: { conference: {} } }));
vi.mock('./components/native/styles', () => ({
    default: {
        filmstripNarrow: { margin: 6 },
        thumbnail: {
            height: 80,
            margin: 2,
            width: 80
        }
    }
}));

// The shared participant mocks replace the filmstrip selectors which the original depends on.
vi.mock('../video-layout/functions.native', () => ({
    shouldDisplayTileView: (state: IReduxState) => state['features/video-layout'].tileViewEnabled
}));

interface IStateOptions {
    aspectRatio?: Symbol;
    calleeInfoVisible?: boolean;
    clientHeight?: number;
    clientWidth?: number;
    config?: object;
    disableSelfView?: boolean;
    flags?: object;
    hasScroll?: boolean;
    pinnedParticipant?: string;
    remoteCount?: number;
    tileViewEnabled?: boolean;
}

const createState = ({
    aspectRatio = ASPECT_RATIO_NARROW,
    calleeInfoVisible = false,
    clientHeight = 400,
    clientWidth = 400,
    config = {},
    disableSelfView = false,
    flags = {},
    hasScroll,
    pinnedParticipant,
    remoteCount = 0,
    tileViewEnabled = false
}: IStateOptions = {}) => {
    const remote = new Map(Array.from({ length: remoteCount }, (_, i) => [ `remote-${i}`, { id: `remote-${i}` } ]));

    return {
        'features/base/config': config,
        'features/base/flags': flags,
        'features/base/participants': {
            fakeParticipants: new Map(),
            local: {
                id: 'local',
                local: true
            },
            pinnedParticipant,
            remote,
            sortedRemoteVirtualScreenshareParticipants: new Map()
        },
        'features/base/responsive-ui': {
            aspectRatio,
            clientHeight,
            clientWidth
        },
        'features/base/settings': { disableSelfView },
        'features/filmstrip': { tileViewDimensions: { hasScroll } },
        'features/invite': { calleeInfoVisible },
        'features/video-layout': { tileViewEnabled }
    } as unknown as IReduxState;
};

describe('filmstrip/functions.native', () => {
    beforeEach(() => {
        Platform.OS = 'ios';
    });

    describe('isFilmstripVisible', () => {
        it('requires another participant', () => {
            expect(isFilmstripVisible(createState())).toBe(false);
            expect(isFilmstripVisible(createState({ remoteCount: 1 }))).toBe(true);
        });

        it('can be disabled with a feature flag', () => {
            expect(isFilmstripVisible(createState({
                flags: { 'filmstrip.enabled': false },
                remoteCount: 1
            }))).toBe(false);
        });
    });

    describe('shouldRemoteVideosBeVisible', () => {
        it.each([
            [ 'one remote participant', { remoteCount: 1 }, false ],
            [ 'two remote participants', { remoteCount: 2 }, true ],
            [ 'the local participant pinned', { pinnedParticipant: 'local', remoteCount: 1 }, true ],
            [ 'the remote participant pinned', { pinnedParticipant: 'remote-0', remoteCount: 1 }, false ],
            [ 'the local participant pinned in an empty meeting', { pinnedParticipant: 'local' }, false ],
            [ 'the 1-on-1 mode disabled', { config: { disable1On1Mode: true }, remoteCount: 1 }, true ],
            [ 'the callee info on screen', { calleeInfoVisible: true, remoteCount: 2 }, false ]
        ])('handles %s', (_, options, expected) => {
            expect(shouldRemoteVideosBeVisible(createState(options))).toBe(expected);
        });
    });

    describe('getTileViewParticipantCount', () => {
        it('excludes the local participant when the self view is hidden', () => {
            expect(getTileViewParticipantCount(createState({ remoteCount: 2 }))).toBe(3);
            expect(getTileViewParticipantCount(createState({
                disableSelfView: true,
                remoteCount: 2
            }))).toBe(2);
        });
    });

    describe('getColumnCount', () => {
        it.each([
            [ 1, 1 ],
            [ 2, 1 ],
            [ 3, 2 ],
            [ 8, 2 ]
        ])('lays out %d participants in %d columns on narrow screens', (count, expected) => {
            expect(getColumnCount(createState({ remoteCount: count - 1 }))).toBe(expected);
        });

        it.each([
            [ 1, 1 ],
            [ 2, 2 ],
            [ 3, 3 ],
            [ 4, 2 ],
            [ 5, 3 ],
            [ 6, 3 ],
            [ 7, 4 ],
            [ 20, 4 ]
        ])('lays out %d participants in %d columns on wide screens', (count, expected) => {
            expect(getColumnCount(createState({
                aspectRatio: ASPECT_RATIO_WIDE,
                remoteCount: count - 1
            }))).toBe(expected);
        });
    });

    describe('getFilmstripDimensions', () => {
        const options = {
            clientHeight: 500,
            clientWidth: 400,
            insets: {
                bottom: 4,
                left: 1,
                right: 2,
                top: 3
            }
        };

        it('subtracts the local thumbnail, the horizontal insets and the margin on narrow screens', () => {
            expect(getFilmstripDimensions({
                ...options,
                aspectRatio: ASPECT_RATIO_NARROW
            })).toStrictEqual({
                height: 80,
                width: 301
            });
        });

        it('subtracts the local thumbnail and the vertical insets on wide screens', () => {
            expect(getFilmstripDimensions({
                ...options,
                aspectRatio: ASPECT_RATIO_WIDE
            })).toStrictEqual({
                height: 409,
                width: 80
            });
        });

        it('uses the whole width when there is no separate local thumbnail', () => {
            const narrow = {
                aspectRatio: ASPECT_RATIO_NARROW,
                clientHeight: 500,
                clientWidth: 400
            };

            expect(getFilmstripDimensions({
                ...narrow,
                localParticipantVisible: false
            }).width).toBe(388);

            Platform.OS = 'android';
            expect(getFilmstripDimensions(narrow).width).toBe(388);
        });
    });

    describe('isFilmstripScrollVisible', () => {
        // Every thumbnail takes 84px. On narrow iOS screens 96px are reserved for the local thumbnail and the margins.
        it.each([
            [ 'iOS', 'ios', 264, false ],
            [ 'iOS', 'ios', 263, true ],
            [ 'Android', 'android', 264, false ],
            [ 'Android', 'android', 263, true ]
        ])('compares the thumbnails with the available width on %s', (_, os, clientWidth, expected) => {
            Platform.OS = os as typeof Platform.OS;

            expect(isFilmstripScrollVisible(createState({
                clientWidth,
                remoteCount: 2
            }))).toBe(expected);
        });

        it.each([
            [ 252, false ],
            [ 251, true ]
        ])('compares the thumbnails with a height of %d on wide screens', (clientHeight, expected) => {
            expect(isFilmstripScrollVisible(createState({
                aspectRatio: ASPECT_RATIO_WIDE,
                clientHeight,
                remoteCount: 2
            }))).toBe(expected);
        });

        it('does not count the hidden self view', () => {
            expect(isFilmstripScrollVisible(createState({
                clientWidth: 180,
                disableSelfView: true,
                remoteCount: 2
            }))).toBe(false);
        });

        it.each([ true, false ])('uses the tile view dimensions in tile view when hasScroll is %s', hasScroll => {
            expect(isFilmstripScrollVisible(createState({
                clientWidth: 1,
                hasScroll,
                remoteCount: 2,
                tileViewEnabled: true
            }))).toBe(hasScroll);
        });
    });
});
