import { IReduxState, IStore } from '../../../app/types';

interface ILocalRecordingManager {
    isRecordingLocally: () => boolean;
    isSupported: () => boolean;
    selfRecording: {
        on: boolean;
        withVideo: boolean;
    };
    startLocalRecording: (store: IStore, onlySelf: boolean) => Promise<void>;
    stopLocalRecording: () => void;
    updateDesktopAudio: (state: IReduxState) => void;
    updateMicrophone: (state: IReduxState) => void;
}

const LocalRecordingManager: ILocalRecordingManager = {
    selfRecording: {
        on: false,
        withVideo: false
    },

    /**
     * Stops local recording.
     *
     * @returns {void}
     * */
    stopLocalRecording() { }, // eslint-disable-line @typescript-eslint/no-empty-function

    /**
     * Starts a local recording.
     *
     * @param {IStore} store - The Redux store.
     * @returns {void}
     */
    async startLocalRecording() { }, // eslint-disable-line @typescript-eslint/no-empty-function

    /**
     * Whether or not local recording is supported.
     *
     * @returns {boolean}
     */
    isSupported() {
        return false;
    },

    /**
     * Whether or not we're currently recording locally.
     *
     * @returns {boolean}
     */
    isRecordingLocally() {
        return false;
    },

    /**
     * Updates the shared desktop audio which is recorded.
     *
     * @returns {void}
     */
    updateDesktopAudio() { }, // eslint-disable-line @typescript-eslint/no-empty-function

    /**
     * Updates the microphone which is recorded.
     *
     * @returns {void}
     */
    updateMicrophone() { } // eslint-disable-line @typescript-eslint/no-empty-function

};

export default LocalRecordingManager;
