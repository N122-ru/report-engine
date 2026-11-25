import { useEffect, useRef, useState } from 'react';
import type * as React from 'react';
import { ReportMetadata } from '../types';
import {
  initSession,
  resetReport,
  syncSessionToServer,
  subscribeToSessionEvents,
  clearStoredToken,
  fetchSessionImageAsFile,
  serializeMetadata,
  metadataUpdateMessage,
  applyContentPatches,
  buildContentPatches,
  type SessionInitResponse,
  type ContentPatch,
} from '../services/session';
import { clearStoredImages, deleteStoredImageByName, getStoredImages, saveStoredImage } from '../services/imageStore';
import { normalizeLineEndings } from '../services/markdown';

const REPORT_META_KEY = 'report_meta';
const REPORT_CONTENT_KEY = 'report_content';
type SessionConflict = {
  content?: { content: string; revision: string };
  meta?: { meta: Partial<ReportMetadata>; revision: string };
};

interface ReportSessionOptions {
  defaultMeta: ReportMetadata;
  content: string;
  meta: ReportMetadata;
  sessionToken: string;
  syncConflict: SessionConflict | null;
  hadStoredMetaRef: React.MutableRefObject<boolean>;
  activeTokenRef: React.MutableRefObject<string>;
  imageRevisionRef: React.MutableRefObject<string | undefined>;
  clientIdRef: React.MutableRefObject<string>;
  sessionGenerationRef: React.MutableRefObject<number>;
  initSessionPromiseRef: React.MutableRefObject<Promise<void> | null>;
  contentRef: React.MutableRefObject<string>;
  metaRef: React.MutableRefObject<ReportMetadata>;
  imagesRef: React.MutableRefObject<File[]>;
  acknowledgedRef: React.MutableRefObject<{ content: string; revision: string; meta: string; metaRevision: string } | null>;
  conflictRef: React.MutableRefObject<SessionConflict | null>;
  inFlightRef: React.MutableRefObject<{ content?: string; meta?: string } | null>;
  syncQueueRef: React.MutableRefObject<Promise<void>>;
  syncRetryTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  syncRetryAttemptRef: React.MutableRefObject<number>;
  setSessionToken: React.Dispatch<React.SetStateAction<string>>;
  setSyncConflict: React.Dispatch<React.SetStateAction<ReportSessionOptions['conflictRef']['current']>>;
  setSyncError: React.Dispatch<React.SetStateAction<boolean>>;
  setFailedImageUploads: React.Dispatch<React.SetStateAction<File[]>>;
  setLocalImageError: React.Dispatch<React.SetStateAction<string | null>>;
  setContent: React.Dispatch<React.SetStateAction<string>>;
  setMeta: React.Dispatch<React.SetStateAction<ReportMetadata>>;
  setImages: React.Dispatch<React.SetStateAction<File[]>>;
  queueMediaOperation: (operation: () => Promise<void>) => Promise<void>;
  restoreSessionImages: (token: string, manifest?: { images: NonNullable<SessionInitResponse['images']>; deleted: string[]; image_revision?: string }) => Promise<void>;
  showToast: (message: string) => void;
}

