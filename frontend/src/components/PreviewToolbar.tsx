import React from 'react';
import { ChevronDown, Eye, Maximize2, ShieldCheck, SlidersHorizontal, ZoomIn, ZoomOut } from 'lucide-react';
import type { ReportMetadata } from '../types';
import type { PreviewLinterStatus } from '../services/previewLinter';
import { Icon } from './Icon';

interface PreviewToolbarProps {
  activeTab: 'preview' | 'linter';
  onActiveTabChange: (tab: 'preview' | 'linter') => void;
  hasReportText: boolean;
  linterStatus: PreviewLinterStatus;
  zoom: number;
  onZoomChange: (delta: number) => void;
  onResetZoom: () => void;
  isFitWidth: boolean;
  onToggleFitWidth: () => void;
  isSettingsOpen: boolean;
  onSettingsToggle: () => void;
  settingsRef: React.RefObject<HTMLDivElement | null>;
  headingAlignment: 'left' | 'center';
  onHeadingAlignmentChange?: (align: 'left' | 'center') => void;
  pageBreakBeforeH1: boolean;
  onPageBreakBeforeH1Change?: (value: boolean) => void;
  pageNumbering: 'center' | 'right' | 'none';
  onPageNumberingChange?: (position: 'center' | 'right' | 'none') => void;
  meta: ReportMetadata;
  onHideCaptionsChange?: (value: boolean) => void;
  latexMode: 'omml' | 'unicode';
  onLatexModeChange?: (mode: 'omml' | 'unicode') => void;
  totalPagesCount: number;
}

