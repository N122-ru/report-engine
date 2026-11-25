import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { Header } from './components/Header';
import { useReportActions } from './hooks/useReportActions';
import { useReportSession } from './hooks/useReportSession';
import { AppModals } from './components/AppModals';
import { AppWorkspace } from './components/AppWorkspace';
import { RequisitesWizard } from './components/RequisitesWizard';
import { ReportMetadata } from './types';
import { EditorSelection } from './services/editorInsertion';
import { getRuntimeCapabilities, getVersionInfo, type VersionInfo } from './services/api';
import { 
  uploadSessionImages,
  getSessionImages,
  deleteSessionImage,
  getClientId,
  type SessionInitResponse,
} from './services/session';
import { recoverSessionImages } from './services/imageRecovery';
import { normalizeLineEndings } from './services/markdown';
import { canonicalImageName, deleteStoredImage, deleteStoredImageFile, getStoredImages, saveStoredImage } from './services/imageStore';
import { 
  getGlobalProfile, 
  getSubjectPresets, 
  saveSubjectPresets, 
  getActiveSubjectId, 
  setActiveSubjectId as saveActiveSubjectId, 
  createNewSubjectPreset,
  normalizeLogoMode,
  SubjectPreset 
} from './services/profiles';

const REPORT_META_KEY = 'report_meta';
const REPORT_CONTENT_KEY = 'report_content';
type RemoteConflict = {
  content?: { content: string; revision: string };
  meta?: { meta: Partial<ReportMetadata>; revision: string };
};

const readStoredValue = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const initialGlobal = getGlobalProfile();
const initialPresets = getSubjectPresets();
const initialActiveId = getActiveSubjectId();
const initialSubject = initialPresets.find(p => p.id === initialActiveId);

