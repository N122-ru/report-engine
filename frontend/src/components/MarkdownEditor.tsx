import React, { useRef, useState, useLayoutEffect, useCallback } from 'react';
import { 
  Bold, Italic, Code, Heading1, Heading2, Table, Image as ImageIcon, 
  Wand2, FileCode, Sigma, List, ListOrdered, BookOpen
} from 'lucide-react';
import { Icon } from './Icon';
import { reviewDashes } from '../services/api';
import { applyReviewSuggestion, reviewExcerpt, type ReviewSuggestion } from '../services/typographyReview';
import { MediaDrawer } from './MediaDrawer';
import { ImageLayout } from '../types';
import { mergeImageFiles } from '../services/media';
import { EditorSelection, insertEditorText } from '../services/editorInsertion';

interface MarkdownEditorProps {
  content: string;
  onChange: (newContent: string) => void;
  images: File[];
  onImagesChange: (imgs: File[]) => void;
  imageLayouts?: Record<string, ImageLayout>;
  onImageLayoutChange: (name: string, layout: ImageLayout) => void;
  onOpenTableModal: () => void;
  onRegisterInsert?: (insertFn: ((text: string) => void) | null) => void;
  selectionRef?: React.RefObject<EditorSelection>;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  content,
  onChange,
  images,
  onImagesChange,
  imageLayouts,
  onImageLayoutChange,
  onOpenTableModal,
  onRegisterInsert,
  selectionRef
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const localSelectionRef = useRef<EditorSelection>({ start: 0, end: 0 });
  const storedSelectionRef = selectionRef || localSelectionRef;
  const [review, setReview] = useState<{ snapshot: string; version: number; initialCount: number; suggestions: ReviewSuggestion[] } | null>(null);
  const [reviewState, setReviewState] = useState<'closed' | 'loading' | 'ready' | 'error'>('closed');
  const requestId = useRef(0);
  const currentContent = useRef(content);
  const contentVersion = useRef(0);
  useLayoutEffect(() => {
    if (currentContent.current !== content) {
      currentContent.current = content;
      contentVersion.current++;
      setReview(null);
    }
  }, [content]);
  const [fixMessage, setFixMessage] = useState<string | null>(null);
  const [isT9Enabled, setIsT9Enabled] = useState(true);
  const [isMediaDrawerOpen, setIsMediaDrawerOpen] = useState(false);

