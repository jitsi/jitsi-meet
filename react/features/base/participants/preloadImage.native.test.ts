import { describe, expect, it, vi } from 'vitest';

import { preloadImage } from './preloadImage.native';

const { prefetch } = vi.hoisted(() => {
    return {
        prefetch: vi.fn(() => Promise.resolve(true))
    };
});

vi.mock('react-native', () => {
    return {
        Image: { prefetch }
    };
});
vi.mock('./functions', () => {
    return {
        isIconUrl: (icon?: string | Object) => Boolean(icon) && (typeof icon === 'object' || typeof icon === 'function')
    };
});

describe('preloadImage', () => {
    it('resolves an icon with the same shape as a loaded image', async () => {
        const icon = () => null;

        await expect(preloadImage(icon, false)).resolves.toEqual({
            isUsingCORS: false,
            src: icon
        });
        expect(prefetch).not.toHaveBeenCalled();
    });

    it('prefetches an image URL', async () => {
        await expect(preloadImage('https://example.com/avatar.png', false)).resolves.toEqual({
            isUsingCORS: false,
            src: 'https://example.com/avatar.png'
        });
        expect(prefetch).toHaveBeenCalledWith('https://example.com/avatar.png');
    });
});
