import React, { useEffect, useRef, useState } from 'react';
import { ReportMetadata, TEACHER_ROLES } from '../types';

const WIZARD_DISMISSED_KEY = 'report-engine-wizard-dismissed';

interface RequisitesWizardProps {
  content: string;
  meta: ReportMetadata;
  sessionReady: boolean;
  onSave: (meta: ReportMetadata) => void;
  onOpenMetadata: () => void;
}

interface WizardDraft {
  workTheme: string;
  discipline: string;
  studentFio: string;
  studentGroup: string;
  teacherFio: string;
  teacherRole: string;
  university: string;
  city: string;
  year: string;
}

const isWizardDismissed = (): boolean => {
  try {
    return localStorage.getItem(WIZARD_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
};

const dismissWizardPermanently = (): void => {
  try {
    localStorage.setItem(WIZARD_DISMISSED_KEY, 'true');
  } catch {
    // The in-memory dismissal still prevents reopening during this mount.
  }
};

const draftFromMeta = (meta: ReportMetadata): WizardDraft => ({
  workTheme: meta.work_theme || '',
  discipline: meta.discipline || '',
  studentFio: meta.students?.[0]?.fio || '',
  studentGroup: meta.students?.[0]?.group || '',
  teacherFio: meta.teachers?.[0]?.fio || '',
  teacherRole: (TEACHER_ROLES as readonly string[]).includes(meta.teachers?.[0]?.role || '')
    ? meta.teachers[0].role
    : 'ст. преп.',
  university: meta.university || '',
  city: meta.city || '',
  year: meta.year ? String(meta.year) : String(new Date().getFullYear()),
});

const hasMeaningfulRequisites = (meta: ReportMetadata): boolean =>
  Boolean(meta.work_theme.trim() || meta.students?.some(student => student.fio.trim()));

/** Collects the minimum title-page requisites for a new report. */
export const RequisitesWizard: React.FC<RequisitesWizardProps> = ({
  content,
  meta,
  sessionReady,
  onSave,
  onOpenMetadata,
}) => {
  const [isDismissed, setIsDismissed] = useState(isWizardDismissed);
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<WizardDraft>(() => draftFromMeta(meta));
  const hasOpenedRef = useRef(false);

  const isEligible = sessionReady && !content.trim() && !hasMeaningfulRequisites(meta);

  useEffect(() => {
    if (!isEligible || isDismissed || hasOpenedRef.current) return;
    hasOpenedRef.current = true;
    setDraft(draftFromMeta(meta));
    setIsOpen(true);
  }, [isDismissed, isEligible, meta]);

  const dismiss = () => {
    dismissWizardPermanently();
    setIsDismissed(true);
    setIsOpen(false);
  };

  const buildMeta = (): ReportMetadata => ({
    ...meta,
    work_theme: draft.workTheme,
    discipline: draft.discipline,
    students: [
      { fio: draft.studentFio, group: draft.studentGroup },
      ...(meta.students || []).slice(1),
    ],
    teachers: [
      { fio: draft.teacherFio, role: draft.teacherRole },
      ...(meta.teachers || []).slice(1),
    ],
    university: draft.university,
    city: draft.city,
    year: Number(draft.year) || meta.year || new Date().getFullYear(),
  });

  const saveDraft = () => {
    onSave(buildMeta());
  };

  const saveAndClose = () => {
    saveDraft();
    dismiss();
  };

  const saveAndOpenMetadata = () => {
    saveDraft();
    dismiss();
    onOpenMetadata();
  };

  const focusNextField = (event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const form = event.currentTarget.form;
    if (!form) return;
    const fields = Array.from(form.querySelectorAll<HTMLElement>('input, select, button[type="submit"]'));
    const next = fields[fields.indexOf(event.currentTarget) + 1];
    next?.focus();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4"
      onKeyDown={event => {
        if (event.key === 'Escape') dismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="requisites-wizard-title"
        className="max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-slate-200 bg-slate-50/80 px-4 py-3 sm:px-5">
          <div>
            <h2 id="requisites-wizard-title" className="text-sm font-bold text-slate-900">Основные реквизиты</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">Заполните данные для титульного листа.</p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Закрыть мастер реквизитов"
            className="rounded-md px-1.5 text-lg leading-none text-slate-400 hover:bg-slate-200 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            ×
          </button>
        </div>

        <form
          className="space-y-2.5 px-4 py-4 sm:px-5"
          onSubmit={event => {
            event.preventDefault();
            saveAndClose();
          }}
        >
          <label className="block text-xs font-semibold text-slate-700">
            Тема работы
            <input
              autoFocus
              type="text"
              value={draft.workTheme}
              onChange={event => setDraft(prev => ({ ...prev, workTheme: event.target.value }))}
              onKeyDown={focusNextField}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-700">
            Дисциплина
            <input
              type="text"
              value={draft.discipline}
              onChange={event => setDraft(prev => ({ ...prev, discipline: event.target.value }))}
              onKeyDown={focusNextField}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-700">
            Студент
            <input
              type="text"
              value={draft.studentFio}
              onChange={event => setDraft(prev => ({ ...prev, studentFio: event.target.value }))}
              onKeyDown={focusNextField}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-700">
            Группа
            <input
              type="text"
              value={draft.studentGroup}
              onChange={event => setDraft(prev => ({ ...prev, studentGroup: event.target.value }))}
              onKeyDown={focusNextField}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-700">
            Преподаватель
            <input
              type="text"
              value={draft.teacherFio}
              onChange={event => setDraft(prev => ({ ...prev, teacherFio: event.target.value }))}
              onKeyDown={focusNextField}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-700">
            Должность
            <select
              value={draft.teacherRole}
              onChange={event => setDraft(prev => ({ ...prev, teacherRole: event.target.value }))}
              onKeyDown={focusNextField}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              {TEACHER_ROLES.map(role => <option key={role} value={role}>{role}</option>)}
            </select>
          </label>

          <label className="block text-xs font-semibold text-slate-700">
            Вуз
            <input
              type="text"
              value={draft.university}
              onChange={event => setDraft(prev => ({ ...prev, university: event.target.value }))}
              onKeyDown={focusNextField}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-700">
            Город
            <input
              type="text"
              value={draft.city}
              onChange={event => setDraft(prev => ({ ...prev, city: event.target.value }))}
              onKeyDown={focusNextField}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-700">
            Год
            <input
              type="number"
              min="1900"
              max="2200"
              value={draft.year}
              onChange={event => setDraft(prev => ({ ...prev, year: event.target.value }))}
              onKeyDown={focusNextField}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={saveAndOpenMetadata}
              className="text-left text-xs font-semibold text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Остальные реквизиты
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={dismiss}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Пропустить
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Готово
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
