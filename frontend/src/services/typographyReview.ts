/** An exact UTF-16 source range and its proposed replacement. */
export interface ReviewSuggestion {
  start: number;
  end: number;
  original: string;
  replacement: string;
  kind?: string;
}

/** Apply a single suggestion only to the unchanged reviewed snapshot. */
export function applyReviewSuggestion(current: string, snapshot: string, suggestion: ReviewSuggestion): string | null {
  const { start, end, original, replacement } = suggestion;
  if (current !== snapshot || start < 0 || end <= start || end > current.length || current.slice(start, end) !== original) return null;
  return current.slice(0, start) + replacement + current.slice(end);
}

/** Extract the original line around a suggestion without shortening it. */
export function reviewExcerpt(source: string, start: number, end: number) {
  const lineStart = source.lastIndexOf('\n', start - 1) + 1;
  const nextLine = source.indexOf('\n', end);
  const lineEnd = nextLine === -1 ? source.length : nextLine;
  return {
    before: source.slice(lineStart, start),
    fragment: source.slice(start, end),
    after: source.slice(end, lineEnd),
    line: source.slice(0, lineStart).split('\n').length,
  };
}
