import React from 'react';
import { AiPromptModal } from './AiPromptModal';
import { ExternalVerifyModal } from './ExternalVerifyModal';
import { ImportDocxModal } from './ImportDocxModal';
import { McpModal } from './McpModal';
import { ReportGuideModal } from './ReportGuideModal';
import { TableModal } from './TableModal';

interface AppModalsProps {
  isTableModalOpen: boolean;
  isVerifyModalOpen: boolean;
  isAiModalOpen: boolean;
  isImportDocxModalOpen: boolean;
  isMcpModalOpen: boolean;
  isGuideModalOpen: boolean;
  isSubjectModalOpen: boolean;
  subjectModalMode: 'create' | 'delete';
  subjectModalName: string;
  sessionToken: string;
  content: string;
  meta: import('../types').ReportMetadata;
  onCloseTable: () => void;
  onInsertTable: (markdown: string) => void;
  onCloseVerify: () => void;
  onCloseAi: () => void;
  onApplyAiImport: (cleanedMarkdown: string, extractedTheme?: string, mode?: 'replace' | 'append') => void;
  onUpdateCustomInstructions: (value: string) => void;
  onUpdatePromptLatex: (value: boolean) => void;
  onUpdatePromptCodeBlocks: (value: boolean) => void;
  onCloseImportDocx: () => void;
  onImportDocx: (file: File, mode: 'replace' | 'append', applyMeta: boolean, skipTitlePage: boolean) => Promise<void>;
  onCloseMcp: () => void;
  onResetToken: () => void;
  onCloseGuide: () => void;
  onVerifyGuide: () => void;
  onCloseSubject: () => void;
  onSubjectNameChange: (value: string) => void;
  onCreateSubject: () => void;
  onDeleteSubject: () => void;
}

export const AppModals: React.FC<AppModalsProps> = ({
  isTableModalOpen,
  isVerifyModalOpen,
  isAiModalOpen,
  isImportDocxModalOpen,
  isMcpModalOpen,
  isGuideModalOpen,
  isSubjectModalOpen,
  subjectModalMode,
  subjectModalName,
  sessionToken,
  content,
  meta,
  onCloseTable,
  onInsertTable,
  onCloseVerify,
  onCloseAi,
  onApplyAiImport,
  onUpdateCustomInstructions,
  onUpdatePromptLatex,
  onUpdatePromptCodeBlocks,
  onCloseImportDocx,
  onImportDocx,
  onCloseMcp,
  onResetToken,
  onCloseGuide,
  onVerifyGuide,
  onCloseSubject,
  onSubjectNameChange,
  onCreateSubject,
  onDeleteSubject,
}) => (
  <>
    {isTableModalOpen && (
      <TableModal isOpen={isTableModalOpen} onClose={onCloseTable} onInsert={onInsertTable} />
    )}
    {isVerifyModalOpen && (
      <ExternalVerifyModal isOpen={isVerifyModalOpen} onClose={onCloseVerify} />
    )}
    {isAiModalOpen && (
      <AiPromptModal
        isOpen={isAiModalOpen}
        onClose={onCloseAi}
        onApplyImport={onApplyAiImport}
        content={content}
        meta={meta}
        onUpdateCustomInstructions={onUpdateCustomInstructions}
        onUpdatePromptLatex={onUpdatePromptLatex}
        onUpdatePromptCodeBlocks={onUpdatePromptCodeBlocks}
      />
    )}
    {isImportDocxModalOpen && (
      <ImportDocxModal isOpen={isImportDocxModalOpen} onClose={onCloseImportDocx} onImportDocx={onImportDocx} />
    )}
    {isMcpModalOpen && (
      <McpModal isOpen={isMcpModalOpen} onClose={onCloseMcp} token={sessionToken} onResetToken={onResetToken} />
    )}
    {isGuideModalOpen && <ReportGuideModal onClose={onCloseGuide} onVerify={onVerifyGuide} />}
    {isSubjectModalOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
        <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80">
            <h2 className="text-sm font-bold text-slate-900">
              {subjectModalMode === 'create' ? 'Новый шаблон дисциплины' : 'Удалить шаблон?'}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {subjectModalMode === 'create'
                ? 'Настройки кафедры и преподавателя сохранятся для всех работ по этой дисциплине.'
                : `Шаблон «${subjectModalName}» будет удален из списка.`}
            </p>
          </div>
          <div className="px-5 py-4">
            {subjectModalMode === 'create' ? (
              <input
                autoFocus
                type="text"
                value={subjectModalName}
                onChange={e => onSubjectNameChange(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    onCreateSubject();
                    onCloseSubject();
                  }
                  if (e.key === 'Escape') onCloseSubject();
                }}
                placeholder="Название дисциплины (например: Физика)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500 font-medium"
              />
            ) : (
              <p className="text-xs text-slate-700">
                Подтвердите удаление шаблона <strong>«{subjectModalName}»</strong>. Действие нельзя отменить.
              </p>
            )}
          </div>
          <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
            <button type="button" onClick={onCloseSubject} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors">Отмена</button>
            <button
              type="button"
              onClick={() => {
                if (subjectModalMode === 'create') onCreateSubject();
                else onDeleteSubject();
                onCloseSubject();
              }}
              disabled={subjectModalMode === 'create' && !subjectModalName.trim()}
              className={`rounded-lg px-4 py-1.5 text-xs font-bold text-white transition-all disabled:opacity-50 ${subjectModalMode === 'create' ? 'bg-blue-600 hover:bg-blue-700' : 'bg-red-600 hover:bg-red-700'}`}
            >
              {subjectModalMode === 'create' ? 'Создать' : 'Удалить'}
            </button>
          </div>
        </div>
      </div>
    )}
  </>
);