const DEFAULT_META: ReportMetadata = {
  university: initialGlobal.university || "",
  ministry: initialGlobal.ministry || "МИНИСТЕРСТВО НАУКИ И ВЫСШЕГО ОБРАЗОВАНИЯ РОССИЙСКОЙ ФЕДЕРАЦИИ",
  logo_mode: normalizeLogoMode(initialGlobal.logo_mode),
  custom_logo: initialGlobal.custom_logo,
  city: initialGlobal.city || "",
  institute: initialSubject?.institute || "",
  department: initialSubject?.department || "",
  doc_type: "ОТЧЕТ",
  work_type: "о выполнении лабораторной работы",
  work_number: 1,
  work_theme: "",
  discipline: initialSubject?.name || "",
  students: initialGlobal.default_student?.fio ? [initialGlobal.default_student] : [{ fio: "", group: "" }],
  teachers: initialSubject?.teachers && initialSubject.teachers.length > 0 
    ? initialSubject.teachers 
    : [{ fio: "", role: "ст. преп." }],
  year: new Date().getFullYear(),
  heading_alignment: "center",
  page_numbering: "center",
  page_break_before_h1: false,
  hide_captions: false,
  custom_instructions: initialSubject?.custom_instructions || "",
  prompt_latex: true,
  latex_mode: "omml"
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

export const App: React.FC = () => {
  // Restore localStorage state using neutral keys with legacy compatibility.
  const [meta, setMeta] = useState<ReportMetadata>(() => {
    const saved = readStoredValue(REPORT_META_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_META,
          ...parsed,
          logo_mode: normalizeLogoMode(parsed.logo_mode),
          students: Array.isArray(parsed.students) && parsed.students.length > 0 ? parsed.students : DEFAULT_META.students,
          teachers: Array.isArray(parsed.teachers) && parsed.teachers.length > 0 ? parsed.teachers : DEFAULT_META.teachers,
          heading_alignment: parsed.heading_alignment === 'left' ? 'left' : 'center',
          page_numbering: (parsed.page_numbering === 'right' || parsed.page_numbering === 'none') ? parsed.page_numbering : 'center',
          page_break_before_h1: parsed.page_break_before_h1 ?? false,
          hide_captions: parsed.hide_captions ?? false,
          custom_instructions: parsed.custom_instructions || "",
          prompt_latex: parsed.prompt_latex ?? true,
          latex_mode: parsed.latex_mode === 'unicode' ? 'unicode' : 'omml'
        };
      } catch {}
    }
    return DEFAULT_META;
  });

  const [content, setContent] = useState<string>(() => {
    return normalizeLineEndings(readStoredValue(REPORT_CONTENT_KEY) || '');
  });

  const [images, setImages] = useState<File[]>([]);
  const imageRevisionRef = useRef<string | undefined>(undefined);
  const [failedImageUploads, setFailedImageUploads] = useState<File[]>([]);
  const [retryingImageUploads, setRetryingImageUploads] = useState(false);
  const [localImageError, setLocalImageError] = useState<string | null>(null);
  const mediaQueueRef = useRef<Promise<void>>(Promise.resolve());
  const imagesRef = useRef(images);
  const initSessionPromiseRef = useRef<Promise<void> | null>(null);
  const [leftView, setLeftView] = useState<'editor' | 'settings'>('editor');
  const [mobileTab, setMobileTab] = useState<'editor' | 'preview'>('editor');
  const [subjectPresets, setSubjectPresets] = useState<SubjectPreset[]>(() => getSubjectPresets());
  const [activeSubjectId, setActiveSubjectIdState] = useState<string>(() => getActiveSubjectId());
  const [isGenerating, setIsGenerating] = useState(false);
  const [pdfExportEnabled, setPdfExportEnabled] = useState(false);
  const [versionInfo, setVersionInfo] = useState<VersionInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isImportDocxModalOpen, setIsImportDocxModalOpen] = useState(false);
  const [isMcpModalOpen, setIsMcpModalOpen] = useState(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [subjectModalMode, setSubjectModalMode] = useState<'create' | 'delete'>('create');
  const [subjectModalName, setSubjectModalName] = useState('');
  const [subjectModalTargetId, setSubjectModalTargetId] = useState('');
  const [sessionToken, setSessionToken] = useState<string>('');
  const activeTokenRef = useRef('');
  const sessionGenerationRef = useRef(0);
  const clientIdRef = useRef(getClientId());
  const hadStoredMetaRef = useRef(readStoredValue(REPORT_META_KEY) !== null);
  const [syncConflict, setSyncConflict] = useState<RemoteConflict | null>(null);
  const [syncError, setSyncError] = useState(false);
  const contentRef = useRef(content);
  const metaRef = useRef(meta);
  const acknowledgedRef = useRef<{ content: string; revision: string; meta: string; metaRevision: string } | null>(null);
  const conflictRef = useRef<RemoteConflict | null>(null);
  const inFlightRef = useRef<{ content?: string; meta?: string } | null>(null);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const syncRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncRetryAttemptRef = useRef(0);
  const localStorageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLayoutEffect(() => {
    contentRef.current = content;
    metaRef.current = meta;
    imagesRef.current = images;
  }, [content, meta, images]);
  const persistLocalState = useCallback(() => {
    try {
      localStorage.setItem(REPORT_META_KEY, JSON.stringify(metaRef.current));
      localStorage.setItem(REPORT_CONTENT_KEY, contentRef.current);
    } catch (error) {
      console.warn("Failed to save report state to localStorage:", error);
    }
  }, []);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = React.useRef<any>(null);
  const insertIntoEditorRef = useRef<((text: string) => void) | null>(null);
  const editorSelectionRef = useRef<EditorSelection>({ start: 0, end: 0 });
  const pendingEditorInsertRef = useRef<string | null>(null);
  const registerEditorInsert = useCallback((insert: ((text: string) => void) | null) => {
    insertIntoEditorRef.current = insert;
    const pending = pendingEditorInsertRef.current;
    if (insert && pending !== null) {
      pendingEditorInsertRef.current = null;
      insert(pending);
    }
  }, []);

  const workPrefix = useMemo(() => getWorkPrefix(meta.work_type), [meta.work_type]);
  const workTypeShort = useMemo(() => `${workPrefix} №`, [workPrefix]);

  // Skip last_work_number persistence when the number is suggested automatically.
  const skipLastNumPersist = useRef(false);

  const handleSwitchSubject = (id: string) => {
    setActiveSubjectIdState(id);
    saveActiveSubjectId(id);
    if (!id) return;
    const presets = getSubjectPresets();
    const found = presets.find(p => p.id === id);
    if (found) {
      if (found.last_work_number) skipLastNumPersist.current = true;
      setMeta(prev => ({
        ...prev,
        discipline: found.name,
        institute: found.institute || prev.institute,
        department: found.department || prev.department,
        teachers: found.teachers && found.teachers.length > 0 ? found.teachers : prev.teachers,
        custom_instructions: found.custom_instructions || '',
        work_number: found.last_work_number ? found.last_work_number + 1 : prev.work_number
      }));
      showToast(`Выбран шаблон «${found.name}»`);
    }
  };

  // Remember the last used number in the active preset to suggest the next one.
  // Automatic suggestions during preset switching must not advance the counter.
  const persistLastNumber = (num: number) => {
    if (!activeSubjectId || !(num > 0)) return;
    const presets = getSubjectPresets();
    const found = presets.find(p => p.id === activeSubjectId);
    if (found && found.last_work_number !== num) {
      const updated = presets.map(p => p.id === activeSubjectId ? { ...p, last_work_number: num } : p);
      setSubjectPresets(updated);
      saveSubjectPresets(updated);
    }
  };
  useEffect(() => {
    if (skipLastNumPersist.current) {
      skipLastNumPersist.current = false;
      return;
    }
    persistLastNumber(Number(meta.work_number) || 0);
  }, [meta.work_number, activeSubjectId]);

  const handleCreateNewSubject = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const newPreset = createNewSubjectPreset(trimmed);
    newPreset.institute = meta.institute;
    newPreset.department = meta.department;
    newPreset.teachers = meta.teachers;
    newPreset.custom_instructions = meta.custom_instructions;
    newPreset.last_work_number = Number(meta.work_number) || undefined;
    const updated = [...subjectPresets, newPreset];
    setSubjectPresets(updated);
    saveSubjectPresets(updated);
    handleSwitchSubject(newPreset.id);
  };

  const handleDeleteSubject = (id: string) => {
    const found = subjectPresets.find(p => p.id === id);
    const name = found ? found.name : "дисциплина";

    const updated = subjectPresets.filter(p => p.id !== id);
    setSubjectPresets(updated);
    saveSubjectPresets(updated);
    
    if (activeSubjectId === id) {
      const nextId = updated[0]?.id || "";
      setActiveSubjectIdState(nextId);
      saveActiveSubjectId(nextId);
      if (nextId) {
        handleSwitchSubject(nextId);
      };
    }
    showToast(`Шаблон «${name}» удалён`);
  };

  // Debounce synchronous storage writes so typing does not block on serialization.
  useEffect(() => {
    if (localStorageTimerRef.current) clearTimeout(localStorageTimerRef.current);
    localStorageTimerRef.current = setTimeout(persistLocalState, 300);
    return () => {
      if (localStorageTimerRef.current) {
        clearTimeout(localStorageTimerRef.current);
        localStorageTimerRef.current = null;
      }
    };
  }, [content, meta, persistLocalState]);

  useEffect(() => {
    window.addEventListener('pagehide', persistLocalState);
    return () => window.removeEventListener('pagehide', persistLocalState);
  }, [persistLocalState]);

  useEffect(() => {
    let active = true;
    getVersionInfo()
      .then(info => {
        if (active) setVersionInfo(info);
      })
      .catch(() => {
        // Update checks are optional and must not affect report editing.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getRuntimeCapabilities()
      .then(capabilities => {
        if (active) setPdfExportEnabled(capabilities.pdf_export);
      })
      .catch(() => {
        if (active) setPdfExportEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      const toastTimer = toastTimerRef.current;
      const syncRetryTimer = syncRetryTimerRef.current;
      const localStorageTimer = localStorageTimerRef.current;
      if (toastTimer) clearTimeout(toastTimer);
      if (syncRetryTimer) clearTimeout(syncRetryTimer);
      if (localStorageTimer) clearTimeout(localStorageTimer);
    };
  }, []);

  const queueMediaOperation = (operation: () => Promise<void>): Promise<void> => {
    const result = mediaQueueRef.current.then(operation);
    mediaQueueRef.current = result.catch(() => {});
    return result;
  };

  const restoreSessionImages = (
    token: string,
    manifest?: { images: NonNullable<SessionInitResponse['images']>; deleted: string[]; image_revision?: string },
  ): Promise<void> => queueMediaOperation(async () => {
    if (token !== activeTokenRef.current) return;
    for (const file of imagesRef.current) await saveStoredImage(file);
    const before = await getStoredImages();
    if (token !== activeTokenRef.current) return;
    setImages(prev => {
      const existing = new Set(before.map(image => image.filename));
      return [...before.map(image => image.file), ...prev.filter(file => !existing.has(file.name))];
    });
    const server = manifest || await getSessionImages(token);
    if (server.image_revision) imageRevisionRef.current = server.image_revision;
    await recoverSessionImages(token, server.images, server.deleted);
    if (token !== activeTokenRef.current) return;
    const after = await getStoredImages();
    const oldNames = new Set(before.map(image => image.filename));
    const currentNames = new Set(after.map(image => image.filename));
    setImages(prev => [
      ...after.map(image => image.file),
      ...prev.filter(file => !oldNames.has(file.name) && !currentNames.has(file.name)),
    ]);
    setFailedImageUploads([]);
    setLocalImageError(null);
  }).catch(error => {
    console.warn('Failed to restore images:', error);
    setLocalImageError(error instanceof Error ? error.message : 'Не удалось восстановить изображения');
  });

  const uploadImagesToSession = (files: File[]): Promise<void> => {
    if (files.length === 0) {
      setFailedImageUploads([]);
      return Promise.resolve();
    }
    return queueMediaOperation(async () => {
      for (const file of files) await saveStoredImage(file);
      const token = activeTokenRef.current;
      if (!token) return;
      const uploaded = await uploadSessionImages(token, files);
      const uploadedRevision = uploaded.find(item => item.image_revision)?.image_revision;
      if (uploadedRevision) imageRevisionRef.current = uploadedRevision;
      const renamed = uploaded.map((item, index) => new File([files[index]], item.filename, {
        type: files[index].type, lastModified: files[index].lastModified,
      }));
      for (let index = 0; index < renamed.length; index += 1) {
        await saveStoredImage(renamed[index]);
        if (renamed[index].name !== files[index].name) await deleteStoredImage(files[index].name);
      }
      if (token === activeTokenRef.current) {
        setFailedImageUploads(prev => prev.filter(file => !files.includes(file)));
        setImages(prev => {
          const remaining = prev.filter(file => !files.includes(file));
          return [...remaining, ...renamed.filter(file => !remaining.some(other => other.name === file.name))];
        });
      }
    }).catch(error => {
      console.warn('Failed to upload images to the session:', error);
      setFailedImageUploads(prev => [...prev, ...files.filter(file => !prev.includes(file))]);
      setLocalImageError(error instanceof Error ? error.message : 'Не удалось сохранить изображения');
    });
  };

  const handleImagesChange = (newImages: File[]) => {
    const addedFiles = newImages.filter(f => !images.some(old => old.name === f.name));
    const removedFiles = images.filter(old => !newImages.some(f => f.name === old.name));

    setImages(newImages);
    setFailedImageUploads(prev => prev.filter(file => !removedFiles.includes(file)));

    if (addedFiles.length > 0) void uploadImagesToSession(addedFiles);
    removedFiles.forEach(file => {
      void queueMediaOperation(async () => {
        if (sessionToken) {
          const result = await deleteSessionImage(sessionToken, file.name, imageRevisionRef.current);
          if (result.image_revision) imageRevisionRef.current = result.image_revision;
        }
        await deleteStoredImageFile(file);
        setImages(prev => prev.filter(item => item.name !== file.name));
        setMeta(prev => {
          if (!prev.image_layouts) return prev;
          const remaining = Object.fromEntries(
            Object.entries(prev.image_layouts).filter(([name]) => canonicalImageName(name) !== canonicalImageName(file.name))
          );
          return Object.keys(remaining).length === Object.keys(prev.image_layouts).length
            ? prev
            : { ...prev, image_layouts: remaining };
        });
      }).catch(error => {
        console.warn('Failed to delete image:', error);
        setImages(prev => prev.some(item => item.name === file.name) ? prev : [...prev, file]);
        setLocalImageError(`Не удалось удалить «${file.name}»: ${error instanceof Error ? error.message : 'ошибка сохранения'}`);
      });
    });
  };

  const showToast = (msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3500);
  };

  const { queueSessionSync, initializeBrowserSession, handleResetSessionToken, handleNewReport, resolveContentConflict, resolveMetaConflict, isSessionReady } = useReportSession({
    defaultMeta: DEFAULT_META,
    content,
    meta,
    sessionToken,
    syncConflict,
    hadStoredMetaRef,
    activeTokenRef,
    imageRevisionRef,
    clientIdRef,
    sessionGenerationRef,
    initSessionPromiseRef,
    contentRef,
    metaRef,
    imagesRef,
    acknowledgedRef,
    conflictRef,
    inFlightRef,
    syncQueueRef,
    syncRetryTimerRef,
    syncRetryAttemptRef,
    setSessionToken,
    setSyncConflict,
    setSyncError,
    setFailedImageUploads,
    setLocalImageError,
    setContent,
    setMeta,
    setImages,
    queueMediaOperation,
    restoreSessionImages,
    showToast,
  });

  const handleHeadingAlignmentChange = (align: 'left' | 'center') => {
    setMeta(prev => ({ ...prev, heading_alignment: align }));
  };

  const handlePageNumberingChange = (pos: 'center' | 'right' | 'none') => {
    setMeta(prev => ({ ...prev, page_numbering: pos }));
  };

  const handlePageBreakBeforeH1Change = (val: boolean) => {
    setMeta(prev => ({ ...prev, page_break_before_h1: val }));
  };

  const {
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
  } = useReportActions({
    defaultMeta: DEFAULT_META,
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
  });

  return (
    <div className="h-screen h-[100dvh] flex flex-col overflow-hidden bg-slate-100 font-sans">
      <Header
        meta={meta}
        appVersion={versionInfo?.version}
        onDownloadDocx={handleDownloadDocx}
        onDownloadPdf={handleDownloadPdf}
        pdfExportEnabled={pdfExportEnabled}
        onDownloadTitleOnly={handleDownloadTitleOnly}
        onOpenVerifyModal={() => setIsVerifyModalOpen(true)}
        onOpenAiModal={() => setIsAiModalOpen(true)}
        onOpenImportDocx={() => setIsImportDocxModalOpen(true)}
        onOpenMcpModal={() => setIsMcpModalOpen(true)}
        onOpenGuide={() => setIsGuideModalOpen(true)}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onExportProfile={handleExportProfile}
        onImportProfile={handleImportProfile}
        onNewReport={handleNewReport}
        isGenerating={isGenerating}
      />

      {versionInfo?.update.status === 'available' && !updateDismissed && (
        <div role="status" className="flex items-center justify-between gap-3 border-b border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-950 sm:px-5">
          <span>
            Доступна новая версия {versionInfo.update.latest_version}.
            {versionInfo.update.release_url && (
              <> <a className="font-semibold underline underline-offset-2" href={versionInfo.update.release_url} target="_blank" rel="noreferrer">Открыть релиз</a>.</>
            )}
          </span>
          <button
            type="button"
            aria-label="Скрыть уведомление об обновлении"
            onClick={() => setUpdateDismissed(true)}
            className="shrink-0 rounded px-1.5 py-0.5 text-blue-700 hover:bg-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            ×
          </button>
        </div>
      )}

      {/* Toast notification. */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 text-white px-4 py-2.5 text-xs font-semibold shadow-2xl flex items-center gap-2 animate-in fade-in duration-150">
          <span>{toastMessage}</span>
        </div>
      )}

      <AppWorkspace
        meta={meta}
        content={content}
        images={images}
        leftView={leftView}
        mobileTab={mobileTab}
        subjectPresets={subjectPresets}
        activeSubjectId={activeSubjectId}
        workTypeShort={workTypeShort}
        syncConflict={syncConflict}
        syncError={syncError}
        failedImageUploads={failedImageUploads}
        retryingImageUploads={retryingImageUploads}
        localImageError={localImageError}
        onSetLeftView={setLeftView}
        onSetMobileTab={setMobileTab}
        onSwitchSubject={handleSwitchSubject}
        onOpenNewSubject={() => {
          setSubjectModalMode('create');
          setSubjectModalName(meta.discipline || '');
          setIsSubjectModalOpen(true);
        }}
        onSetMeta={setMeta}
        onContentChange={nextContent => { contentRef.current = nextContent; setContent(nextContent); }}
        onPresetsChange={setSubjectPresets}
        onDeletePreset={id => {
          const found = subjectPresets.find(p => p.id === id);
          setSubjectModalMode('delete');
          setSubjectModalName(found?.name || '');
          setSubjectModalTargetId(id);
          setIsSubjectModalOpen(true);
        }}
        onResolveContentConflict={resolveContentConflict}
        onResolveMetaConflict={resolveMetaConflict}
        onRetrySync={() => queueSessionSync(sessionToken)}
        onRetryImageUploads={() => {
          setRetryingImageUploads(true);
          void uploadImagesToSession(failedImageUploads.filter(file => images.includes(file)))
            .finally(() => setRetryingImageUploads(false));
        }}
        onRestoreImages={() => void (sessionToken ? restoreSessionImages(sessionToken) : initializeBrowserSession())}
        onImagesChange={handleImagesChange}
        onImageLayoutChange={(name, layout) => setMeta(prev => ({
          ...prev, image_layouts: { ...prev.image_layouts, [name]: layout }
        }))}
        onOpenTableModal={() => setIsTableModalOpen(true)}
        onRegisterInsert={registerEditorInsert}
        editorSelectionRef={editorSelectionRef}
        onAutofix={handleAutofix}
        onHeadingAlignmentChange={handleHeadingAlignmentChange}
        onPageNumberingChange={handlePageNumberingChange}
        onPageBreakBeforeH1Change={handlePageBreakBeforeH1Change}
      />

      <RequisitesWizard
        content={content}
        meta={meta}
        sessionReady={isSessionReady}
        onSave={nextMeta => setMeta(nextMeta)}
        onOpenMetadata={() => {
          setMobileTab('editor');
          setLeftView('settings');
        }}
      />

      <AppModals
        isTableModalOpen={isTableModalOpen}
        isVerifyModalOpen={isVerifyModalOpen}
        isAiModalOpen={isAiModalOpen}
        isImportDocxModalOpen={isImportDocxModalOpen}
        isMcpModalOpen={isMcpModalOpen}
        isGuideModalOpen={isGuideModalOpen}
        isSubjectModalOpen={isSubjectModalOpen}
        subjectModalMode={subjectModalMode}
        subjectModalName={subjectModalName}
        sessionToken={sessionToken}
        content={content}
        meta={meta}
        onCloseTable={() => setIsTableModalOpen(false)}
        onInsertTable={tableMd => {
          const text = '\n' + tableMd;
          setMobileTab('editor');
          const insert = insertIntoEditorRef.current;
          if (insert) insert(text);
          else {
            pendingEditorInsertRef.current = text;
            setLeftView('editor');
          }
        }}
        onCloseVerify={() => setIsVerifyModalOpen(false)}
        onCloseAi={() => setIsAiModalOpen(false)}
        onApplyAiImport={handleApplyAiImport}
        onUpdateCustomInstructions={val => setMeta(prev => ({ ...prev, custom_instructions: val }))}
        onUpdatePromptLatex={val => setMeta(prev => ({ ...prev, prompt_latex: val }))}
        onUpdatePromptCodeBlocks={val => setMeta(prev => ({ ...prev, prompt_code_blocks: val }))}
        onCloseImportDocx={() => setIsImportDocxModalOpen(false)}
        onImportDocx={handleImportDocx}
        onCloseMcp={() => setIsMcpModalOpen(false)}
        onResetToken={handleResetSessionToken}
        onCloseGuide={() => setIsGuideModalOpen(false)}
        onVerifyGuide={() => {
          setIsGuideModalOpen(false);
          setIsVerifyModalOpen(true);
        }}
        onCloseSubject={() => setIsSubjectModalOpen(false)}
        onSubjectNameChange={setSubjectModalName}
        onCreateSubject={() => handleCreateNewSubject(subjectModalName)}
        onDeleteSubject={() => handleDeleteSubject(subjectModalTargetId)}
      />
    </div>
  );
};

export default App;
