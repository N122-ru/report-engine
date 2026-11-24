import React from 'react';
import { BookOpen, Eye, FileEdit, Plus, Settings2 } from 'lucide-react';
import { ImageLayout, ReportMetadata } from '../types';
import { EditorSelection } from '../services/editorInsertion';
import { SubjectPreset } from '../services/profiles';
import { Icon } from './Icon';
import { MarkdownEditor } from './MarkdownEditor';
import { MetadataForm } from './MetadataForm';
import { DocumentPreview } from './DocumentPreview';

export type WorkspaceConflict = {
  content?: { content: string; revision: string };
  meta?: { meta: Partial<ReportMetadata>; revision: string };
};

interface AppWorkspaceProps {
  meta: ReportMetadata;
  content: string;
  images: File[];
  leftView: 'editor' | 'settings';
  mobileTab: 'editor' | 'preview';
  subjectPresets: SubjectPreset[];
  activeSubjectId: string;
  workTypeShort: string;
  syncConflict: WorkspaceConflict | null;
  syncError: boolean;
  failedImageUploads: File[];
  retryingImageUploads: boolean;
  localImageError: string | null;
  onSetLeftView: (view: 'editor' | 'settings') => void;
  onSetMobileTab: (tab: 'editor' | 'preview') => void;
  onSwitchSubject: (id: string) => void;
  onOpenNewSubject: () => void;
  onSetMeta: React.Dispatch<React.SetStateAction<ReportMetadata>>;
  onContentChange: (content: string) => void;
  onPresetsChange: (presets: SubjectPreset[]) => void;
  onDeletePreset: (id: string) => void;
  onResolveContentConflict: (keepLocal: boolean) => void;
  onResolveMetaConflict: (keepLocal: boolean) => void;
  onRetrySync: () => void;
  onRetryImageUploads: () => void;
  onRestoreImages: () => void;
  onImagesChange: (images: File[]) => void;
  onImageLayoutChange: (name: string, layout: ImageLayout) => void;
  onOpenTableModal: () => void;
  onRegisterInsert: (insert: ((text: string) => void) | null) => void;
  editorSelectionRef: React.RefObject<EditorSelection>;
  onAutofix: () => void;
  onHeadingAlignmentChange: (align: 'left' | 'center') => void;
  onPageNumberingChange: (position: 'center' | 'right' | 'none') => void;
  onPageBreakBeforeH1Change: (value: boolean) => void;
}

