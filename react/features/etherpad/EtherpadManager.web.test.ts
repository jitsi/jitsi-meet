// @vitest-environment jsdom
// @ts-expect-error
import $ from 'jquery';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { FakeLargeVideoManager } = vi.hoisted(() => {
    /**
     * Keeps the containers like LargeVideoManager does, without the video
     * elements.
     */
    class LargeVideoManagerStub {
        containers: any = {};
        state = 'camera';

        constructor() {
            this.containers.camera = {
                hide: () => Promise.resolve(),
                show: () => Promise.resolve()
            };
        }

        addContainer(type: string, container: any) {
            if (this.containers[type]) {
                throw new Error(`container of type ${type} already exist`);
            }
            this.containers[type] = container;
        }

        removeContainer(type: string) {
            if (!this.containers[type]) {
                throw new Error(`container of type ${type} doesn't exist`);
            }
            delete this.containers[type];
        }

        showContainer(type: string) {
            if (this.state === type) {
                return Promise.resolve();
            }

            this.containers[this.state]?.hide();
            this.state = type;

            const container = this.containers[type];

            if (!container) {
                throw new Error(`container of type ${type} doesn't exist`);
            }

            return container.show();
        }

        destroy() {} // eslint-disable-line @typescript-eslint/no-empty-function

        onLocalFlipXChange() {} // eslint-disable-line @typescript-eslint/no-empty-function

        updateContainerSize() {} // eslint-disable-line @typescript-eslint/no-empty-function
    }

    return { FakeLargeVideoManager: LargeVideoManagerStub };
});

vi.mock('../../../modules/UI/videolayout/LargeVideoManager', () => {
    return { default: FakeLargeVideoManager };
});
vi.mock('../../../modules/UI/videolayout/VideoContainer', () => {
    return { VIDEO_CONTAINER_TYPE: 'camera' };
});
vi.mock('../../../modules/UI/videolayout/Filmstrip', () => {
    return { default: {} };
});
vi.mock('../base/participants/functions', () => {
    return {
        getParticipantById: () => undefined,
        getPinnedParticipant: () => undefined,
        isScreenShareParticipantById: () => false
    };
});
vi.mock('../base/tracks/functions.any', () => {
    return {
        getTrackByMediaTypeAndParticipant: () => undefined,
        getVideoTrackByParticipant: () => undefined
    };
});
vi.mock('../toolbox/functions.web', () => {
    return { getToolboxHeight: () => 0 };
});

// @ts-expect-error
import EtherpadManager from '../../../modules/UI/etherpad/Etherpad';
// @ts-expect-error
import VideoLayout from '../../../modules/UI/videolayout/VideoLayout';

import { SET_DOCUMENT_EDITING_STATUS } from './actionTypes';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('EtherpadManager', () => {
    let documentUrl: string | undefined;

    beforeEach(() => {
        documentUrl = 'https://pad.example.com/p/main';
        $.fx.off = true;
        document.body.innerHTML = '<div id="etherpad"></div>';
        (globalThis as any).APP = {
            store: {
                dispatch: vi.fn(),
                getState: () => {
                    return {
                        'features/base/settings': {},
                        'features/etherpad': { documentUrl }
                    };
                }
            }
        };
        VideoLayout.initLargeVideo();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        VideoLayout.reset();
        delete (globalThis as any).APP;
    });

    it('removes the frame when nobody is pinned', async () => {
        const manager = new EtherpadManager();

        manager.toggleEtherpad();
        await flush();
        expect(document.querySelector('#etherpadIFrame')).not.toBeNull();

        manager.dispose();
        await flush();

        expect(document.querySelector('#etherpadIFrame')).toBeNull();
        expect(manager.isOpen).toBe(false);
        expect(VideoLayout.isLargeContainerTypeVisible('camera')).toBe(true);
    });

    it('does not open a frame without a shared document URL', () => {
        const manager = new EtherpadManager();

        documentUrl = undefined;
        manager.toggleEtherpad();

        expect(document.querySelector('#etherpadIFrame')).toBeNull();
        expect(manager.isOpen).toBe(false);
        expect(VideoLayout.isLargeContainerTypeVisible('camera')).toBe(true);
        expect((globalThis as any).APP.store.dispatch).not.toHaveBeenCalled();
    });

    it('reuses the same frame when the document is hidden and shown again', async () => {
        const manager = new EtherpadManager();

        manager.toggleEtherpad();
        await flush();
        const frame = document.querySelector('#etherpadIFrame');

        expect(frame).not.toBeNull();
        manager.toggleEtherpad();
        await flush();
        expect(manager.isVisible()).toBe(false);

        manager.toggleEtherpad();
        await flush();
        expect(manager.isVisible()).toBe(true);
        expect(document.querySelector('#etherpadIFrame')).toBe(frame);
    });

    it('can hide a frame but cannot show it again after the document URL is cleared', async () => {
        const manager = new EtherpadManager();

        manager.toggleEtherpad();
        await flush();
        expect(manager.isVisible()).toBe(true);

        documentUrl = undefined;
        manager.toggleEtherpad();
        await flush();

        expect(VideoLayout.isLargeContainerTypeVisible('camera')).toBe(true);
        expect((globalThis as any).APP.store.dispatch).toHaveBeenLastCalledWith({
            type: SET_DOCUMENT_EDITING_STATUS,
            editing: false
        });

        const dispatch = (globalThis as any).APP.store.dispatch;

        dispatch.mockClear();
        manager.toggleEtherpad();
        await flush();

        expect(VideoLayout.isLargeContainerTypeVisible('camera')).toBe(true);
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('removes the frame when the pinned participant has no video track', async () => {
        vi.spyOn(VideoLayout, 'getPinnedId').mockReturnValue('remote1');
        vi.spyOn(VideoLayout, 'getRemoteVideoType').mockReturnValue(undefined);

        const manager = new EtherpadManager();

        manager.toggleEtherpad();
        await flush();

        expect(() => manager.dispose()).not.toThrow();
        await flush();

        expect(document.querySelector('#etherpadIFrame')).toBeNull();
        expect(VideoLayout.isLargeContainerTypeVisible('camera')).toBe(true);
    });
});
