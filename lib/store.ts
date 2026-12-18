'use client';

import { useSyncExternalStore } from 'react';
import type { CaptureSource, Collection, HighlightKind, ItemSummary, ItemType } from './types';

/** What the “New Knowledge Highlight” dialog starts with. */
export interface HighlightPreset {
  sourceId: string | null;
  sourceTitle?: string;
  sourceType?: ItemType;
  content?: string;
  kind?: HighlightKind;
  page?: number | null;
  location?: string;
  anchor?: Record<string, unknown>;
  annotationId?: string | null;
  color?: string;
}

/** A tiny global store (no extra dependency). */
function createStore<T>(initial: T) {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set(next: T | ((prev: T) => T)) {
      state = typeof next === 'function' ? (next as (p: T) => T)(state) : next;
      subs.forEach((fn) => fn());
    },
    subscribe(fn: () => void) {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}

function useStore<T>(store: ReturnType<typeof createStore<T>>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

// ---------------------------------------------------------------------
// Save status (shown in the top bar)
// ---------------------------------------------------------------------
export type SaveState = 'saved' | 'saving' | 'unsaved' | 'error' | 'offline';
const saveStore = createStore<SaveState>('saved');
export const setSaveState = (s: SaveState) => saveStore.set(s);
export const useSaveState = () => useStore(saveStore);

// ---------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------
export interface ToastMsg {
  id: number;
  text: string;
  tone: 'info' | 'error';
}
const toastStore = createStore<ToastMsg[]>([]);
let toastId = 0;
export function toast(text: string, tone: 'info' | 'error' = 'info') {
  const id = ++toastId;
  toastStore.set((list) => [...list, { id, text, tone }]);
  setTimeout(() => toastStore.set((list) => list.filter((t) => t.id !== id)), tone === 'error' ? 6000 : 3500);
}
export const useToasts = () => useStore(toastStore);

// ---------------------------------------------------------------------
// Dialogs: prompt / confirm, plus the app's shared editors
// ---------------------------------------------------------------------
export type DialogReq =
  | {
      kind: 'prompt';
      title: string;
      label?: string;
      initial?: string;
      placeholder?: string;
      confirm?: string;
      resolve: (v: string | null) => void;
    }
  | {
      kind: 'confirm';
      title: string;
      message: string;
      confirm?: string;
      danger?: boolean;
      resolve: (v: boolean) => void;
    }
  | { kind: 'collection'; collection?: Collection }
  | { kind: 'quicknote'; collectionId?: string; tabId?: string; folderId?: string; parentPageId?: string }
  | { kind: 'move'; pageId: string; placementId?: string; title: string; itemType?: ItemType }
  | { kind: 'capture'; source?: CaptureSource; collectionId?: string }
  | { kind: 'article'; collectionId?: string; start?: 'doi' | 'url' | 'pdf' | 'manual' }
  | { kind: 'picker'; title: string; types: ItemType[]; exclude?: string[]; resolve: (v: ItemSummary | null) => void }
  | { kind: 'newWork'; what: 'work_entry' | 'meeting'; collectionId?: string; date?: string }
  | { kind: 'insight'; text: string; sourceId: string; citation: string; href: string; suggestedTitle: string }
  | { kind: 'newMap'; preset?: { title?: string; itemIds?: string[] } }
  | { kind: 'askAi'; items: { id: string; title: string; type: string }[]; question?: string }
  | { kind: 'highlight'; preset: HighlightPreset };

const dialogStore = createStore<DialogReq | null>(null);
export const useDialog = () => useStore(dialogStore);
export const closeDialog = () => dialogStore.set(null);

export function promptText(o: Omit<Extract<DialogReq, { kind: 'prompt' }>, 'kind' | 'resolve'>) {
  return new Promise<string | null>((resolve) => dialogStore.set({ ...o, kind: 'prompt', resolve }));
}

export function confirmAction(o: Omit<Extract<DialogReq, { kind: 'confirm' }>, 'kind' | 'resolve'>) {
  return new Promise<boolean>((resolve) => dialogStore.set({ ...o, kind: 'confirm', resolve }));
}

export const openHighlightDialog = (preset: HighlightPreset) => dialogStore.set({ kind: 'highlight', preset });
export const openCollectionEditor = (collection?: Collection) => dialogStore.set({ kind: 'collection', collection });
export const openQuickNote = (o: Omit<Extract<DialogReq, { kind: 'quicknote' }>, 'kind'> = {}) =>
  dialogStore.set({ kind: 'quicknote', ...o });
export const openMoveDialog = (o: Omit<Extract<DialogReq, { kind: 'move' }>, 'kind'>) =>
  dialogStore.set({ kind: 'move', ...o });

export const openCapture = (o: { source?: CaptureSource; collectionId?: string } = {}) =>
  dialogStore.set({ kind: 'capture', ...o });
export const openAddArticle = (o: { collectionId?: string; start?: 'doi' | 'url' | 'pdf' | 'manual' } = {}) =>
  dialogStore.set({ kind: 'article', ...o });
export function pickItem(o: { title: string; types: ItemType[]; exclude?: string[] }) {
  return new Promise<ItemSummary | null>((resolve) => dialogStore.set({ kind: 'picker', ...o, resolve }));
}

export const openNewWork = (o: { what: 'work_entry' | 'meeting'; collectionId?: string; date?: string }) =>
  dialogStore.set({ kind: 'newWork', ...o });
export const openSaveInsight = (o: { text: string; sourceId: string; citation: string; href: string; suggestedTitle: string }) =>
  dialogStore.set({ kind: 'insight', ...o });

export const openNewMap = (preset?: { title?: string; itemIds?: string[] }) => dialogStore.set({ kind: 'newMap', preset });

/** Open the contextual AI panel about one or more items. */
export const openAskAi = (items: { id: string; title: string; type: string }[], question?: string) => dialogStore.set({ kind: 'askAi', items, question });

// ---------------------------------------------------------------------
// Mobile navigation drawer
// ---------------------------------------------------------------------
const navStore = createStore(false);
// The article reader window (sits under dialogs, so prompts open on top of it)
const readerStore = createStore<string | null>(null);
export const useReader = () => useStore(readerStore);
export const openArticleWindow = (id: string) => readerStore.set(id);
export const closeArticleWindow = () => readerStore.set(null);

export const useNavOpen = () => useStore(navStore);
export const setNavOpen = (v: boolean) => navStore.set(v);
