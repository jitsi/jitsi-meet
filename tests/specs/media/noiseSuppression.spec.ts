import { expect } from '@wdio/globals';

import { setTestProperties } from '../../helpers/TestProperties';
import { ensureOneParticipant } from '../../helpers/participants';

setTestProperties(__filename, {
    usesBrowsers: [ 'p1' ]
});

describe('Noise suppression', () => {
    it('joining the meeting', async () => {
        await ensureOneParticipant({
            configOverwrite: {
                // The tests disable audio processing by default, with it disabled Chrome's fake microphone is stereo,
                // regardless of the requested channelCount, and noise suppression can't be enabled on stereo tracks.
                disableAP: false,
                startSilent: false,
                startWithAudioMuted: false
            }
        });
    });

    it('toggles noise suppression on and off via toolbar', async () => {
        const { p1 } = ctx;

        expect(await p1.execute(() => APP.store.getState()['features/noise-suppression'].enabled)).toBe(false);

        await p1.getToolbar().clickNoiseSuppressionButton();
        await p1.driver.waitUntil(
            async () => await p1.execute(() => {
                const state = APP.store.getState();
                const localAudio = state['features/base/tracks'].find((t: any) => t.local && t.mediaType === 'audio');

                return state['features/noise-suppression'].enabled
                    && Boolean((localAudio?.jitsiTrack as any)?._streamEffect);
            }),
            {
                timeout: 10_000,
                timeoutMsg: 'Expected noise suppression and audio stream effect to be enabled'
            }
        );

        await p1.getToolbar().clickNoiseSuppressionButton();
        await p1.driver.waitUntil(
            async () => await p1.execute(() => {
                const state = APP.store.getState();
                const localAudio = state['features/base/tracks'].find((t: any) => t.local && t.mediaType === 'audio');

                return !state['features/noise-suppression'].enabled
                    && !Boolean((localAudio?.jitsiTrack as any)?._streamEffect);
            }),
            {
                timeout: 10_000,
                timeoutMsg: 'Expected noise suppression and audio stream effect to be disabled'
            }
        );
    });
});