export const AppWorkspace: React.FC<AppWorkspaceProps> = ({
  meta,
  content,
  images,
  leftView,
  mobileTab,
  subjectPresets,
  activeSubjectId,
  workTypeShort,
  syncConflict,
  syncError,
  failedImageUploads,
  retryingImageUploads,
  localImageError,
  onSetLeftView,
  onSetMobileTab,
  onSwitchSubject,
  onOpenNewSubject,
  onSetMeta,
  onContentChange,
  onPresetsChange,
  onDeletePreset,
  onResolveContentConflict,
  onResolveMetaConflict,
  onRetrySync,
  onRetryImageUploads,
  onRestoreImages,
  onImagesChange,
  onImageLayoutChange,
  onOpenTableModal,
  onRegisterInsert,
  editorSelectionRef,
  onAutofix,
  onHeadingAlignmentChange,
  onPageNumberingChange,
  onPageBreakBeforeH1Change,
}) => (
  <>
    <div className="lg:hidden px-2.5 pt-2 pb-1 bg-slate-100 shrink-0 border-b border-slate-200">
      <div className="grid grid-cols-2 gap-1 bg-slate-200/90 p-1 rounded-xl text-xs font-bold shadow-inner">
        <button
          type="button"
          onClick={() => onSetMobileTab('editor')}
          className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg transition-all ${
            mobileTab === 'editor'
              ? 'bg-white text-blue-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Icon icon={FileEdit} size="sm" />
          <span>Редактор и форма</span>
        </button>
        <button
          type="button"
          onClick={() => onSetMobileTab('preview')}
          className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg transition-all ${
            mobileTab === 'preview'
              ? 'bg-white text-blue-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Icon icon={Eye} size="sm" />
          <span>Предпросмотр А4</span>
        </button>
      </div>
    </div>

    <main className="flex-1 p-2 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 max-w-[1800px] w-full mx-auto overflow-hidden min-h-0">
      <section className={`${mobileTab === 'editor' ? 'flex' : 'hidden'} lg:flex lg:col-span-6 flex-col gap-2 sm:gap-2.5 h-full overflow-hidden min-h-0`}>
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 p-2 shrink-0 shadow-sm">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-1 min-w-0 max-w-xs">
              <Icon icon={BookOpen} size="sm" className="text-blue-600 shrink-0" />
              <select
                value={activeSubjectId}
                onChange={e => onSwitchSubject(e.target.value)}
                className="w-full truncate rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                title="Выбрать семестровую дисциплину"
              >
                {subjectPresets.length === 0 ? (
                  <option value="">(Без шаблона)</option>
                ) : (
                  <>
                    <option value="">(Без шаблона)</option>
                    {subjectPresets.map(sp => (
                      <option key={sp.id} value={sp.id}>{sp.name}</option>
                    ))}
                  </>
                )}
              </select>
              <button
                type="button"
                onClick={onOpenNewSubject}
                className="p-1 text-blue-600 hover:bg-blue-50 rounded-md shrink-0 transition-colors"
                title="Добавить новый шаблон дисциплины"
              >
                <Icon icon={Plus} size="sm" />
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[11px] font-bold text-slate-500">{workTypeShort}</span>
              <input
                type="number"
                min={1}
                max={99}
                value={meta.work_number}
                onChange={e => onSetMeta(prev => ({ ...prev, work_number: parseInt(e.target.value) || 1 }))}
                className="w-12 rounded-lg border border-slate-300 px-1.5 py-1 text-xs font-bold text-center text-slate-900 focus:outline-none focus:border-blue-500"
                title="Номер работы"
              />
            </div>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => onSetLeftView('editor')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-md text-xs font-bold transition-all ${
                leftView === 'editor'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon icon={FileEdit} size="sm" />
              <span className="hidden sm:inline">Текст работы</span>
              <span className="sm:hidden">Текст</span>
            </button>

            <button
              type="button"
              onClick={() => onSetLeftView('settings')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-md text-xs font-bold transition-all ${
                leftView === 'settings'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon icon={Settings2} size="sm" />
              <span className="hidden sm:inline">Титульник и профиль</span>
              <span className="sm:hidden">Титульник</span>
            </button>
          </div>
        </div>

        {syncConflict?.content && (
          <div role="alert" className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
            <p className="font-semibold">Текст изменён в другой вкладке или агентом</p>
            <p className="mt-1">Ваш черновик остаётся в редакторе. Сравните версии и выберите, какую сохранить.</p>
            <details className="mt-1">
              <summary className="cursor-pointer underline underline-offset-2">Посмотреть другую версию</summary>
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-white p-2 text-slate-700">{syncConflict.content.content}</pre>
            </details>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => onResolveContentConflict(true)} className="rounded-md bg-amber-900 px-2.5 py-1.5 text-white hover:bg-amber-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900">Сохранить мой текст</button>
              <button type="button" onClick={() => onResolveContentConflict(false)} className="rounded-md border border-amber-300 bg-white px-2.5 py-1.5 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900">Принять другую версию</button>
            </div>
          </div>
        )}
        {syncConflict?.meta && (
          <div role="alert" className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
            <p className="font-semibold">Реквизиты отчёта изменились в другой вкладке</p>
            <p className="mt-1">Ваши значения сохранены. Проверьте другую версию перед выбором.</p>
            <details className="mt-1">
              <summary className="cursor-pointer underline underline-offset-2">Посмотреть реквизиты</summary>
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-white p-2 text-slate-700">{JSON.stringify(syncConflict.meta.meta, null, 2)}</pre>
            </details>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => onResolveMetaConflict(true)} className="rounded-md bg-amber-900 px-2.5 py-1.5 text-white hover:bg-amber-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900">Сохранить мои реквизиты</button>
              <button type="button" onClick={() => onResolveMetaConflict(false)} className="rounded-md border border-amber-300 bg-white px-2.5 py-1.5 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900">Принять другую версию</button>
            </div>
          </div>
        )}
        {syncError && !syncConflict && (
          <div role="status" className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
            <span>Сервер недоступен. Черновик сохранён в браузере.</span>
            <button type="button" onClick={onRetrySync} className="shrink-0 rounded-md border border-amber-300 px-2.5 py-1.5 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900">Повторить</button>
          </div>
        )}
        {failedImageUploads.length > 0 && (
          <div role="alert" className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
            <span>Не удалось передать изображения в сессию. Проверьте локальное сохранение и повторите отправку.</span>
            <button type="button" disabled={retryingImageUploads} onClick={onRetryImageUploads} className="shrink-0 rounded-md border border-amber-300 px-2.5 py-1.5 hover:bg-amber-100 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900">Повторить</button>
          </div>
        )}
        {localImageError && (
          <div role="alert" className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
            <span>Изображения требуют проверки: {localImageError}</span>
            <button type="button" onClick={onRestoreImages} className="shrink-0 rounded-md border border-amber-300 px-2.5 py-1.5 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900">Проверить снова</button>
          </div>
        )}

        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {leftView === 'editor' ? (
            <MarkdownEditor
              content={content}
              onChange={onContentChange}
              images={images}
              onImagesChange={onImagesChange}
              imageLayouts={meta.image_layouts}
              onImageLayoutChange={onImageLayoutChange}
              onOpenTableModal={onOpenTableModal}
              onRegisterInsert={onRegisterInsert}
              selectionRef={editorSelectionRef}
            />
          ) : (
            <MetadataForm
              meta={meta}
              onChange={onSetMeta}
              activeSubjectId={activeSubjectId}
              onSubjectChange={onSwitchSubject}
              subjectPresets={subjectPresets}
              onPresetsChange={onPresetsChange}
              onDeletePreset={onDeletePreset}
            />
          )}
        </div>
      </section>

      <section className={`${mobileTab === 'preview' ? 'flex' : 'hidden'} lg:flex lg:col-span-6 flex-col h-full overflow-hidden min-h-0`}>
        <DocumentPreview
          meta={meta}
          content={content}
          images={images}
          onAutofix={onAutofix}
          headingAlignment={meta.heading_alignment || 'center'}
          onHeadingAlignmentChange={onHeadingAlignmentChange}
          pageNumbering={meta.page_numbering || 'center'}
          onPageNumberingChange={onPageNumberingChange}
          pageBreakBeforeH1={meta.page_break_before_h1 ?? false}
          onPageBreakBeforeH1Change={onPageBreakBeforeH1Change}
          onHideCaptionsChange={val => onSetMeta(prev => ({ ...prev, hide_captions: val }))}
          latexMode={meta.latex_mode || 'omml'}
          onLatexModeChange={mode => onSetMeta(prev => ({ ...prev, latex_mode: mode }))}
        />
      </section>
    </main>
  </>
);
