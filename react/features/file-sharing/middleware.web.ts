import { v4 as uuidv4 } from 'uuid';

import { IStore } from '../app/types';
import { getCurrentConference } from '../base/conference/functions';
import { JitsiConferenceEvents } from '../base/lib-jitsi-meet';
import { getLocalParticipant, getParticipantDisplayName } from '../base/participants/functions';
import MiddlewareRegistry from '../base/redux/MiddlewareRegistry';
import StateListenerRegistry from '../base/redux/StateListenerRegistry';
import { addMessage } from '../chat/actions.any';
import { MESSAGE_TYPE_LOCAL, MESSAGE_TYPE_REMOTE } from '../chat/constants';
import { isChatTabVisible, isFileSharingTabVisible } from '../chat/functions';
import { showErrorNotification, showNotification, showSuccessNotification } from '../notifications/actions';
import { NOTIFICATION_TIMEOUT_TYPE, NOTIFICATION_TYPE } from '../notifications/constants';
import { I_AM_VISITOR_MODE } from '../visitors/actionTypes';

import {
    ADD_FILE,
    DOWNLOAD_FILE,
    REMOVE_FILE,
    UPDATE_FILE_UPLOAD_PROGRESS,
    UPLOAD_FILES,
    _CLEAR_FILES,
    _FILE_LIST_RECEIVED,
    _FILE_REMOVED
} from './actionTypes';
import { addFile, updateFileProgress } from './actions';
import { getFileExtension } from './functions.any';
import logger from './logger';
import { IFileMetadata } from './types';
import { downloadFile } from './utils';

const registeredConferences = new WeakSet<object>();

/**
 * Registers a change handler for state['features/base/conference'].conference to
 * set the event listeners needed for the file sharing feature to operate.
 */
StateListenerRegistry.register(
    state => state['features/base/conference'].conference,
    (conference, { dispatch, getState }) => {
        // A room without files sends no list, so nothing else removes the files of the previous room.
        dispatch({ type: _CLEAR_FILES });

        if (conference && !registeredConferences.has(conference)) {
            registeredConferences.add(conference);

            conference.on(JitsiConferenceEvents.FILE_SHARING_FILE_ADDED, (file: IFileMetadata) => {
                const state = getState();

                if (state['features/base/conference'].conference !== conference) {
                    return;
                }

                const localParticipant = getLocalParticipant(state);
                const isRemoteFile = file.authorParticipantId !== localParticipant?.id;

                // A file which is already listed can be delivered again, and counts only once.
                const shouldIncrementUnread = isRemoteFile
                    && !state['features/file-sharing'].files.has(file.fileId)
                    && !isFileSharingTabVisible(state['features/chat']);

                dispatch(addFile(file, shouldIncrementUnread));

                if (shouldIncrementUnread) {
                    dispatch(showNotification({
                        titleKey: 'fileSharing.newFileNotification',
                        titleArguments: { participantName: file.authorParticipantName, fileName: file.fileName }
                    }, NOTIFICATION_TIMEOUT_TYPE.SHORT));
                }
            });
            conference.on(JitsiConferenceEvents.FILE_SHARING_FILE_REMOVED, (fileId: string) => {
                const state = getState();

                if (state['features/base/conference'].conference !== conference) {
                    return;
                }

                const localParticipant = getLocalParticipant(state);
                const { files } = state['features/file-sharing'];
                const removedFile = files.get(fileId);

                if (removedFile && removedFile.authorParticipantId === localParticipant?.id
                        && !isFileSharingTabVisible(state['features/chat'])) {
                    dispatch(showNotification({
                        titleKey: 'fileSharing.fileRemovedByOther',
                        titleArguments: { fileName: removedFile.fileName },
                        appearance: NOTIFICATION_TYPE.WARNING
                    }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM));
                }

                dispatch({
                    type: _FILE_REMOVED,
                    fileId
                });

                // Notify external API about file deletion (for remote participants)
                APP.API.notifyFileDeleted(fileId);
            });

            conference.on(JitsiConferenceEvents.FILE_SHARING_FILES_RECEIVED, (files: Record<string, IFileMetadata>) => {
                const state = getState();

                if (state['features/base/conference'].conference !== conference) {
                    return;
                }

                const localParticipant = getLocalParticipant(state);
                const { files: existingFiles } = state['features/file-sharing'];
                const receivedFiles = Object.values(files);
                const newRemoteFileIds = receivedFiles.filter(
                    file => file.authorParticipantId !== localParticipant?.id && !existingFiles.has(file.fileId)
                ).map(file => file.fileId);

                dispatch({
                    type: _FILE_LIST_RECEIVED,
                    files,
                    newRemoteFileIds
                });

                // Notify external API about existing files (for participants joining late)
                receivedFiles.forEach(file => {
                    APP.API.notifyFileUploaded(file);
                });
            });
        }
    });

