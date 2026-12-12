/**
 * The id of the notification that offers phone audio in the meeting.
 */
export const PHONE_AUDIO_OFFER_ID = 'PHONE_AUDIO_OFFER_ID';

/**
 * The ways to hear the meeting by phone: the meeting calls the user, or they dial in.
 */
export type PhoneAudio = PrejoinAudio.CALL_ME | PrejoinAudio.DIAL_IN;

/**
 * Whether phone audio waits to be offered in the meeting until audio and video fail to connect, or is offered.
 */
export type PhoneAudioOffer = 'due' | 'shown';

/**
 * Where the meeting's audio comes from, as chosen on the prejoin screen.
 */
export enum PrejoinAudio {
    CALL_ME = 'callMe',
    COMPUTER = 'computer',
    DIAL_IN = 'dialIn',
    NONE = 'none'
}
