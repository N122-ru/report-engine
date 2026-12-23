import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyReviewSuggestion, reviewExcerpt } from './typographyReview.ts';

test('one exact UTF-16 range is replaced without changing repeated fragments', () => {
  const source = '😀 10-20 и 10-20';
  const suggestion = { start: 5, end: 6, original: '-', replacement: '–' };
  assert.equal(applyReviewSuggestion(source, source, suggestion), '😀 10–20 и 10-20');
  assert.equal(applyReviewSuggestion(source + '!', source, suggestion), null);
  assert.equal(applyReviewSuggestion(source, source, { ...suggestion, original: 'x' }), null);
});

test('excerpt uses the complete source line and highlights the exact occurrence', () => {
  assert.deepEqual(reviewExcerpt('one\n😀 10-20 и 10-20\nlast', 9, 10), {
    before: '😀 10', fragment: '-', after: '20 и 10-20', line: 2,
  });
});
