import { IReduxState } from '../app/types';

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
    return new Promise(resolve => {
        const img = document.createElement('img');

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
            const srcW = img.naturalWidth || img.width;
            const srcH = img.naturalHeight || img.height;

            if (!srcW || !srcH || srcW <= 0 || srcH <= 0 || !width || !height || width <= 0 || height <= 0) {
                // Encode image to data-uri with base64 version of compressed image.
                resolve(canvas.toDataURL('image/jpeg', 0.5));

                return;
            }

            const srcRatio = srcW / srcH;
            const dstRatio = width / height;

            let sx = 0;
            let sy = 0;
            let sWidth = srcW;
            let sHeight = srcH;

            if (srcRatio > dstRatio) {
                sWidth = srcH * dstRatio;
                sx = (srcW - sWidth) / 2;
            } else if (srcRatio < dstRatio) {
                sHeight = srcW / dstRatio;
                sy = (srcH - sHeight) / 2;
            }

            // Draw source image into the off-screen canvas keeping aspect ratio (object-fit: cover).
            context?.drawImage(img as any, sx, sy, sWidth, sHeight, 0, 0, width, height);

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
export function timeout(milliseconds: number, promise: Promise<any>): Promise<Object> {
    return new Promise((resolve, reject) => {
        setTimeout(() => {
            reject(new Error('408'));

            return;
        }, milliseconds);

        promise.then(resolve, reject);
    });
}