  const rememberSelection = (ta: HTMLTextAreaElement) => {
    storedSelectionRef.current = { start: ta.selectionStart, end: ta.selectionEnd };
  };

  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.setSelectionRange(storedSelectionRef.current.start, storedSelectionRef.current.end);
    rememberSelection(ta);
    return () => rememberSelection(ta);
  }, [storedSelectionRef]);

  // Insert text at the current selection.
  const insertText = useCallback((before: string, after: string = '', defaultText: string = '', replaceSelection = false) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const insertion = insertEditorText(ta.value, { start: ta.selectionStart, end: ta.selectionEnd }, {
      before, after, defaultText, replaceSelection,
    });
    storedSelectionRef.current = insertion.selection;
    onChange(insertion.content);

    setTimeout(() => {
      if (textareaRef.current !== ta || !ta.isConnected || ta.value !== insertion.content) return;
      ta.focus();
      ta.setSelectionRange(insertion.selection.start, insertion.selection.end);
      storedSelectionRef.current = insertion.selection;
    }, 0);
  }, [onChange, storedSelectionRef]);

  useLayoutEffect(() => {
    if (onRegisterInsert) {
      onRegisterInsert((text: string) => {
        insertText(text, '', '', true);
      });
      return () => onRegisterInsert(null);
    }
  }, [onRegisterInsert, insertText]);

  // Accept screenshot paste events.
  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        e.preventDefault();
        const file = items[i].getAsFile();
        if (file) {
          const timestamp = Date.now();
          const imgName = `screenshot_${timestamp}.png`;
          const renamedFile = new File([file], imgName, { type: file.type });

          onImagesChange([...images, renamedFile]);
          insertText(`\n![Результат выполнения](${imgName})\n`);
        }
        return;
      }
    }
  };

  // File-picker upload handler.
  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addDroppedImages(e.target.files);
    }
    e.target.value = '';
  };

  const addDroppedImages = (files: FileList) => {
    const result = mergeImageFiles(images, files);
    setFixMessage(result.rejected.length ? `Не являются изображениями: ${result.rejected.join(', ')}`
      : result.duplicates.length ? `Уже прикреплены: ${result.duplicates.join(', ')}` : null);
    if (!result.added.length) return;
    onImagesChange(result.images);
    insertText(`\n\n${result.added.map(file => `![Иллюстрация к разделу](<${file.name}>)`).join('\n\n')}\n\n`);
  };

  const handleReview = async () => {
    const snapshot = currentContent.current;
    const version = contentVersion.current;
    const id = ++requestId.current;
    setReview(null);
    setReviewState('loading');
    try {
      const suggestions = await reviewDashes(snapshot);
      if (requestId.current !== id) return;
      if (contentVersion.current !== version || currentContent.current !== snapshot || textareaRef.current?.value !== snapshot) {
        setReviewState('ready');
        return;
      }
      setReview({ snapshot, version, initialCount: suggestions.length, suggestions });
      setReviewState('ready');
    } catch {
      if (requestId.current === id) setReviewState('error');
    }
  };

  const closeReview = () => {
    requestId.current++;
    setReview(null);
    setReviewState('closed');
  };

  const jumpToSuggestion = (suggestion: ReviewSuggestion) => {
    const ta = textareaRef.current;
    if (!review || !ta || contentVersion.current !== review.version || currentContent.current !== review.snapshot || ta.value !== review.snapshot) return;
    ta.focus();
    ta.setSelectionRange(suggestion.start, suggestion.end);
    rememberSelection(ta);
  };

  const acceptSuggestion = (suggestion: ReviewSuggestion) => {
    if (!review || contentVersion.current !== review.version || textareaRef.current?.value !== review.snapshot) return;
    const next = applyReviewSuggestion(currentContent.current, review.snapshot, suggestion);
    if (next === null) return;
    const delta = suggestion.replacement.length - (suggestion.end - suggestion.start);
    const suggestions = review.suggestions.filter(item => item.start !== suggestion.start || item.end !== suggestion.end).map(item => item.start >= suggestion.end
      ? { ...item, start: item.start + delta, end: item.end + delta } : item);
    currentContent.current = next;
    contentVersion.current++;
    setReview({ snapshot: next, version: contentVersion.current, initialCount: review.initialCount, suggestions });
    onChange(next);
  };

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden h-full flex-1 min-h-0">
      {/* Toolbar. */}
      <div className="flex items-center border-b border-slate-200 bg-slate-50/90 px-2 sm:px-3 py-1.5 text-xs shrink-0">
        <div className="flex min-w-0 w-full flex-wrap items-center gap-1 sm:gap-1.5">
          {/* Text formatting. */}
          <button
            type="button"
            onClick={() => insertText('**', '**', 'жирный текст')}
            className="rounded p-1.5 text-slate-600 hover:bg-slate-200"
            title="Жирный (Ctrl+B)"
          >
            <Icon icon={Bold} size="md" />
          </button>
          <button
            type="button"
            onClick={() => insertText('*', '*', 'курсив')}
            className="rounded p-1.5 text-slate-600 hover:bg-slate-200"
            title="Курсив (Ctrl+I)"
          >
            <Icon icon={Italic} size="md" />
          </button>
          <button
            type="button"
            onClick={() => insertText('`', '`', 'код')}
            className="rounded p-1.5 text-slate-600 hover:bg-slate-200"
            title="Инлайн код"
          >
            <Icon icon={Code} size="md" />
          </button>

          <div className="h-4 w-px bg-slate-300 mx-1 hidden sm:block" />

          {/* Headings. */}
          <button
            type="button"
            onClick={() => insertText('\n# ', '\n', 'Заголовок раздела')}
            className="rounded p-1.5 font-bold text-slate-700 hover:bg-slate-200"
            title="Заголовок 1 уровня (# Цель работы)"
          >
            <Icon icon={Heading1} size="md" />
          </button>
          <button
            type="button"
            onClick={() => insertText('\n## ', '\n', 'Подраздел')}
            className="rounded p-1.5 font-bold text-slate-700 hover:bg-slate-200"
            title="Заголовок 2 уровня (## 1. Ход работы)"
          >
            <Icon icon={Heading2} size="md" />
          </button>

          <div className="h-4 w-px bg-slate-300 mx-1 hidden sm:block" />

          {/* GOST 7.32 lists. */}
          <button
            type="button"
            onClick={() => insertText('\n1. ', '\n', 'Пункт')}
            className="rounded p-1.5 text-slate-600 hover:bg-slate-200"
            title="Нумерованный список хода работы (1. Пункт)"
          >
            <Icon icon={ListOrdered} size="md" className="text-slate-700" />
          </button>
          <button
            type="button"
            onClick={() => insertText('\n- ', '\n', 'Элемент')}
            className="rounded p-1.5 text-slate-600 hover:bg-slate-200"
            title="Маркированный перечень (– Элемент)"
          >
            <Icon icon={List} size="md" className="text-slate-700" />
          </button>

          <div className="h-4 w-px bg-slate-300 mx-1 hidden sm:block" />

          {/* Structural block shortcuts. */}
          <button
            type="button"
            onClick={() => insertText('$', '$', 'n = 8')}
            className="flex items-center gap-1 rounded bg-slate-200/80 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-300 transition-colors"
            title="Вставить формулу LaTeX ($n = 8$, $2^8 - 2 = 254$)"
          >
            <Icon icon={Sigma} size="sm" className="text-slate-600" />
            <span className="hidden sm:inline">Формула</span>
          </button>

          <button
            type="button"
            onClick={() => insertText('\n```bash\n', '\n```\n', '# Вставьте команды')}
            className="flex items-center gap-1 rounded bg-slate-200/80 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-300 transition-colors"
            title="Вставить листинг программного кода"
          >
            <Icon icon={FileCode} size="sm" className="text-slate-600" />
            <span className="hidden sm:inline">Листинг</span>
          </button>

          <button
            type="button"
            onClick={onOpenTableModal}
            className="flex items-center gap-1 rounded bg-slate-200/80 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-300 transition-colors"
            title="Конструктор таблицы по ГОСТ"
          >
            <Icon icon={Table} size="sm" className="text-slate-600" />
            <span className="hidden sm:inline">Таблица</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMediaDrawerOpen(prev => !prev)}
            className={`flex items-center gap-1.5 rounded px-2.5 py-1 font-semibold text-xs transition-all ${
              isMediaDrawerOpen
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-slate-200/80 text-slate-700 hover:bg-slate-300 border border-slate-300'
            }`}
            title="Открыть шторку скриншотов и иллюстраций"
          >
            <Icon icon={ImageIcon} size="sm" />
            <span>Медиа</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
              isMediaDrawerOpen ? 'bg-white/25 text-white' : 'bg-slate-300/80 text-slate-800'
            }`}>
              {images.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => insertText('\n\n# Список использованных источников\n1. \n2. \n', '', '')}
            className="flex items-center gap-1 rounded bg-slate-200/80 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-300 transition-colors"
            title="Вставить раздел 'Список использованных источников' по ГОСТ"
          >
            <Icon icon={BookOpen} size="sm" className="text-slate-600" />
            <span className="hidden sm:inline">Источники</span>
          </button>

          <div className="h-4 w-px bg-slate-300 mx-1 hidden sm:block" />

          {/* Browser spellcheck toggle; highlighting only. */}
          <button
            type="button"
            onClick={() => setIsT9Enabled(!isT9Enabled)}
            className={`flex items-center gap-1 rounded border px-2 py-1 font-semibold text-xs transition-all ${
              isT9Enabled
                ? 'bg-blue-50 border-blue-300 text-blue-800'
                : 'bg-slate-100 border-slate-300 text-slate-500 hover:bg-slate-200'
            }`}
            title="Т9: подсветка возможных ошибок в браузере без автоисправления текста"
          >
            <span>Т9: {isT9Enabled ? 'вкл' : 'выкл'}</span>
          </button>

          <button
            type="button"
            onClick={handleReview}
            className="flex items-center gap-1 rounded bg-slate-200/80 border border-slate-300 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"
            title="Проверить тире и дефисы"
          >
            <Icon icon={Wand2} size="sm" className="text-slate-600" />
            <span className="hidden sm:inline">Проверить типографику</span>
            <span className="sm:hidden">Типографика</span>
          </button>
        </div>
      </div>

      {reviewState !== 'closed' && (
        <section aria-label="Проверка типографики" className="shrink-0 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-bold text-slate-800">Тире и дефисы</h2>
            <button type="button" onClick={closeReview} className="rounded px-2 py-1 text-slate-700 hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">Закрыть</button>
          </div>
          {reviewState === 'loading' && <p role="status">Проверяем текст…</p>}
          {reviewState === 'error' && <p role="alert">Не удалось проверить текст. Попробуйте ещё раз.</p>}
          {reviewState === 'ready' && (!review || review.snapshot !== content) && (
            <p role="status">Текст изменился. <button type="button" onClick={handleReview} className="underline font-semibold">Проверить снова</button></p>
          )}
          {reviewState === 'ready' && review?.snapshot === content && (
            <div aria-live="polite">
              <p className="text-slate-600">{review.suggestions.length ? `На проверку: ${review.suggestions.length}` : review.initialCount ? 'Замечаний для просмотра больше нет.' : 'Подозрительных мест не найдено.'}</p>
              <ul className="max-h-48 overflow-y-auto divide-y divide-slate-200">
                {review.suggestions.map((suggestion, index) => {
                  const excerpt = reviewExcerpt(review.snapshot, suggestion.start, suggestion.end);
                  return (
                    <li key={`${suggestion.start}-${suggestion.end}`} className="py-2 space-y-1.5">
                      <p className="text-slate-700">Строка {excerpt.line}</p>
                      <p className="font-mono whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-slate-900">{excerpt.before}<u className="decoration-2 decoration-amber-600 underline-offset-2">{excerpt.fragment}</u>{excerpt.after}</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => jumpToSuggestion(suggestion)} className="rounded border border-slate-300 bg-white px-2 py-1.5 font-semibold hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">Перейти</button>
                        <button type="button" onClick={() => acceptSuggestion(suggestion)} className="rounded border border-blue-700 bg-blue-700 px-2 py-1.5 font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">Заменить на «{suggestion.replacement}»</button>
                        {suggestion.kind === 'caption' && suggestion.replacement.includes('—') && (
                          <button type="button" onClick={() => acceptSuggestion({ ...suggestion, replacement: suggestion.replacement.replace('—', '–') })} className="rounded border border-blue-700 bg-white px-2 py-1.5 font-semibold text-blue-800 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">Заменить на «–»</button>
                        )}
                        <button type="button" onClick={() => setReview({ ...review, suggestions: review.suggestions.filter((_, i) => i !== index) })} className="rounded px-2 py-1.5 text-slate-700 hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">Оставить</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Markdown editor and media drawer. */}
      <div className="flex-1 relative flex min-h-0 overflow-hidden">
        <textarea
          ref={textareaRef}
          value={content}
          onChange={e => {
            rememberSelection(e.currentTarget);
            onChange(e.target.value);
          }}
          onSelect={e => rememberSelection(e.currentTarget)}
          onBlur={e => rememberSelection(e.currentTarget)}
          onPaste={handlePaste}
          onDragOver={event => {
            if (!Array.from(event.dataTransfer.types).includes('Files')) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={event => {
            if (!event.dataTransfer.files.length) return;
            event.preventDefault();
            addDroppedImages(event.dataTransfer.files);
          }}
          aria-label="Текст отчёта в Markdown"
          placeholder="Пишите отчет в Markdown. Нажмите Ctrl+V для быстрой вставки скриншота прямо в текст..."
          className="w-full h-full min-h-[160px] sm:min-h-[220px] lg:min-h-0 p-3 sm:p-4 font-mono text-sm leading-relaxed text-slate-800 resize-none overflow-y-auto focus:outline-none focus:ring-0 selection:bg-blue-100"
          spellCheck={isT9Enabled}
        />

        <MediaDrawer
          isOpen={isMediaDrawerOpen}
          onClose={() => setIsMediaDrawerOpen(false)}
          images={images}
          onImagesChange={onImagesChange}
          imageLayouts={imageLayouts}
          onImageLayoutChange={onImageLayoutChange}
          onInsertImage={(fileName, alt) => {
            insertText(`\n\n![${alt || 'Иллюстрация'}](${fileName})\n\n`);
          }}
          markdownContent={content}
        />
      </div>

      {/* Status bar with counters and autofix results. */}
      <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/60 px-3 py-1 text-[11px]">
        <span className="text-slate-400">Символов: {content.length}</span>
        {fixMessage && (
          <span role="status" className="min-w-0 break-words text-right font-semibold text-slate-700">{fixMessage}</span>
        )}
      </div>
    </div>
  );
};
