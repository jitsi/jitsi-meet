import { createSelector } from 'reselect';
import { v4 as uuidv4 } from 'uuid';

import { IReduxState } from '../app/types';
import { REACTIONS_ENABLED } from '../base/flags/constants';
import { getFeatureFlag } from '../base/flags/functions';
import { getLocalParticipant } from '../base/participants/functions';
import { extractFqnFromPath } from '../dynamic-branding/functions.any';
import { iAmVisitor } from '../visitors/functions';

import {
    IReaction,
    IReactionEmojiProps,
    IReactions,
    REACTIONS,
    REACTION_SOUND,
    ReactionThreshold,
    SOUNDS_THRESHOLDS
} from './constants';
import logger from './logger';

/**
 * The allowed name of a custom reaction. It is sent to the other participants as the reaction key.
 */
const CUSTOM_REACTION_NAME = /^[a-zA-Z0-9_-]{1,32}$/;

/**
 * The maximum length of a configured emoji, in UTF-16 code units. Leaves room for ZWJ sequences.
 */
const MAX_EMOJI_LENGTH = 32;

/**
 * The maximum length of the label of a custom reaction, shown in the tooltip and as the aria label.
 */
const MAX_LABEL_LENGTH = 64;

/**
 * The allowed sound file name: a plain file name, so it can only name a file in the sounds folder.
 */
const SOUND_FILE_NAME = /^[\w-][\w.-]{0,63}\.(mp3|m4a|ogg|opus|wav)$/i;

/**
 * The most reactions the menu shows. Its layout, on web and native, fits one row of the built-in ones.
 */
export const MAX_MENU_REACTIONS = Object.keys(REACTIONS).length;

/**
 * Returns the trimmed emoji if the value is usable as a reaction emoji.
 *
 * @param {unknown} value - The configured emoji.
 * @returns {string|undefined}
 */
export function toReactionEmoji(value: unknown): string | undefined {
    if (typeof value !== 'string') {
        return undefined;
    }

    const emoji = value.trim();

    return emoji.length > 0 && emoji.length <= MAX_EMOJI_LENGTH ? emoji : undefined;
}

/**
 * Whether the key names a reaction of the given set. Unlike `in`, ignores inherited keys.
 *
 * @param {IReactions} reactions - The reactions.
 * @param {string} key - The reaction key.
 * @returns {boolean}
 */
export function isKnownReaction(reactions: IReactions, key: string): boolean {
    return Object.prototype.hasOwnProperty.call(reactions, key);
}

/**
 * Resolves the `sound` of a `reactions.menu` entry to the sound file played at every threshold. A
 * built-in reaction name reuses the default sound of that reaction, even if the menu gives it another
 * one; a file name plays that file from the sounds folder. The mobile apps play only the files
 * bundled with them, so they ignore file names.
 *
 * @param {unknown} sound - The configured sound.
 * @param {unknown} name - The name of the entry, for the warnings.
 * @returns {string[]|undefined} One file per threshold, undefined if there is no usable sound.
 */
function toReactionSoundFiles(sound: unknown, name: unknown): string[] | undefined {
    if (sound === undefined) {
        return undefined;
    }

    if (typeof sound === 'string' && isKnownReaction(REACTIONS, sound)) {
        return REACTIONS[sound].soundFiles;
    }

    if (typeof sound !== 'string' || !SOUND_FILE_NAME.test(sound)) {
        logger.warn(`Ignoring the sound of reactions.menu entry ${name}: needs a built-in reaction name or `
            + 'a file name in the sounds folder', sound);

        return undefined;
    }

    if (navigator.product === 'ReactNative') {
        logger.warn(`Ignoring the sound of reactions.menu entry ${name}: the app plays only the sounds `
            + 'of the built-in reactions', sound);

        return undefined;
    }

    return SOUNDS_THRESHOLDS.map(() => sound);
}

/**
 * Returns the trimmed label of a custom reaction if it is usable.
 *
 * @param {unknown} label - The configured label.
 * @param {string} name - The name of the entry, for the warning.
 * @returns {string|undefined}
 */
function toReactionLabel(label: unknown, name: string): string | undefined {
    const trimmed = typeof label === 'string' ? label.trim() : '';

    if (trimmed.length > MAX_LABEL_LENGTH) {
        logger.warn(`Ignoring the label of reactions.menu entry ${name}: longer than ${MAX_LABEL_LENGTH} `
            + 'characters');

        return undefined;
    }

    return trimmed || undefined;
}

/**
 * The fields of an object entry of `reactions.menu`, not validated yet.
 */
interface IMenuEntryFields {
    emoji?: unknown;
    label?: unknown;
    name?: unknown;
    sound?: unknown;
}

