import { ReportMetadata } from '../types';
import { formatReference } from './bibliography';
import type { ParsedBlock } from './previewPagination';
import { normalizeLogoMode } from './profiles';

export const createBibliographyBlocks = (refs: ReportMetadata['references'], content: string): ParsedBlock[] => {
  if (!refs || refs.length === 0 || !content.trim()) return [];
  const blocks: ParsedBlock[] = [{ id: 'bib-head', type: 'bibhead', data: {}, estHeight: 34 }];
  refs.forEach((ref, rIdx) => {
    const text = `${rIdx + 1}.\u00A0${formatReference(ref)}`;
    const linesEst = Math.max(1, Math.ceil(text.length / 68));
    blocks.push({ id: `bib-${rIdx}`, type: 'bibref', data: { text }, estHeight: linesEst * 21 });
  });
  return blocks;
};

export const calculateTitleGaps = (meta: ReportMetadata): { gap1Px: number; gap2Px: number } => {
  const numTeachers = meta.teachers?.length ?? 1;
  const numStudents = meta.students?.length ?? 1;
  const numPersons = numTeachers + numStudents;
  const themeLines = Math.max(1, Math.floor(((meta.work_theme || '').length + 35) / 45));
  const hasDetails = Boolean(meta.institute || meta.department);
  const headerDxa = normalizeLogoMode(meta.logo_mode) === 'none'
    ? (hasDetails ? 1500 : 1050) : (hasDetails ? 1710 : 1110);
  const fixedDxa = headerDxa + 1180 + themeLines * 300 + numPersons * 750;
  const targetDxa = 14250 - Math.max(0, numPersons - 2) * 150 - Math.max(0, themeLines - 1) * 120;
  const available = Math.max(0, targetDxa - fixedDxa);
  const gap1 = available > 1000 ? Math.floor(available * 0.30) : available > 0 ? Math.max(100, Math.floor(available * 0.30)) : 40;
  const gap2 = available > 1000 ? Math.floor(available * 0.32) : available > 0 ? Math.max(100, Math.floor(available * 0.32)) : 40;
  return { gap1Px: gap1 / 20, gap2Px: gap2 / 20 };
};

export const splitMinistryLines = (ministry?: string): string[] => {
  let text = ministry || 'МИНИСТЕРСТВО НАУКИ И ВЫСШЕГО ОБРАЗОВАНИЯ\nРОССИЙСКОЙ ФЕДЕРАЦИИ';
  if (!text.includes('\n')) {
    if (text.includes('РОССИЙСКОЙ ФЕДЕРАЦИИ')) {
      text = text.replace('РОССИЙСКОЙ ФЕДЕРАЦИИ', '\nРОССИЙСКОЙ ФЕДЕРАЦИИ').trim();
    } else if (text.length > 45) {
      const words = text.trim().split(/\s+/);
      const middle = Math.floor(words.length / 2);
      text = `${words.slice(0, middle).join(' ')}\n${words.slice(middle).join(' ')}`;
    }
  }
  return text.split('\n');
};
