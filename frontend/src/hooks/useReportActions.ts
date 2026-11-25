import { useCallback } from 'react';
import type * as React from 'react';
import { ReportMetadata } from '../types';
import { extractMarkdownImageSources, normalizeLineEndings } from '../services/markdown';
import { isExternalImageRef, resolveImageName } from '../services/imageRefs';
import { autofixMarkdown, generateDocument, importDocx } from '../services/api';
import { getSessionImages, serializeMetadata } from '../services/session';
import { recoverSessionImages } from '../services/imageRecovery';
import { getStoredImages } from '../services/imageStore';
import {
  applyProfile,
  createProfile,
  normalizeLogoMode,
  parseProfile,
  profileFilename,
  PROFILE_MAX_BYTES,
  saveSubjectPresets,
  setActiveSubjectId as saveActiveSubjectId,
  serializeProfile,
  type SubjectPreset,
} from '../services/profiles';

type RemoteConflict = {
  meta?: { meta: Partial<ReportMetadata>; revision: string };
};

interface ReportActionsOptions {
  defaultMeta: ReportMetadata;
  meta: ReportMetadata;
  content: string;
  images: File[];
  pdfExportEnabled: boolean;
  subjectPresets: SubjectPreset[];
  activeSubjectId: string;
  sessionToken: string;
  activeTokenRef: React.MutableRefObject<string>;
  imageRevisionRef: React.MutableRefObject<string | undefined>;
  contentRef: React.MutableRefObject<string>;
  metaRef: React.MutableRefObject<ReportMetadata>;
  acknowledgedRef: React.MutableRefObject<{ content: string; revision: string; meta: string; metaRevision: string } | null>;
  conflictRef: React.MutableRefObject<RemoteConflict | null>;
  setContent: React.Dispatch<React.SetStateAction<string>>;
  setMeta: React.Dispatch<React.SetStateAction<ReportMetadata>>;
  setImages: React.Dispatch<React.SetStateAction<File[]>>;
  setIsGenerating: React.Dispatch<React.SetStateAction<boolean>>;
  setSubjectPresets: React.Dispatch<React.SetStateAction<SubjectPreset[]>>;
  setActiveSubjectIdState: React.Dispatch<React.SetStateAction<string>>;
  persistLastNumber: (num: number) => void;
  queueSessionSync: (token: string) => void;
  handleImagesChange: (images: File[]) => void;
  showToast: (message: string) => void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const isStudentEntry = (value: unknown): value is { fio: string; group: string } =>
  isRecord(value) && typeof value.fio === 'string' && typeof value.group === 'string';

const isTeacherEntry = (value: unknown): value is { fio: string; role: string } =>
  isRecord(value) && typeof value.fio === 'string' && typeof value.role === 'string';

const fileToBase64 = async (file: File): Promise<string> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let start = 0; start < bytes.length; start += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(start, start + chunkSize));
  }
  return btoa(binary);
};

const base64ToFile = (data: string, filename: string, type: string, lastModified: number): File => {
  const binary = atob(data);
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new File([bytes], filename, { type, lastModified });
};

const getWorkPrefix = (workType?: string): string => {
  const wt = (workType || '').toLowerCase();
  if (wt.includes('практическ')) return 'ПР';
  if (wt.includes('расчетно-графическ') || wt.includes('ргр')) return 'РГР';
  if (wt.includes('курсов') && wt.includes('проект')) return 'КП';
  if (wt.includes('курсов')) return 'КР';
  if (wt.includes('научно-исследовательск') || wt.includes('нир')) return 'НИР';
  if (wt.includes('производственн') && wt.includes('практик')) return 'ПП';
  if (wt.includes('учебн') && wt.includes('практик')) return 'УП';
  if (wt.includes('преддипломн') && wt.includes('практик')) return 'ПДП';
  if (wt.includes('контрольн')) return 'КСР';
  if (wt.includes('практик')) return 'Практика';
  if (wt.includes('лабораторн')) return 'ЛР';
  return 'Работа';
};

const findMissingImageRefs = (text: string, files: File[]): string[] => {
  if (!text) return [];
  const knownNames = files.map(file => file.name);
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const image of extractMarkdownImageSources(text)) {
    const src = image.src.trim().replace(/^<|>$/g, '');
    if (!src || seen.has(src) || isExternalImageRef(src)) continue;
    seen.add(src);
    if (!resolveImageName(src, knownNames)) missing.push(src);
  }
  return missing;
};

const findUnsupportedImageRefs = (text: string): string[] => [...new Set(
  extractMarkdownImageSources(text)
    .map(image => image.src.trim().replace(/^<|>$/g, ''))
    .filter(isExternalImageRef),
)];

