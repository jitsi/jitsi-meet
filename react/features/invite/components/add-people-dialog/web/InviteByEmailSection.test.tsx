// @vitest-environment happy-dom

import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import InviteByEmailSection from './InviteByEmailSection';

const mockT = (key: string) => key;

vi.mock('react-redux', () => ({
    connect: () => (c: any) => c,
    useDispatch: () => vi.fn(),
    useSelector: () => undefined
}));

vi.mock('../../../../../../modules/UI/videolayout/LargeVideoManager', () => ({
    default: vi.fn()
}));

vi.mock('../../../../../../modules/UI/videolayout/VideoContainer', () => ({
    default: vi.fn()
}));

vi.mock('../../../../base/environment/environment', () => ({
    isMobileBrowser: () => false
}));

vi.mock('../../../../base/lib-jitsi-meet/_.web', () => ({
    default: {
        events: {
            track: {}
        }
    }
}));

vi.mock('../../../../base/lib-jitsi-meet/functions.any', () => ({}));

vi.mock('../../../../base/lib-jitsi-meet', () => ({
    JitsiRecordingConstants: {
        status: {
            OFF: 'off',
            ON: 'on',
            PENDING: 'pending'
        }
    },
    JitsiTrackErrors: {
        CONSTRAINT_FAILED: 'constraintFailed',
        NOT_FOUND: 'notFound',
        PERMISSION_DENIED: 'permissionDenied'
    },
    default: {
        analytics: {},
        errors: {
            audioTranslation: {}
        },
        util: {
            browser: {}
        }
    }
}));

vi.mock('../../../../base/i18n/i18next', () => ({
    default: {
        t: (k: string) => k
    }
}));

vi.mock('../../../../base/i18n/functions', () => ({
    translate: (Component: any) => (props: any) => (
        <Component
            { ...props }
            t = { mockT } />
    )
}));

vi.mock('../../../../base/icons/components/withBranding', () => ({
    default: ({ DefaultIcon }: any) => DefaultIcon
}));

vi.mock('../../../../base/tooltip/components/Tooltip', () => ({
    default: ({ children }: any) => children
}));

describe('InviteByEmailSection', () => {
    let container: HTMLDivElement | null = null;
    let root: ReturnType<typeof createRoot> | null = null;
    let windowKeyDownHandler: ((e: KeyboardEvent) => void) | null = null;

    afterEach(() => {
        if (windowKeyDownHandler) {
            window.removeEventListener('keydown', windowKeyDownHandler);
            windowKeyDownHandler = null;
        }
        if (root) {
            flushSync(() => {
                root?.unmount();
            });
            root = null;
        }
        container?.remove();
        container = null;
        vi.unstubAllGlobals();
    });

    it.each([ 'Enter', ' ' ])(
        'copies once per %s key press, stops propagation, and ignores repeats',
        key => {
            const writeText = vi.fn().mockResolvedValue(undefined);

            vi.stubGlobal('navigator', {
                clipboard: {
                    writeText
                }
            });

            const parentKeyDown = vi.fn();

            windowKeyDownHandler = parentKeyDown;
            window.addEventListener('keydown', parentKeyDown);

            container = document.createElement('div');
            document.body.appendChild(container);
            root = createRoot(container);

            flushSync(() => {
                root?.render(
                    <InviteByEmailSection
                        inviteSubject = 'Subject'
                        inviteText = 'Invite text'
                        inviteTextiOS = 'Invite text' />
                );
            });

            const button = container.querySelector('[role="button"]') as HTMLElement;

            const event = new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key
            });

            flushSync(() => {
                button.dispatchEvent(event);
            });
            expect(event.defaultPrevented).toBe(true);
            expect(writeText).toHaveBeenCalledTimes(1);
            expect(parentKeyDown).not.toHaveBeenCalled();

            const repeatEvent = new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key,
                repeat: true
            });

            flushSync(() => {
                button.dispatchEvent(repeatEvent);
            });
            expect(writeText).toHaveBeenCalledTimes(1);
        }
    );
});
