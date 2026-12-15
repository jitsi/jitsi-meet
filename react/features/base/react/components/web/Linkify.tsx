import React, { Component, Fragment, ReactNode } from 'react';
import ReactLinkify, { Props as ReactLinkifyProps } from 'react-linkify';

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
    const lowerToken = token.toLowerCase();
    const lowerQuery = query.toLowerCase();

    if (!lowerQuery || !lowerToken.includes(lowerQuery)) {
        return [ token ];
    }

    const parts: ReactNode[] = [];
    let remaining = token;
    let remainingLower = lowerToken;
    let offset = 0;

    // eslint-disable-next-line no-constant-condition
    while (true) {
        const matchIndex = remainingLower.indexOf(lowerQuery);

        if (matchIndex === -1) {
            parts.push(remaining);
            break;
        }

        if (matchIndex > 0) {
            parts.push(remaining.slice(0, matchIndex));
        }

        const matchEnd = matchIndex + lowerQuery.length;

        parts.push(
            <mark key = { `match-${offset}` }>
                { remaining.slice(matchIndex, matchEnd) }
            </mark>
        );

        remaining = remaining.slice(matchEnd);
        remainingLower = remainingLower.slice(matchEnd);
        offset += matchEnd;
    }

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
