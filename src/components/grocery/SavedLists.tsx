"use client";
import { useState } from "react";
import { MAX_SAVED, sameName, toSavedItems, type SavedContent, type SavedPlan } from "@/lib/saved-lists";
import { usd } from "@/lib/grocery-budget";
import type { SavedLists as Saved, SaveResult } from "./useSavedLists";

const MESSAGES: Record<Exclude<SaveResult, "ok">, string> = {
  exists: "You already have a list with that name.",
  limit: `You can keep ${MAX_SAVED} saved lists. Delete one to make room.`,
  gone: "That list was deleted on another device.",
  failed: "Could not save that change. Check your connection and retry.",
};
const input = "flex-1 min-w-0 bg-surface border border-border rounded-xl px-3 py-2.5 text-text-primary placeholder-text-muted text-sm focus:outline-none focus:border-lime/50";
const primary = "px-4 py-2.5 bg-lime text-canvas rounded-xl text-sm font-medium hover:bg-lime-glow transition-all disabled:opacity-40 whitespace-nowrap";
const quiet = "px-3 py-2.5 border border-border rounded-xl text-sm text-text-secondary hover:text-text-primary hover:border-border-bright transition-all disabled:opacity-40 whitespace-nowrap";

// Sits above the current list: name it and keep a copy.
export function SaveList({ saved, items, mealPlan, disabled, onView }: {
  saved: Saved; items: unknown[]; mealPlan: SavedPlan; disabled: boolean; onView: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const match = sameName(saved.lists, name);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy || disabled) return;
    setBusy(true); setMessage("");
    let result: SaveResult = "failed";
    try { result = await saved.save(name, toSavedItems(items), mealPlan, match?.id); } catch { /* Shown below. */ }
    setBusy(false);
    if (result !== "ok") return setMessage(MESSAGES[result]);
    setDone(name.trim()); setName(""); setOpen(false);
  };

  if (!open) return (
    <div className="flex items-center gap-3 flex-wrap">
      <button onClick={() => { setOpen(true); setDone(""); }} disabled={disabled} className={quiet}>Save this list</button>
      {done && <p role="status" className="text-sm text-text-secondary">Saved “{done}”. <button onClick={onView} className="text-lime underline">View saved lists</button></p>}
    </div>
  );
  return (
    <form onSubmit={submit} className="bg-card border border-border rounded-2xl p-4">
      <label htmlFor="list-name" className="block text-sm font-medium mb-2">List name</label>
      <div className="flex gap-2 flex-wrap">
        <input id="list-name" autoFocus value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setMessage(""); }} placeholder="Usual weekly shop" className={input} />
        <button type="submit" disabled={!name.trim() || busy || disabled} className={primary}>{busy ? "Saving…" : match ? "Replace" : "Save"}</button>
        <button type="button" onClick={() => { setOpen(false); setMessage(""); }} className={quiet}>Cancel</button>
      </div>
      {match && !busy && <p className="text-sm text-text-secondary mt-2">“{match.name}” already exists. Saving replaces its items.</p>}
      {message && <p role="alert" className="text-sm text-red-400 mt-2">{message}</p>}
    </form>
  );
}

