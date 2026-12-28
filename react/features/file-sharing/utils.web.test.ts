// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { downloadFile } from './utils';

const FILE_URL = 'https://files.example.com/1';
const OBJECT_URL = 'blob:https://example.com/1';

describe('file-sharing/utils', () => {
    const createObjectURL = vi.fn(() => OBJECT_URL);
    const revokeObjectURL = vi.fn();
    const fetchMock = vi.fn();
    let clicked: Array<{ connected: boolean; download: string; href: string; }>;

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        clicked = [];

        vi.stubGlobal('fetch', fetchMock);
        Object.assign(URL, {
            createObjectURL,
            revokeObjectURL
        });
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function(this: HTMLAnchorElement) {
            clicked.push({
                connected: this.isConnected,
                download: this.download,
                href: this.href
            });
        });
        fetchMock.mockResolvedValue({
            blob: () => Promise.resolve(new Blob([ 'content' ])),
            ok: true
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('downloads the file through a temporary link', async () => {
        await downloadFile(FILE_URL, 'notes.txt');

        expect(fetchMock).toHaveBeenCalledExactlyOnceWith(FILE_URL);
        expect(clicked).toStrictEqual([ {
            connected: true,
            download: 'notes.txt',
            href: OBJECT_URL
        } ]);
        expect(document.querySelector('a')).toBeNull();
    });

    it('does not set a file name when there is none', async () => {
        await downloadFile(FILE_URL, '');

        expect(clicked).toHaveLength(1);
        expect(clicked[0].download).toBe('');
    });

    it('revokes the object URL only after the click was handled', async () => {
        await downloadFile(FILE_URL, 'notes.txt');

        expect(revokeObjectURL).not.toHaveBeenCalled();

        vi.runAllTimers();

        expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(OBJECT_URL);
    });

    it('rejects with the status and does not trigger a download when the request fails', async () => {
        fetchMock.mockResolvedValue({
            ok: false,
            status: 404
        });

        await expect(downloadFile(FILE_URL, 'notes.txt')).rejects.toThrow('Failed to download file: 404');
        expect(createObjectURL).not.toHaveBeenCalled();
        expect(clicked).toStrictEqual([]);
    });

    it('propagates network errors', async () => {
        const error = new Error('offline');

        fetchMock.mockRejectedValue(error);

        await expect(downloadFile(FILE_URL, 'notes.txt')).rejects.toBe(error);
        expect(clicked).toStrictEqual([]);
    });
});
