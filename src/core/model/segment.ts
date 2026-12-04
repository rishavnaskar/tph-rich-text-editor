const graphemes =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/**
 * Backspace deletes a grapheme, not a code unit, so emoji and combining marks
 * disappear in one keystroke rather than breaking into replacement characters.
 */
export function prevBoundary(value: string, offset: number): number {
  if (offset <= 0) return 0;
  if (!graphemes) return offset - (isLowSurrogateAt(value, offset - 1) ? 2 : 1);
  let last = 0;
  for (const segment of graphemes.segment(value.slice(0, offset))) {
    last = segment.index;
  }
  return last;
}

export function nextBoundary(value: string, offset: number): number {
  if (offset >= value.length) return value.length;
  if (!graphemes) return offset + (isHighSurrogateAt(value, offset) ? 2 : 1);
  for (const segment of graphemes.segment(value.slice(offset))) {
    return offset + segment.segment.length;
  }
  return value.length;
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;

export function prevWordBoundary(value: string, offset: number): number {
  let i = Math.min(offset, value.length);
  while (i > 0 && !WORD_CHAR.test(value[i - 1]!)) i -= 1;
  while (i > 0 && WORD_CHAR.test(value[i - 1]!)) i -= 1;
  return i;
}

export function nextWordBoundary(value: string, offset: number): number {
  let i = Math.max(offset, 0);
  while (i < value.length && !WORD_CHAR.test(value[i]!)) i += 1;
  while (i < value.length && WORD_CHAR.test(value[i]!)) i += 1;
  return i;
}

export function isWordChar(char: string | undefined): boolean {
  return char !== undefined && WORD_CHAR.test(char);
}

function isHighSurrogateAt(value: string, index: number): boolean {
  const code = value.charCodeAt(index);
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogateAt(value: string, index: number): boolean {
  const code = value.charCodeAt(index);
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * One user-perceived character. Coalescing keys off this rather than
 * String#length, which counts UTF-16 code units and so treats an emoji as two.
 */
export function isSingleGrapheme(value: string): boolean {
  if (value.length === 0) return false;
  if (!graphemes) return Array.from(value).length === 1;
  for (const segment of graphemes.segment(value)) {
    return segment.segment.length === value.length;
  }
  return false;
}
