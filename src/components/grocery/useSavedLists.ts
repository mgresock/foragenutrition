"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  contentSchema, currentContent, readSaved, savedKey, summarySchema, withContent, withList, withLists, writeSaved,
  type SavedCache, type SavedContent, type SavedItem, type SavedPlan, type SavedSummary,
} from "@/lib/saved-lists";
import { mealPlanSchema } from "@/lib/validation";

const TABLE = "saved_grocery_lists";
const SUMMARY = "id,name,item_count,total_cents,updated_at";
const EMPTY: SavedCache = { lists: [], contents: {} };

export type SaveResult = "ok" | "exists" | "limit" | "gone" | "failed";
const problem = (code?: string): SaveResult => code === "23505" ? "exists" : code === "54000" ? "limit" : code === "PGRST116" ? "gone" : "failed";

export function useSavedLists(supabase: SupabaseClient) {
  const [lists, setLists] = useState<SavedSummary[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "stale" | "failed">("loading");
  const user = useRef<string | null>(null);
  const cache = useRef<SavedCache>(EMPTY);
  // Goes up with every read and write, so a slow older answer can't undo a newer change.
  const version = useRef(0);

  const commit = useCallback((next: SavedCache) => {
    cache.current = next;
    setLists(next.lists);
    if (user.current) writeSaved(user.current, next);
  }, []);

  const refresh = useCallback(async () => {
    const mine = ++version.current;
    const { data, error } = await supabase.from(TABLE).select(SUMMARY).order("updated_at", { ascending: false }).limit(50);
    if (mine !== version.current || !user.current) return;
    const fresh = error ? undefined : summarySchema.array().safeParse(data).data;
    if (!fresh) return setStatus((s) => s === "ready" || s === "stale" ? "stale" : "failed");
    commit(withLists(cache.current, fresh));
    setStatus("ready");
  }, [supabase, commit]);

  useEffect(() => {
    let live = true;
    (async () => {
      // Read from this browser, no request. The database checks the real sign-in.
      const { data: { session } } = await supabase.auth.getSession();
      if (!live || !session) return;
      user.current = session.user.id;
      const saved = readSaved(session.user.id);
      if (saved) { cache.current = saved; setLists(saved.lists); setStatus("ready"); }
      await refresh();
    })();
    const onVisible = () => { if (document.visibilityState === "visible" && user.current) refresh(); };
    // Another tab changed something.
    const onStorage = (e: StorageEvent) => {
      if (!user.current || e.key !== savedKey(user.current) || !e.newValue) return;
      const saved = readSaved(user.current);
      if (saved) { cache.current = saved; setLists(saved.lists); onVisible(); }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onStorage);
    return () => {
      live = false; user.current = null; // stops late answers being stored
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onStorage);
    };
  }, [supabase, refresh]);

  // Database first, then the cache with the version the database returned.
  const write = useCallback(async (run: () => PromiseLike<{ data: unknown; error: { code?: string } | null }>, content?: Omit<SavedContent, "updated_at">): Promise<SaveResult> => {
    version.current++;
    const { data, error } = await run();
    version.current++;
    const row = error ? undefined : summarySchema.safeParse(data).data;
    if (row) {
      const next = withList(cache.current, row);
      // Without contents (a rename) the cached ones are dropped: another device
      // may have changed them, and the new version would hide that.
      commit(content ? withContent(next, row.id, { ...content, updated_at: row.updated_at }) : next);
    }
    refresh();
    return row ? "ok" : problem(error?.code);
  }, [commit, refresh]);

  const save = (name: string, items: SavedItem[], plan: SavedPlan, replaceId?: string) => {
    const meal_plan = mealPlanSchema.parse(plan);
    const row = { name: name.trim(), items, meal_plan };
    return write(() => replaceId
      ? supabase.from(TABLE).update(row).eq("id", replaceId).select(SUMMARY).single()
      : supabase.from(TABLE).insert(row).select(SUMMARY).single(), { items, meal_plan });
  };

  const rename = (id: string, name: string) =>
    write(() => supabase.from(TABLE).update({ name: name.trim() }).eq("id", id).select(SUMMARY).single());

  const remove = async (id: string): Promise<SaveResult> => {
    version.current++;
    const { error } = await supabase.from(TABLE).delete().eq("id", id);
    version.current++;
    if (!error) commit(withLists(cache.current, cache.current.lists.filter((l) => l.id !== id)));
    refresh();
    return error ? "failed" : "ok";
  };

  // Contents download once per version. Opening a list again is instant.
  const open = async (id: string): Promise<SavedContent | "gone" | "failed"> => {
    const hit = currentContent(cache.current, id);
    if (hit) return hit;
    const { data, error } = await supabase.from(TABLE).select(`${SUMMARY},items,meal_plan`).eq("id", id).single();
    if (error?.code === "PGRST116") { refresh(); return "gone"; }
    const row = summarySchema.safeParse(data).data, content = contentSchema.safeParse(data).data;
    if (error || !row || !content) return "failed";
    commit(withContent(withList(cache.current, row), id, content));
    refresh();
    return content;
  };

  return { lists, status, refresh, save, rename, remove, open };
}
export type SavedLists = ReturnType<typeof useSavedLists>;
