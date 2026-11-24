import React from 'react';
import katex from 'katex';
import { parseReportInline, type InlinePart } from '../services/markdown';
import { isExternalImageRef, resolveImageName } from '../services/imageRefs';

// Normalize names to initials followed by surname, matching title_page.py.
export function normalizeFio(fio: string): string {
  const trimmed = (fio || '').trim();
  if (!trimmed) return '';

  const capName = (str: string) => str.split('-').map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join('-');

  // Move surname-first initials ahead of the surname.
  const mLastFirst = trimmed.match(/^([А-ЯЁа-яё-]+)\s+([А-ЯЁ]\.?)\s*([А-ЯЁ]\.?)?$/);
  if (mLastFirst) {
    const last = capName(mLastFirst[1]);
    const i1 = mLastFirst[2].replace(/\./g, '').toUpperCase() + '.';
    const i2 = mLastFirst[3] ? mLastFirst[3].replace(/\./g, '').toUpperCase() + '.' : '';
    return `${i1}${i2} ${last}`;
  }

  // Normalize initials preceding the surname.
  const mFirstLast = trimmed.match(/^([А-ЯЁ]\.?)\s*([А-ЯЁ]\.?)?\s+([А-ЯЁа-яё-]+)$/);
  if (mFirstLast) {
    const i1 = mFirstLast[1].replace(/\./g, '').toUpperCase() + '.';
    const i2 = mFirstLast[2] ? mFirstLast[2].replace(/\./g, '').toUpperCase() + '.' : '';
    const last = capName(mFirstLast[3]);
    return `${i1}${i2} ${last}`;
  }

  // Reduce full given names and patronymics to initials.
  const parts = trimmed.split(/\s+/);
  if (parts.length === 3 && !parts.some(p => p.includes('.'))) {
    const last = capName(parts[0]);
    const i1 = parts[1].charAt(0).toUpperCase() + '.';
    const i2 = parts[2].charAt(0).toUpperCase() + '.';
    return `${i1}${i2} ${last}`;
  }

  return trimmed;
}

export function formatTitleCity(city: string): string {
  const cleaned = (city || '')
    .trim()
    .replace(/^\s*г\.\s*|^\s*г\s+/i, '')
    .replace(/[\s,]+г\.?\s*$/i, '')
    .trim();
  return cleaned || 'Город';
}

export function capitalizeCaption(caption: string): string {
  const index = [...caption].findIndex(char => /\p{L}/u.test(char));
  if (index < 0) return caption;
  const chars = [...caption];
  chars[index] = chars[index].toLocaleUpperCase();
  return chars.join('');
}

// Preview LaTeX symbols and operators mirror math_utils.py::MATH_SYMBOLS.
const GREEK_AND_SYMBOLS: Record<string, string> = {
  '\\to': '→',
  '\\rightarrow': '→',
  '\\leftarrow': '←',
  '\\leftrightarrow': '↔',
  '\\Rightarrow': '⇒',
  '\\Leftarrow': '⇐',
  '\\approx': '≈',
  '\\le': '≤',
  '\\leq': '≤',
  '\\ge': '≥',
  '\\geq': '≥',
  '\\neq': '≠',
  '\\pm': '±',
  '\\mp': '∓',
  '\\times': '×',
  '\\cdot': '·',
  '\\div': '÷',
  '\\infty': '∞',
  '\\partial': '∂',
  '\\nabla': '∇',
  '\\alpha': 'α',
  '\\beta': 'β',
  '\\gamma': 'γ',
  '\\delta': 'δ',
  '\\epsilon': 'ε',
  '\\theta': 'θ',
  '\\lambda': 'λ',
  '\\mu': 'μ',
  '\\pi': 'π',
  '\\rho': 'ρ',
  '\\sigma': 'σ',
  '\\tau': 'τ',
  '\\phi': 'φ',
  '\\omega': 'ω',
  '\\Delta': 'Δ',
  '\\Gamma': 'Γ',
  '\\Lambda': 'Λ',
  '\\Sigma': 'Σ',
  '\\Omega': 'Ω',
  '\\forall': '∀',
  '\\exists': '∃',
  '\\sum': '∑',
  '\\prod': '∏',
  '\\int': '∫',
  '\\in': '∈',
  '\\notin': '∉',
  '\\subset': '⊂',
  '\\subseteq': '⊆',
  '\\cup': '∪',
  '\\cap': '∩',
  '\\emptyset': '∅',
  '\\dots': '…',
  '\\cdots': '…',
  '\\quad': '\u00A0\u00A0',
  '\\qquad': '\u00A0\u00A0\u00A0\u00A0',
  '\\,': '\u00A0',
  '\\;': '\u00A0',
  '\\sin': 'sin',
  '\\cos': 'cos',
  '\\tan': 'tan',
  '\\cot': 'cot',
  '\\sec': 'sec',
  '\\csc': 'csc',
  '\\arcsin': 'arcsin',
  '\\arccos': 'arccos',
  '\\arctan': 'arctan',
  '\\sinh': 'sinh',
  '\\cosh': 'cosh',
  '\\tanh': 'tanh',
  '\\log': 'log',
  '\\ln': 'ln',
  '\\lg': 'lg',
  '\\lim': 'lim',
  '\\exp': 'exp',
  '\\min': 'min',
  '\\max': 'max',
  '\\sup': 'sup',
  '\\inf': 'inf',
  '\\arg': 'arg',
  '\\deg': 'deg',
  '\\dim': 'dim',
  '\\det': 'det',
  '\\gcd': 'gcd',
  '\\hom': 'hom',
  '\\ker': 'ker',
  '\\degree': '°',
  '\\circ': '°',
};

