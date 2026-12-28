import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getDisplayName, getSpaceUsage } from './functions';
import { getDropboxData } from './functions.any';
import logger from './logger';

// The platform specific functions talk to the Dropbox SDK.
vi.mock('./functions', () => ({
    getDisplayName: vi.fn(),
    getSpaceUsage: vi.fn()
}));
vi.mock('./logger', () => ({
    default: {
        error: vi.fn()
    }
}));

const MIB = 1024 * 1024;

describe('dropbox/functions.any', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getDisplayName).mockResolvedValue('Jane');
    });

    it('requests the account details with the given credentials', async () => {
        vi.mocked(getSpaceUsage).mockResolvedValue({
            allocated: 10 * MIB,
            used: 4 * MIB
        });

        await expect(getDropboxData('token', 'key')).resolves.toStrictEqual({
            spaceLeft: 6,
            userName: 'Jane'
        });
        expect(getDisplayName).toHaveBeenCalledExactlyOnceWith('token', 'key');
        expect(getSpaceUsage).toHaveBeenCalledExactlyOnceWith('token', 'key');
        expect(logger.error).not.toHaveBeenCalled();
    });

    it.each([
        [ 'a full account', 10 * MIB, 10 * MIB, 0 ],
        [ 'less than 1 MiB left', 2 * MIB, MIB + 1, 0 ],
        [ 'a partial MiB left', 3 * MIB, MIB + 1, 1 ],
        [ 'an account over its quota', MIB, 3 * MIB, -2 ]
    ])('rounds the space left down for %s', async (_, allocated, used, spaceLeft) => {
        vi.mocked(getSpaceUsage).mockResolvedValue({
            allocated,
            used
        });

        await expect(getDropboxData('token', 'key')).resolves.toHaveProperty('spaceLeft', spaceLeft);
    });

    it.each([
        [ 'display name', getDisplayName ],
        [ 'space usage', getSpaceUsage ]
    ])('logs and resolves with undefined when the %s request fails', async (_, request) => {
        const error = new Error('expired token');

        vi.mocked(getSpaceUsage).mockResolvedValue({
            allocated: MIB,
            used: 0
        });
        vi.mocked(request as typeof getDisplayName).mockRejectedValue(error);

        await expect(getDropboxData('token', 'key')).resolves.toBeUndefined();
        expect(logger.error).toHaveBeenCalledExactlyOnceWith(error);
    });
});
