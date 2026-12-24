import { Reducer } from 'redux';
import { describe, expect, it } from 'vitest';

import { IReduxState } from '../app/types';
import { CONFERENCE_WILL_JOIN } from '../base/conference/actionTypes';
import ReducerRegistry from '../base/redux/ReducerRegistry';

import {
    ADD_FILE,
    UPDATE_FILE_UPLOAD_PROGRESS,
    _CLEAR_FILES,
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
    const reducer: Reducer<IReduxState['features/file-sharing']>
        = ReducerRegistry._elements['features/file-sharing'];

    it('returns the default state', () => {
        const state = reducer(undefined, { type: 'UNKNOWN_ACTION' });

        expect(state.files).toBeInstanceOf(Map);
        expect(state.files.size).toBe(0);
    });

    it('clears shared files before joining a conference and then accepts its file list', () => {
        const newFile = makeFile({ fileId: 'file-2', fileName: 'slides.pdf' });
        const previous = reducer(undefined, {
            files: { 'file-1': makeFile() },
            type: _FILE_LIST_RECEIVED
        });
        const cleared = reducer(previous, { type: CONFERENCE_WILL_JOIN });

        expect(cleared.files.size).toBe(0);
        expect(previous.files).toEqual(new Map([ [ 'file-1', makeFile() ] ]));

        const joined = reducer(cleared, {
            files: { 'file-2': newFile },
            type: _FILE_LIST_RECEIVED
        });

        expect(joined.files).toEqual(new Map([ [ 'file-2', newFile ] ]));
        expect(cleared.files.size).toBe(0);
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
        expect(state2.files.get('file-1')).toEqual(file1);
        expect(state2.files.get('file-2')).toEqual(file2);
    });

    it('handles _FILE_REMOVED immutably', () => {
        const file1 = makeFile({ fileId: 'file-1' });
        const file2 = makeFile({ fileId: 'file-2', fileName: 'slides.pdf' });
        const state1 = {
            files: new Map([
                [ 'file-1', file1 ],
                [ 'file-2', file2 ]
            ])
        };
        const state2 = reducer(state1, {
            type: _FILE_REMOVED,
            fileId: 'file-1'
        });

        expect(state2.files).not.toBe(state1.files);
        expect(state1.files.has('file-1')).toBe(true);
        expect(state2.files).toEqual(new Map([ [ 'file-2', file2 ] ]));
    });

    it('handles UPDATE_FILE_UPLOAD_PROGRESS for existing and missing files', () => {
        const file1 = makeFile({ fileId: 'file-1', progress: 1 });
        const file2 = makeFile({ fileId: 'file-2', fileName: 'slides.pdf', progress: 50 });
        const state1 = {
            files: new Map([
                [ 'file-1', file1 ],
                [ 'file-2', file2 ]
            ])
        };
        const state2 = reducer(state1, {
            type: UPDATE_FILE_UPLOAD_PROGRESS,
            fileId: 'file-1',
            progress: 75
        });

        expect(state2.files).not.toBe(state1.files);
        expect(state1.files.get('file-1')?.progress).toBe(1);
        expect(state2.files).toEqual(new Map([
            [ 'file-1', { ...file1, progress: 75 } ],
            [ 'file-2', file2 ]
        ]));

        const state3 = reducer(state2, {
            type: UPDATE_FILE_UPLOAD_PROGRESS,
            fileId: 'non-existent',
            progress: 50
        });

        expect(state3.files.size).toBe(2);
        expect(state3.files.has('non-existent')).toBe(false);
    });

    it('handles _CLEAR_FILES immutably', () => {
        const state = { files: new Map([ [ 'file-1', makeFile() ] ]) };

        expect(reducer(state, { type: _CLEAR_FILES }).files.size).toBe(0);
        expect(state.files.size).toBe(1);
    });

    it('handles _FILE_LIST_RECEIVED', () => {
        const oldFile = makeFile({ fileId: 'file-old', fileName: 'old.pdf' });
        const file1 = makeFile({ fileId: 'file-1' });
        const file2 = makeFile({ fileId: 'file-2', fileName: 'image.png' });
        const state = reducer({
            files: new Map([ [ 'file-old', oldFile ] ])
        }, {
            type: _FILE_LIST_RECEIVED,
            files: {
                'file-1': file1,
                'file-2': file2
            }
        });

        expect(state.files).toBeInstanceOf(Map);
        expect(state.files.size).toBe(2);
        expect(state.files.has('file-old')).toBe(false);
        expect(state.files.get('file-1')).toEqual(file1);
        expect(state.files.get('file-2')).toEqual(file2);
    });
});