// Simplified equation text mirrors backend fallback_latex_to_unicode.
// Unicode mode uses plain text, without stacked fractions.
export function fallbackLatexToUnicode(latex: string): string {
  let res = latex.trim();
  const cmds = Object.entries(GREEK_AND_SYMBOLS).sort((a, b) => b[0].length - a[0].length);
  for (const [cmd, sym] of cmds) {
    res = res.replace(new RegExp(cmd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-zA-Z])', 'g'), sym);
  }
  res = res.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)');
  res = res.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
  res = res.replace(/\\(?:text|mathrm|mathbf|operatorname|mathit)\{([^{}]+)\}/g, '$1');
  res = res.replace(/\\[a-zA-Z]+/g, '');
  res = res.replace(/[{}]/g, '');
  return res;
}



// Unicode mode uses the backend's simplified text fallback.
// OMML mode previews equations with KaTeX; actual DOCX equations use OMML.
export function renderMathFormula(
  latex: string,
  mode: 'omml' | 'unicode' = 'omml',
  displayMode: boolean = false
): React.ReactNode {
  if (mode === 'unicode') {
    return <span className="font-serif text-black">{fallbackLatexToUnicode(latex)}</span>;
  }
  const clean = latex.trim();
  if (!clean) return null;

  try {
    const html = katex.renderToString(clean, {
      displayMode,
      throwOnError: false,
      output: 'html',
    });
    return (
      <span
        className={displayMode ? "katex-display-wrapper inline-block" : "katex-inline-wrapper inline-block align-baseline"}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  } catch {
    return <span className="font-serif text-black">{clean}</span>;
  }
}
// Format inline equations, emphasis, and code.
// Inline code shares the body's Times New Roman font by project policy.
export function renderFormattedText(text: string, latexMode: 'omml' | 'unicode' = 'omml'): React.ReactNode {
  if (!text) return null;
  return renderInlineParts(parseReportInline(text), latexMode);
}

export function renderInlineParts(parts: InlinePart[], latexMode: 'omml' | 'unicode'): React.ReactNode {
  return <>{parts.map((part, index) => {
    let node: React.ReactNode = part.kind === 'math'
      ? <span className="inline-block mx-0.5">{renderMathFormula(part.text, latexMode, false)}</span>
      : part.text;
    if (part.bold) node = <strong className="font-bold">{node}</strong>;
    if (part.italic) node = <em className="italic">{node}</em>;
    return <React.Fragment key={index}>{node}</React.Fragment>;
  })}</>;
}

// Resolve images using exact and normalized filenames.
export function resolveImagePreviewUrl(
  filename: string,
  imageMap: Record<string, string>,
  images: File[]
): string | undefined {
  if (!filename || isExternalImageRef(filename)) return undefined;
  const resolved = resolveImageName(filename, images.map(image => image.name));
  return resolved ? imageMap[resolved] || imageMap[resolved.toLowerCase()] : undefined;
}

// Listing captions mirror backend clean_listing_caption (typography.py).
// Accept colon/title/parenthesized names, otherwise use the source-code language.
// Trim fence info like markdown-it and preserve language names such as c++.
export function cleanListingCaption(info: string, n: number): string {
  const raw = (info || '').trim();
  if (raw.includes(':')) {
    const name = raw.split(':', 2)[1].trim();
    if (name) return `Листинг\u00A0${n} — ${name}`;
  }
  const titleMatch = raw.match(/title=["'](.*?)["']/);
  if (titleMatch && titleMatch[1].trim()) {
    return `Листинг\u00A0${n} — ${titleMatch[1].trim()}`;
  }
  const parenMatch = raw.match(/\((.*?)\)/);
  if (parenMatch && parenMatch[1].trim()) {
    return `Листинг\u00A0${n} — ${parenMatch[1].trim()}`;
  }
  const lang = raw.split(/\s+/)[0] || '';
  if (lang) return `Листинг\u00A0${n} — Исходный код (${lang})`;
  return `Листинг\u00A0${n} — Исходный код`;
}
