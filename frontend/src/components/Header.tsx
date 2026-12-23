import React, { useState, useRef, useEffect } from 'react';
import { 
  Download, FileText, UploadCloud, Save, FolderOpen, 
  Bot, FileCheck2, ChevronDown, Plug, BookOpen, FilePlus2
} from 'lucide-react';
import { Icon } from './Icon';
import { ReportMetadata } from '../types';

interface HeaderProps {
  meta: ReportMetadata;
  appVersion?: string;
  onDownloadDocx: () => void;
  onDownloadPdf: () => void;
  pdfExportEnabled: boolean;
  onDownloadTitleOnly: () => void;
  onOpenVerifyModal: () => void;
  onOpenAiModal: () => void;
  onOpenImportDocx: () => void;
  onOpenMcpModal: () => void;
  onOpenGuide: () => void;
  onExportJson: () => void;
  onImportJson: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onExportProfile: () => void;
  onImportProfile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onNewReport: () => void;
  isGenerating: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  meta,
  appVersion,
  onDownloadDocx,
  onDownloadPdf,
  pdfExportEnabled,
  onDownloadTitleOnly,
  onOpenVerifyModal,
  onOpenAiModal,
  onOpenImportDocx,
  onOpenMcpModal,
  onOpenGuide,
  onExportJson,
  onImportJson,
  onExportProfile,
  onImportProfile,
  onNewReport,
  isGenerating
}) => {
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isFileMenuOpen, setIsFileMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const fileMenuRef = useRef<HTMLDivElement | null>(null);

  // Close dropdowns when clicking outside them.
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
      if (fileMenuRef.current && !fileMenuRef.current.contains(e.target as Node)) {
        setIsFileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="sticky top-0 z-40 flex h-14 w-full shrink-0 items-center gap-2 lg:gap-4 border-b border-slate-200 bg-white px-2 sm:px-4 lg:px-6 shadow-sm">
      {/* Logo and title. */}
      <div className="report-brand flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <div className="brand-logo flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm shrink-0">
          <Icon icon={FileCheck2} size="lg" />
        </div>
        <div className="brand-details min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <h1 aria-label="Конструктор отчётов" className="text-xs sm:text-sm font-bold text-slate-900 tracking-tight truncate">
              Конструктор<span className="brand-subtitle"> отчётов</span>
            </h1>
            <span className="rounded bg-slate-100 border border-slate-200 px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[10px] font-medium text-slate-600 brand-standard shrink-0">
              ГОСТ 7.32
            </span>
            {appVersion && (
              <span className="brand-version text-[10px] text-slate-500 shrink-0">v{appVersion}</span>
            )}
          </div>
          {meta.university && (
            <p className="text-[11px] text-slate-500 truncate max-w-xs sm:max-w-sm hidden sm:block">
              {meta.university}
            </p>
          )}
        </div>
      </div>

      {/* Action toolbar. */}
      <div className="flex items-center gap-1 lg:gap-2 shrink-0 whitespace-nowrap">
        {/* File menu for opening and saving projects. */}
        <div className="relative" ref={fileMenuRef}>
          <button
            type="button"
            onClick={() => setIsFileMenuOpen(!isFileMenuOpen)}
            className={`flex items-center gap-1 lg:gap-1.5 rounded-lg border max-[350px]:px-1 px-1.5 lg:px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              isFileMenuOpen
                ? 'bg-slate-100 border-slate-400 text-slate-900 shadow-sm'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
            aria-label="Файл"
            aria-expanded={isFileMenuOpen}
            title="Операции с файлами проекта и импортом отчёта"
          >
            <Icon icon={FolderOpen} size="sm" className="text-slate-500" />
            <span className="hidden sm:inline">Файл</span>
            <Icon icon={ChevronDown} size="sm" className={`max-[360px]:hidden text-slate-400 transition-transform ${isFileMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {isFileMenuOpen && (
            <div className="absolute left-0 top-full mt-1.5 whitespace-normal w-52 max-w-[calc(100vw-20px)] rounded-xl bg-white border border-slate-200 shadow-xl p-1.5 z-50 text-xs space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setIsFileMenuOpen(false);
                  onNewReport();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors text-left font-semibold"
              >
                <Icon icon={FilePlus2} size="sm" className="text-blue-600" />
                <span>Новый отчёт</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsFileMenuOpen(false);
                  onOpenImportDocx();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors text-left font-medium"
              >
                <Icon icon={UploadCloud} size="sm" className="text-purple-600" />
                <span>Импорт отчёта из DOCX</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
              <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer font-medium">
                <Icon icon={FolderOpen} size="sm" className="text-blue-600" />
                <span>Открыть проект (.json)</span>
                <input 
                  type="file" 
                  accept=".json" 
                  onChange={e => { 
                    setIsFileMenuOpen(false); 
                    onImportJson(e); 
                  }} 
                  className="hidden" 
                />
              </label>
              <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer font-medium">
                <Icon icon={UploadCloud} size="sm" className="text-purple-600" />
                <span>Импортировать профиль (.json)</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={e => {
                    setIsFileMenuOpen(false);
                    onImportProfile(e);
                  }}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setIsFileMenuOpen(false);
                  onExportJson();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors text-left font-medium"
              >
                <Icon icon={Save} size="sm" className="text-emerald-600" />
                <span>Сохранить проект (.json)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsFileMenuOpen(false);
                  onExportProfile();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors text-left font-medium"
              >
                <Icon icon={Save} size="sm" className="text-purple-600" />
                <span>Экспортировать профиль (.json)</span>
              </button>
              {appVersion && (
                <p className="border-t border-slate-100 px-2.5 pt-2 pb-1 text-[11px] text-slate-500">
                  Версия {appVersion}
                </p>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenGuide}
          aria-label="Шпаргалка по отчёту"
          className="inline-flex items-center justify-center gap-1 lg:gap-1.5 rounded-lg border border-slate-300 bg-white max-[350px]:px-1 px-1.5 lg:px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <Icon icon={BookOpen} size="sm" aria-hidden="true" />
          <span className="hidden min-[1280px]:inline">Шпаргалка</span>
        </button>

        <div className="h-4 w-px bg-slate-200 hidden lg:block" />

        {/* AI prompt, MCP agent, and external audit tools. */}
        <div className="flex items-center gap-1 lg:gap-1.5">
          <button
            type="button"
            onClick={onOpenMcpModal}
            className="flex items-center gap-1 lg:gap-1.5 rounded-lg border border-slate-300 bg-white max-[350px]:px-1 px-1.5 lg:px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 transition-colors shadow-none"
            title="Подключить ИИ-агента через MCP"
          >
            <Icon icon={Plug} size="sm" className="text-slate-500" />
            <span className="hidden lg:inline">ИИ-агент (MCP)</span>
            <span className="lg:hidden">MCP</span>
          </button>

          <button
            type="button"
            onClick={onOpenAiModal}
            className="flex items-center gap-1 lg:gap-1.5 rounded-lg border border-slate-300 bg-white max-[350px]:px-1 px-1.5 lg:px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 transition-colors shadow-none"
            title="Сгенерировать промпт и импортировать ответ ИИ"
          >
            <Icon icon={Bot} size="sm" className="text-slate-500" />
            <span className="hidden lg:inline">Промпт для ИИ</span>
            <span className="lg:hidden">ИИ</span>
          </button>

          <button
            type="button"
            onClick={onOpenVerifyModal}
            className="hidden md:flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            title="Проверить внешний файл .docx по ГОСТ 7.32"
          >
          <Icon icon={UploadCloud} size="sm" className="text-slate-500" />
            <span>Проверить .DOCX</span>
          </button>
        </div>

        <div className="h-4 w-px bg-slate-200 hidden min-[480px]:block" />

        {/* Split export button for DOCX, PDF, and title-page output. */}
        <div className="relative flex items-center shadow-sm rounded-lg" ref={exportMenuRef}>
          <button
            type="button"
            onClick={onDownloadDocx}
            disabled={isGenerating}
            className="flex items-center gap-1 lg:gap-1.5 rounded-l-lg bg-blue-600 px-2 lg:px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700 active:scale-95 disabled:opacity-50 transition-colors border-r border-blue-500"
            title="Сгенерировать и скачать полный отчет (.docx)"
          >
            <Icon icon={Download} size="sm" className="max-[380px]:hidden" />
            <span>{isGenerating ? 'Сборка...' : <><span className="hidden sm:inline">Скачать </span>.DOCX</>}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExportMenuOpen(!isExportMenuOpen)}
            disabled={isGenerating}
            className="rounded-r-lg bg-blue-600 max-[350px]:px-1 px-1.5 lg:px-2 py-1.5 text-xs font-bold text-white hover:bg-blue-700 active:scale-95 disabled:opacity-50 transition-colors self-stretch flex items-center justify-center"
            aria-expanded={isExportMenuOpen}
            title="Другие форматы экспорта"
          >
            <Icon icon={ChevronDown} size="sm" className={`transition-transform ${isExportMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {isExportMenuOpen && (
            <div className="absolute right-0 top-full mt-1.5 whitespace-normal w-56 max-w-[calc(100vw-20px)] rounded-xl bg-white border border-slate-200 shadow-xl p-1.5 z-50 text-xs space-y-0.5">
              {pdfExportEnabled ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    onDownloadPdf();
                  }}
                  disabled={isGenerating}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors text-left font-medium"
                >
                  <Icon icon={FileText} size="sm" className="text-slate-600" />
                  <div>
                    <div className="font-semibold text-slate-800">Экспорт в PDF</div>
                  </div>
                </button>
              ) : (
                <div className="flex items-center gap-2.5 px-3 py-2 text-slate-400">
                  <Icon icon={FileText} size="sm" />
                  <div>
                    <div className="font-semibold">Экспорт в PDF недоступен</div>
                    <div className="text-[10px]">Откройте DOCX в Office или установите конвертер</div>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsExportMenuOpen(false);
                  onDownloadTitleOnly();
                }}
                disabled={isGenerating}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors text-left font-medium border-t border-slate-100"
              >
                <Icon icon={FileCheck2} size="sm" className="text-blue-600" />
                <div>
                  <div className="font-semibold text-slate-800">Только титульный лист</div>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
