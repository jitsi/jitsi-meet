import { describe, expect, it, vi } from 'vitest';

import { QUICK_REACTIONS } from './constants';
import { parseQuickReactions } from './functions';

vi.mock('../base/i18n/dateUtil', () => ({}));
vi.mock('../base/i18n/i18next', () => ({ default: {} }));
vi.mock('../base/participants/functions', () => ({}));
vi.mock('../conference/functions.any', () => ({}));
vi.mock('../custom-panel/functions', () => ({}));
vi.mock('../dynamic-branding/functions.any', () => ({}));
vi.mock('../file-sharing/functions.any', () => ({}));
vi.mock('../participants-pane/functions', () => ({}));
vi.mock('../subtitles/functions.any', () => ({}));
vi.mock('../visitors/functions', () => ({}));

describe('parseQuickReactions', () => {
    it('offers the default emoji without a config or a valid entry', () => {
        expect(parseQuickReactions(undefined)).toBe(QUICK_REACTIONS);
        expect(parseQuickReactions([ '', 42, ' ' ])).toBe(QUICK_REACTIONS);
    });

    it('keeps the order, drops duplicates and caps at the default length', () => {
        expect(parseQuickReactions([ '🎉', ' 🎉', '👍', '🚀', '🥳', '🙏', '💯', '🍕' ])).toEqual([
            { emoji: '🎉' },
            { emoji: '👍', labelKey: 'toolbar.accessibilityLabel.like' },
            { emoji: '🚀' },
            { emoji: '🥳' },
            { emoji: '🙏' }
        ]);
    });
});