/**
 * Returns the fields of a `reactions.menu` entry; none if the entry is not an object.
 *
 * @param {unknown} entry - The entry.
 * @returns {IMenuEntryFields}
 */
function getMenuEntryFields(entry: unknown): IMenuEntryFields {
    return typeof entry === 'object' && entry !== null ? entry : {};
}

/**
 * Builds a reaction from an object entry of `reactions.menu`: a built-in reaction with its own
 * `sound`, or a custom reaction `{ name, emoji, label?, sound? }`.
 *
 * @param {unknown} entry - The entry.
 * @param {IReactions} reactions - The reactions built so far.
 * @returns {IReaction|undefined} The reaction, undefined if the entry is invalid.
 */
function parseReactionEntry(entry: unknown, reactions: IReactions): IReaction | undefined {
    const { emoji: rawEmoji, label, name, sound } = getMenuEntryFields(entry);
    const soundFiles = toReactionSoundFiles(sound, name);

    if (typeof name === 'string' && isKnownReaction(REACTIONS, name)) {
        if (rawEmoji !== undefined || label !== undefined) {
            logger.warn(`Ignoring the emoji and label of reactions.menu entry ${name}: a built-in reaction`);
        }

        return soundFiles ? { ...REACTIONS[name], soundFiles } : REACTIONS[name];
    }

    const emoji = toReactionEmoji(rawEmoji);

    // `name in {}` rejects the Object.prototype keys (`__proto__`, `constructor`, ...).
    if (typeof name !== 'string' || !CUSTOM_REACTION_NAME.test(name) || name in {}
            || isKnownReaction(reactions, name) || !emoji) {
        logger.warn('Ignoring reactions.menu entry: needs a unique name of letters, digits, - or _, '
            + 'and an emoji', entry);

        return undefined;
    }

    return {
        emoji,
        label: toReactionLabel(label, name),
        message: emoji,
        ...soundFiles ? { soundFiles, soundId: `${REACTION_SOUND}_CUSTOM_${name}_` } : {}
    };
}

/**
 * Builds the reactions from the `reactions.menu` config. An entry is the name of a built-in reaction,
 * a built-in reaction with its own sound `{ name, sound }`, or a custom reaction
 * `{ name, emoji, label?, sound? }`. A sound is a built-in reaction name, whose default sound is
 * reused, or the name of a file in the sounds folder. Invalid entries, and entries past
 * {@link MAX_MENU_REACTIONS}, are dropped. Without a valid entry, the menu holds the built-in reactions.
 *
 * @param {unknown} menu - The `reactions.menu` config.
 * @returns {{ menu: string[], reactions: IReactions }} The keys the menu shows, in order, and every
 * reaction that can be displayed: the built-in ones and the custom ones.
 */
export function parseReactionsMenu(menu: unknown): { menu: string[]; reactions: IReactions; } {
    const keys: string[] = [];
    const reactions: IReactions = { ...REACTIONS };

    const entries: unknown[] = Array.isArray(menu) ? menu : [];

    for (const entry of entries) {
        if (keys.length === MAX_MENU_REACTIONS) {
            logger.warn(`reactions.menu holds more than ${MAX_MENU_REACTIONS} reactions, ignoring the rest`);
            break;
        }

        const name = typeof entry === 'string' ? entry : getMenuEntryFields(entry).name;

        if (typeof name === 'string' && keys.includes(name)) {
            logger.warn(`Ignoring reactions.menu entry ${name}: a duplicate`);
            continue;
        }

        if (typeof entry === 'string') {
            if (isKnownReaction(REACTIONS, entry)) {
                keys.push(entry);
            } else {
                logger.warn(`Ignoring reactions.menu entry ${entry}: not a built-in reaction`);
            }
            continue;
        }

        const reaction = parseReactionEntry(entry, reactions);

        // A valid entry has a string name.
        if (reaction && typeof name === 'string') {
            reactions[name] = reaction;
            keys.push(name);
        }
    }

    if (Array.isArray(menu) && !keys.length) {
        logger.warn('reactions.menu holds no valid entry, using the built-in reactions');
    }

    return {
        menu: keys.length ? keys : Object.keys(REACTIONS),
        reactions
    };
}

const getReactionsConfig = createSelector(
    (state: IReduxState) => state['features/base/config'].reactions?.menu,
    parseReactionsMenu
);

/**
 * Returns every reaction that can be displayed: the built-in ones and the configured custom ones.
 * A received reaction outside this set is dropped, so all participants need the same custom reactions.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {IReactions}
 */
export function getReactions(state: IReduxState): IReactions {
    return getReactionsConfig(state).reactions;
}

/**
 * Returns the keys of the reactions offered in the reactions menu, in order.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {string[]}
 */
export function getReactionsMenu(state: IReduxState): string[] {
    return getReactionsConfig(state).menu;
}