export function SavedListsPanel({ saved, currentCount, busy, onUse }: {
  saved: Saved; currentCount: number; busy: boolean;
  onUse: (content: SavedContent, mode: "replace" | "add", name: string) => Promise<void>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [content, setContent] = useState<SavedContent | null>(null);
  const [action, setAction] = useState<"" | "use" | "rename" | "delete">("");
  const [name, setName] = useState("");
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");

  const toggle = async (id: string) => {
    setAction(""); setMessage(""); setContent(null);
    if (openId === id) return setOpenId(null);
    setOpenId(id);
    const result = await saved.open(id);
    if (typeof result === "string") { setOpenId(null); setMessage(result === "gone" ? MESSAGES.gone : "Could not open that list. Check your connection and retry."); }
    // Ignore the answer if a different list was opened meanwhile.
    else setOpenId((now) => { if (now === id) setContent(result); return now; });
  };
  const run = async (job: () => Promise<SaveResult>, after: () => void) => {
    setWorking(true); setMessage("");
    const result = await job();
    setWorking(false);
    if (result !== "ok") return setMessage(MESSAGES[result]);
    setAction(""); after();
  };
  const use = async (mode: "replace" | "add", listName: string) => {
    if (!content) return;
    setWorking(true); await onUse(content, mode, listName); setWorking(false); setAction("");
  };
  const off = working || busy;

  if (saved.status === "loading") return <p className="py-16 text-center text-text-muted text-sm">Loading saved lists…</p>;
  return (
    <section aria-label="Saved lists">
      {message && <p role="alert" className="text-sm text-red-400 mb-3">{message}</p>}
      {(saved.status === "failed" || saved.status === "stale") && (
        <p role="alert" className="text-sm text-text-secondary mb-3">
          {saved.status === "stale" ? "Could not check for changes. Showing the copy on this device." : "Could not load your saved lists."}{" "}
          <button onClick={saved.refresh} className="text-lime underline">Retry</button>
        </p>
      )}
      {saved.status !== "failed" && !saved.lists.length && (
        <div className="bg-card border border-border rounded-2xl p-8 text-center">
          <p className="font-medium">No saved lists yet</p>
          <p className="text-text-secondary text-sm mt-1">Press “Save this list” on your current list to reuse it another week.</p>
        </div>
      )}
      <ul className="space-y-3">
        {saved.lists.map((list) => {
          const isOpen = openId === list.id;
          return (
            <li key={list.id} className="bg-card border border-border rounded-2xl overflow-hidden">
              <button onClick={() => toggle(list.id)} aria-expanded={isOpen} className="w-full flex items-center justify-between gap-3 p-4 text-left hover:bg-surface/50">
                <span className="min-w-0">
                  <span className="block font-medium break-words">{list.name}</span>
                  <span className="block text-text-secondary text-xs mt-1">
                    {list.item_count} item{list.item_count === 1 ? "" : "s"}{list.total_cents > 0 && ` · about ${usd(list.total_cents)}`} · saved {new Date(list.updated_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </span>
                </span>
                <span aria-hidden="true" className={`text-text-muted text-xs transition-transform ${isOpen ? "rotate-180" : ""}`}>▾</span>
              </button>
              {isOpen && (
                <div className="border-t border-border p-4">
                  {!content ? <p className="text-text-muted text-sm">Loading…</p> : <>
                    <ul className="text-sm space-y-2 max-h-72 overflow-y-auto pr-2">
                      {content.items.map((item, i) => (
                        <li key={i} className="flex justify-between gap-3">
                          <span>{item.name} <span className="text-text-secondary">{item.quantity}</span></span>
                          <span className="num text-text-secondary">{item.estimatedPrice ? usd(Math.round(item.estimatedPrice * 100)) : "Unpriced"}</span>
                        </li>
                      ))}
                    </ul>
                    {content.meal_plan.length > 0 && <p className="text-text-secondary text-xs mt-3">Includes a {content.meal_plan.length}-day meal plan.</p>}
                    <div className="flex gap-2 flex-wrap items-center mt-4">
                      {action === "" && <>
                        <button disabled={off} onClick={() => currentCount ? setAction("use") : use("replace", list.name)} className={primary}>Use this list</button>
                        <button disabled={off} onClick={() => { setAction("rename"); setName(list.name); }} className={quiet}>Rename</button>
                        <button disabled={off} onClick={() => setAction("delete")} className={`${quiet} hover:text-red-400`}>Delete</button>
                      </>}
                      {action === "use" && <>
                        <p className="w-full text-sm">Your current list has {currentCount} item{currentCount === 1 ? "" : "s"}.</p>
                        <button disabled={off} onClick={() => use("replace", list.name)} className={primary}>Replace it</button>
                        <button disabled={off} onClick={() => use("add", list.name)} className={quiet}>Add to it</button>
                      </>}
                      {action === "rename" && (
                        <form className="flex gap-2 flex-wrap w-full" onSubmit={(e) => {
                          e.preventDefault();
                          if (!name.trim() || off) return;
                          if (sameName(saved.lists, name, list.id)) return setMessage(MESSAGES.exists);
                          run(() => saved.rename(list.id, name), () => {});
                        }}>
                          <input aria-label="New name" autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={input} />
                          <button type="submit" disabled={off || !name.trim()} className={primary}>Save name</button>
                          <button type="button" onClick={() => setAction("")} className={quiet}>Cancel</button>
                        </form>
                      )}
                      {action === "delete" && <>
                        <p className="w-full text-sm">Delete “{list.name}”? This can’t be undone.</p>
                        <button disabled={off} onClick={() => run(() => saved.remove(list.id), () => setOpenId(null))} className="px-4 py-2.5 bg-red-500/15 border border-red-500/30 text-red-400 rounded-xl text-sm font-medium disabled:opacity-40">Delete list</button>
                      </>}
                      {(action === "use" || action === "delete") && <button onClick={() => setAction("")} className={quiet}>Cancel</button>}
                    </div>
                  </>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
