/**
 * The type of the action which signals that a Poll will be changed
 *
 * {
 *     type: CHANGE_VOTE,
 * }
 *
 */
export const CHANGE_VOTE = 'CHANGE_VOTE';

/**
 * The type of the action which signals that we need to clear all polls from the state.
 * For example, we are moving to another conference.
 *
 * {
 *     type: CLEAR_POLLS
 * }
 */
export const CLEAR_POLLS = 'CLEAR_POLLS';

/**
 * The type of the action triggered when the poll is editing.
 *
 * {
 *     type: EDIT_POLL,
 *     pollId: string,
 *     editing: boolean
 * }
 */
export const EDIT_POLL = 'EDIT_POLL';

/**
 * The type of the action which signals that a new Poll was received.
 *
 * {
 *     type: RECEIVE_POLL,
 *     poll: Poll,
 *     notify: boolean
 * }
 *
 */
export const RECEIVE_POLL = 'RECEIVE_POLL';

/**
 * The type of the action which signals that a poll was closed, thus it does not take answers anymore.
 *
 * {
 *     type: RECEIVE_POLL_CLOSED,
 *     answers: Array<IAnswerData>,
 *     pollId: string
 * }
 */
export const RECEIVE_POLL_CLOSED = 'RECEIVE_POLL_CLOSED';

/**
 * The type of the action which signals that a new Answer was received.
 *
 * {
 *     type: RECEIVE_ANSWER,
 *     answer: IIncomingAnswerData
 * }
 */
export const RECEIVE_ANSWER = 'RECEIVE_ANSWER';

/**
 * The type of the action which registers a vote.
 *
 * {
 *     type: REGISTER_VOTE,
 *     answers: Array<boolean> | null,
 *     pollId: string
 * }
 */
export const REGISTER_VOTE = 'REGISTER_VOTE';

/**
 * Restores the previous vote after a rejected submission.
 */
export const RESTORE_VOTE = 'RESTORE_VOTE';

/**
 * The type of the action triggered when the form which creates or edits a poll replaces the list of polls, or when
 * it closes.
 *
 * {
 *     type: POLL_FORM_OPEN_CHANGED,
 *     open: boolean
 * }
 */
export const POLL_FORM_OPEN_CHANGED = 'POLL_FORM_OPEN_CHANGED';

/**
 * The type of the action which signals that we need to remove poll.
 *
 * {
 *     type: REMOVE_POLL,
 *     pollId: string,
 *     poll: IPoll
 * }
 */
export const REMOVE_POLL = 'REMOVE_POLL';

/**
 * The type of the action triggered when the poll tab in chat pane is closed
 *
 * {
 *     type: RESET_UNREAD_POLLS_COUNT,
 * }
 */
export const RESET_UNREAD_POLLS_COUNT = 'RESET_UNREAD_POLLS_COUNT';

/**
 * The type of the action which keeps the unsaved changes of a poll that is being edited.
 *
 * {
 *     type: SET_POLL_EDIT_DRAFT,
 *     pollId: string,
 *     draft: IPollEditDraft
 * }
 */
export const SET_POLL_EDIT_DRAFT = 'SET_POLL_EDIT_DRAFT';

/**
 * The type of the action triggered when the poll is saved.
 *
 * {
 *     type: SAVE_POLL,
 *     poll: IPollData
 * }
 */
export const SAVE_POLL = 'SAVE_POLL';
