import React, { Component, ReactNode } from 'react';
import { toArray } from 'react-emoji-render';
import { connect } from 'react-redux';

import { IReduxState } from '../../../../app/types';
import GifMessage from '../../../../chat/components/web/GifMessage';
import { extractGifURL, isGifEnabled, isGifMessage } from '../../../../gifs/functions.web';

import Linkify from './Linkify';
import { getHighlightRanges, sliceHighlightRanges } from './highlightRanges';

interface IProps {

    /**
     * Whether the gifs are enabled or not.
     */
    gifEnabled: boolean;

    /**
     * Case-insensitive search query whose matches should be wrapped in <mark>.
     * Left undefined/empty for no highlighting.
     */
    highlightQuery?: string;

    /**
     * Message decoration for screen reader.
     */
    screenReaderHelpText?: string;

    /**
     * The body of the message.
     */
    text: string;
}

/**
 * Renders the content of a chat message.
 */
export class Message extends Component<IProps> {
    /**
     * Initializes a new {@code Message} instance.
     *
     * @param {IProps} props - The props of the component.
     * @inheritdoc
     */
    constructor(props: IProps) {
        super(props);

        // Bind event handlers so they are only bound once for every instance
        this._processMessage = this._processMessage.bind(this);
    }

    /**
     * Parses and builds the message tokens to include emojis and urls.
     *
     * @returns {Array<string|ReactElement>}
     */
    _processMessage() {
        const { text, highlightQuery } = this.props;
        const message: (string | ReactNode)[] = [];

        // Tokenize the text in order to avoid emoji substitution for URLs
        const tokens = text ? text.split(' ') : [];
        const segments: Array<{ isLinkOrMention?: boolean; start: number; value: ReactNode; }> = [];
        const { gifEnabled } = this.props;
        let offset = 0;

        // Merge consecutive plain-text tokens and spaces so multi-word highlight queries can match across words.
        const appendPlainText = (str: string, start: number) => {
            const last = segments[segments.length - 1];

            if (last && typeof last.value === 'string' && !last.isLinkOrMention) {
                last.value += str;
            } else {
                segments.push({ start,
                    value: str });
            }
        };

        // Check if the message is a GIF
        if (gifEnabled && isGifMessage(text)) {
            const url = extractGifURL(text);

            segments.push({
                start: 0,
                value: <GifMessage
                    key = { url }
                    url = { url } />
            });
        } else {
            for (const token of tokens) {

                if (token.includes('://') || token.startsWith('@')) {

                    // Bypass the emojification when urls or matrix ids are involved
                    segments.push({
                        isLinkOrMention: true,
                        start: offset,
                        value: token
                    });
                } else {
                    const emojified = [ ...toArray(token, { className: 'smiley' }) ];

                    if (emojified.some(item => typeof item === 'string')) {
                        appendPlainText(token, offset);
                    } else {
                        for (const item of emojified) {
                            segments.push({ start: offset,
                                value: item });
                        }
                    }
                }

                appendPlainText(' ', offset + token.length);
                offset += token.length + 1;
            }
        }

        const trimmedQuery = highlightQuery?.trim();
        const ranges = trimmedQuery ? getHighlightRanges(text, trimmedQuery) : [];

        segments.forEach(({ isLinkOrMention, start, value }, index) => {
            if (typeof value === 'string' && value.trim() !== '') {
                const isMention = isLinkOrMention && value.startsWith('@');

                message.push(
                    <Linkify
                        highlightQuery = { isMention ? undefined : trimmedQuery }
                        highlightRanges = { sliceHighlightRanges(ranges, start, start + value.length) }
                        key = { `${value}-${index}` }>
                        { value }
                    </Linkify>
                );
            } else {
                message.push(value);
            }
        });

        return message;
    }

    /**
     * Implements React's {@link Component#render()}.
     *
     * @returns {ReactElement}
     */
    override render() {
        const { screenReaderHelpText } = this.props;

        return (
            <p>
                { screenReaderHelpText && (
                    <span className = 'sr-only'>
                        {screenReaderHelpText}
                    </span>
                ) }

                { this._processMessage() }
            </p>
        );
    }
}

/**
 * Maps part of the redux state to the props of this component.
 *
 * @param {IReduxState} state - The Redux state.
 * @returns {IProps}
 */
function _mapStateToProps(state: IReduxState) {
    return {
        gifEnabled: isGifEnabled(state)
    };
}

export default connect(_mapStateToProps)(Message);
