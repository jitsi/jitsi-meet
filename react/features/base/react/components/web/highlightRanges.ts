export interface IHighlightRange {
    end: number;
    start: number;
}

/**
 * Finds case-insensitive matches using offsets in the original text.
 *
 * @param {string} text - The original text.
 * @param {string} query - The search query.
 * @returns {IHighlightRange[]}
 */
export function getHighlightRanges(text: string, query: string): IHighlightRange[] {
    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();

    if (!lowerQuery) {
        return [];
    }

    const offsets: number[] = [];

    if (lowerText.length !== text.length) {
        let offset = 0;

        for (const character of text) {
            const length = character.toLowerCase().length;

            for (let i = 0; i < length; i++) {
                offsets.push(offset + Math.min(i, character.length - 1));
            }
            offset += character.length;
        }
    }

    const ranges: IHighlightRange[] = [];
    let index = lowerText.indexOf(lowerQuery);

    while (index !== -1) {
        const lastIndex = index + lowerQuery.length - 1;

        ranges.push({ end: (offsets[lastIndex] ?? lastIndex) + 1,
            start: offsets[index] ?? index });
        index = lowerText.indexOf(lowerQuery, lastIndex + 1);
    }

    return ranges;
}

/**
 * Restricts ranges to a slice of the original text and adjusts their offsets.
 *
 * @param {IHighlightRange[]} ranges - The original ranges.
 * @param {number} start - The slice start.
 * @param {number} end - The slice end.
 * @returns {IHighlightRange[]}
 */
export function sliceHighlightRanges(ranges: IHighlightRange[], start: number, end: number): IHighlightRange[] {
    return ranges
        .filter(range => range.start < end && range.end > start)
        .map(range => ({ end: Math.min(range.end, end) - start, start: Math.max(range.start, start) - start }));
}
