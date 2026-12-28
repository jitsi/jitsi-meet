import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { Message } from './Message';

vi.mock('../../../../chat/components/web/GifMessage', () => {
    return {
        default: ({ url }: { url: string; }) => (
            <img
                alt = 'gif'
                src = { url } />
        )
    };
});

/**
 * Renders the Message component to static HTML markup.
 *
 * @param {string} text - The message text.
 * @param {string} [highlightQuery] - Optional search query to highlight.
 * @returns {string}
 */
function renderMessage(text: string, highlightQuery?: string): string {
    return renderToStaticMarkup(
        <Message
            gifEnabled = { false }
            highlightQuery = { highlightQuery }
            text = { text } />
    );
}

describe('Message', () => {
    it('renders plain text without marks when highlightQuery is omitted or whitespace-only', () => {
        expect(renderMessage('hello world from jitsi')).not.toContain('<mark>');
        expect(renderMessage('hello world from jitsi', '')).not.toContain('<mark>');
        expect(renderMessage('hello world from jitsi', '   ')).not.toContain('<mark>');
    });

    it('highlights single-word queries case-insensitively while preserving original casing', () => {
        const html = renderMessage('Hello world, HELLO again', 'hello');

        expect(html).toContain('<mark>Hello</mark> world, <mark>HELLO</mark> again');
    });

    it('uses original message offsets when lowercasing expands a character', () => {
        expect(renderMessage('İpek: plan and PLAN', 'plan')).toContain('İpek: <mark>plan</mark> and <mark>PLAN</mark>');
        expect(renderMessage('İpek', 'i')).toContain('<mark>İ</mark>pek');
        expect(renderMessage('İpek', 'i\u0307p')).toContain('<mark>İp</mark>ek');
    });

    it('highlights multi-word queries across spaces', () => {
        const html = renderMessage('hello world from jitsi', 'hello world');

        expect(html).toContain('<mark>hello world</mark> from jitsi');
    });

    it('highlights multiple occurrences of a multi-word query case-insensitively', () => {
        const html = renderMessage('Foo Bar and foo bar', 'FOO BAR');

        expect(html).toContain('<mark>Foo Bar</mark> and <mark>foo bar</mark>');
    });

    it('trims leading and trailing whitespace in highlightQuery', () => {
        expect(renderMessage('hello world from jitsi', 'hello ')).toContain('<mark>hello</mark> world from jitsi');
        expect(renderMessage('hello world from jitsi', '  hello world  '))
            .toContain('<mark>hello world</mark> from jitsi');
    });

    it.each([
        [ 'https://example.com/docs', 'https://example.com/docs', 'https://<mark>example</mark>.com/docs' ],
        [ 'example.com', 'http://example.com', '<mark>example</mark>.com' ]
    ])('highlights part of %s inside the original link', (text, href, label) => {
        expect(renderMessage(`visit ${text}`, 'example')).toContain(
            `<a href="${href}" rel="noopener noreferrer" target="_blank">${label}</a>`
        );
    });

    it('highlights multi-word text next to a link', () => {
        const html = renderMessage('check https://meet.jit.si hello world', 'hello world');

        expect(html).toContain(
            '<a href="https://meet.jit.si" rel="noopener noreferrer" target="_blank">https://meet.jit.si/</a>'
        );
        expect(html).toContain('<mark>hello world</mark>');
    });

    it('highlights a phrase spanning text and a clickable link', () => {
        const html = renderMessage('hello https://example.com', 'hello https://example.com');

        expect(html).toContain('<mark>hello </mark>');
        expect(html).toContain(
            '<a href="https://example.com" rel="noopener noreferrer" target="_blank">'
            + '<mark>https://example.com</mark>/</a>'
        );
    });

    it('highlights only the matching portions across a link boundary', () => {
        const html = renderMessage('hello https://example.com/docs and hello', 'lo https://example.com');

        expect(html).toContain('hel<mark>lo </mark>');
        expect(html).toContain(
            '<a href="https://example.com/docs" rel="noopener noreferrer" target="_blank">'
            + '<mark>https://example.com</mark>/docs</a>'
        );
        expect(html).toContain(' and hello');
    });

    it('preserves @mentions without highlighting them while still highlighting surrounding multi-word text', () => {
        const html = renderMessage('ping @alice hello world', 'hello world');

        expect(html).toContain('@alice');
        expect(html).toContain('<mark>hello world</mark>');

        const mentionQueryHtml = renderMessage('ping @alice hello world', 'alice');

        expect(mentionQueryHtml).not.toContain('<mark>');
    });

    it('preserves emojis while highlighting surrounding text', () => {
        const html = renderMessage('hello :) good morning', 'good morning');

        expect(html).toContain('<mark>good morning</mark>');
        expect(html).not.toContain(':)');
    });
});
