import { afterEach, describe, expect, it, vi } from 'vitest';

import { presenceStatusDisabled } from './functions';

describe('presence-status functions', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('returns false when interfaceConfig is not declared', () => {
        expect(presenceStatusDisabled()).toBe(false);
    });

    it('returns false when interfaceConfig is undefined', () => {
        vi.stubGlobal('interfaceConfig', undefined);

        expect(presenceStatusDisabled()).toBe(false);
    });

    it('returns false when DISABLE_PRESENCE_STATUS is false or unset', () => {
        vi.stubGlobal('interfaceConfig', { DISABLE_PRESENCE_STATUS: false });
        expect(presenceStatusDisabled()).toBe(false);

        vi.stubGlobal('interfaceConfig', {});
        expect(presenceStatusDisabled()).toBe(false);
    });

    it('returns true when DISABLE_PRESENCE_STATUS is true', () => {
        vi.stubGlobal('interfaceConfig', { DISABLE_PRESENCE_STATUS: true });

        expect(presenceStatusDisabled()).toBe(true);
    });
});