const confirmMissingImages = (missing: string[], unsupported: string[] = []): boolean => {
  if (missing.length === 0 && unsupported.length === 0) return true;
  const parts: string[] = [];
  if (missing.length > 0) {
    const shown = missing.slice(0, 5).join(', ');
    const rest = missing.length > 5 ? ` и ещё ${missing.length - 5}` : '';
    parts.push(`не прикреплены (${shown}${rest})`);
  }
  if (unsupported.length > 0) {
    parts.push(`не поддерживаются при сборке DOCX/PDF (${unsupported.slice(0, 5).join(', ')})`);
  }
  return window.confirm(
    `В тексте есть изображения, которые ${parts.join(' и ')}. ` +
    `В документ вместо них попадут плейсхолдеры «[ Иллюстрация ]». Продолжить скачивание?`,
  );
};

/** Owns report export, import, and text transformation actions. */
export const useReportActions = ({
  defaultMeta,
  meta,
  content,
  images,
  pdfExportEnabled,
  subjectPresets,
  activeSubjectId,
  sessionToken,
  activeTokenRef,
  imageRevisionRef,
  contentRef,
  metaRef,
  acknowledgedRef,
  conflictRef,
  setContent,
  setMeta,
  setImages,
  setIsGenerating,
  setSubjectPresets,
  setActiveSubjectIdState,
  persistLastNumber,
  queueSessionSync,
  handleImagesChange,
  showToast,
}: ReportActionsOptions) => {
  const triggerDownload = useCallback((blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }, 1000);
  }, []);

  const sendMeta: ReportMetadata = {
    ...meta,
    work_number: Number(meta.work_number) || 1,
    year: Number(meta.year) || 2026,
    discipline: String(meta.discipline ?? ''),
  };

  const handleDownloadDocx = async () => {
    const missing = findMissingImageRefs(content, images);
    if (!confirmMissingImages(missing, findUnsupportedImageRefs(content))) {
      showToast('Скачивание отменено: прикрепите недостающие изображения');
      return;
    }
    setIsGenerating(true);
    persistLastNumber(Number(sendMeta.work_number) || 0);
    try {
      showToast('Сборка файла Word (.docx)...');
      const blob = await generateDocument(sendMeta, content, 'docx', images, {
        include_title_page: true,
        heading_alignment: sendMeta.heading_alignment || 'center',
        page_numbering: sendMeta.page_numbering || 'center',
        page_break_before_h1: sendMeta.page_break_before_h1 ?? false,
        hide_captions: sendMeta.hide_captions ?? false,
        latex_mode: sendMeta.latex_mode || 'omml',
      });
      const pfx = getWorkPrefix(sendMeta.work_type);
      const numStr = sendMeta.work_number ? `${sendMeta.work_number}` : '';
      const discStr = sendMeta.discipline ? `_${sendMeta.discipline.replace(/\s+/g, '_')}` : '';
      triggerDownload(blob, `Отчет_${pfx}${numStr}${discStr}.docx`);
      showToast('Документ Word скачан');
    } catch (err: any) {
      showToast(err.message || 'Ошибка при генерации DOCX');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!pdfExportEnabled) {
      showToast('PDF недоступен: экспортируйте DOCX в Office или установите совместимый конвертер');
      return;
    }
    const missing = findMissingImageRefs(content, images);
    if (!confirmMissingImages(missing, findUnsupportedImageRefs(content))) {
      showToast('Скачивание отменено: прикрепите недостающие изображения');
      return;
    }
    setIsGenerating(true);
    persistLastNumber(Number(sendMeta.work_number) || 0);
    try {
      showToast('Конвертация в PDF через локальный конвертер...');
      const blob = await generateDocument(sendMeta, content, 'pdf', images, {
        include_title_page: true,
        heading_alignment: sendMeta.heading_alignment || 'center',
        page_numbering: sendMeta.page_numbering || 'center',
        page_break_before_h1: sendMeta.page_break_before_h1 ?? false,
        hide_captions: sendMeta.hide_captions ?? false,
        latex_mode: sendMeta.latex_mode || 'omml',
      });
      const pfx = getWorkPrefix(sendMeta.work_type);
      const numStr = sendMeta.work_number ? `${sendMeta.work_number}` : '';
      const discStr = sendMeta.discipline ? `_${sendMeta.discipline.replace(/\s+/g, '_')}` : '';
      triggerDownload(blob, `Отчет_${pfx}${numStr}${discStr}.pdf`);
      showToast('PDF сгенерирован');
    } catch (err: any) {
      showToast(err.message || 'Ошибка при экспорте в PDF');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadTitleOnly = async () => {
    setIsGenerating(true);
    persistLastNumber(Number(sendMeta.work_number) || 0);
    try {
      showToast('Генерация титульного листа...');
      const blob = await generateDocument(sendMeta, '', 'docx', [], { include_title_page: true });
      const pfx = getWorkPrefix(sendMeta.work_type);
      const numStr = sendMeta.work_number ? `${sendMeta.work_number}` : '';
      triggerDownload(blob, `Титульный_лист_${pfx}${numStr}.docx`);
      showToast('Титульный лист скачан');
    } catch (err: any) {
      showToast(err.message || 'Ошибка при генерации титульного листа');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAutofix = async () => {
    try {
      const res = await autofixMarkdown(content);
      setContent(normalizeLineEndings(res.fixed_content));
      showToast(`Применено исправлений: ${res.fixes_applied.length}`);
    } catch {
      showToast('Ошибка при автоисправлении');
    }
  };

  const handleExportJson = async () => {
    try {
      const exportedImages = await Promise.all(images.map(async file => ({
        filename: file.name,
        type: file.type || 'application/octet-stream',
        lastModified: file.lastModified,
        size_bytes: file.size,
        data: await fileToBase64(file),
      })));
      const project = { version: 2, meta, content, images: exportedImages };
      const blob = new Blob([JSON.stringify(project)], { type: 'application/json' });
      const pfx = getWorkPrefix(meta.work_type);
      const numStr = meta.work_number ? `${meta.work_number}` : '';
      const discStr = meta.discipline ? `_${meta.discipline.replace(/\s+/g, '_')}` : '';
      triggerDownload(blob, `Проект_${pfx}${numStr}${discStr}.json`);
      showToast('Проект сохранён в JSON вместе с изображениями');
    } catch {
      showToast('Не удалось сохранить проект в JSON');
    }
  };

  const profileSubject = (): SubjectPreset => {
    const stored = subjectPresets.find(subject => subject.id === activeSubjectId);
    return {
      id: stored?.id || `subj_${Date.now()}`,
      name: meta.discipline.trim() || stored?.name || 'Новая дисциплина',
      institute: meta.institute,
      department: meta.department,
      teachers: meta.teachers,
      custom_instructions: meta.custom_instructions || '',
      last_work_number: stored?.last_work_number || Number(meta.work_number) || undefined,
    };
  };

  const handleExportProfile = () => {
    try {
      const profile = createProfile(profileSubject(), sendMeta);
      const blob = new Blob([serializeProfile(profile)], { type: 'application/json' });
      triggerDownload(blob, profileFilename(profile.subject.name));
      showToast('Профиль дисциплины сохранён в JSON');
    } catch {
      showToast('Не удалось сохранить профиль в JSON');
    }
  };

  const handleImportProfile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > PROFILE_MAX_BYTES) {
      showToast('Файл профиля слишком велик (максимум 4 МБ)');
      return;
    }
    if (conflictRef.current?.meta || (acknowledgedRef.current && serializeMetadata(metaRef.current) !== acknowledgedRef.current.meta)) {
      showToast('Сначала синхронизируйте или разрешите конфликт реквизитов');
      return;
    }
    void file.text().then(raw => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        showToast('Профиль повреждён: некорректный JSON');
        return;
      }
      let profile;
      try {
        profile = parseProfile(parsed);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Профиль повреждён');
        return;
      }
      const importedId = subjectPresets.some(subject => subject.id === profile.subject.id) ? `subj_${Date.now()}` : profile.subject.id;
      const importedSubject = { ...profile.subject, id: importedId };
      const importedProfile = { ...profile, subject: importedSubject };
      const nextMeta = applyProfile(importedProfile, metaRef.current);
      const updatedPresets = [...subjectPresets, importedSubject];
      setSubjectPresets(updatedPresets);
      saveSubjectPresets(updatedPresets);
      setActiveSubjectIdState(importedId);
      saveActiveSubjectId(importedId);
      metaRef.current = nextMeta;
      setMeta(nextMeta);
      if (sessionToken) queueSessionSync(sessionToken);
      showToast(`Профиль «${importedSubject.name}» импортирован`);
    }).catch(() => showToast('Не удалось прочитать файл профиля'));
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 100 * 1024 * 1024) {
        showToast('Файл слишком велик (максимум 100 МБ)');
        e.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => showToast('Ошибка при чтении файла');
      reader.onload = evt => {
        try {
          const parsed = JSON.parse(evt.target?.result as string);
          if (!isRecord(parsed) || typeof parsed.content !== 'string' || !isRecord(parsed.meta)) throw new Error('invalid');
          const students = Array.isArray(parsed.meta.students) && parsed.meta.students.length > 0 && parsed.meta.students.every(isStudentEntry)
            ? parsed.meta.students : defaultMeta.students;
          const teachers = Array.isArray(parsed.meta.teachers) && parsed.meta.teachers.length > 0 && parsed.meta.teachers.every(isTeacherEntry)
            ? parsed.meta.teachers : defaultMeta.teachers;
          const restMeta = { ...parsed.meta };
          delete restMeta.doc_type;
          if (restMeta.logo_mode !== undefined) restMeta.logo_mode = normalizeLogoMode(restMeta.logo_mode);
          if (restMeta.references !== undefined && (!Array.isArray(restMeta.references) || !restMeta.references.every(isRecord))) delete restMeta.references;
          if (restMeta.image_layouts !== undefined && !isRecord(restMeta.image_layouts)) delete restMeta.image_layouts;
          if (restMeta.custom_logo !== undefined && restMeta.custom_logo !== null && typeof restMeta.custom_logo !== 'string') delete restMeta.custom_logo;
          setMeta({ ...defaultMeta, ...restMeta, students, teachers });
          if (parsed.images !== undefined) {
            if (!Array.isArray(parsed.images) || parsed.images.length > 150) throw new Error('Некорректный список изображений');
            const importedImages: File[] = [];
            const importedNames = new Set<string>();
            for (const entry of parsed.images) {
              if (!isRecord(entry) || typeof entry.filename !== 'string' || typeof entry.data !== 'string' || typeof entry.type !== 'string') throw new Error('Некорректное изображение в проекте');
              if (importedNames.has(entry.filename)) throw new Error('Повторяющееся имя изображения');
              importedNames.add(entry.filename);
              const lastModified = typeof entry.lastModified === 'number' ? entry.lastModified : Date.now();
              importedImages.push(base64ToFile(entry.data, entry.filename, entry.type, lastModified));
            }
            handleImagesChange(importedImages);
          }
          setContent(normalizeLineEndings(parsed.content));
          showToast('Проект загружен');
        } catch {
          showToast('Неверный формат JSON файла');
        }
      };
      reader.readAsText(file);
    }
    e.target.value = '';
  };

  const handleApplyAiImport = (cleanedMarkdown: string, extractedTheme?: string, mode: 'replace' | 'append' = 'replace') => {
    const normalizedMarkdown = normalizeLineEndings(cleanedMarkdown);
    setContent(prev => mode === 'append' ? (prev ? prev + '\n\n' + normalizedMarkdown : normalizedMarkdown) : normalizedMarkdown);
    if (extractedTheme) setMeta(prev => ({ ...prev, work_theme: extractedTheme }));
    showToast('Ответ ИИ импортирован');
  };

  const handleImportDocx = async (file: File, mode: 'replace' | 'append', applyMeta: boolean, skipTitlePage: boolean): Promise<void> => {
    const token = activeTokenRef.current || sessionToken;
    if (!token) throw new Error('Сессия не инициализирована');
    const result = await importDocx(token, file, skipTitlePage);
    const previousContent = normalizeLineEndings(contentRef.current);
    const importedMarkdown = normalizeLineEndings(result.markdown);
    const nextContent = mode === 'append' && previousContent.trim() && importedMarkdown.trim()
      ? `${previousContent.trimEnd()}\n\n${importedMarkdown.trim()}`
      : mode === 'append' ? (previousContent || importedMarkdown) : importedMarkdown;
    const headingSignature = (value: string): string[] => value.split('\n')
      .map(line => line.match(/^(#{1,6})\s+(.+?)\s*$/))
      .filter((match): match is RegExpMatchArray => match !== null)
      .map(match => `${match[1]} ${match[2]}`);
    const structureChanged = Boolean(mode === 'append' && previousContent.trim()
      && headingSignature(previousContent).join('\n') !== headingSignature(result.markdown).join('\n'));
    contentRef.current = nextContent;
    setContent(nextContent);
    if (applyMeta && Object.keys(result.meta_hints).length > 0) {
      const nextMeta = { ...metaRef.current, ...result.meta_hints } as ReportMetadata;
      metaRef.current = nextMeta;
      setMeta(nextMeta);
    }
    const manifest = await getSessionImages(token);
    if (manifest.image_revision) imageRevisionRef.current = manifest.image_revision;
    await recoverSessionImages(token, manifest.images, manifest.deleted);
    const restored = await getStoredImages();
    if (token === activeTokenRef.current) setImages(restored.map(item => item.file));
    queueSessionSync(token);
    if (structureChanged) showToast('DOCX импортирован; проверьте несовпадение структуры разделов');
    else if (result.warnings.length > 0) showToast(`DOCX импортирован: ${result.warnings[0]}`);
    else showToast('DOCX импортирован');
  };

  return {
    handleDownloadDocx,
    handleDownloadPdf,
    handleDownloadTitleOnly,
    handleAutofix,
    handleExportJson,
    handleExportProfile,
    handleImportProfile,
    handleImportJson,
    handleApplyAiImport,
    handleImportDocx,
  };
};