/** Owns the browser session lifecycle, synchronization, and conflict resolution. */
export const useReportSession = ({
  defaultMeta, content, meta, sessionToken, activeTokenRef, imageRevisionRef, clientIdRef,
  syncConflict, hadStoredMetaRef,
  sessionGenerationRef, initSessionPromiseRef, contentRef, metaRef, imagesRef, acknowledgedRef,
  conflictRef, inFlightRef, syncQueueRef, syncRetryTimerRef, syncRetryAttemptRef, setSessionToken,
  setSyncConflict, setSyncError, setFailedImageUploads, setLocalImageError, setContent, setMeta,
  setImages, queueMediaOperation, restoreSessionImages, showToast,
}: ReportSessionOptions) => {
  const [isSessionReady, setIsSessionReady] = useState(false);

  const showRemoteConflict = (remote: SessionConflict) => {
    const next = { ...conflictRef.current, ...remote };
    conflictRef.current = next;
    setSyncConflict(next);
    setSyncError(false);
  };

  const scheduleSyncRetry = (token: string, retryAfter?: number) => {
    if (token !== activeTokenRef.current || syncRetryTimerRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncError(true);
      return;
    }
    const attempt = syncRetryAttemptRef.current++;
    const exponential = Math.min(30_000, 1_000 * (2 ** Math.min(attempt, 5)));
    const jitter = Math.floor(Math.random() * Math.max(250, exponential * 0.25));
    const delay = Math.max(retryAfter || 0, exponential + jitter);
    syncRetryTimerRef.current = setTimeout(() => {
      syncRetryTimerRef.current = null;
      queueSessionSync(token);
    }, delay);
    setSyncError(true);
  };

  const queueSessionSync = (token: string) => {
    syncQueueRef.current = syncQueueRef.current.then(async () => {
      if (token !== activeTokenRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncError(true);
        return;
      }
      const base = acknowledgedRef.current;
      if (!base || conflictRef.current) return;
      const operationGeneration = sessionGenerationRef.current;
      const localContent = contentRef.current;
      const localMeta = metaRef.current;
      const localMetaJson = serializeMetadata(localMeta);
      const payload: {
        content?: string;
        content_patches?: ContentPatch[];
        meta?: ReportMetadata;
        expected_revision?: string;
        expected_meta_revision?: string;
      } = {};
      if (localContent !== base.content) {
        const patches = buildContentPatches(base.content, localContent);
        const patchBytes = new TextEncoder().encode(JSON.stringify(patches)).byteLength;
        const contentBytes = new TextEncoder().encode(localContent).byteLength;
        if (patchBytes < contentBytes) payload.content_patches = patches;
        else payload.content = localContent;
        payload.expected_revision = base.revision;
      }
      if (localMetaJson !== base.meta) {
        payload.meta = localMeta;
        payload.expected_meta_revision = base.metaRevision;
      }
      if (!('content' in payload) && !('content_patches' in payload) && !('meta' in payload)) {
        setSyncError(false);
        return;
      }
      inFlightRef.current = { content: localContent, meta: payload.meta ? localMetaJson : undefined };
      try {
        const result = await syncSessionToServer(token, payload);
        if (token !== activeTokenRef.current || operationGeneration !== sessionGenerationRef.current) return;
        if (result.status === 'conflict') {
          if (result.conflict_type === 'content') {
            showRemoteConflict({ content: { content: result.content, revision: result.revision } });
          } else {
            showRemoteConflict({ meta: { meta: result.meta, revision: result.meta_revision } });
          }
          return;
        }
        const latest = acknowledgedRef.current;
        if (latest && !conflictRef.current) {
          // The request's session event can precede its HTTP response. Do not
          // replace a newer revision with an older acknowledgement.
          const contentWasSent = payload.content !== undefined || payload.content_patches !== undefined;
          acknowledgedRef.current = {
            content: contentWasSent && latest.revision === base.revision ? localContent : latest.content,
            revision: contentWasSent && latest.revision === base.revision ? result.revision : latest.revision,
            meta: payload.meta !== undefined && latest.metaRevision === base.metaRevision ? localMetaJson : latest.meta,
            metaRevision: payload.meta !== undefined && latest.metaRevision === base.metaRevision ? result.meta_revision : latest.metaRevision,
          };
        }
        syncRetryAttemptRef.current = 0;
        if (syncRetryTimerRef.current) {
          clearTimeout(syncRetryTimerRef.current);
          syncRetryTimerRef.current = null;
        }
        setSyncError(false);
      } catch (error) {
        console.warn('Failed to synchronize report:', error);
        scheduleSyncRetry(token, (error as { retryAfterMs?: number }).retryAfterMs);
      } finally {
        inFlightRef.current = null;
      }
    });
  };

  // Browser originals remain available when the server is unreachable.
  useEffect(() => {
    let active = true;
    void queueMediaOperation(async () => {
      const local = await getStoredImages();
      if (active) setImages(prev => {
        const storedNames = new Set(local.map(image => image.filename));
        return [...local.map(image => image.file), ...prev.filter(file => !storedNames.has(file.name))];
      });
    }).catch(error => {
      if (active) setLocalImageError(error instanceof Error ? error.message : 'Не удалось прочитать локальные изображения');
    });
    return () => { active = false; };
  }, []);

  const initializeBrowserSession = (): Promise<void> => {
    if (initSessionPromiseRef.current) return initSessionPromiseRef.current;
    const pending = initSession()
      .then(sess => {
        sessionGenerationRef.current += 1;
        activeTokenRef.current = sess.token;
        imageRevisionRef.current = sess.image_revision;
        const remoteContent = normalizeLineEndings(sess.content);
        const restoredMeta = { ...defaultMeta, ...(sess.meta || {}) };
        acknowledgedRef.current = {
          content: remoteContent, revision: sess.revision,
          meta: serializeMetadata(restoredMeta), metaRevision: sess.meta_revision,
        };
        setSessionToken(sess.token);

        // Do not guess which of two distinct nonempty versions is newer.
        if (remoteContent && contentRef.current && remoteContent !== contentRef.current) {
          showRemoteConflict({ content: { content: remoteContent, revision: sess.revision } });
        } else if (remoteContent && !contentRef.current) {
          contentRef.current = remoteContent;
          setContent(remoteContent);
        }
        if (Object.keys(sess.meta || {}).length > 0) {
          if (hadStoredMetaRef.current && serializeMetadata(restoredMeta) !== serializeMetadata(metaRef.current)) {
            showRemoteConflict({ meta: { meta: sess.meta, revision: sess.meta_revision } });
          } else if (!hadStoredMetaRef.current) {
            metaRef.current = restoredMeta;
            setMeta(restoredMeta);
          }
        }

        void restoreSessionImages(sess.token, {
          images: sess.images || [],
          deleted: sess.deleted || [],
          image_revision: sess.image_revision,
        });
      })
      .catch(err => {
        console.warn("Session init error:", err);
        setLocalImageError('Сервер недоступен. Локальные изображения остаются в браузере.');
      }).finally(() => {
        initSessionPromiseRef.current = null;
        setIsSessionReady(true);
      });
    initSessionPromiseRef.current = pending;
    return pending;
  };

  const applyRemoteSessionSnapshot = (sess: SessionInitResponse): void => {
    const base = acknowledgedRef.current;
    if (!base) return;

    const remoteContent = normalizeLineEndings(sess.content);
    const localContent = contentRef.current;
    const localContentDirty = localContent !== base.content;
    if (remoteContent === localContent) {
      acknowledgedRef.current = { ...base, content: remoteContent, revision: sess.revision };
    } else if (remoteContent === base.content) {
      // The server still has the acknowledged version. Keep the local offline draft.
      acknowledgedRef.current = { ...base, revision: sess.revision };
    } else if (localContentDirty) {
      showRemoteConflict({ content: { content: remoteContent, revision: sess.revision } });
    } else {
      acknowledgedRef.current = { ...base, content: remoteContent, revision: sess.revision };
      contentRef.current = remoteContent;
      setContent(remoteContent);
    }

    const remoteMeta = { ...defaultMeta, ...(sess.meta || {}) };
    const remoteMetaJson = serializeMetadata(remoteMeta);
    const localMetaJson = serializeMetadata(metaRef.current);
    const localMetaDirty = localMetaJson !== base.meta;
    if (remoteMetaJson === localMetaJson) {
      acknowledgedRef.current = {
        ...(acknowledgedRef.current || base),
        meta: remoteMetaJson,
        metaRevision: sess.meta_revision,
      };
    } else if (remoteMetaJson === base.meta) {
      acknowledgedRef.current = {
        ...(acknowledgedRef.current || base),
        meta: remoteMetaJson,
        metaRevision: sess.meta_revision,
      };
    } else if (localMetaDirty) {
      showRemoteConflict({ meta: { meta: sess.meta, revision: sess.meta_revision } });
    } else {
      acknowledgedRef.current = {
        ...(acknowledgedRef.current || base),
        meta: remoteMetaJson,
        metaRevision: sess.meta_revision,
      };
      metaRef.current = remoteMeta;
      setMeta(remoteMeta);
    }
  };

  const reconcileSessionAfterReconnect = async (token: string): Promise<void> => {
    try {
      const snapshot = await initSession(token);
      if (token !== activeTokenRef.current) return;
      applyRemoteSessionSnapshot(snapshot);
      void restoreSessionImages(token, {
        images: snapshot.images || [],
        deleted: snapshot.deleted || [],
        image_revision: snapshot.image_revision,
      });
      if (!conflictRef.current) queueSessionSync(token);
      setSyncError(false);
    } catch (error) {
      console.warn('Failed to reconcile session after reconnect:', error);
      setSyncError(true);
    }
  };

  // Initialize the session on mount.
  useEffect(() => {
    void initializeBrowserSession();
  }, []);

  // Subscribe to agent events through the session-events channel, reconnecting when the token changes.
  useEffect(() => {
    if (!sessionToken) return;

    let firstConnection = true;
    const unsubscribe = subscribeToSessionEvents(sessionToken, (evt) => {
      if (sessionToken !== activeTokenRef.current) return;
      if (evt.type === 'report_reset') {
        if (evt.client_id === clientIdRef.current) return;
        const remoteMeta = { ...defaultMeta, ...(evt.meta || {}) };
        sessionGenerationRef.current += 1;
        imageRevisionRef.current = evt.image_revision;
        acknowledgedRef.current = {
          content: '',
          revision: evt.revision || '',
          meta: serializeMetadata(remoteMeta),
          metaRevision: evt.meta_revision || '',
        };
        conflictRef.current = null;
        setSyncConflict(null);
        setSyncError(false);
        contentRef.current = '';
        metaRef.current = remoteMeta;
        imagesRef.current = [];
        setContent('');
        setMeta(remoteMeta);
        setImages([]);
        void queueMediaOperation(() => clearStoredImages()).catch(error => {
          setLocalImageError(error instanceof Error ? error.message : 'Не удалось очистить изображения');
        });
        showToast('ИИ создал новый отчёт');
        return;
      }
      if (evt.type === 'content_updated' && evt.revision) {
        const base = acknowledgedRef.current;
        let remoteContent: string | null = typeof evt.content === 'string' ? normalizeLineEndings(evt.content) : null;
        if (remoteContent === null && evt.content_patches && evt.content_base_revision
          && base?.revision === evt.content_base_revision) {
          try {
            remoteContent = normalizeLineEndings(applyContentPatches(base.content, evt.content_patches));
          } catch {
            remoteContent = null;
          }
        }
        if (remoteContent !== null) {
          if (evt.client_id === clientIdRef.current) {
            if (base) acknowledgedRef.current = { ...base, content: remoteContent, revision: evt.revision };
          } else if (remoteContent === contentRef.current || remoteContent === inFlightRef.current?.content) {
            if (base) acknowledgedRef.current = { ...base, content: remoteContent, revision: evt.revision };
          } else if (conflictRef.current?.content || (base && contentRef.current !== base.content)) {
            showRemoteConflict({ content: { content: remoteContent, revision: evt.revision } });
          } else {
            if (base) acknowledgedRef.current = { ...base, content: remoteContent, revision: evt.revision };
            contentRef.current = remoteContent;
            setContent(remoteContent);
            if (evt.source === 'mcp_agent') showToast(evt.section ? `ИИ обновил раздел «${evt.section}»` : "ИИ обновил текст отчёта");
          }
        } else if (evt.content_patches) {
          void reconcileSessionAfterReconnect(sessionToken);
        }
      }
      if (evt.type === 'meta_updated' && evt.meta_revision) {
        const base = acknowledgedRef.current;
        let remoteMeta: ReportMetadata | null = evt.meta ? { ...defaultMeta, ...evt.meta } : null;
        if (!remoteMeta && evt.meta_patch && base
          && base.metaRevision === evt.meta_patch.base_revision
          && serializeMetadata(metaRef.current) === base.meta) {
          const next = { ...metaRef.current, ...evt.meta_patch.changed } as ReportMetadata;
          for (const key of evt.meta_patch.removed || []) delete (next as unknown as Record<string, unknown>)[key];
          remoteMeta = next;
        }
        if (!remoteMeta && evt.client_id === clientIdRef.current && inFlightRef.current?.meta) {
          try {
            remoteMeta = JSON.parse(inFlightRef.current.meta) as ReportMetadata;
          } catch {
            remoteMeta = null;
          }
        }
        if (remoteMeta) {
          const remoteMetaJson = serializeMetadata(remoteMeta);
          if (evt.client_id === clientIdRef.current) {
            if (base) acknowledgedRef.current = { ...base, meta: remoteMetaJson, metaRevision: evt.meta_revision };
          } else if (remoteMetaJson === serializeMetadata(metaRef.current) || remoteMetaJson === inFlightRef.current?.meta) {
            if (base) acknowledgedRef.current = { ...base, meta: remoteMetaJson, metaRevision: evt.meta_revision };
          } else if (conflictRef.current?.meta || (base && serializeMetadata(metaRef.current) !== base.meta)) {
            showRemoteConflict({ meta: { meta: remoteMeta, revision: evt.meta_revision } });
          } else {
            const message = metadataUpdateMessage(metaRef.current, remoteMeta);
            if (base) acknowledgedRef.current = { ...base, meta: remoteMetaJson, metaRevision: evt.meta_revision };
            metaRef.current = remoteMeta;
            setMeta(remoteMeta);
            if (evt.source === 'mcp_agent' && message) showToast(message);
          }
        } else if (evt.meta_patch) {
          void reconcileSessionAfterReconnect(sessionToken);
        }
      }
      if (evt.type === 'image_added' && evt.filename) {
        if (evt.client_id === clientIdRef.current) return;
        if (evt.image_revision) imageRevisionRef.current = evt.image_revision;
        const filename = evt.filename;
        void queueMediaOperation(async () => {
          if (sessionToken !== activeTokenRef.current) return;
          const newFile = await fetchSessionImageAsFile(sessionToken, filename);
          if (!newFile) throw new Error(`Не удалось получить изображение «${filename}»`);
          await saveStoredImage(newFile);
          if (sessionToken === activeTokenRef.current) {
            setImages(prev => {
              if (prev.some(f => f.name === newFile.name)) return prev;
              return [...prev, newFile];
            });
            if (evt.source === 'mcp_agent') {
              showToast(`ИИ прикрепил изображение «${filename}»`);
            }
          }
        }).catch(error => {
          console.warn('Failed to save agent image:', error);
          setLocalImageError(error instanceof Error ? error.message : 'Не удалось сохранить изображение');
        });
      }
      if (evt.type === 'image_deleted' && evt.filename) {
        if (evt.client_id === clientIdRef.current) return;
        if (evt.image_revision) imageRevisionRef.current = evt.image_revision;
        const filename = evt.filename;
        void queueMediaOperation(async () => {
          if (sessionToken !== activeTokenRef.current) return;
          const before = await getStoredImages();
          await deleteStoredImageByName(filename);
          const afterNames = new Set((await getStoredImages()).map(image => image.filename));
          const removedNames = new Set(before.filter(image => !afterNames.has(image.filename)).map(image => image.filename));
          setImages(prev => prev.filter(file => file.name !== filename && !removedNames.has(file.name)));
        }).catch(error => {
          console.warn('Failed to synchronize image deletion:', error);
          setLocalImageError(error instanceof Error ? error.message : 'Не удалось синхронизировать удаление');
        });
      }
    }, () => {
      if (firstConnection) {
        firstConnection = false;
        return;
      }
      void reconcileSessionAfterReconnect(sessionToken);
    });

    return () => {
      unsubscribe();
    };
  }, [sessionToken]);

  useEffect(() => {
    if (!sessionToken) return;
    const handleOnline = () => {
      syncRetryAttemptRef.current = 0;
      queueSessionSync(sessionToken);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [sessionToken]);

  // Synchronize browser edits to the session server with a one-second debounce.
  const syncTimeoutRef = useRef<any>(null);
  useEffect(() => {
    if (!sessionToken) return;
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    syncTimeoutRef.current = setTimeout(() => {
      queueSessionSync(sessionToken);
    }, 1000);
    return () => {
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    };
  }, [content, meta, sessionToken, syncConflict]);

  const handleResetSessionToken = async () => {
    try {
      clearStoredToken();
      if (syncRetryTimerRef.current) {
        clearTimeout(syncRetryTimerRef.current);
        syncRetryTimerRef.current = null;
      }
      syncRetryAttemptRef.current = 0;
      const sess = await initSession(null);
      sessionGenerationRef.current += 1;
      activeTokenRef.current = sess.token;
      imageRevisionRef.current = sess.image_revision;
      acknowledgedRef.current = { content: normalizeLineEndings(sess.content), revision: sess.revision,
        meta: serializeMetadata(sess.meta || {}), metaRevision: sess.meta_revision };
      conflictRef.current = null;
      setSyncConflict(null);
      setSessionToken(sess.token);
      void restoreSessionImages(sess.token, {
        images: sess.images || [],
        deleted: sess.deleted || [],
        image_revision: sess.image_revision,
      });
      showToast("Создан новый токен сессии");
    } catch {
      showToast("Ошибка при создании нового токена");
    }
  };

  const handleNewReport = async () => {
    if (!window.confirm('Создать новый отчёт? Текущий текст, реквизиты и изображения будут удалены.')) return;
    if (!sessionToken) {
      showToast('Сессия ещё не готова');
      return;
    }
    try {
      let reset: Awaited<ReturnType<typeof resetReport>> | null = null;
      await queueMediaOperation(async () => {
        reset = await resetReport(sessionToken);
        await clearStoredImages();
      });
      // The assignment happens inside the media queue callback, so control-flow
      // analysis keeps `reset` narrowed to null here; assert the real shape.
      const state = reset as Awaited<ReturnType<typeof resetReport>> | null;
      if (!state) throw new Error('Не удалось получить состояние нового отчёта');
      const nextMeta = { ...defaultMeta, ...(state.meta || {}) };
      sessionGenerationRef.current += 1;
      imageRevisionRef.current = state.image_revision;
      acknowledgedRef.current = {
        content: normalizeLineEndings(state.content),
        revision: state.revision,
        meta: serializeMetadata(nextMeta),
        metaRevision: state.meta_revision,
      };
      conflictRef.current = null;
      setSyncConflict(null);
      setSyncError(false);
      setFailedImageUploads([]);
      setLocalImageError(null);
      contentRef.current = normalizeLineEndings(state.content);
      metaRef.current = nextMeta;
      imagesRef.current = [];
      setContent(normalizeLineEndings(state.content));
      setMeta(nextMeta);
      setImages([]);
      try {
        localStorage.removeItem(REPORT_CONTENT_KEY);
        localStorage.removeItem(REPORT_META_KEY);
      } catch {
        // The in-memory report is already reset; storage cleanup is best effort.
      }
      showToast('Создан новый отчёт');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Не удалось создать новый отчёт');
    }
  };

  const resolveContentConflict = (keepLocal: boolean) => {
    const remote = conflictRef.current?.content;
    const base = acknowledgedRef.current;
    if (!remote || !base) return;
    const remoteContent = normalizeLineEndings(remote.content);
    acknowledgedRef.current = { ...base, content: remoteContent, revision: remote.revision };
    if (!keepLocal) {
      try { localStorage.setItem(`${REPORT_CONTENT_KEY}_before_conflict`, contentRef.current); } catch {}
      contentRef.current = remoteContent;
      setContent(remoteContent);
    }
    const next = { ...conflictRef.current };
    delete next.content;
    conflictRef.current = Object.keys(next).length ? next : null;
    setSyncConflict(conflictRef.current);
    if (keepLocal) queueSessionSync(sessionToken);
  };

  const resolveMetaConflict = (keepLocal: boolean) => {
    const remote = conflictRef.current?.meta;
    const base = acknowledgedRef.current;
    if (!remote || !base) return;
    acknowledgedRef.current = { ...base, meta: serializeMetadata({ ...defaultMeta, ...remote.meta }), metaRevision: remote.revision };
    if (!keepLocal) {
      try { localStorage.setItem(`${REPORT_META_KEY}_before_conflict`, JSON.stringify(metaRef.current)); } catch {}
      const nextMeta = { ...defaultMeta, ...remote.meta };
      metaRef.current = nextMeta;
      setMeta(nextMeta);
    }
    const next = { ...conflictRef.current };
    delete next.meta;
    conflictRef.current = Object.keys(next).length ? next : null;
    setSyncConflict(conflictRef.current);
    if (keepLocal) queueSessionSync(sessionToken);
  };


  return { queueSessionSync, initializeBrowserSession, handleResetSessionToken, handleNewReport, resolveContentConflict, resolveMetaConflict, isSessionReady };
};
