import { doGetJSON } from '../base/util/httpUtils';

import { SIP_ADDRESS_REGEX } from './constants';

/**
 * Sends an ajax request to check if the phone number can be called.
 *
 * @param {string} dialNumber - The dial number to check for validity.
 * @param {string} dialOutAuthUrl - The endpoint to use for checking validity.
 * @param {string} region - The region we are connected to.
 * @returns {Promise} - The promise created by the request.
 */
export async function checkDialNumber(
        dialNumber: string,
        dialOutAuthUrl: string,
        region: string
): Promise<{ allow?: boolean; country?: string; phone?: string; }> {
    const res = await fetch(`${dialOutAuthUrl}?phone=${dialNumber}&region=${region}`);

    if (!res.ok) {
        throw new Error('Request not successful!');
    }

    return res.json();
}

/**
 * Sends an ajax request to check if the outbound call is permitted.
 *
 * @param {string} dialOutRegionUrl - The config endpoint.
 * @param {string} jwt - The jwt token.
 * @param {string} appId - The customer id.
 * @param {string} phoneNumber - The destination phone number.
 * @returns {Promise} - The promise created by the request.
 */
export function checkOutboundDestination(
        dialOutRegionUrl: string,
        jwt: string,
        appId: string,
        phoneNumber: string
): Promise<any> {
    return doGetJSON(dialOutRegionUrl, true, {
        body: JSON.stringify({
            appId,
            phoneNumber
        }),
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${jwt}`,
            'Content-Type': 'application/json'
        }
    });
}

/**
 * Removes all non-numeric characters from a string.
 *
 * @param {string} text - The string from which to remove all characters except
 * numbers.
 * @returns {string} A string with only numbers.
 */
export function getDigitsOnly(text = ''): string {
    return text.replace(/\D/g, '');
}

/**
 * RegExp to use to determine if some text might be a phone number.
 *
 * @returns {RegExp}
 */
export function isPhoneNumberRegex(): RegExp {
    const regexString = (typeof interfaceConfig !== 'undefined' && interfaceConfig.PHONE_NUMBER_REGEX)
        || '^[0-9+()-\\s]*$';

    return new RegExp(regexString);
}

/**
 * Checks whether a string looks like it could be for a phone number.
 *
 * @param {string} text - The text to check whether or not it could be a phone
 * number.
 * @returns {boolean} True if the string looks like it could be a phone number.
 */
export function isMaybeAPhoneNumber(text: string): boolean {
    return isPhoneNumberRegex().test(text) && Boolean(getDigitsOnly(text).length);
}

/**
 * Checks whether a string matches a sip address format.
 *
 * @param {string} text - The text to check.
 * @returns {boolean} True if provided text matches a sip address format.
 */
export function isASipAddress(text: string): boolean {
    return SIP_ADDRESS_REGEX.test(text);
}
