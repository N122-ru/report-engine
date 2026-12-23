import { ReportMetadata } from '../types';
import { createPreviewParagraph, estimateTableHeight, type ParsedBlock } from './previewPagination';
import { FIGURE_NUM_RE, TABLE_NUM_RE, assignCaptionNumber, extractExplicitNumber } from './previewLinter';
import { resolveImageName } from './imageRefs';
import { capitalizeCaption, cleanListingCaption } from '../components/previewFormatting';

export const parsePreviewBlocks = (content: string, meta: ReportMetadata, imageSizes: Record<string, { width: number; height: number }>): ParsedBlock[] => {
    const lines = content.split('\n');
    const blocks: ParsedBlock[] = [];
    let i = 0;
    // Match backend numbering: preserve author numbers verbatim, including
    // compound numbers, and use the next free number only as a fallback.
    const usedFigNums = new Set<string>();
    const figAuto = { value: 0 };
    const usedTblNums = new Set<string>();
    const tblAuto = { value: 0 };
    let lstCounter = 0;
    let lastHeading = '';

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Support all six Markdown heading levels.
      const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const title = headingMatch[2].replace(/\.+$/, '');
        lastHeading = title;
        blocks.push({
          id: `h-${blocks.length}`,
          type: `h${level}` as ParsedBlock['type'],
          data: { title },
          estHeight: level === 1 ? 40 : level === 2 ? 38 : 34
        });
        i++;
        continue;
      }

      // Display equations with optional external numbering.
      if (trimmed.startsWith('$$')) {
        let rawFormula = '';
        let eqNum: string | undefined;

        // Single-line display equation.
        const singleMatch = trimmed.match(/^\$\$(.*?)\$\$\s*(\((?:\d+(?:\.\d+)*|[а-яёА-ЯЁa-zA-Z0-9.-]+)\))?$/);
        if (singleMatch) {
          rawFormula = singleMatch[1].trim();
          if (singleMatch[2]) {
            eqNum = singleMatch[2].trim();
          }
          i++;
        } else {
          // Multiline display equation.
          const formulaLines: string[] = [trimmed.slice(2)];
          i++;
          while (i < lines.length) {
            const cur = lines[i].trim();
            const closeMatch = cur.match(/\$\$\s*(\((?:\d+(?:\.\d+)*|[а-яёА-ЯЁa-zA-Z0-9.-]+)\))?$/);
            if (closeMatch) {
              const beforeClose = cur.slice(0, closeMatch.index);
              if (beforeClose) formulaLines.push(beforeClose);
              if (closeMatch[1]) {
                eqNum = closeMatch[1].trim();
              }
              i++;
              break;
            } else {
              formulaLines.push(lines[i]);
              i++;
            }
          }
          rawFormula = formulaLines.join('\n').trim();
        }

        // Extract an internal tag or spaced number if no external number was found.
        let cleanFormula = rawFormula;
        if (!eqNum) {
          const tagMatch = cleanFormula.match(/\\tag\{([^}]+)\}/);
          if (tagMatch) {
            eqNum = tagMatch[1].startsWith('(') ? tagMatch[1] : `(${tagMatch[1]})`;
            cleanFormula = cleanFormula.replace(/\\tag\{[^}]+\}/, '').trim();
          } else {
            const quadMatch = cleanFormula.match(/(?:\\qquad|\\quad|\s{3,})\s*(\((?:\d+(?:\.\d+)*)\))\s*$/);
            if (quadMatch) {
              eqNum = quadMatch[1];
              cleanFormula = cleanFormula.slice(0, quadMatch.index).trim();
            }
          }
        }

        blocks.push({
          id: `math-${blocks.length}`,
          type: 'math',
          data: { formula: cleanFormula, eqNum },
          estHeight: 36
        });
        continue;
      }

       // Backtick and tilde code fences.
       const fenceMatch = trimmed.match(/^(`{3,}|~{3,})(.*)$/);
       if (fenceMatch) {
         const fence = fenceMatch[1];
         const fenceChar = fence[0];
         const rawInfo = fenceMatch[2].trim();
         const codeLines: string[] = [];
         i++;
         while (i < lines.length) {
           const closing = lines[i].trim();
           if (closing.startsWith(fenceChar.repeat(fence.length))
             && closing.slice(fence.length).trim() === '') break;
           codeLines.push(lines[i]);
           i++;
         }
         if (i < lines.length) {
           i++;
        }
        // Empty fences create neither a listing nor a table, matching markdown_parser.py.
        if (!codeLines.join('\n').trim()) {
          continue;
        }
        lstCounter++;
        const caption = cleanListingCaption(rawInfo, lstCounter);
        const lang = rawInfo.split(/\s+/)[0] || '';
        const code = codeLines.join('\n');
        const estHeight = 28 + codeLines.length * 15;
        blocks.push({
          id: `code-${blocks.length}`,
          type: 'code',
          data: { code, lang, caption, codeLines },
          estHeight
        });
        continue;
      }

      // Split paragraphs into text and image segments without losing surrounding
      // prose, matching the backend.
      const imagePattern = /!\[([^\]]*)\]\((<[^>]*>|[^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\)/g;
      if (line.includes('![') && imagePattern.test(line)) {
        imagePattern.lastIndex = 0;
        const emitImage = (altRaw: string, srcRaw: string) => {
          const stripped = (altRaw || '').replace(/\.+$/, '').trim();
          const figNum = assignCaptionNumber(usedFigNums, figAuto, extractExplicitNumber(stripped, FIGURE_NUM_RE));
          // Use the backend's generic illustration title for empty alt text.
          const rawAlt = stripped || `Иллюстрация\u00A0${figNum}`;
          // Strip existing figure prefixes to avoid duplicate caption numbering,
          // matching backend clean_figure_caption (typography.py).
          // Use separator lookahead because JS word boundaries exclude Cyrillic.
          const cleanAlt = rawAlt.replace(/^(рисунок|рис)(?=[\s.\d:–—-]|$)\.?\s*\d*(?:\.\d+)*\s*[-–—:.]?\s*/i, '').trim() || rawAlt;
          const alt = capitalizeCaption(cleanAlt);
          const filename = (srcRaw || '').trim().replace(/^<|>$/g, '');
          const layoutName = resolveImageName(filename, Object.keys(meta.image_layouts || {}));
          const layout = layoutName ? meta.image_layouts?.[layoutName] : undefined;
          const widthPx = (layout?.width_percent ?? (155 / 165) * 100) / 100 * (165 / 210 * 595);
          const maxHeightPx = (layout?.max_height_mm ?? 200) / 210 * 595;
          const dimensionsName = resolveImageName(filename, Object.keys(imageSizes));
          const dimensions = dimensionsName ? imageSizes[dimensionsName] : undefined;
          const renderWidthPx = dimensions?.height
            ? Math.min(widthPx, maxHeightPx * dimensions.width / dimensions.height)
            : widthPx;
          const pictureHeight = dimensions?.width
            ? renderWidthPx * dimensions.height / dimensions.width
            : 175;
          const separator = stripped.match(/^(?:рисунок|рис\.?)\s*\d+(?:\.\d+)*\s*([-–—])/i)?.[1] || '—';
          const caption = `Рисунок\u00A0${figNum}\u00A0${separator} ${alt}`;
          blocks.push({
            id: `img-${blocks.length}`,
            type: 'image',
            data: { alt, filename, caption, layout, widthPx: renderWidthPx, maxHeightPx },
            estHeight: Math.ceil(pictureHeight + (meta.hide_captions ? 18 : 44))
          });
        };
        const emitPara = (text: string) => {
          const t = text.trim();
          if (!t) return;
          const data = createPreviewParagraph(t);
          blocks.push({
            id: `p-${blocks.length}`,
            type: 'p',
            data,
            estHeight: data.linesEst * 21
          });
        };
        // A standalone image needs no text segmentation.
        if (trimmed.startsWith('![')) {
          const onlyImg = trimmed.match(/^!\[([^\]]*)\]\((<[^>]*>|[^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\)$/);
          if (onlyImg) {
            const captionPattern = /^(?:\*{1,2}|_{1,2})?\s*(?:рисунок|рис\.?)\s*\d+(?:\.\d+)*(?:\s*[:–—-]\s*\S.*|\s*)$/i;
            const genericAlt = /^(?:|image|img|рисунок|рис\.?|иллюстрация|photo|фото|скриншот|screenshot|(?:рисунок|рис\.?)?\s*\d+(?:\.\d+)*|.*\.(?:png|jpe?g|svg|webp|gif|bmp))$/i.test(onlyImg[1].trim());
            let before = i - 1;
            while (before >= 0 && !lines[before].trim()) before--;
            let after = i + 1;
            while (after < lines.length && !lines[after].trim()) after++;
            const previousBlock = blocks.at(-1);
            const previousCaption = before >= 0 && captionPattern.test(lines[before].trim())
              && previousBlock?.type === 'p' && previousBlock.data.text === lines[before].trim();
            const nextCaption = after < lines.length && captionPattern.test(lines[after].trim());
            const caption = nextCaption ? lines[after].trim() : previousCaption ? lines[before].trim() : '';
            if (previousCaption && blocks.at(-1)?.type === 'p') blocks.pop();
            emitImage(genericAlt && caption ? caption.replace(/^(?:\*{1,2}|_{1,2})|(?:\*{1,2}|_{1,2})$/g, '') : onlyImg[1], onlyImg[2]);
            i = nextCaption ? after + 1 : i + 1;
            continue;
          }
        }
        const imgRe = imagePattern;
        let lastIdx = 0;
        let mImg: RegExpExecArray | null;
        let emitted = false;
        while ((mImg = imgRe.exec(line)) !== null) {
          emitPara(line.slice(lastIdx, mImg.index));
          emitImage(mImg[1], mImg[2]);
          lastIdx = mImg.index + mImg[0].length;
          emitted = true;
        }
        if (emitted) {
          emitPara(line.slice(lastIdx));
          i++;
          continue;
        }
      }

      // Accept Markdown tables with an optional trailing pipe, as markdown-it does.
      // Consume a preceding explicit table caption, matching the backend.
      if (trimmed.startsWith('|')) {
        const tableLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          tableLines.push(lines[i].trim());
          i++;
        }
        const isSepRow = (r: string) => {
          const cells = r.split('|').map(c => c.trim()).filter(Boolean);
          return cells.length > 0 && cells.every(c => /^:?-+:?$/.test(c));
        };
        const dataRows = tableLines.filter(r => !isSepRow(r));
        let tableTitle = 'Исходные данные и параметры';
        let explicitTbl: string | null = null;
        let tableSeparator = '—';
        const prev = blocks[blocks.length - 1];
        if (prev && prev.type === 'p') {
          const pt = String(prev.data.text || '');
          const mCap = pt.match(/^(?:таблица|табл\.?)\s*(\d+(?:\.\d+)*)\s*[:–—.-]\s*([\s\S]*)$/i)
            || (pt.length < 80 ? pt.match(/^(?:таблица|табл\.?)\s*(\d+(?:\.\d+)*)\b\s*([\s\S]*)$/i) : null);
          if (mCap) {
            explicitTbl = mCap[1];
            tableSeparator = pt.match(/^(?:таблица|табл\.?)\s*\d+(?:\.\d+)*\s*([-–—])/i)?.[1] || '—';
            const cand = (mCap[2] || '').trim();
            if (cand) tableTitle = cand.charAt(0).toUpperCase() + cand.slice(1);
            blocks.pop();
          }
        }
        if (explicitTbl === null && tableTitle === 'Исходные данные и параметры' && lastHeading && /таблиц/i.test(lastHeading)) {
          const clean = lastHeading.replace(/^(\d+\.?\s*)?(таблица|табл\.?)\s*\d*(?:\.\d+)*\s*[:–—.-]?\s*/i, '').trim();
          if (clean) tableTitle = clean.charAt(0).toUpperCase() + clean.slice(1);
          explicitTbl = extractExplicitNumber(lastHeading, TABLE_NUM_RE);
        }
        const tblNum = assignCaptionNumber(usedTblNums, tblAuto, explicitTbl);
        const caption = `Таблица\u00A0${tblNum}\u00A0${tableSeparator} ${tableTitle}`;
        const estHeight = estimateTableHeight(dataRows, caption, meta.hide_captions);
        blocks.push({
          id: `tbl-${blocks.length}`,
          type: 'table',
          data: { dataRows, caption },
          estHeight
        });
        continue;
      }

      // GOST lists preserve author start numbers, matching the backend.
      // Indentation represents nesting; bullet levels use en dashes.
      if (/^(\d+[.)]|-|\*|–|—)\s/.test(trimmed)) {
        const isCurrentOrdered = /^\d+[.)]\s/.test(trimmed);
        const listItems: { text: string; depth: number; estHeight: number }[] = [];
        let listStart = 1;
        const mStart = trimmed.match(/^(\d+)[.)]/);
        if (mStart) listStart = Math.max(1, parseInt(mStart[1], 10) || 1);

        while (i < lines.length) {
          const rawLine = lines[i];
          const tr = rawLine.trim();
          if (!tr) {
            // Skip a blank line when the next item uses the same list type.
            if (i + 1 < lines.length && (isCurrentOrdered ? /^\d+[.)]\s/ : /^[-*–—]\s/).test(lines[i + 1].trim())) {
              i++;
              continue;
            }
            break;
          }

          const isItemOrdered = /^\d+[.)]\s/.test(tr);
          const isItemBullet = /^[-*–—]\s/.test(tr);

          // Switching between ordered and bullet items ends the current list.
          if (listItems.length > 0 && isCurrentOrdered !== isItemOrdered) {
            break;
          }

          if (isItemOrdered || isItemBullet) {
            const rawWithSpaces = rawLine.replace(/\t/g, '  ');
            const indent = rawWithSpaces.match(/^ */)?.[0].length || 0;
            const cleanContent = tr.replace(/^(\d+[.)]|-|\*|–|—)\s*/, '');
            // Estimate ~65 characters per line at 14 pt within a 467 px text area.
            const linesEst = Math.max(1, Math.ceil((cleanContent.length + 10) / 65));
            const itHeight = linesEst * 21;
            listItems.push({ text: tr, depth: indent >= 2 ? 1 : 0, estHeight: itHeight });
            i++;
          } else if (listItems.length > 0 && (rawLine.startsWith('  ') || rawLine.startsWith('\t') || !/^[#|`$]/.test(tr))) {
            // Continue a multiline list item.
            const lastItem = listItems[listItems.length - 1];
            lastItem.text += ' ' + tr;
            const cleanContent = lastItem.text.replace(/^(\d+[.)]|-|\*|–|—)\s*/, '');
            const linesEst = Math.max(1, Math.ceil((cleanContent.length + 10) / 65));
            lastItem.estHeight = linesEst * 21;
            i++;
          } else {
            break;
          }
        }

        const totalListHeight = listItems.reduce((acc, it) => acc + it.estHeight, 0);
        blocks.push({
          id: `list-${blocks.length}`,
          type: 'list',
          data: { items: listItems, start: listStart },
          estHeight: totalListHeight
        });
        continue;
      }

      // Ordinary prose paragraphs.
      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith('#') &&
        !lines[i].trim().startsWith('$$') &&
         !/^(`{3,}|~{3,})/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith('![') &&
        !lines[i].trim().startsWith('|') &&
        !/^(\d+[.)]|-|\*|–|—)\s/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }
      const text = paraLines.join(' ');
      const data = createPreviewParagraph(text);
      const estHeight = data.linesEst * 21;
      blocks.push({
        id: `p-${blocks.length}`,
        type: 'p',
        data,
        estHeight
      });
    }

    return blocks;
};
