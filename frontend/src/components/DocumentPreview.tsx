import React, { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import { ReportMetadata } from '../types';
import { normalizeLogoMode } from '../services/profiles';
import { calculateTitleGaps, createBibliographyBlocks, splitMinistryLines } from '../services/previewLayout';
import { parsePreviewBlocks } from '../services/parsePreviewBlocks';
import { PreviewToolbar } from './PreviewToolbar';
import { PreviewLinterPanel } from './PreviewLinterPanel';
import { renderFormattedText, renderInlineParts, renderMathFormula, resolveImagePreviewUrl, normalizeFio, formatTitleCity } from './previewFormatting';
import { paginatePreviewBlocks, splitPreviewTableRow } from '../services/previewPagination';
import {
  useLinterStatus,
} from '../services/previewLinter';

interface DocumentPreviewProps {
  meta: ReportMetadata;
  content: string;
  images: File[];
  headingAlignment?: 'left' | 'center';
  onHeadingAlignmentChange?: (align: 'left' | 'center') => void;
  pageNumbering?: 'center' | 'right' | 'none';
  onPageNumberingChange?: (pos: 'center' | 'right' | 'none') => void;
  pageBreakBeforeH1?: boolean;
  onPageBreakBeforeH1Change?: (val: boolean) => void;
  onHideCaptionsChange?: (val: boolean) => void;
  latexMode?: 'omml' | 'unicode';
  onLatexModeChange?: (mode: 'omml' | 'unicode') => void;
}

export const DocumentPreview: React.FC<DocumentPreviewProps> = ({
  meta,
  content: sourceContent,
  images,
  headingAlignment = meta.heading_alignment || 'center',
  onHeadingAlignmentChange,
  pageNumbering = meta.page_numbering || 'center',
  onPageNumberingChange,
  pageBreakBeforeH1 = meta.page_break_before_h1 ?? false,
  onPageBreakBeforeH1Change,
  onHideCaptionsChange,
  latexMode = meta.latex_mode || 'omml',
  onLatexModeChange
}) => {
  // Keep editor keystrokes responsive while the approximate preview catches up.
  const content = useDeferredValue(sourceContent);
  const [activeTab, setActiveTab] = useState<'preview' | 'linter'>('preview');
  const [zoom, setZoom] = useState<number>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return Math.min(1, Math.max(0.35, Math.round(((window.innerWidth - 32) / 595) * 100) / 100));
    }
    return 1;
  });
  const [isFitWidth, setIsFitWidth] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return true;
    }
    return false;
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  // Close the formatting menu when clicking outside it.
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setIsSettingsOpen(false);
      }
    };
    if (isSettingsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isSettingsOpen]);

  // Fit preview scale to the container width.
  const updateFitWidth = () => {
    if (!previewContainerRef.current) return;
    const containerWidth = previewContainerRef.current.clientWidth;
    if (containerWidth <= 0) return;
    const padding = containerWidth < 640 ? 16 : containerWidth < 768 ? 32 : 48;
    const availWidth = Math.max(240, containerWidth - padding);
    const newScale = Math.min(2.0, Math.max(0.35, Math.round((availWidth / 595) * 100) / 100));
    setZoom(newScale);
  };

  useEffect(() => {
    if (!isFitWidth || !previewContainerRef.current) return;
    updateFitWidth();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.contentRect.width > 0) {
            updateFitWidth();
          }
        }
      });
      ro.observe(previewContainerRef.current);
    }

    const handleResize = () => updateFitWidth();
    window.addEventListener('resize', handleResize);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, [isFitWidth]);

  const toggleFitWidth = () => {
    if (isFitWidth) {
      setIsFitWidth(false);
      setZoom(1);
    } else {
      setIsFitWidth(true);
      updateFitWidth();
    }
  };

  const handleZoomChange = (delta: number) => {
    setIsFitWidth(false);
    setZoom(prev => Math.min(2.0, Math.max(0.4, Math.round((prev + delta) * 10) / 10)));
  };

  const resetZoom = () => {
    setIsFitWidth(false);
    setZoom(1);
  };

  const hasReportText = content.trim().length > 0;
  const linterStatus = useLinterStatus(content, meta, images);

  // Image lookup map.
  const [imageMap, setImageMap] = useState<Record<string, string>>({});
  const [imageSizes, setImageSizes] = useState<Record<string, { width: number; height: number }>>({});

  useEffect(() => {
    const urls: string[] = [];
    const map: Record<string, string> = {};
    const sizes: Record<string, { width: number; height: number }> = {};
    let active = true;

    images.forEach(img => {
      try {
        const url = URL.createObjectURL(img);
        urls.push(url);
        map[img.name] = url;
        map[img.name.toLowerCase()] = url;
      } catch {}
    });

    setImageMap(map);
    Promise.all(images.map(file => new Promise<void>(resolve => {
      const picture = new window.Image();
      picture.onload = () => {
        sizes[file.name] = { width: picture.naturalWidth, height: picture.naturalHeight };
        resolve();
      };
      picture.onerror = () => resolve();
      picture.src = map[file.name];
    }))).then(() => { if (active) setImageSizes(sizes); });

    return () => {
      active = false;
      urls.forEach(url => {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      });
    };
  }, [images]);

  // Parse Markdown into preview blocks with estimated rendered heights.
  const parsedBlocks = useMemo(() => parsePreviewBlocks(content, meta, imageSizes), [content, meta, imageSizes]);

  const bibBlocks = useMemo(() => createBibliographyBlocks(meta.references, content), [meta.references, content]);

  // Approximate the DOCX layout by distributing blocks across A4 pages.
  const parsedPages = useMemo(() => paginatePreviewBlocks(
    [...parsedBlocks, ...bibBlocks], pageBreakBeforeH1, meta.hide_captions
  ), [parsedBlocks, bibBlocks, pageBreakBeforeH1, meta.hide_captions]);

  const titleGaps = useMemo(() => calculateTitleGaps(meta), [meta]);
  const ministryLines = useMemo(() => splitMinistryLines(meta.ministry), [meta.ministry]);

  // Compute the unscaled document height for scrolling.
  const totalPagesCount = 1 + parsedPages.length;
  const pageHeight = 842;
  const pageGap = 32; // space-y-8 = 32px
  const totalUnscaledHeight = totalPagesCount * pageHeight + Math.max(0, totalPagesCount - 1) * pageGap;

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden h-full">
      {/* A4/compliance tabs, zoom, and formatting controls. */}
      <PreviewToolbar
        activeTab={activeTab}
        onActiveTabChange={setActiveTab}
        hasReportText={hasReportText}
        linterStatus={linterStatus}
        zoom={zoom}
        onZoomChange={handleZoomChange}
        onResetZoom={resetZoom}
        isFitWidth={isFitWidth}
        onToggleFitWidth={toggleFitWidth}
        isSettingsOpen={isSettingsOpen}
        onSettingsToggle={() => setIsSettingsOpen(!isSettingsOpen)}
        settingsRef={settingsRef}
        headingAlignment={headingAlignment}
        onHeadingAlignmentChange={onHeadingAlignmentChange}
        pageBreakBeforeH1={pageBreakBeforeH1}
        onPageBreakBeforeH1Change={onPageBreakBeforeH1Change}
        pageNumbering={pageNumbering}
        onPageNumberingChange={onPageNumberingChange}
        meta={meta}
        onHideCaptionsChange={onHideCaptionsChange}
        latexMode={latexMode}
        onLatexModeChange={onLatexModeChange}
        totalPagesCount={totalPagesCount}
      />

      {/* Center children with block layout and mx-auto. Flex justify-center
          would clip the left edge on horizontal overflow beyond scroll reach. */}
      <div
        ref={previewContainerRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-auto bg-slate-200/70 p-2 sm:p-4 md:p-6"
      >
        {activeTab === 'preview' ? (
          <div
            style={{
              width: `${Math.round(595 * zoom)}px`,
              minHeight: `${Math.round(totalUnscaledHeight * zoom)}px`,
              position: 'relative'
            }}
            className="mx-auto shrink-0 transition-all duration-75"
          >
            <div
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
                width: '595px',
                position: 'absolute',
                top: 0,
                left: 0
              }}
              className="space-y-8 flex flex-col items-center select-text"
            >
            {/* ------------------------------------------------------------- */}
            {/* GOST title page: 210×297 mm; margins L30/R15/T20/B20 mm. */}
            {/* ------------------------------------------------------------- */}
            <div
              className="w-[595px] h-[842px] bg-white rounded shadow-[0_4px_25px_rgba(0,0,0,0.14)] text-black relative flex flex-col justify-between overflow-hidden shrink-0 select-text"
              style={{
                fontFamily: '"Times New Roman", Times, "Liberation Serif", serif',
                paddingTop: '57px',
                paddingBottom: '57px',
                paddingLeft: '85px',
                paddingRight: '43px'
              }}
            >
              <div className="flex-1 flex flex-col h-full">
                {/* Centered header with an optional left logo, matching title_page.py. */}
                <div className="relative w-full min-h-[85px]">
                  {/* Floating logo when enabled. */}
                  {normalizeLogoMode(meta.logo_mode) !== 'none' && (
                    <div className="absolute left-[-73px] top-[-23px] w-[145px] h-[78px] flex items-center justify-start">
                      <img
                        src={normalizeLogoMode(meta.logo_mode) === 'custom' && meta.custom_logo ? meta.custom_logo : "/default_logo.png"}
                        alt="Логотип"
                        className="h-full w-full object-contain"
                        onError={e => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    </div>
                  )}

                  {/* Ministry/university text reserves logo space or spans the full width. */}
                  <div className={`${normalizeLogoMode(meta.logo_mode) !== 'none' ? 'pl-[64px]' : 'w-full'} text-center text-black leading-[1.15]`}>
                    <p className="font-normal text-[12px]">
                      {ministryLines.map((line, i) => (
                        <React.Fragment key={i}>
                          {i > 0 && <br />}
                          {line}
                        </React.Fragment>
                      ))}
                    </p>
                    <p className={`font-normal text-[12px] whitespace-pre-line ${normalizeLogoMode(meta.logo_mode) !== 'none' ? '' : 'mt-1'}`}>
                      {meta.university || 'НАИМЕНОВАНИЕ УНИВЕРСИТЕТА'}
                    </p>
                    {meta.institute && (
                      <p className="text-[12px] mt-1.5 font-normal whitespace-pre-line">
                        {meta.institute}
                      </p>
                    )}
                    {meta.department && (
                      <p className="text-[12px] font-normal whitespace-pre-line">
                        Кафедра «{meta.department.replace(/^(кафедра|кафедры)\s*/i, '').trim().replace(/^["«]+|["»]+$/g, '')}»
                      </p>
                    )}
                  </div>
                </div>

                {/* Report heading with dynamic gap1Px spacing. */}
                <div className="text-center space-y-1.5" style={{ marginTop: `${titleGaps.gap1Px}px` }}>
                  <h2 className="text-[18px] font-bold">
                    {meta.doc_type || 'ОТЧЕТ'}
                  </h2>
                  <p className="text-[13px] font-normal">
                    {meta.work_type || 'о выполнении лабораторной работы'}{meta.work_number && meta.work_number > 0 ? ` №${meta.work_number}` : ''}
                  </p>
                  <p className="text-[14px] font-bold">
                    «{(meta.work_theme || 'ТЕМА РАБОТЫ').replace(/^«|»$/g, '')}»
                  </p>
                  <p className="text-[13px] font-normal">
                    по дисциплине «{(meta.discipline || 'НАИМЕНОВАНИЕ ДИСЦИПЛИНЫ').replace(/^«|»$/g, '')}»
                  </p>
                </div>

                {/* Signature table with dynamic gap2Px spacing and fixed column widths. */}
                <div className="text-[10px]" style={{ marginTop: `${titleGaps.gap2Px}px` }}>
                  <table className="w-full text-center border-collapse">
                    <tbody>
                      {(meta.teachers || []).map((t, idx) => {
                        const normalizedTeacherFio = normalizeFio(t.fio);
                        return (
                          <React.Fragment key={`t-${idx}`}>
                            <tr>
                              <td className="text-left font-bold w-[105px] align-bottom pb-0.5">
                                {idx === 0 ? ((meta.teachers?.length || 0) > 1 ? 'Преподаватели' : 'Преподаватель') : ''}
                              </td>
                              <td className="border-b border-black w-[85px] pb-0.5 align-bottom">
                                {t.role || 'ст. преп.'}
                              </td>
                              <td className="border-b border-black w-[85px] pb-0.5"></td>
                              <td className="border-b border-black w-[71px] pb-0.5"></td>
                              <td className="border-b border-black text-center pr-1 pb-0.5 align-bottom w-[122px]">
                                {normalizedTeacherFio}
                              </td>
                            </tr>
                            <tr className="text-[7.5px] text-black leading-none">
                              <td></td>
                              <td className="pt-0.5">(должность)</td>
                              <td className="pt-0.5">(подпись)</td>
                              <td className="pt-0.5">(дата)</td>
                              <td className="pt-0.5">(инициалы, фамилия)</td>
                            </tr>
                          </React.Fragment>
                        );
                      })}

                      {(meta.students || []).map((s, idx) => {
                        const normalizedStudentFio = normalizeFio(s.fio);
                        return (
                          <React.Fragment key={`s-${idx}`}>
                            <tr>
                              <td className="text-left font-bold w-[105px] pt-3.5 align-bottom pb-0.5">
                                {idx === 0 ? ((meta.students?.length || 0) > 1 ? 'Студенты' : 'Студент') : ''}
                              </td>
                              <td className="border-b border-black w-[85px] pt-3.5 pb-0.5 align-bottom">
                                {s.group || ''}
                              </td>
                              <td className="border-b border-black w-[85px] pt-3.5 pb-0.5"></td>
                              <td className="border-b border-black w-[71px] pt-3.5 pb-0.5"></td>
                              <td className="border-b border-black text-center pr-1 pt-3.5 pb-0.5 align-bottom w-[122px]">
                                {normalizedStudentFio}
                              </td>
                            </tr>
                            <tr className="text-[7.5px] text-black leading-none">
                              <td></td>
                              <td className="pt-0.5">(группа)</td>
                              <td className="pt-0.5">(подпись)</td>
                              <td className="pt-0.5">(дата)</td>
                              <td className="pt-0.5">(инициалы, фамилия)</td>
                            </tr>
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

              </div>

              {/* City/year is title text anchored to the page footer zone. */}
              {meta.year !== null && meta.year !== undefined && (
                <div className="absolute bottom-[57px] left-[85px] right-[43px] text-center text-[12px] font-serif">
                  <p>{formatTitleCity(meta.city)} {meta.year}</p>
                </div>
              )}

              {/* Hide the first page number under GOST. */}
              <div className="absolute bottom-2 right-4 text-[9px] text-slate-400 font-sans select-none">
                (Стр. 1 скрыта по ГОСТ)
              </div>
            </div>

            {/* ------------------------------------------------------------- */}
            {/* Report body pages approximate the DOCX layout. */}
            {/* ------------------------------------------------------------- */}
            {parsedPages.map((pageBlocks, pIdx) => {
              const pageNumber = pIdx + 2;
              return (
                <div
                  key={pageNumber}
                  className="w-[595px] h-[842px] bg-white rounded shadow-[0_4px_25px_rgba(0,0,0,0.14)] text-black relative flex flex-col justify-between overflow-hidden shrink-0 select-text"
                  style={{
                    fontFamily: '"Times New Roman", Times, "Liberation Serif", serif',
                    paddingTop: '57px',
                    paddingBottom: '57px',
                    paddingLeft: '85px',
                    paddingRight: '43px'
                  }}
                >
                  {/* Justified body text in Times New Roman 14 pt with 1.5 spacing. */}
                  <div 
                    lang="ru"
                    className="flex-1 flex flex-col justify-start text-[14px] leading-[1.5] text-black select-text"
                    style={{ hyphens: 'auto' }}
                  >
                    {pageBlocks.map(block => {
                      // H1: bold 14 pt, without a trailing period.
                      if (block.type === 'h1') {
                        return (
                          <h2
                            key={block.id}
                            className={`text-[14px] font-bold pt-3 pb-1.5 leading-snug select-text ${
                              headingAlignment === 'center' ? 'text-center' : 'text-left'
                            }`}
                            style={{ textIndent: '0px' }}
                          >
                            {block.data.title}
                          </h2>
                        );
                      }

                      // H2: bold 14 pt with a 1.25 cm first-line indent.
                      if (block.type === 'h2') {
                        return (
                          <h3
                            key={block.id}
                            className="text-[14px] font-bold pt-2.5 pb-1 leading-snug text-left select-text"
                            style={{ textIndent: '35.4px' }}
                          >
                            {block.data.title}
                          </h3>
                        );
                      }

                      // H3: bold 13 pt with a first-line indent.
                      if (block.type === 'h3') {
                        return (
                          <h4
                            key={block.id}
                            className="text-[13px] font-bold pt-2 pb-0.5 leading-snug text-left select-text"
                            style={{ textIndent: '35.4px' }}
                          >
                            {block.data.title}
                          </h4>
                        );
                      }

                      if (block.type === 'h4' || block.type === 'h5' || block.type === 'h6') {
                        return (
                          <h5
                            key={block.id}
                            className="text-[12px] font-bold pt-1.5 pb-0.5 leading-snug text-left select-text"
                            style={{ textIndent: '35.4px' }}
                          >
                            {block.data.title}
                          </h5>
                        );
                      }

                      // Listings use white backgrounds, thin borders, and Times New Roman 10 pt.
                      if (block.type === 'code') {
                        return (
                          <div key={block.id} className="pt-2 pb-2">
                            {!meta.hide_captions && !block.data.continuation && (
                              <div 
                                className="text-[12px] italic mb-1 text-left font-serif leading-none"
                                style={{ textIndent: '0px' }}
                              >
                                {block.data.caption}
                              </div>
                            )}
                            <div className="p-2.5 font-serif text-[10px] leading-tight text-left overflow-x-auto text-black bg-white border border-black">
                              <pre className="whitespace-pre font-serif m-0">{block.data.code}</pre>
                            </div>
                          </div>
                        );
                      }

                      // Display equation.
                      if (block.type === 'math') {
                        return (
                          <div key={block.id} className="py-2 flex items-center justify-between font-serif text-[14px] text-black">
                            <div className="w-14 flex-shrink-0" />
                            <div className="flex-1 text-center overflow-x-auto">
                              {renderMathFormula(block.data.formula, latexMode, true)}
                            </div>
                            <div className="w-14 flex-shrink-0 text-right pr-1 select-none font-normal text-[14px]">
                              {block.data.eqNum || ''}
                            </div>
                          </div>
                        );
                      }

                      // Centered illustration with a 14 pt caption below.
                      if (block.type === 'image') {
                        const directUrl = resolveImagePreviewUrl(block.data.filename, imageMap, images);
                        const align = block.data.layout?.align || 'center';
                        return (
                          <div key={block.id} className="pt-2 pb-2">
                            {directUrl ? (
                              <img
                                src={directUrl}
                                alt={block.data.alt}
                                className="max-w-full object-contain my-1"
                                style={{
                                  width: `${block.data.widthPx}px`, maxHeight: `${block.data.maxHeightPx}px`,
                                  marginLeft: align === 'left' ? 0 : 'auto',
                                  marginRight: align === 'right' ? 0 : 'auto',
                                }}
                              />
                            ) : (
                              <div className="h-14 bg-slate-50 border border-dashed border-slate-300 rounded flex items-center justify-center text-[11px] text-slate-500 font-mono my-1">
                                [ Иллюстрация: {block.data.alt} ({block.data.filename}) ]
                              </div>
                            )}
                            {!meta.hide_captions && (
                               <p className="text-[14px] mt-1 mb-2 font-serif text-center font-normal leading-snug">
                                {block.data.caption}
                              </p>
                            )}
                          </div>
                        );
                      }

                      // Table: unindented left caption, thin GOST grid, bold header.
                      if (block.type === 'table') {
                        return (
                          <div key={block.id} className="pt-2.5 pb-2">
                            {!meta.hide_captions && (
                              <div
                                className="text-[14px] mb-1 text-left font-serif font-normal leading-none"
                                style={{ textIndent: '0px' }}
                              >
                                {block.data.continuation
                                  ? `Продолжение таблицы ${String(block.data.caption).match(/^Таблица\s+(\d+(?:\.\d+)*)/)?.[1] || ''}`
                                  : block.data.caption}
                              </div>
                            )}
                            <table className="w-full table-fixed text-left border-collapse border border-black text-[11px] leading-snug">
                              <tbody>
                                {block.data.dataRows.map((row: string, rI: number) => {
                                  const cells = splitPreviewTableRow(row);
                                  const isHeader = rI === 0;
                                  return (
                                    <tr key={rI} className={isHeader ? 'bg-white font-bold' : ''}>
                                      {cells.map((c: string, cI: number) => (
                                        <td
                                          key={cI}
                                          className={`p-1.5 border border-black [overflow-wrap:anywhere] ${
                                            isHeader ? 'text-center font-bold' : 'text-left'
                                          }`}
                                        >
                                          {renderFormattedText(c.trim(), latexMode)}
                                        </td>
                                      ))}
                                    </tr>
                                  );
                                })}
                                {block.data.splitCells && (
                                  <tr>
                                    {block.data.splitCells.map((parts: Parameters<typeof renderInlineParts>[0], cI: number) => (
                                      <td key={cI} className="p-1.5 border border-black text-left [overflow-wrap:anywhere]">
                                        {renderInlineParts(parts, latexMode)}
                                      </td>
                                    ))}
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        );
                      }

                      // GOST lists use a 1.25 cm first-line indent and 1.5 spacing.
                      if (block.type === 'list') {
                        const startNum = Math.max(1, block.data.start || 1);
                        return (
                          <div key={block.id} className="my-0">
                            {block.data.items.map((it: string | { text: string; depth: number }, itemI: number) => {
                              const raw = typeof it === 'string' ? it : it.text;
                              const depth = typeof it === 'string' ? 0 : it.depth;
                              const trimmed = raw.trim();
                              const isOrd = /^\d+[.)]/.test(trimmed);
                              const matchDelim = trimmed.match(/^\d+([.)])/);
                              const delim = matchDelim ? matchDelim[1] : '.';
                              const cleanContent = trimmed.replace(/^(\d+[.)]|-|\*|–|—)\s*/, '');
                              const prefix = isOrd ? `${startNum + itemI}${delim}\u00A0` : '–\u00A0';
                              return (
                                <p 
                                  key={itemI} 
                                  className="leading-[1.5] text-justify m-0 p-0"
                                  style={{ textIndent: '35.4px', marginLeft: depth > 0 ? '18px' : '0px' }}
                                >
                                  <span className="select-none">{prefix}</span>
                                  <span>{renderFormattedText(cleanContent, latexMode)}</span>
                                </p>
                              );
                            })}
                          </div>
                        );
                      }

                      // Bibliography heading uses the bold 14 pt H1 style.
                      if (block.type === 'bibhead') {
                        return (
                          <h2
                            key={block.id}
                            className={`text-[14px] font-bold pt-3 pb-1.5 leading-snug select-text ${
                              headingAlignment === 'center' ? 'text-center' : 'text-left'
                            }`}
                            style={{ textIndent: '0px' }}
                          >
                            СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ
                          </h2>
                        );
                      }

                      // Bibliography entries use prose layout with preformatted text.
                      if (block.type === 'bibref') {
                        return (
                          <p
                            key={block.id}
                            className="leading-[1.5] m-0 p-0 text-justify text-[14px]"
                            style={{ textIndent: '35.4px' }}
                          >
                            {block.data.text}
                          </p>
                        );
                      }

                      // GOST 7.32 prose: Times New Roman 14 pt, 1.5 spacing,
                      // justified alignment, and a 1.25 cm first-line indent.
                      const isStandaloneCode = block.data.isStandaloneCode;

                      return (
                        <p 
                          key={block.id} 
                          className={`leading-[1.5] m-0 p-0 [overflow-wrap:anywhere] ${
                            isStandaloneCode ? 'text-center' : 'text-justify'
                          }`}
                          style={{ textIndent: (block.data.noIndent || block.data.continuation) ? '0px' : '35.4px' }}
                        >
                          {renderInlineParts(block.data.parts, latexMode)}
                        </p>
                      );
                    })}
                  </div>

                  {/* Footer with GOST page numbering. */}
                  {pageNumbering !== 'none' && (
                    <div
                      className={`text-[12px] font-serif text-black select-none pt-2 ${
                        pageNumbering === 'right' ? 'text-right' : 'text-center'
                      }`}
                    >
                      {pageNumber}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Bibliography uses the shared bibhead/bibref pagination blocks. */}
            </div>
          </div>
        ) : <PreviewLinterPanel hasReportText={hasReportText} linterStatus={linterStatus} />}
      </div>
    </div>
  );
};
