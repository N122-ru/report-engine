import React from 'react';
import { BookOpen, Plus, Trash2 } from 'lucide-react';
import { ReportMetadata, ReferenceItem, REFERENCE_KINDS } from '../types';
import { formatReference } from '../services/bibliography';
import { Icon } from './Icon';

interface WorkMetadataFieldsProps {
  meta: ReportMetadata;
  onChange: <K extends keyof ReportMetadata>(field: K, value: ReportMetadata[K]) => void;
  onReferenceChange: (index: number, field: keyof ReferenceItem, value: string) => void;
  onAddReference: () => void;
  onRemoveReference: (index: number) => void;
}

/** Renders work-specific metadata and the bibliography editor. */
export const WorkMetadataFields: React.FC<WorkMetadataFieldsProps> = ({
  meta,
  onChange,
  onReferenceChange,
  onAddReference,
  onRemoveReference,
}) => (
          <div className="space-y-4 animate-in fade-in duration-100">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Вид работы:
                </label>
                <select
                  value={
                    [
                      "о выполнении лабораторной работы",
                      "о выполнении практической работы",
                      "по расчетно-графической работе",
                      "по курсовой работе",
                      "по курсовому проекту",
                      "по научно-исследовательской работе",
                      "по производственной практике",
                      "по учебной практике",
                      "по преддипломной практике",
                      "по контрольной работе"
                    ].includes(meta.work_type)
                      ? meta.work_type
                      : "custom"
                  }
                  onChange={e => {
                    if (e.target.value === "custom") {
                      onChange('work_type', meta.work_type && !meta.work_type.startsWith("о выполнении") ? meta.work_type : "по индивидуальному заданию");
                    } else {
                      onChange('work_type', e.target.value);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500 bg-white font-medium"
                >
                  <option value="о выполнении лабораторной работы">Лабораторная работа</option>
                  <option value="о выполнении практической работы">Практическая работа</option>
                  <option value="по расчетно-графической работе">Расчетно-графическая работа (РГР)</option>
                  <option value="по курсовой работе">Курсовая работа</option>
                  <option value="по курсовому проекту">Курсовой проект</option>
                  <option value="по научно-исследовательской работе">Научно-исследовательская работа (НИР)</option>
                  <option value="по производственной практике">Производственная практика</option>
                  <option value="по учебной практике">Учебная практика</option>
                  <option value="по преддипломной практике">Преддипломная практика</option>
                  <option value="по контрольной работе">Контрольная работа</option>
                  <option value="custom">Другой вид работы (ввести вручную)...</option>
                </select>
                {![
                  "о выполнении лабораторной работы",
                  "о выполнении практической работы",
                  "по расчетно-графической работе",
                  "по курсовой работе",
                  "по курсовому проекту",
                  "по научно-исследовательской работе",
                  "по производственной практике",
                  "по учебной практике",
                  "по преддипломной практике",
                  "по контрольной работе"
                ].includes(meta.work_type) && (
                  <input
                    type="text"
                    value={meta.work_type}
                    onChange={e => onChange('work_type', e.target.value)}
                    placeholder="Например: по технологической практике"
                    className="mt-1.5 w-full rounded-lg border border-blue-300 px-2.5 py-1 text-xs text-slate-900 focus:outline-none focus:border-blue-500 bg-blue-50/40"
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Номер работы:
                </label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={meta.work_number}
                  onChange={e => onChange('work_number', parseInt(e.target.value) || 1)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Год:
                </label>
                <input
                  type="number"
                  min={2020}
                  max={2035}
                  value={meta.year}
                  onChange={e => onChange('year', parseInt(e.target.value) || new Date().getFullYear())}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Тема работы:
                </label>
                <textarea
                  value={meta.work_theme}
                  onChange={e => onChange('work_theme', e.target.value)}
                  rows={2}
                  placeholder="например, Исследование методов фильтрации сетевого трафика..."
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500 leading-relaxed font-medium resize-none"
                />
              </div>
            </div>

            {/* Bibliography under GOST R 7.0.5. */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Icon icon={BookOpen} size="md" className="text-emerald-600" />
                    Список использованных источников:
                  </span>
                  <p className="text-[10.5px] text-slate-500">
                    Оформляется автоматически по ГОСТ Р 7.0.5 последним разделом документа.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAddReference}
                  className="shrink-0 flex items-center gap-1 text-[11px] font-bold text-emerald-600 hover:text-emerald-800 bg-emerald-50 px-2 py-1 rounded transition-all active:scale-95"
                >
                  <Icon icon={Plus} size="sm" />
                  <span>Добавить источник</span>
                </button>
              </div>

              {(meta.references || []).map((ref, idx) => (
                <div key={ref.id || idx} className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <select
                      value={['book', 'article', 'website', 'standard'].includes(ref.kind) ? ref.kind : 'book'}
                      onChange={e => onReferenceChange(idx, 'kind', e.target.value)}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-900 focus:outline-none focus:border-blue-500 bg-white font-bold"
                      title="Тип источника"
                    >
                      {REFERENCE_KINDS.map(k => (
                        <option key={k.value} value={k.value}>{k.label}</option>
                      ))}
                    </select>
                    <span className="text-[11px] font-bold text-slate-400">№{idx + 1}</span>
                    <div className="flex-1" />
                    <button
                      type="button"
                      onClick={() => onRemoveReference(idx)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors shrink-0"
                      title="Удалить источник"
                    >
                      <Icon icon={Trash2} size="md" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ref.kind !== 'standard' && (
                      <input
                        type="text"
                        value={ref.authors}
                        onChange={e => onReferenceChange(idx, 'authors', e.target.value)}
                        placeholder="И.О. Фамилия автора"
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                      />
                    )}
                    <input
                      type="text"
                      value={ref.title}
                      onChange={e => onReferenceChange(idx, 'title', e.target.value)}
                      placeholder={ref.kind === 'website' ? 'Название страницы' : ref.kind === 'standard' ? 'Обозначение и название (например: ГОСТ 7.32-2017)' : 'Название (например: Основы сетей)'}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                    {ref.kind !== 'website' && (
                      <>
                        <input
                          type="text"
                          value={ref.place}
                          onChange={e => onReferenceChange(idx, 'place', e.target.value)}
                          placeholder="Место (например: М.)"
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                        <input
                          type="text"
                          value={ref.publisher}
                          onChange={e => onReferenceChange(idx, 'publisher', e.target.value)}
                          placeholder={ref.kind === 'article' ? 'Журнал (например: Сети и связь)' : 'Издательство (например: Техника)'}
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                      </>
                    )}
                    <input
                      type="text"
                      value={ref.year}
                      onChange={e => onReferenceChange(idx, 'year', e.target.value)}
                      placeholder="Год (например: 2024)"
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                    <input
                      type="text"
                      value={ref.details}
                      onChange={e => onReferenceChange(idx, 'details', e.target.value)}
                      placeholder={ref.kind === 'article' ? 'Детали (например: № 3. – С. 12–18)' : ref.kind === 'website' ? 'Дата обращения (например: 24.09.2026)' : 'Детали (например: 256 с.)'}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                    {ref.kind === 'website' && (
                      <input
                        type="text"
                        value={ref.url}
                        onChange={e => onReferenceChange(idx, 'url', e.target.value)}
                        placeholder="URL (например: https://...)"
                        className="sm:col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                      />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                    {idx + 1}.{'\u00A0'}{formatReference(ref)}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-500 leading-relaxed">
              <strong>Подсказка:</strong> Настройки выравнивания заголовков, нумерации страниц и формул LaTeX настраиваются на верхней панели прямо над листом А4.
            </div>
          </div>
);
