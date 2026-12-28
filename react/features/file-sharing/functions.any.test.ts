import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IReduxState, IStore } from '../app/types';
import { IConfig } from '../base/config/configType';
import {
    IconImage,
    IconShareDoc,
    IconVideo,
    IconVolumeUp
} from '../base/icons/svg';
import { MEET_FEATURES } from '../base/jwt/constants';
import { NOTIFICATION_TIMEOUT_TYPE, NOTIFICATION_TYPE } from '../notifications/constants';

import { MAX_FILE_SIZE } from './constants';
import {
    formatFileSize,
    formatTimestamp,
    getFileExtension,
    getFileIcon,
    isFileDrag,
    isFileSharingEnabled,
    isFileUploadingEnabled,
    processFiles
} from './functions.any';

const mocks = vi.hoisted(() => ({
    dispatch: vi.fn(),
    getLocalizedDateFormatter: vi.fn(),
    iAmVisitor: vi.fn(),
    isInBreakoutRoom: vi.fn(),
    isJwtFeatureEnabled: vi.fn(),
    showErrorNotification: vi.fn((payload, timeout) => ({
        type: 'SHOW_NOTIFICATION',
        payload,
        timeout
    })),
    uploadFiles: vi.fn((files: File[]) => ({
        type: 'UPLOAD_FILES',
        files
    }))
}));

vi.mock('../base/i18n/dateUtil', () => ({
    getLocalizedDateFormatter: mocks.getLocalizedDateFormatter
}));

vi.mock('../base/icons/svg', () => ({
    IconImage: () => 'IconImage',
    IconShareDoc: () => 'IconShareDoc',
    IconVideo: () => 'IconVideo',
    IconVolumeUp: () => 'IconVolumeUp'
}));

vi.mock('../base/jwt/functions', () => ({
    isJwtFeatureEnabled: mocks.isJwtFeatureEnabled
}));

vi.mock('../breakout-rooms/functions', () => ({
    isInBreakoutRoom: mocks.isInBreakoutRoom
}));

vi.mock('../notifications/actions', () => ({
    showErrorNotification: mocks.showErrorNotification
}));

vi.mock('../visitors/functions', () => ({
    iAmVisitor: mocks.iAmVisitor
}));

vi.mock('./actions', () => ({
    uploadFiles: mocks.uploadFiles
}));

/**
 * Builds a minimal Redux state for testing file-sharing functions.
 *
 * @param {Object} fileSharing - Optional fileSharing config overrides.
 * @param {boolean} omitConfig - Whether to omit features/base/config entirely.
 * @returns {IReduxState}
 */
function makeState(fileSharing?: IConfig['fileSharing'], omitConfig = false): IReduxState {
    if (omitConfig) {
        return {} as unknown as IReduxState;
    }

    return {
        'features/base/config': {
            fileSharing
        }
    } as unknown as IReduxState;
}

/**
 * Builds a minimal Redux store for testing processFiles.
 *
 * @param {IReduxState} state - The Redux state to return from getState.
 * @returns {IStore}
 */
function makeStore(state: IReduxState): IStore {
    return {
        dispatch: mocks.dispatch,
        getState: () => state
    } as unknown as IStore;
}

/**
 * Creates a minimal File-like object for testing.
 *
 * @param {string} name - File name.
 * @param {number} size - File size in bytes.
 * @returns {File}
 */
function makeFile(name: string, size: number): File {
    return {
        name,
        size
    } as File;
}

