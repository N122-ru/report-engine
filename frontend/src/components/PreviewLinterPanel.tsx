import React from 'react';
import { CheckCircle, Wand2, XCircle } from 'lucide-react';
import type { PreviewLinterStatus } from '../services/previewLinter';
import { Icon } from './Icon';

interface PreviewLinterPanelProps {
  hasReportText: boolean;
  linterStatus: PreviewLinterStatus;
  onAutofix: () => void;
}

export const PreviewLinterPanel: React.FC<PreviewLinterPanelProps> = ({ hasReportText, linterStatus, onAutofix }) => (
!hasReportText ? (
          <p role="status" className="mx-auto w-full max-w-xl text-xs text-slate-600">Нет текста для проверки</p>
        ) : (
          /* GOST 7.32 compliance tab. */
          <div className="space-y-4 max-w-xl w-full mx-auto">
            {/* Score. */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase text-slate-500">
                  Оценка нормоконтроля
                </span>
                <div
                  className={`text-2xl sm:text-3xl font-black ${
                    linterStatus.score >= 90
                      ? 'text-emerald-600'
                      : linterStatus.score >= 70
                      ? 'text-amber-600'
                      : 'text-red-600'
                  }`}
                >
                  {linterStatus.score} / 100
                </div>
              </div>
              <div className="shrink-0">
                {linterStatus.isValid && linterStatus.warnings.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900">Есть замечания</span>
                ) : linterStatus.isValid ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                    <Icon icon={CheckCircle} size="md" /> Готово
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onAutofix}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition-colors"
                  >
                    <Icon icon={Wand2} size="sm" /> Исправить автоматически
                  </button>
                )}
              </div>
            </div>

            {/* Layout metrics. */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <span className="text-slate-500">Поля страницы ГОСТ:</span>
                <div className="font-bold text-slate-800 mt-1">
                  Л: 30 мм, П: 15 мм, В/Н: 20 мм
                </div>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <span className="text-slate-500">Оценка объема:</span>
                <div className="font-bold text-slate-800 mt-1">
                  ~{linterStatus.metrics.estPages} стр. (А4)
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Иллюстраций: {linterStatus.metrics.figuresCount}, Таблиц: {linterStatus.metrics.tablesCount}, Листингов: {linterStatus.metrics.listingsCount}
                </div>
              </div>
            </div>

            {/* Errors. */}
            {linterStatus.errors.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-red-700">
                  Замечания ({linterStatus.errors.length}):
                </h4>
                {linterStatus.errors.map((err, i) => (
                  <div
                    key={i}
                    className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800 flex items-start gap-2"
                  >
                    <Icon icon={XCircle} size="md" className="text-red-600 shrink-0 mt-0.5" />
                    <span>{err}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Warnings. */}
            {linterStatus.warnings.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-700">
                  Предупреждения ({linterStatus.warnings.length}):
                </h4>
                {linterStatus.warnings.map((warn, i) => (
                  <div
                    key={i}
                    className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 flex items-start gap-2"
                  >
                    <span>{warn}</span>
                  </div>
                ))}
              </div>
            )}

            {linterStatus.errors.length === 0 && linterStatus.warnings.length === 0 && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-800 flex items-center gap-2">
                <Icon icon={CheckCircle} size="lg" className="text-emerald-600 shrink-0" />
                <div>
                  <p className="font-bold">Замечаний нет</p>
                  <p className="text-emerald-700 mt-0.5">
                    Пустых строк, точек в заголовках и висячих ссылок нет.
                  </p>
                </div>
              </div>
            )}
          </div>
        )
);
