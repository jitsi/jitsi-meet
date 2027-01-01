import React, { Component, Fragment, ReactNode } from 'react';
import ReactLinkify, { Props as ReactLinkifyProps } from 'react-linkify';

import { normalizeSearchText } from '../../../util/helpers';
import { formatURLText } from '../../functions';

// react-linkify 1.0.0-alpha exposes this matcher through defaultProps, although it is not
// part of the public type definition. Keep highlighting safe if a future version removes it.
const matchLinks = (ReactLinkify as typeof ReactLinkify & {
    defaultProps?: Pick<ReactLinkifyProps, 'matchDecorator'>;
}).defaultProps?.matchDecorator ?? (() => null);

/**
 * Wraps case-insensitive matches of query inside text in <mark>.
 *
 * @param {string} token - The text to search within.
 * @param {string} query - The search query.
 * @returns {ReactNode[]}
 */
function highlightMatches(token: string, query: string): ReactNode[] {
    const lowerToken = normalizeSearchText(token);
    const lowerQuery = normalizeSearchText(query);

    if (!lowerQuery || !lowerToken.includes(lowerQuery)) {
        return [ token ];
    }

    // Search uses the lowercased message, but marks must slice the original text.
    // For example, İ occupies one UTF-16 code unit and lowercases to two.
    const originalOffsets: number[] = [];

    if (lowerToken.length !== token.length) {
        let offset = 0;

        for (const character of token) {
            const lowerLength = character.toLowerCase().length;

            for (let i = 0; i < lowerLength; i++) {
                originalOffsets.push(offset + Math.min(i, character.length - 1));
            }
            offset += character.length;
        }
    }

    const parts: ReactNode[] = [];
    let previousEnd = 0;
    let index = lowerToken.indexOf(lowerQuery);

    while (index !== -1) {
        const lastIndex = index + lowerQuery.length - 1;
        const start = originalOffsets[index] ?? index;
        const end = (originalOffsets[lastIndex] ?? lastIndex) + 1;

        parts.push(token.slice(previousEnd, start),
            <mark key = { index }>{ token.slice(start, end) }</mark>);

        previousEnd = end;
        index = lowerToken.indexOf(lowerQuery, lastIndex + 1);
    }
    parts.push(token.slice(previousEnd));

    return parts;
}

interface IProps {

    /**
     * The children of the component.
     */
    children: ReactNode;

    /**
     * The search query to highlight in text and link labels.
     */
    highlightQuery?: string;
}

/**
 * Implements a react wrapper for the react-linkify component.
 */
export default class Linkify extends Component<IProps> {
    /**
     * Implements {@Component#render}.
     *
     * @inheritdoc
     */
    override render() {
        const { children, highlightQuery } = this.props;

        if (typeof children === 'string' && highlightQuery) {
            const content: ReactNode[] = [];
            let lastIndex = 0;

            // Match the original text before adding markup that could split a URL.
            for (const link of matchLinks(children) ?? []) {
                content.push(
                    <Fragment key = { `text-${lastIndex}` }>
                        { highlightMatches(children.slice(lastIndex, link.index), highlightQuery) }
                    </Fragment>,
                    this._componentDecorator(link.url, link.text, link.index)
                );
                lastIndex = link.lastIndex;
            }

            return <>{ content }{ highlightMatches(children.slice(lastIndex), highlightQuery) }</>;
        }

        return (
            <ReactLinkify
                componentDecorator = { this._componentDecorator }>
                { children }
            </ReactLinkify>
        );
    }

    /**
     * Implements a component decorator for react-linkify.
     *
     * @param {string} decoratedHref - The href src.
     * @param {string} decoratedText - The link text.
     * @param {number} key - The component key.
     * @returns {React$Node}
     */
    _componentDecorator = (decoratedHref: string, decoratedText: string, key: number) => {
        const { highlightQuery } = this.props;
        const label = formatURLText(decoratedText);

        return (
            <a
                href = { decoratedHref }
                key = { key }
                rel = 'noopener noreferrer'
                target = '_blank'>
                { highlightQuery ? highlightMatches(label, highlightQuery) : label }
            </a>
        );
    };
}
