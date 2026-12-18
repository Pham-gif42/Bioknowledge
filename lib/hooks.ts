'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import * as api from './api';
import * as docs from './docs';
import * as journal from './journal';
import * as maps from './maps';
import * as ai from './ai/client';
import * as kn from './knowledge';
import type { ItemType } from './types';
import { toast } from './store';
import { errorMessage } from './utils';

export const useCollections = () => useQuery({ queryKey: ['collections'], queryFn: api.listCollections });
export const useCollection = (id: string) => useQuery({ queryKey: ['collection', id], queryFn: () => api.getCollection(id) });
export const useCollectionStats = () => useQuery({ queryKey: ['collection-stats'], queryFn: api.collectionStats });
export const useTabs = (collectionId: string) =>
  useQuery({ queryKey: ['tabs', collectionId], queryFn: () => api.listTabs(collectionId), enabled: Boolean(collectionId) });
export const useFolders = (collectionId: string) =>
  useQuery({ queryKey: ['folders', collectionId], queryFn: () => api.listFolders(collectionId), enabled: Boolean(collectionId) });
export const usePlacements = (collectionId: string) =>
  useQuery({ queryKey: ['placements', collectionId], queryFn: () => api.listPlacements(collectionId) });

export const usePage = (id: string) => useQuery({ queryKey: ['page', id], queryFn: () => api.getPage(id) });
export const useChildPages = (id: string) => useQuery({ queryKey: ['children', id], queryFn: () => api.listChildPages(id) });
export const usePageTabs = (id: string) => useQuery({ queryKey: ['page-tabs', id], queryFn: () => api.listPageTabs(id) });
export const useMemberships = (id: string) => useQuery({ queryKey: ['memberships', id], queryFn: () => api.listMemberships(id) });
export const useItemTags = (id: string) => useQuery({ queryKey: ['item-tags', id], queryFn: () => api.listItemTags(id) });
export const useAllTags = () => useQuery({ queryKey: ['tags'], queryFn: api.listTags });

/** The editor's block is loaded once per tab and then owned by the editor. */
export const useBlock = (tabId: string) =>
  useQuery({ queryKey: ['block', tabId], queryFn: () => api.getBlock(tabId), staleTime: Infinity, gcTime: 0 });

export const useRecentPages = () =>
  useQuery({ queryKey: ['pages', 'recent'], queryFn: () => api.listPages({ order: 'last_opened_at' }) });
export const useUpdatedPages = () =>
  useQuery({ queryKey: ['pages', 'updated'], queryFn: () => api.listPages({ order: 'updated_at' }) });
export const useFavoritePages = () =>
  useQuery({ queryKey: ['pages', 'favorites'], queryFn: () => api.listPages({ order: 'updated_at', favorites: true, limit: 12 }) });

export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: api.getSettings });
export const useTrash = () => useQuery({ queryKey: ['trash'], queryFn: api.listTrash });
export const useArchive = () => useQuery({ queryKey: ['archive'], queryFn: api.listArchive });
export const useSearch = (q: string) =>
  useQuery({ queryKey: ['search', q], queryFn: () => api.search(q), enabled: q.trim().length > 0 });

/** Refresh every list after a change (the editor's own content is left alone). */
export function useRefresh() {
  const qc = useQueryClient();
  return useCallback(
    () =>
      qc.invalidateQueries({
        predicate: (q) => q.queryKey[0] !== 'block' && q.queryKey[0] !== 'bootstrap',
      }),
    [qc],
  );
}

/** Run a change, refresh lists, and report errors as a toast. Returns true on success. */
export function useAction() {
  const refresh = useRefresh();
  return useCallback(
    async (fn: () => Promise<unknown>, success?: string) => {
      try {
        await fn();
        await refresh();
        if (success) toast(success);
        return true;
      } catch (e) {
        toast(errorMessage(e), 'error');
        return false;
      }
    },
    [refresh],
  );
}

// ---------------------------------------------------------------------
// Phase 2
// ---------------------------------------------------------------------
export const useArticles = () => useQuery({ queryKey: ['articles'], queryFn: docs.listArticles });
export const useArticle = (id: string) => useQuery({ queryKey: ['article', id], queryFn: () => docs.getArticle(id) });
export const useFiles = () => useQuery({ queryKey: ['files'], queryFn: docs.listFiles });
export const useFile = (id: string | null | undefined) =>
  useQuery({ queryKey: ['file', id], queryFn: () => docs.getFile(id!), enabled: Boolean(id) });
export const useCaptures = () => useQuery({ queryKey: ['captures'], queryFn: docs.listCaptures });
export const useAnnotations = (fileId: string) =>
  useQuery({ queryKey: ['annotations', fileId], queryFn: () => docs.listAnnotations(fileId) });
