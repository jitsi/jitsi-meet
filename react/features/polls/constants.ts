export const CHAR_LIMIT = 500;
export const ANSWERS_LIMIT = 255;

/**
 * The feature the server advertises when it enforces single answer polls (mod_polls_component).
 */
export const POLLS_SINGLE_ANSWER_FEATURE = 'http://jitsi.org/protocol/polls#single_answer';

/**
 * The feature the server advertises when it supports closing polls (mod_polls_component).
 */
export const POLLS_CLOSE_FEATURE = 'http://jitsi.org/protocol/polls#close';

/**
 * Maximum byte length of a new-poll JSON body. Matches POLL_PAYLOAD_LIMIT in
 * mod_polls_component.lua: a body of this size or larger is discarded.
 */
export const POLL_PAYLOAD_LIMIT = 1024;
