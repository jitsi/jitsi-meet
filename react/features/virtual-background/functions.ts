import { IReduxState } from '../app/types';
import { isMobileBrowser } from '../base/environment/utils';

import { VIRTUAL_BACKGROUND_TYPE } from './constants';

let filterSupport: boolean | undefined;

/**
 * Checks context filter support.
 *
 * @returns {boolean} True if the filter is supported and false if the filter is not supported by the browser.
 */
export function checkBlurSupport() {
    if (typeof filterSupport === 'undefined') {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        filterSupport = typeof ctx?.filter !== 'undefined';

        canvas.remove();
    }

    return filterSupport;
}

/**
 * Checks whether the configured engine can draw a virtual background in this browser.
 * It is off on mobile browsers; only V1 needs the canvas filter for every background type.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean}
 */
export function isVirtualBackgroundSupported(state: IReduxState) {
    if (isMobileBrowser()) {
        return false;
    }

    return state['features/base/config'].virtualBackground?.enableV2 !== false || checkBlurSupport();
}

/**
 * Checks whether a background of the given type can be drawn in this browser.
 * Blur needs the canvas filter on both engines.
 *
 * @param {IReduxState} state - The state of the app.
 * @param {string} [backgroundType] - The background type.
 * @returns {boolean}
 */
export function isBackgroundTypeSupported(state: IReduxState, backgroundType?: string) {
    return isVirtualBackgroundSupported(state) && (backgroundType !== VIRTUAL_BACKGROUND_TYPE.BLUR || checkBlurSupport());
}

/**
 * Checks if virtual background is enabled.
 *
 * @param {IReduxState} state - The state of the app.
 * @returns {boolean} True if virtual background is enabled and false if virtual background is disabled.
 */
export function checkVirtualBackgroundEnabled(state: IReduxState) {
    const config = state['features/base/config'];

    return config.virtualBackground?.disabled !== true;
}

/**
 * Convert blob to base64.
 *
 * @param {Blob} blob - The link to add info with.
 * @returns {Promise<string>}
 */
export const blobToData = (blob: Blob) =>
    new Promise(resolve => {
        const reader = new FileReader();

        reader.onloadend = () => resolve(reader.result?.toString());
        reader.readAsDataURL(blob);
    });

/**
 * Convert blob to base64.
 *
 * @param {string} url - The image url.
 * @returns {Object} - Returns the converted blob to base64.
 */
export const toDataURL = async (url: string) => {
    const response = await fetch(url);
    const blob = await response.blob();
    const resData = await blobToData(blob);

    return resData;
};

/**
 * Resizes an image to fit within the specified bounding dimensions while maintaining its aspect ratio.
 *
 * @param {Object} base64image - Base64 image extraction.
 * @param {number} width - Maximum width for the resized image.
 * @param {number} height - Maximum height for the resized image.
 * @returns {Promise<string>}
 */
export function resizeImage(base64image: any, width = 1920, height = 1080): Promise<string> {

    // In order to work on Firefox browser we need to handle the asynchronous nature of image loading;  We need to use
    // a promise mechanism. The reason why it 'works' without this mechanism in Chrome is actually 'by accident' because
    // the image happens to be in the cache and the browser is able to deliver the uncompressed/decoded image
    // before using the image in the drawImage call.
    return new Promise((resolve, reject) => {
        const img = document.createElement('img');

        img.onerror = () => reject(new Error('Failed to load image'));

        img.onload = function() {
            // Create an off-screen canvas.
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d');

            // Scale down to fit within bounding box while preserving aspect ratio.
            const nw = img.naturalWidth || width;
            const nh = img.naturalHeight || height;
            const scale = Math.min(1, width / nw, height / nh);
            const targetWidth = Math.round(nw * scale);
            const targetHeight = Math.round(nh * scale);

            canvas.width = targetWidth;
            canvas.height = targetHeight;

            context?.drawImage(img, 0, 0, targetWidth, targetHeight);

            // Encode image to data-uri with base64 version of compressed image.
            resolve(canvas.toDataURL('image/jpeg', 0.5));
        };
        img.src = base64image;
    });
}

/**
 * Creating a wrapper for promises on a specific time interval.
 *
 * @param {number} milliseconds - The number of milliseconds to wait the specified
 * {@code promise} to settle before automatically rejecting the returned
 * {@code Promise}.
 * @param {Promise} promise - The {@code Promise} for which automatic rejecting
 * after the specified timeout is to be implemented.
 * @returns {Promise}
 */
export function timeout<T>(milliseconds: number, promise: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        let timerId: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
            timerId = undefined;
            reject(new Error('408'));
        }, milliseconds);

        const clearTimer = () => {
            if (timerId !== undefined) {
                clearTimeout(timerId);
                timerId = undefined;
            }
        };

        promise.then(
            value => {
                clearTimer();
                resolve(value);
            },
            reason => {
                clearTimer();
                reject(reason);
            }
        );
    });
}
