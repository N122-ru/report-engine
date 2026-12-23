import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

test('adjacent figure captions retain their authored dash', async () => {
  const server = await createServer({
    configFile: false,
    root: new URL('../../', import.meta.url).pathname,
    appType: 'custom',
    server: { middlewareMode: true, watch: null },
    logLevel: 'silent',
  });
  try {
    const { parsePreviewBlocks } = await server.ssrLoadModule('/src/services/parsePreviewBlocks.ts');
    for (const markdown of [
      '![Фото](figure.png)\n\nРисунок 2.4 – Название',
      'Рисунок 2.4 – Название\n\n![Фото](figure.png)',
      '![Фото](figure.png)\nРисунок 2.4 – Название',
      'Рисунок 2.4 – Название\n![Фото](figure.png)',
    ]) {
      const blocks = parsePreviewBlocks(markdown, {}, {});
      assert.deepEqual(blocks.map(block => block.type), ['image']);
      assert.equal(blocks[0].data.caption, 'Рисунок\u00a02.4\u00a0– Название');
    }
  } finally {
    await server.close();
  }
});
