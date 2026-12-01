"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { getBookmarkedIdsAction } from "@/app/(dashboard)/actions/bookmark-actions";
import type { BookmarkContentType } from "@/lib/db/schema";

/**
 * Resolves bookmark state for a list of content items with a single query.
 *
 * Listing pages render many cards; calling `checkBookmarkStatusAction` from
 * each card produced one database query per card. This hook performs one
 * batched lookup per page instead.
 */
export function useBookmarkedIds(
  contentType: BookmarkContentType,
  contentIds: Array<string | number>
): Set<string> {
  const { status } = useSession();
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());

  // Join ids into a primitive so the effect doesn't re-run on every render
  // just because the caller passed a new array instance.
  const idsKey = useMemo(
    () =>
      Array.from(new Set(contentIds.map(String).filter(Boolean)))
        .sort()
        .join(","),
    [contentIds]
  );

  useEffect(() => {
    if (status !== "authenticated" || !idsKey) {
      setBookmarkedIds(new Set());
      return;
    }

    let cancelled = false;

    getBookmarkedIdsAction(contentType, idsKey.split(","))
      .then((result) => {
        if (cancelled) return;
        setBookmarkedIds(new Set(result.success ? result.ids : []));
      })
      .catch(() => {
        if (!cancelled) setBookmarkedIds(new Set());
      });

    return () => {
      cancelled = true;
    };
  }, [contentType, idsKey, status]);

  return bookmarkedIds;
}
