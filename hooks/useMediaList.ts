"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest, getErrorMessage } from "@/lib/client/api";
import {
  buildMediaListCacheKey,
  getCachedMediaList,
  getMediaListCacheGeneration,
  setCachedMediaList,
  type MediaListPage,
} from "@/lib/client/mediaListCache";
import { useMediaStore } from "@/store/mediaStore";

const DEFAULT_PAGE_LIMIT = 24;
const MEDIA_LIST_TIMEOUT_MS = 15_000;

export function useMediaList(query: string, errorMessage: string) {
  const setMedia = useMediaStore((state) => state.setMedia);
  const setLoading = useMediaStore((state) => state.setLoading);
  const updateFilters = useMediaStore((state) => state.updateFilters);
  const abortRef = useRef<AbortController | null>(null);
  const requestRef = useRef(0);
  const [loadError, setLoadError] = useState("");

  const fetchMedia = useCallback(
    async (page = 1, replace = true, options?: { bypassCache?: boolean }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      const requestId = ++requestRef.current;
      abortRef.current = controller;
      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, MEDIA_LIST_TIMEOUT_MS);

      const cacheKey = buildMediaListCacheKey(query, page, DEFAULT_PAGE_LIMIT);
      const startGeneration = getMediaListCacheGeneration();
      const cached = !options?.bypassCache ? getCachedMediaList(cacheKey) : null;

      if (cached) {
        setMedia(cached.items, cached.total, cached.has_more, replace);
        updateFilters({ page });
        setLoading(false, false);
        setLoadError("");
      } else {
        setLoading(true, page > 1);
        setLoadError("");
      }

      try {
        const data = await apiRequest<MediaListPage>(`/api/media?${cacheKey}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!controller.signal.aborted && requestRef.current === requestId) {
          setCachedMediaList(cacheKey, data, startGeneration);
          setMedia(data.items, data.total, data.has_more, replace);
          updateFilters({ page });
        }
      } catch (error) {
        if (controller.signal.aborted && !timedOut) return;
        if (requestRef.current !== requestId) return;
        setLoadError(
          timedOut ? "Request timed out. Please try again." : getErrorMessage(error, errorMessage),
        );
      } finally {
        window.clearTimeout(timeoutId);
        if (requestRef.current === requestId && (!controller.signal.aborted || timedOut)) {
          setLoading(false);
        }
      }
    },
    [errorMessage, query, setLoading, setMedia, updateFilters],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  return { fetchMedia, loadError };
}