export const PreviewToolbar: React.FC<PreviewToolbarProps> = ({
  activeTab, onActiveTabChange, hasReportText, linterStatus, zoom, onZoomChange, onResetZoom,
  isFitWidth, onToggleFitWidth, isSettingsOpen, onSettingsToggle, settingsRef, headingAlignment,
  onHeadingAlignmentChange, pageBreakBeforeH1, onPageBreakBeforeH1Change, pageNumbering,
  onPageNumberingChange, meta, onHideCaptionsChange, latexMode, onLatexModeChange, totalPagesCount,
}) => (
  <div className="flex flex-wrap items-center justify-between border-b border-slate-200 bg-slate-50 px-2.5 sm:px-4 py-2 gap-2 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={() => onActiveTabChange('preview')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-bold transition-all ${
              activeTab === 'preview'
                ? 'bg-white text-blue-700 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon icon={Eye} size="sm" />
            <span className="hidden sm:inline">Макет А4</span>
            <span className="sm:hidden">А4</span>
          </button>
          <button
            onClick={() => onActiveTabChange('linter')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-bold transition-all ${
              activeTab === 'linter'
                ? 'bg-white text-blue-700 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon icon={ShieldCheck} size="sm" />
            <span className="hidden sm:inline">Нормоконтроль</span>
            <span className="sm:hidden">ГОСТ</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                !hasReportText
                  ? 'bg-slate-100 text-slate-600'
                  : linterStatus.score >= 90
                  ? 'bg-emerald-100 text-emerald-800'
                  : linterStatus.score >= 70
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-red-100 text-red-800'
              }`}
              title={hasReportText ? undefined : 'Нет текста для проверки'}
            >
              {hasReportText ? `${linterStatus.score}/100` : 'Нет текста'}
            </span>
          </button>
        </div>

        {/* Zoom controls and layout settings. */}
        <div className="flex items-center gap-2">
          {/* Zoom controller. */}
          {activeTab === 'preview' && (
            <div className="flex items-center bg-slate-200/80 p-0.5 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => onZoomChange(-0.1)}
                disabled={zoom <= 0.4}
                className="p-1 rounded hover:bg-white text-slate-700 disabled:opacity-40 transition-all"
                title="Уменьшить масштаб (–10%)"
              >
                <Icon icon={ZoomOut} size="sm" />
              </button>
              <button
                type="button"
                onClick={onResetZoom}
                className="px-1.5 py-0.5 text-[11px] font-bold text-slate-700 hover:text-blue-700"
                title="Сбросить масштаб на 100%"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => onZoomChange(0.1)}
                disabled={zoom >= 2.0}
                className="p-1 rounded hover:bg-white text-slate-700 disabled:opacity-40 transition-all"
                title="Увеличить масштаб (+10%)"
              >
                <Icon icon={ZoomIn} size="sm" />
              </button>
              <button
                type="button"
                onClick={onToggleFitWidth}
                className={`p-1 rounded text-[11px] font-semibold transition-all ${
                  isFitWidth ? 'bg-blue-600 text-white shadow-sm' : 'hover:bg-white text-slate-700'
                }`}
                title={isFitWidth ? "Отключить подгонку по ширине" : "Подогнать масштаб по ширине окна"}
              >
                <Icon icon={Maximize2} size="sm" />
              </button>
            </div>
          )}

          {/* Formatting settings dropdown. */}
          <div className="relative" ref={settingsRef}>
            <button
              type="button"
              onClick={onSettingsToggle}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all ${
                isSettingsOpen
                  ? 'bg-blue-50 border-blue-300 text-blue-700 shadow-sm'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
              title="Настройки оформления и верстки документа по ГОСТ 7.32"
            >
              <Icon icon={SlidersHorizontal} size="sm" className="text-slate-500" />
              <span>Оформление</span>
              <Icon icon={ChevronDown} size="sm" className={`transition-transform ${isSettingsOpen ? 'rotate-180' : ''}`} />
            </button>

            {isSettingsOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-72 max-w-[calc(100vw-24px)] max-h-[70vh] overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-xl p-3 z-50 text-xs space-y-3">
                <div className="font-bold text-slate-800 border-b border-slate-100 pb-1.5 flex items-center justify-between">
                  <span>Параметры верстки</span>
                </div>

                {/* Heading alignment. */}
                {onHeadingAlignmentChange && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600 mb-1">Выравнивание разделов:</div>
                    <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => onHeadingAlignmentChange('center')}
                        className={`py-1 text-center font-medium rounded text-[11px] transition-all ${
                          headingAlignment !== 'left' ? 'bg-white text-blue-700 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="Полужирные заголовки разделов по центру — ГОСТ 7.32-2017 (по умолчанию)"
                      >
                        По центру
                      </button>
                      <button
                        type="button"
                        onClick={() => onHeadingAlignmentChange('left')}
                        className={`py-1 text-center font-medium rounded text-[11px] transition-all ${
                          headingAlignment === 'left' ? 'bg-white text-blue-700 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="С абзацного отступа — вариант отдельных методичек кафедр"
                      >
                        Слева
                      </button>
                    </div>
                  </div>
                )}

                {/* Section page breaks. */}
                {onPageBreakBeforeH1Change && (
                  <label className="flex items-center justify-between cursor-pointer select-none pt-1">
                    <span className="text-[11px] font-medium text-slate-700">Разделы с новой страницы</span>
                    <input
                      type="checkbox"
                      checked={pageBreakBeforeH1}
                      onChange={e => onPageBreakBeforeH1Change(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 h-4 w-4"
                    />
                  </label>
                )}

                {/* Page numbering. */}
                {onPageNumberingChange && (
                  <div className="pt-1">
                    <div className="text-[11px] font-semibold text-slate-600 mb-1">Нумерация страниц:</div>
                    <div className="grid grid-cols-3 gap-1 bg-slate-100 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => onPageNumberingChange('center')}
                        className={`py-1 text-center font-medium rounded text-[11px] transition-all ${
                          pageNumbering === 'center' ? 'bg-white text-blue-700 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="По центру внизу (ГОСТ 7.32)"
                      >
                        По центру
                      </button>
                      <button
                        type="button"
                        onClick={() => onPageNumberingChange('right')}
                        className={`py-1 text-center font-medium rounded text-[11px] transition-all ${
                          pageNumbering === 'right' ? 'bg-white text-blue-700 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="Справа внизу (ГОСТ 2.105)"
                      >
                        Справа
                      </button>
                      <button
                        type="button"
                        onClick={() => onPageNumberingChange('none')}
                        className={`py-1 text-center font-medium rounded text-[11px] transition-all ${
                          pageNumbering === 'none' ? 'bg-white text-blue-700 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="Без номеров"
                      >
                        Откл.
                      </button>
                    </div>
                  </div>
                )}

                {/* Figure and listing caption visibility. */}
                {onHideCaptionsChange && (
                  <label className="flex items-center justify-between cursor-pointer select-none pt-1 border-t border-slate-100">
                    <span className="text-[11px] font-medium text-slate-700">Скрыть подписи к рисункам и листингам</span>
                    <input
                      type="checkbox"
                      checked={Boolean(meta.hide_captions)}
                      onChange={e => onHideCaptionsChange(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 h-4 w-4"
                    />
                  </label>
                )}

                {/* DOCX equation mode. */}
                {onLatexModeChange && (
                  <div className="pt-1 border-t border-slate-100">
                    <div className="text-[11px] font-semibold text-slate-600 mb-1">Формулы LaTeX в DOCX:</div>
                    <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => onLatexModeChange('omml')}
                        className={`py-1 text-center font-medium rounded text-[11px] transition-all ${
                          latexMode !== 'unicode' ? 'bg-white text-blue-700 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="Формульные объекты Word (OMML)"
                      >
                        Нативные
                      </button>
                      <button
                        type="button"
                        onClick={() => onLatexModeChange('unicode')}
                        className={`py-1 text-center font-medium rounded text-[11px] transition-all ${
                          latexMode === 'unicode' ? 'bg-white text-blue-700 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="Обычный текст без формульных объектов Word"
                      >
                        Упрощённые
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="text-[11px] text-slate-500 font-semibold hidden sm:block">
            {totalPagesCount} стр.
          </div>
        </div>
      </div>
);
