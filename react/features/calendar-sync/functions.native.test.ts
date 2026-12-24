import { beforeEach, describe, expect, it, vi } from 'vitest';

import { addLinkToCalendarEntry } from './functions.native';

const { findEventById, saveEvent, platform } = vi.hoisted(() => ({
    findEventById: vi.fn(),
    saveEvent: vi.fn(() => Promise.resolve('saved')),
    platform: { OS: 'ios' }
}));

vi.mock('react-native', () => {
    return {
        NativeModules: { AppInfo: {} },
        Platform: {
            get OS() {
                return platform.OS;
            },
            select: (spec: any) => spec[platform.OS]
        }
    };
});
vi.mock('react-native-calendar-events', () => {
    return { default: { findEventById,
        saveEvent } };
});
vi.mock('../invite/functions', () => {
    return { getShareInfoText: () => Promise.resolve('invite text') };
});
vi.mock('../app/actions.native', () => ({}));
vi.mock('./actions.native', () => ({}));
vi.mock('./functions.any', () => ({}));

describe('addLinkToCalendarEntry', () => {
    beforeEach(() => {
        platform.OS = 'ios';
        findEventById.mockReset();
        saveEvent.mockClear();
    });

    it('keeps the existing notes on iOS', async () => {
        findEventById.mockResolvedValue({ id: '1',
            title: 'Standup',
            notes: 'Agenda' });

        await addLinkToCalendarEntry({} as any, '1', 'https://example.com/room');

        expect(saveEvent).toHaveBeenCalledWith('Standup', { id: '1',
            notes: 'Agenda\n\ninvite text' });
    });

    it('keeps the existing description on Android', async () => {
        platform.OS = 'android';
        findEventById.mockResolvedValue({ id: '1',
            title: 'Standup',
            description: 'Agenda' });

        await addLinkToCalendarEntry({} as any, '1', 'https://example.com/room');

        expect(saveEvent).toHaveBeenCalledWith('Standup', { id: '1',
            description: 'Agenda\n\ninvite text' });
    });

    it('writes only the invite when there are no notes', async () => {
        findEventById.mockResolvedValue({ id: '1',
            title: 'Standup' });

        await addLinkToCalendarEntry({} as any, '1', 'https://example.com/room');

        expect(saveEvent).toHaveBeenCalledWith('Standup', { id: '1',
            notes: 'invite text' });
    });
});
