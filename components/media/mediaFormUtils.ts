import type { MediaItem, Shelf } from "@/types/media";
import { useMediaStore } from "@/store/mediaStore";

export type LinkSearchResult = {
  _id: string;
  title: string;
  media_type: string;
};

export type LinkedEntrySummary = {
  _id: string;
  title: string;
};

export type MediaFormData = Partial<
  Omit<MediaItem, "progress_current" | "progress_total" | "rating">
> & {
  progress_current?: number | "";
  progress_total?: number | "";
  rating?: number | "";
  english_alias?: string;
  pinyin_alias?: string;
  hanzi_alias?: string;
};

export const NUMBER_FIELDS = new Set(["progress_current", "progress_total", "rating"]);

/** Build initial MediaFormData from an optional existing media item without duplicating defaults. */
export function buildInitialMediaFormData(media: MediaItem | null): MediaFormData {
  if (!media) {
    return {
      title: "",
      media_type: "Anime",
      status: "Active",
      progress_current: 0,
      progress_total: 0,
      rating: "",
      notes: "",
      tracker_url: "",
      watch_url: "",
      mangadex_id: "",
      custom_cover_url: "",
      drop_reason: "",
      retry_flag: false,
      english_alias: "",
      pinyin_alias: "",
      hanzi_alias: "",
    };
  }

  const initialData: MediaFormData = {
    ...media,
    tracker_url: media.tracker_url || "",
    watch_url: media.watch_url || media.tracker_url || "",
    english_alias: media.title_aliases?.english || "",
    pinyin_alias: media.title_aliases?.pinyin || "",
    hanzi_alias: media.title_aliases?.hanzi || "",
  };
  if (initialData.status === "Watching/Reading") {
    initialData.status = "Active";
  }
  return initialData;
}

export function getShelfMediaIds(shelf: Shelf): string[] {
  return Array.isArray(shelf.media_ids) ? shelf.media_ids.map(String) : [];
}

export function numberInputValue(value: unknown): string {
  return value === undefined || value === null ? "" : String(value);
}

/** Normalize numeric inputs and structured title aliases for /api/media writes. */
export function buildMediaSubmitPayload(formData: MediaFormData): Record<string, unknown> {
  const aliases: {
    english?: string | null;
    pinyin?: string | null;
    hanzi?: string | null;
  } = {};
  if (formData.english_alias?.trim()) {
    aliases.english = formData.english_alias.trim();
  }
  if (formData.pinyin_alias?.trim()) {
    aliases.pinyin = formData.pinyin_alias.trim();
  }
  if (formData.hanzi_alias?.trim()) aliases.hanzi = formData.hanzi_alias.trim();

  const cleanData: Record<string, unknown> = {
    ...formData,
    progress_current: formData.progress_current === "" ? 0 : Number(formData.progress_current || 0),
    progress_total: formData.progress_total === "" ? 0 : Number(formData.progress_total || 0),
    rating: formData.rating === "" ? 0 : Number(formData.rating || 0),
    ...(Object.keys(aliases).length > 0 ? { title_aliases: aliases } : {}),
  };

  delete cleanData.english_alias;
  delete cleanData.pinyin_alias;
  delete cleanData.hanzi_alias;

  if (cleanData.watch_url && !cleanData.tracker_url) {
    cleanData.tracker_url = cleanData.watch_url;
  }
  if (cleanData.tracker_url && !cleanData.watch_url) {
    cleanData.watch_url = cleanData.tracker_url;
  }

  return cleanData;
}

/** Patch or upsert the confirmed saved record in Zustand and trigger background revalidation only when sort/filter membership needs it. */
export function syncSavedMediaWithStore({
  savedItem,
  originalMedia,
  isExisting,
  onSave,
}: {
  savedItem: MediaItem | undefined;
  originalMedia: MediaItem | null;
  isExisting: boolean;
  onSave: () => void;
}) {
  if (!savedItem || !savedItem._id) {
    onSave();
    return;
  }

  const { activeRoute, filterType, filterStatus, search, sortBy, patchMediaItem, upsertMediaItem } =
    useMediaStore.getState();

  if (isExisting) {
    patchMediaItem(savedItem._id, savedItem);
    const statusChanged = Boolean(
      originalMedia?.status && savedItem.status !== originalMedia.status,
    );
    const typeChanged = Boolean(
      originalMedia?.media_type && savedItem.media_type !== originalMedia.media_type,
    );
    const titleChanged = Boolean(originalMedia?.title && savedItem.title !== originalMedia.title);
    const ratingChanged = (originalMedia?.rating ?? 0) !== (savedItem.rating ?? 0);
    const progressChanged =
      originalMedia?.progress_current !== savedItem.progress_current ||
      originalMedia?.progress_total !== savedItem.progress_total;

    const needsRevalidation =
      activeRoute !== "library" ||
      (statusChanged && Boolean(filterStatus)) ||
      (typeChanged && Boolean(filterType)) ||
      (titleChanged && (Boolean(search) || sortBy === "title")) ||
      (ratingChanged && sortBy === "rating") ||
      (progressChanged && sortBy === "progress");

    if (needsRevalidation) {
      onSave();
    }
    return;
  }

  const typeOk = !filterType || savedItem.media_type === filterType;
  const statusOk =
    !filterStatus ||
    savedItem.status === filterStatus ||
    (filterStatus === "Active" && savedItem.status === "Watching/Reading");
  const searchOk = !search || savedItem.title.toLowerCase().includes(search.toLowerCase());
  const matchesCurrentFilters =
    activeRoute === "library"
      ? typeOk && statusOk && searchOk
      : activeRoute === "droppedyard"
        ? savedItem.status === "Dropped"
        : false;

  upsertMediaItem(savedItem, { prependIfMissing: matchesCurrentFilters });
  if (activeRoute !== "library" || (matchesCurrentFilters && sortBy !== "last_updated")) {
    onSave();
  }
}