/**
 * Middleware that handles file sharing actions.
 *
 * @param {Store} store - The redux store.
 * @returns {Function}
 */
MiddlewareRegistry.register(store => next => action => {
    switch (action.type) {
    case I_AM_VISITOR_MODE: {
        if (!action.iAmVisitor) {
            const state = store.getState();
            const conference = getCurrentConference(state);

            conference?.getFileSharing()?.requestFileList?.();
        }

        return next(action);
    }

    case UPLOAD_FILES: {
        const state = store.getState();
        const conference = getCurrentConference(state);

        conference?.getShortTermCredentials(conference?.getFileSharing()?.getIdentityType()).then((token: string) => {
            // The user may have left or switched rooms while waiting for credentials.
            if (getCurrentConference(store.getState()) !== conference) {
                logger.warn('Skipped file upload: the conference changed while waiting for credentials');

                return;
            }

            for (const file of action.files) {
                uploadFile(file, store, token);
            }
        })
        .catch((err: unknown) => {
            if (getCurrentConference(store.getState()) !== conference) {
                logger.warn('Skipped file upload: the conference changed before getting credentials failed', err);

                return;
            }

            logger.error('Failed to get short-term credentials for file upload', err);
            store.dispatch(showErrorNotification({
                titleKey: 'fileSharing.uploadFailedTitle',
                descriptionKey: 'fileSharing.uploadFailedDescription'
            }, NOTIFICATION_TIMEOUT_TYPE.MEDIUM));
        });

        return next(action);
    }

    case UPDATE_FILE_UPLOAD_PROGRESS:
    case ADD_FILE: {
        const result = next(action);
        const state = store.getState();
        const { files } = state['features/file-sharing'];
        const file = action.type === ADD_FILE ? action.file as IFileMetadata : files.get(action.fileId);

        if (!file) {
            return result;
        }

        const localParticipant = getLocalParticipant(state);
        const isLocalFile = localParticipant?.id === file.authorParticipantId;

        // Only dispatch chat message for fully uploaded files (progress === 100).
        // Files that are still uploading have progress < 100, so we skip creating the message.
        // Once upload completes, for the local participant the file is broadcast with progress: 100 and the message
        // is created. Remote participants receive the file metadata only once the file is successfully uploaded and
        // the progress field will be undefined.
        if (file.progress === 100 || !isLocalFile) {
            store.dispatch(addMessage({
                displayName: file.authorParticipantName,
                fileMetadata: file,
                hasRead: isLocalFile || isChatTabVisible(state['features/chat']),
                isReaction: false,
                lobbyChat: false,
                message: '', // Empty message as the file metadata contains all info
                messageId: file.fileId,
                messageType: isLocalFile ? MESSAGE_TYPE_LOCAL : MESSAGE_TYPE_REMOTE,
                participantId: file.authorParticipantId,
                privateMessage: false,
                timestamp: file.timestamp
            }));

            APP.API.notifyFileUploaded(file);
        }

        return result;
    }

    case REMOVE_FILE: {
        const state = store.getState();
        const conference = getCurrentConference(state);
        const { files } = state['features/file-sharing'];
        const fileId = action.fileId;
        const existingMetadata = files.get(fileId);

        // ignore remove a file till the file is actually uploaded
        if (!conference || (existingMetadata?.progress ?? 100) !== 100) {
            return next(action);
        }

        // First, remove the file metadata so others won't attempt to download it anymore.
        conference.getFileSharing().removeFile(fileId);

        // remove it from local state
        store.dispatch({
            type: _FILE_REMOVED,
            fileId
        });

        // Notify external API about file deletion (for the local participant who deleted it)
        APP.API.notifyFileDeleted(fileId);

        const { fileSharing } = state['features/base/config'];
        const sessionId = conference.getMeetingUniqueId();

        // Now delete it from the server.
        conference.getShortTermCredentials(conference.getFileSharing().getIdentityType())
        .then((token: string) => fetch(`${fileSharing!.apiUrl!}/sessions/${sessionId}/files/${fileId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${token}`
            }
        }))
        .then((response: { ok: any; statusText: any; }) => {
            if (!response.ok) {
                throw new Error(`Failed to delete file: ${response.statusText}`);
            }
            store.dispatch(showSuccessNotification({
                titleKey: 'fileSharing.removeFileSuccess'
            }, NOTIFICATION_TIMEOUT_TYPE.SHORT));
        })
        .catch((error: any) => {
            logger.warn('Could not delete file:', error);
        });

        return next(action);
    }

    case DOWNLOAD_FILE: {
        const state = store.getState();
        const { fileSharing } = state['features/base/config'];
        const conference = getCurrentConference(state);
        const sessionId = conference?.getMeetingUniqueId();

        conference?.getShortTermCredentials(conference?.getFileSharing()?.getIdentityType())
        .then((token: string) => fetch(`${fileSharing!.apiUrl!}/sessions/${sessionId}/files/${action.fileId}`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`
            }
        }))
        .then((response: any) => response.json())
        .then((data: { fileName: string; presignedUrl: string; }) => {
            const { presignedUrl, fileName } = data;

            if (!presignedUrl) {
                throw new Error('No presigned URL found in the response.');
            }

            store.dispatch(showNotification({
                titleKey: 'fileSharing.downloadStarted'
            }, NOTIFICATION_TIMEOUT_TYPE.SHORT));

            return downloadFile(presignedUrl, fileName);
        })
        .catch((error: any) => {
            logger.warn('Could not download file:', error);

            store.dispatch(showErrorNotification({
                titleKey: 'fileSharing.downloadFailedTitle',
                descriptionKey: 'fileSharing.downloadFailedDescription',
                appearance: NOTIFICATION_TYPE.ERROR
            }, NOTIFICATION_TIMEOUT_TYPE.STICKY));
        });

        return next(action);
    }
    }

    return next(action);
});

/**
 * Uploads a file to the server.
 *
 * @param {File} file - The file to upload.
 * @param {IStore} store - The redux store.
 * @param {string} token - The token to use for requests.
 * @returns {void}
 */
function uploadFile(file: File, store: IStore, token: string): void {
    const state = store.getState();
    const conference = getCurrentConference(state);
    const sessionId = conference?.getMeetingUniqueId();
    const localParticipant = getLocalParticipant(state);
    const { fileSharing } = state['features/base/config'];
    const { connection } = state['features/base/connection'];
    const roomJid = conference?.room?.roomjid;

    const jid = connection!.getJid();
    const fileId = uuidv4();
    const fileMetadata: IFileMetadata = {
        authorParticipantId: localParticipant!.id,
        authorParticipantJid: jid,
        authorParticipantName: getParticipantDisplayName(state, localParticipant!.id),
        conferenceFullName: roomJid ?? '',
        fileId,
        fileName: file.name,
        fileSize: file.size,
        fileType: getFileExtension(file.name),
        timestamp: Date.now()
    };

    store.dispatch(addFile(fileMetadata));
    store.dispatch(updateFileProgress(fileId, 1));

    // Upload file.
    const formData = new FormData();

    formData.append('metadata', JSON.stringify(fileMetadata));

    // @ts-ignore
    formData.append('file', file as Blob, file.name);

    // Use XMLHttpRequest to track upload
    const xhr = new XMLHttpRequest();

    // The user may have left or switched rooms during the upload. The file no longer belongs to the current conference
    // then, and the previous one can't share it any more: its getFileSharing() returns undefined after leaving.
    const removeIfConferenceChanged = () => {
        if (getCurrentConference(store.getState()) === conference) {
            return false;
        }

        logger.warn(`Removed file ${fileId}: the conference changed during the upload`);
        store.dispatch({
            type: _FILE_REMOVED,
            fileId
        });

        return true;
    };

    const handleError = () => {
        if (removeIfConferenceChanged()) {
            return;
        }

        // A network error leaves status at 0 and statusText empty.
        const reason = xhr.status ? `HTTP ${xhr.status} ${xhr.statusText}`.trim() : 'network error';

        logger.warn(`Could not upload file ${fileId}: ${reason}`);

        store.dispatch({
            type: _FILE_REMOVED,
            fileId
        });
        store.dispatch(showErrorNotification({
            titleKey: 'fileSharing.uploadFileFailedTitle',
            titleArguments: {
                fileName: file.name
            },
            descriptionKey: 'fileSharing.uploadFailedDescription',
            appearance: NOTIFICATION_TYPE.ERROR
        }, NOTIFICATION_TIMEOUT_TYPE.STICKY));
    };

    xhr.open('POST', `${fileSharing!.apiUrl!}/sessions/${sessionId}/files`);
    xhr.responseType = 'json';

    if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = event => {
        if (event.lengthComputable) {
            // We use 99% as the max value to avoid showing 100% before the
            // upload is actually finished, that is, when the request is completed.
            const percent = Math.min((event.loaded / event.total) * 100, 99);

            store.dispatch(updateFileProgress(fileId, percent));
        }
    };

    xhr.onload = () => {
        if (removeIfConferenceChanged()) {
            return;
        }

        if (xhr.status >= 200 && xhr.status < 300) {
            // The user may have left or switched rooms during the upload.
            if (getCurrentConference(store.getState()) !== conference) {
                return;
            }

            store.dispatch(updateFileProgress(fileId, 100));

            const fileSharingHandler = conference?.getFileSharing();

            fileSharingHandler.addFile(fileMetadata);
            store.dispatch(showSuccessNotification({
                titleKey: 'fileSharing.fileUploadedSuccessfully'
            }, NOTIFICATION_TIMEOUT_TYPE.SHORT));
        } else {
            handleError();
        }
    };

    xhr.onerror = handleError;

    xhr.send(formData);
}
