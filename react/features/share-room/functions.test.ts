import { describe, expect, it, vi } from 'vitest';

import { IReduxState } from '../app/types';

import { getInviteOthersControl } from './functions';

vi.mock('../base/ui/components/BaseTheme.native', () => ({
    default: {
        palette: {
            icon01: '#FFFFFF',
            icon03: '#3D7CC9'
        }
    }
}));

describe('getInviteOthersControl', () => {
    it('returns active icon color when shareDialogVisible is true', () => {
        const state = {
            'features/share-room': {
                shareDialogVisible: true
            }
        } as unknown as IReduxState;

        expect(getInviteOthersControl(state)).toStrictEqual({
            color: '#3D7CC9',
            shareDialogVisible: true
        });
    });

    it('returns default icon color when shareDialogVisible is false', () => {
        const state = {
            'features/share-room': {
                shareDialogVisible: false
            }
        } as unknown as IReduxState;

        expect(getInviteOthersControl(state)).toStrictEqual({
            color: '#FFFFFF',
            shareDialogVisible: false
        });
    });
});
