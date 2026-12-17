import { describe, expect, it } from 'vitest';

import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    ADD_FILE,
    UPDATE_FILE_UPLOAD_PROGRESS,
    _FILE_LIST_RECEIVED,
    _FILE_REMOVED
} from './actionTypes';
import './reducer';
import { IFileMetadata } from './types';

const makeFile = (overrides: Partial<IFileMetadata> = {}): IFileMetadata => ({
    authorParticipantId: 'p1',
    authorParticipantJid: 'p1@muc.example.com',
    authorParticipantName: 'Alice',
    conferenceFullName: 'room@conference.example.com',
    fileId: 'file-1',
    fileName: 'notes.pdf',
    fileSize: 1024,
    fileType: 'pdf',
    timestamp: 1000,
    ...overrides
});

describe('features/file-sharing reducer', () => {
    const reducer = ReducerRegistry._elements['features/file-sharing'] as (state: any, action: any) => any;

    it('returns the default state', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state.files).toBeInstanceOf(Map);
        expect(state.files.size).toBe(0);
    });

    it('returns the current state for an unknown action', () => {
        const state = { files: new Map([ [ 'file-1', makeFile() ] ]) };

        expect(reducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state);
    });

    it('handles ADD_FILE immutably', () => {
        const file1 = makeFile({ fileId: 'file-1' });
        const state1 = reducer(undefined, {
            type: ADD_FILE,
            file: file1
        });

        expect(state1.files.get('file-1')).toEqual(file1);

        const file2 = makeFile({ fileId: 'file-2', fileName: 'slides.pdf' });
        const state2 = reducer(state1, {
            type: ADD_FILE,
            file: file2
        });

        expect(state2.files).not.toBe(state1.files);
        expect(state1.files.has('file-2')).toBe(false);
        expect(state2.files.get('file-2')).toEqual(file2);
    });

    it('handles _FILE_REMOVED immutably', () => {
        const file1 = makeFile({ fileId: 'file-1' });
        const state1 = reducer(undefined, {
            type: ADD_FILE,
            file: file1
        });
        const state2 = reducer(state1, {
            type: _FILE_REMOVED,
            fileId: 'file-1'
        });

        expect(state2.files).not.toBe(state1.files);
        expect(state1.files.has('file-1')).toBe(true);
        expect(state2.files.has('file-1')).toBe(false);
    });

    it('handles UPDATE_FILE_UPLOAD_PROGRESS for existing and missing files', () => {
        const file1 = makeFile({ fileId: 'file-1', progress: 1 });
        const state1 = reducer(undefined, {
            type: ADD_FILE,
            file: file1
        });
        const state2 = reducer(state1, {
            type: UPDATE_FILE_UPLOAD_PROGRESS,
            fileId: 'file-1',
            progress: 75
        });

        expect(state2.files).not.toBe(state1.files);
        expect(state1.files.get('file-1')?.progress).toBe(1);
        expect(state2.files.get('file-1')?.progress).toBe(75);

        const state3 = reducer(state2, {
            type: UPDATE_FILE_UPLOAD_PROGRESS,
            fileId: 'non-existent',
            progress: 50
        });

        expect(state3.files.size).toBe(1);
        expect(state3.files.has('non-existent')).toBe(false);
    });

    it('handles _FILE_LIST_RECEIVED', () => {
        const file1 = makeFile({ fileId: 'file-1' });
        const file2 = makeFile({ fileId: 'file-2', fileName: 'image.png' });
        const state = reducer(undefined, {
            type: _FILE_LIST_RECEIVED,
            files: {
                'file-1': file1,
                'file-2': file2
            }
        });

        expect(state.files).toBeInstanceOf(Map);
        expect(state.files.size).toBe(2);
        expect(state.files.get('file-1')).toEqual(file1);
        expect(state.files.get('file-2')).toEqual(file2);
    });
});
