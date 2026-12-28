// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { cleanSvg, createMuiBrandingTheme } from './functions.web';

describe('dynamic-branding functions.web', () => {
    describe('cleanSvg', () => {
        it('strips script tags and data-* attributes while preserving SVG markup', () => {
            const dirty = '<svg data-evil="1" viewBox="0 0 24 24"><script>alert(1)</script><path d="M0 0h24v24H0z"/></svg>';
            const cleaned = cleanSvg(dirty);

            expect(cleaned).toContain('<svg');
            expect(cleaned).toContain('<path');
            expect(cleaned).not.toContain('<script');
            expect(cleaned).not.toContain('data-evil');
        });
    });

    describe('createMuiBrandingTheme', () => {
        it('merges custom palette, shape, spacing, breakpoints, and converts numeric typography to rem', () => {
            const theme = createMuiBrandingTheme({
                palette: {
                    action01: '#123456',
                    uiBackground: '#abcdef'
                },
                shape: {
                    borderRadius: 12
                },
                spacing: [ 0, 4, 8, 16 ],
                typography: {
                    bodyShortRegular: {
                        fontSize: 16,
                        lineHeight: 24
                    }
                },
                breakpoints: {
                    values: {
                        '480': 500
                    }
                }
            } as any);

            expect((theme.palette as any).action01).toBe('#123456');
            expect((theme.palette as any).uiBackground).toBe('#abcdef');
            expect(theme.shape.borderRadius).toBe(12);
            expect((theme.typography as any).bodyShortRegular.fontSize).toBe('1rem');
            expect((theme.typography as any).bodyShortRegular.lineHeight).toBe('1.5rem');
            expect((theme.breakpoints.values as any)['480']).toBe(500);
            expect(theme.spacing(2)).toBe('8px');
        });
    });
});
