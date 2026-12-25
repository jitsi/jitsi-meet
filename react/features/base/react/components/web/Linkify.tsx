import React, { Component, Fragment, ReactNode } from 'react';
import ReactLinkify, { Props as ReactLinkifyProps } from 'react-linkify';

import { formatURLText } from '../../functions';

import { IHighlightRange, getHighlightRanges, sliceHighlightRanges } from './highlightRanges';

// react-linkify 1.0.0-alpha exposes this matcher through defaultProps, although it is not
// part of the public type definition. Keep highlighting safe if a future version removes it.
const matchLinks = (ReactLinkify as typeof ReactLinkify & {
    defaultProps?: Pick<ReactLinkifyProps, 'matchDecorator'>;
}).defaultProps?.matchDecorator ?? (() => null);

/**
 * Wraps matching ranges inside text in <mark>.
 *
 * @param {string} token - The text to highlight.
 * @param {IHighlightRange[]} ranges - The ranges to highlight.
 * @returns {ReactNode[]}
 */
function highlightMatches(token: string, ranges: IHighlightRange[]): ReactNode[] {
    const parts: ReactNode[] = [];
    let previousEnd = 0;

    for (const { start, end } of ranges) {
        parts.push(token.slice(previousEnd, start),
            <mark key = { start }>{ token.slice(start, end) }</mark>);

        previousEnd = end;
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

    /** Ranges in the original children, when a match crosses rendered segments. */
    highlightRanges?: IHighlightRange[];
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
        const { children, highlightQuery, highlightRanges } = this.props;

        if (typeof children === 'string' && highlightQuery) {
            const content: ReactNode[] = [];
            const ranges = highlightRanges ?? getHighlightRanges(children, highlightQuery);
            let lastIndex = 0;

            // Match the original text before adding markup that could split a URL.
            for (const link of matchLinks(children) ?? []) {
                content.push(
                    <Fragment key = { `text-${lastIndex}` }>
                        { highlightMatches(children.slice(lastIndex, link.index),
                        sliceHighlightRanges(ranges, lastIndex, link.index)) }
                    </Fragment>,
                    this._renderLink(link.url, link.text, link.index,
                        sliceHighlightRanges(ranges, link.index, link.lastIndex))
                );
                lastIndex = link.lastIndex;
            }

            return (<>{ content }{ highlightMatches(children.slice(lastIndex),
            sliceHighlightRanges(ranges, lastIndex, children.length)) }</>);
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

        return this._renderLink(decoratedHref, decoratedText, key,
            highlightQuery ? getHighlightRanges(label, highlightQuery) : []);
    };

    /**
     * Renders a link with highlights in its displayed label.
     *
     * @param {string} href - The link destination.
     * @param {string} text - The original link text.
     * @param {number} key - The component key.
     * @param {IHighlightRange[]} ranges - Ranges in the original link text.
     * @returns {React.ReactElement}
     */
    _renderLink(href: string, text: string, key: number, ranges: IHighlightRange[]) {
        const label = formatURLText(text);
        const { highlightQuery } = this.props;
        // Formatting can change the displayed URL. Preserve existing highlighting for matches within it.
        const labelRanges = label.startsWith(text) ? ranges
            : highlightQuery ? getHighlightRanges(label, highlightQuery) : [];

        return (
            <a
                href = { href }
                key = { key }
                rel = 'noopener noreferrer'
                target = '_blank'>
                { highlightMatches(label, labelRanges) }
            </a>
        );
    }
}