describe('File Sharing Functions Unit Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.isInBreakoutRoom.mockReturnValue(false);
        mocks.iAmVisitor.mockReturnValue(false);
        mocks.isJwtFeatureEnabled.mockReturnValue(true);
    });

    describe('isFileSharingEnabled', () => {
        it('returns true when enabled, apiUrl is set, and not in a breakout room', () => {
            const state = makeState({
                enabled: true,
                apiUrl: 'https://files.example.com'
            });

            expect(isFileSharingEnabled(state)).toBe(true);
        });

        it('returns false when config is missing', () => {
            expect(isFileSharingEnabled(makeState(undefined, true))).toBe(false);
        });

        it('returns false when fileSharing.enabled is false or missing', () => {
            expect(isFileSharingEnabled(makeState({
                enabled: false,
                apiUrl: 'https://files.example.com'
            }))).toBe(false);

            expect(isFileSharingEnabled(makeState({
                apiUrl: 'https://files.example.com'
            }))).toBe(false);
        });

        it('returns false when fileSharing.apiUrl is missing or empty', () => {
            expect(isFileSharingEnabled(makeState({
                enabled: true
            }))).toBe(false);

            expect(isFileSharingEnabled(makeState({
                enabled: true,
                apiUrl: ''
            }))).toBe(false);
        });

        it('returns false when in a breakout room', () => {
            mocks.isInBreakoutRoom.mockReturnValue(true);

            const state = makeState({
                enabled: true,
                apiUrl: 'https://files.example.com'
            });

            expect(isFileSharingEnabled(state)).toBe(false);
        });
    });

    describe('getFileExtension', () => {
        it.each([
            [ 'document.pdf', 'pdf' ],
            [ 'IMAGE.PNG', 'png' ],
            [ 'Video.Mp4', 'mp4' ],
            [ 'archive.tar.gz', 'gz' ],
            [ 'README', '' ],
            [ '', '' ],
            [ 'trailing.', '' ]
        ])('getFileExtension(%s) -> %s', (fileName, expected) => {
            expect(getFileExtension(fileName)).toBe(expected);
        });
    });

    describe('getFileIcon', () => {
        it.each([
            'mkv', 'mp4', 'mov', 'avi', 'webm'
        ])('returns IconVideo for %s', fileType => {
            expect(getFileIcon(fileType)).toBe(IconVideo);
        });

        it.each([
            'mp3', 'wav', 'ogg'
        ])('returns IconVolumeUp for %s', fileType => {
            expect(getFileIcon(fileType)).toBe(IconVolumeUp);
        });

        it.each([
            'jpg', 'jpeg', 'png', 'gif'
        ])('returns IconImage for %s', fileType => {
            expect(getFileIcon(fileType)).toBe(IconImage);
        });

        it.each([
            'pdf', 'txt', 'zip', ''
        ])('returns IconShareDoc for %s', fileType => {
            expect(getFileIcon(fileType)).toBe(IconShareDoc);
        });
    });

    describe('formatFileSize', () => {
        it.each([
            [ 0, '0 Bytes' ],
            [ -100, '0 Bytes' ],
            [ 512, '512 Bytes' ],
            [ 1024, '1 KB' ],
            [ 1536, '1.50 KB' ],
            [ 1234, '1.21 KB' ],
            [ 1024 * 1024, '1 MB' ],
            [ 1024 * 1024 * 1024, '1 GB' ],
            [ 1024 * 1.9999, '2 KB' ]
        ])('formatFileSize(%s) -> %s', (bytes, expected) => {
            expect(formatFileSize(bytes)).toBe(expected);
        });
    });

    describe('formatTimestamp', () => {
        it('formats date and time separated by a newline', () => {
            const format = vi.fn((pattern: string) => (pattern === 'MMM D' ? 'May 15' : '2:30 PM'));

            mocks.getLocalizedDateFormatter.mockReturnValue({ format });

            expect(formatTimestamp(1715783400000)).toBe('May 15\n2:30 PM');
            expect(mocks.getLocalizedDateFormatter).toHaveBeenCalledWith(1715783400000);
        });
    });

    describe('processFiles', () => {
        it('uploads files within default MAX_FILE_SIZE when maxFileSize is not configured', () => {
            const state = makeState({ enabled: true, apiUrl: 'https://files.example.com' });
            const store = makeStore(state);
            const validFile = makeFile('small.txt', MAX_FILE_SIZE);

            processFiles([ validFile ], store);

            expect(mocks.showErrorNotification).not.toHaveBeenCalled();
            expect(mocks.uploadFiles).toHaveBeenCalledWith([ validFile ]);
            expect(mocks.dispatch).toHaveBeenCalledWith({ type: 'UPLOAD_FILES', files: [ validFile ] });
            expect(mocks.dispatch).toHaveBeenCalledTimes(1);
        });

        it('rejects files exceeding default MAX_FILE_SIZE with error notification', () => {
            const state = makeState({ enabled: true, apiUrl: 'https://files.example.com' });
            const store = makeStore(state);
            const oversizedFile = makeFile('huge.zip', MAX_FILE_SIZE + 1);

            processFiles([ oversizedFile ], store);

            expect(mocks.showErrorNotification).toHaveBeenCalledWith({
                titleKey: 'fileSharing.fileTooLargeTitle',
                descriptionKey: 'fileSharing.fileTooLargeDescription',
                descriptionArguments: {
                    maxFileSize: formatFileSize(MAX_FILE_SIZE)
                },
                appearance: NOTIFICATION_TYPE.ERROR
            }, NOTIFICATION_TIMEOUT_TYPE.STICKY);
            expect(mocks.uploadFiles).not.toHaveBeenCalled();
            expect(mocks.dispatch).toHaveBeenCalledWith(expect.objectContaining({
                type: 'SHOW_NOTIFICATION',
                timeout: NOTIFICATION_TIMEOUT_TYPE.STICKY
            }));
            expect(mocks.dispatch).toHaveBeenCalledTimes(1);
        });

        it('respects custom maxFileSize and filters mixed batches', () => {
            const customLimit = 2048;
            const state = makeState({
                enabled: true,
                apiUrl: 'https://files.example.com',
                maxFileSize: customLimit
            });
            const store = makeStore(state);
            const validFile = makeFile('ok.txt', 2048);
            const oversizedFile = makeFile('big.txt', 2049);

            processFiles([ validFile, oversizedFile ], store);

            expect(mocks.showErrorNotification).toHaveBeenCalledTimes(1);
            expect(mocks.showErrorNotification).toHaveBeenCalledWith({
                titleKey: 'fileSharing.fileTooLargeTitle',
                descriptionKey: 'fileSharing.fileTooLargeDescription',
                descriptionArguments: {
                    maxFileSize: '2 KB'
                },
                appearance: NOTIFICATION_TYPE.ERROR
            }, NOTIFICATION_TIMEOUT_TYPE.STICKY);
            expect(mocks.uploadFiles).toHaveBeenCalledWith([ validFile ]);
            expect(mocks.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'SHOW_NOTIFICATION' }));
            expect(mocks.dispatch).toHaveBeenCalledWith({ type: 'UPLOAD_FILES', files: [ validFile ] });
            expect(mocks.dispatch).toHaveBeenCalledTimes(2);
        });

        it('bypasses size limit when maxFileSize is -1', () => {
            const state = makeState({
                enabled: true,
                apiUrl: 'https://files.example.com',
                maxFileSize: -1
            });
            const store = makeStore(state);
            const hugeFile = makeFile('massive.iso', MAX_FILE_SIZE * 10);

            processFiles([ hugeFile ], store);

            expect(mocks.showErrorNotification).not.toHaveBeenCalled();
            expect(mocks.uploadFiles).toHaveBeenCalledWith([ hugeFile ]);
            expect(mocks.dispatch).toHaveBeenCalledWith({ type: 'UPLOAD_FILES', files: [ hugeFile ] });
            expect(mocks.dispatch).toHaveBeenCalledTimes(1);
        });

        it('does not dispatch uploadFiles when fileList is empty', () => {
            const state = makeState({ enabled: true, apiUrl: 'https://files.example.com' });
            const store = makeStore(state);

            processFiles([], store);

            expect(mocks.showErrorNotification).not.toHaveBeenCalled();
            expect(mocks.uploadFiles).not.toHaveBeenCalled();
            expect(mocks.dispatch).not.toHaveBeenCalled();
        });
    });

    describe('isFileUploadingEnabled', () => {
        it('returns true when not a visitor, JWT feature enabled, and file sharing enabled', () => {
            const state = makeState({
                enabled: true,
                apiUrl: 'https://files.example.com'
            });

            expect(isFileUploadingEnabled(state)).toBe(true);
            expect(mocks.isJwtFeatureEnabled).toHaveBeenCalledWith(state, MEET_FEATURES.FILE_UPLOAD, false);
        });

        it('returns false when user is a visitor', () => {
            mocks.iAmVisitor.mockReturnValue(true);

            const state = makeState({
                enabled: true,
                apiUrl: 'https://files.example.com'
            });

            expect(isFileUploadingEnabled(state)).toBe(false);
        });

        it('returns false when JWT FILE_UPLOAD feature is disabled', () => {
            mocks.isJwtFeatureEnabled.mockReturnValue(false);

            const state = makeState({
                enabled: true,
                apiUrl: 'https://files.example.com'
            });

            expect(isFileUploadingEnabled(state)).toBe(false);
        });

        it('returns false when file sharing is disabled', () => {
            const state = makeState({
                enabled: false,
                apiUrl: 'https://files.example.com'
            });

            expect(isFileUploadingEnabled(state)).toBe(false);
        });
    });
    describe('isFileDrag', () => {
        const dragOf = (types: string[]) => {
            return { types };
        };

        it('is true for a drag of files', () => {
            expect(isFileDrag(dragOf([ 'Files' ]))).toBe(true);
        });

        it('is true for a drag of files that carries text too, like an image dragged from a page', () => {
            expect(isFileDrag(dragOf([ 'text/html', 'Files' ]))).toBe(true);
        });

        it('is false for a drag of plain text', () => {
            expect(isFileDrag(dragOf([ 'text/plain' ]))).toBe(false);
        });

        it('is false for a drag of a link', () => {
            expect(isFileDrag(dragOf([ 'text/uri-list', 'text/plain' ]))).toBe(false);
        });

        it('is false when the event has no data', () => {
            expect(isFileDrag(undefined)).toBe(false);
            expect(isFileDrag(null)).toBe(false);
        });

        it('reads types given as a list rather than an array', () => {
            const types = {
                0: 'Files',
                length: 1
            };

            expect(isFileDrag({ types })).toBe(true);
        });
    });
});