// Keywords and Knowledge Highlights
export const useKeywords = () => useQuery({ queryKey: ['keywords'], queryFn: kn.listKeywords });
export const useItemKeywords = (itemId: string) => useQuery({ queryKey: ['item-keywords', itemId], queryFn: () => kn.itemKeywords(itemId), enabled: Boolean(itemId), retry: false });
export const useKeywordItems = (keywordId: string | null) =>
  useQuery({ queryKey: ['keyword-items', keywordId], queryFn: () => kn.itemsWithKeyword(keywordId!), enabled: Boolean(keywordId) });
export const useHighlights = (sourceId?: string) => useQuery({ queryKey: ['highlights', sourceId ?? 'all'], queryFn: () => kn.listHighlights({ sourceId }), retry: false });
export const useHighlight = (id: string) => useQuery({ queryKey: ['highlight', id], queryFn: () => kn.getHighlight(id) });
export const useMapHidden = (itemId: string) => useQuery({ queryKey: ['map-hidden', itemId], queryFn: () => kn.getMapHidden(itemId), retry: false });

export const useArticleAnnotations = (articleId: string) =>
  useQuery({ queryKey: ['annotations', articleId], queryFn: () => docs.listArticleAnnotations(articleId), retry: false });
export const useMembershipMap = (ids: string[]) =>
  useQuery({ queryKey: ['membership-map', ids], queryFn: () => docs.membershipsFor(ids), enabled: ids.length > 0 });
export const useTagMap = (ids: string[]) =>
  useQuery({ queryKey: ['tag-map', ids], queryFn: () => docs.tagsFor(ids), enabled: ids.length > 0 });
export const useCollectionItems = (collectionId: string, type: ItemType) =>
  useQuery({ queryKey: ['collection-items', collectionId, type], queryFn: () => docs.listCollectionItemIds(collectionId, type) });
export const useRecentCaptures = () => useQuery({ queryKey: ['captures', 'recent'], queryFn: docs.recentCaptures });
export const useRecentFiles = () => useQuery({ queryKey: ['files', 'recent'], queryFn: docs.recentFiles });
export const useToRead = () => useQuery({ queryKey: ['articles', 'to-read'], queryFn: docs.toRead });

// ---------------------------------------------------------------------
// Phase 3
// ---------------------------------------------------------------------
export const useActivityTypes = () => useQuery({ queryKey: ['activity-types'], queryFn: journal.listActivityTypes, staleTime: 5 * 60_000 });
export const useEntries = (range?: { from: string; to: string }) =>
  useQuery({ queryKey: ['entries', range?.from ?? 'all', range?.to ?? 'all'], queryFn: () => journal.listEntries(range) });
export const useEntry = (id: string) => useQuery({ queryKey: ['entry', id], queryFn: () => journal.getEntry(id) });
export const useMeetings = (range?: { from: string; to: string }) =>
  useQuery({ queryKey: ['meetings', range?.from ?? 'all', range?.to ?? 'all'], queryFn: () => journal.listMeetings(range) });
export const useMeeting = (id: string) => useQuery({ queryKey: ['meeting', id], queryFn: () => journal.getMeeting(id) });
export const useActions = (opts: { sourceId?: string; openOnly?: boolean } = {}) =>
  useQuery({ queryKey: ['actions', opts.sourceId ?? 'all', Boolean(opts.openOnly)], queryFn: () => journal.listActions(opts) });
export const useTemplates = (kind?: 'work_entry' | 'meeting') =>
  useQuery({ queryKey: ['templates', kind ?? 'all'], queryFn: () => journal.listTemplates(kind) });
export const useLinks = (itemId: string) => useQuery({ queryKey: ['links', itemId], queryFn: () => journal.listLinks(itemId) });

// ---------------------------------------------------------------------
// Phase 4
// ---------------------------------------------------------------------
export const useRelationshipTypes = () =>
  useQuery({ queryKey: ['relationship-types'], queryFn: maps.listRelationshipTypes, staleTime: 5 * 60_000 });
export const useMaps = () => useQuery({ queryKey: ['maps'], queryFn: maps.listMaps });
export const useMap = (id: string) => useQuery({ queryKey: ['map', id], queryFn: () => maps.getMap(id) });
export const useMapNodes = (id: string) => useQuery({ queryKey: ['map-nodes', id], queryFn: () => maps.listNodes(id) });

// ---------------------------------------------------------------------
// Phase 5
// ---------------------------------------------------------------------
export const useAiStatus = () => useQuery({ queryKey: ['ai-status'], queryFn: ai.aiStatus, staleTime: 60_000, retry: 0 });
export const useConversations = () => useQuery({ queryKey: ['ai-conversations'], queryFn: ai.listConversations });