/**
 * Returns the queue of reactions.
 *
 * @param {Object} state - The state of the application.
 * @returns {Array}
 */
export function getReactionsQueue(state: IReduxState): Array<IReactionEmojiProps> {
    return state['features/reactions'].queue;
}

/**
 * Returns chat message from reactions buffer.
 *
 * @param {Array} buffer - The reactions buffer.
 * @param {IReactions} reactions - The known reactions.
 * @returns {string}
 */
export function getReactionMessageFromBuffer(buffer: Array<string>, reactions: IReactions): string {
    return buffer
        .filter(reaction => isKnownReaction(reactions, reaction))
        .map<string>(reaction => reactions[reaction].message)
        .reduce((acc, val) => `${acc}${val}`, '');
}

/**
 * Returns reactions array with uid.
 *
 * @param {Array} buffer - The reactions buffer.
 * @param {IReactions} reactions - The known reactions.
 * @returns {Array}
 */
export function getReactionsWithId(buffer: Array<string>, reactions: IReactions): Array<IReactionEmojiProps> {
    return buffer
        .filter(reaction => isKnownReaction(reactions, reaction))
        .map<IReactionEmojiProps>(reaction => {
            return {
                reaction,
                uid: uuidv4()
            };
        });
}

/**
 * Sends reactions to the backend.
 *
 * @param {Object} state - The redux state object.
 * @param {Array} reactions - Reactions array to be sent.
 * @returns {void}
 */
export async function sendReactionsWebhook(state: IReduxState, reactions: Array<string>) {
    const { webhookProxyUrl: url } = state['features/base/config'];
    const { conference } = state['features/base/conference'];
    const { jwt } = state['features/base/jwt'];
    const { connection } = state['features/base/connection'];
    const jid = connection?.getJid();
    const localParticipant = getLocalParticipant(state);

    const headers = {
        ...jwt ? { 'Authorization': `Bearer ${jwt}` } : {},
        'Content-Type': 'application/json'
    };


    const reqBody = {
        meetingFqn: extractFqnFromPath(),
        sessionId: conference?.sessionId,
        submitted: Date.now(),
        reactions,
        participantId: localParticipant?.jwtId,
        participantName: localParticipant?.name,
        participantJid: jid
    };

    if (url) {
        try {
            const res = await fetch(`${url}/reactions`, {
                method: 'POST',
                headers,
                body: JSON.stringify(reqBody)
            });

            if (!res.ok) {
                logger.error('Status error:', res.status);
            }
        } catch (err) {
            logger.error('Could not send request', err);
        }
    }
}

/**
 * Returns unique reactions from the reactions buffer.
 *
 * @param {Array} reactions - The reactions buffer.
 * @returns {Array}
 */
function getUniqueReactions(reactions: Array<string>): Array<string> {
    return [ ...new Set(reactions) ];
}

/**
 * Returns frequency of given reaction in array.
 *
 * @param {Array} reactions - Array of reactions.
 * @param {string} reaction - Reaction to get frequency for.
 * @returns {number}
 */
function getReactionFrequency(reactions: Array<string>, reaction: string): number {
    return reactions.filter(r => r === reaction).length;
}

/**
 * Returns the threshold number for a given frequency.
 *
 * @param {number} frequency - Frequency of reaction.
 * @returns {number}
 */
function getSoundThresholdByFrequency(frequency: number): number {
    for (const i of SOUNDS_THRESHOLDS) {
        if (frequency <= i) {
            return i;
        }
    }

    return SOUNDS_THRESHOLDS[SOUNDS_THRESHOLDS.length - 1];
}

/**
 * Returns unique reactions with threshold.
 *
 * @param {Array} reactions - The reactions buffer.
 * @returns {Array}
 */
export function getReactionsSoundsThresholds(reactions: Array<string>): Array<ReactionThreshold> {
    const unique = getUniqueReactions(reactions);

    return unique.map<ReactionThreshold>(reaction => {
        return {
            reaction,
            threshold: getSoundThresholdByFrequency(getReactionFrequency(reactions, reaction))
        };
    });
}

/**
 * Whether or not the reactions are enabled.
 *
 * @param {Object} state - The Redux state object.
 * @returns {boolean}
 */
export function isReactionsEnabled(state: IReduxState): boolean {
    const { disableReactions } = state['features/base/config'];

    if (navigator.product === 'ReactNative') {
        return !disableReactions && getFeatureFlag(state, REACTIONS_ENABLED, true);
    }

    return !disableReactions;
}

/**
 * Returns true if the reactions buttons should be displayed anywhere on the page and false otherwise.
 *
 * @param {IReduxState} state - The redux state.
 * @returns {boolean}
 */
export function shouldDisplayReactionsButtons(state: IReduxState): boolean {
    return isReactionsEnabled(state) && !iAmVisitor(state);
}
