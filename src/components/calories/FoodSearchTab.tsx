"use client";
import NextImage from "next/image";

import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { amountUnits, parseAmount, tidy, type AmountUnit } from "@/lib/serving";
import { ForageSpinner } from "@/components/ui/ForageSpinner";

// Lazy-load the scanner so the heavy @zxing barcode lib only downloads when the
// user actually opens the camera, keeping the calorie page bundle small.
const BarcodeScanner = dynamic(
  () => import("@/components/calories/BarcodeScanner").then((m) => m.BarcodeScanner),
  { ssr: false }
);

interface FoodResult {
  id: string;
  name: string;
  brand: string;
  basis: "serving" | "100g";
  serving_size: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g?: number;
  sugar_g?: number;
  saturated_fat_g?: number;
  sodium_mg?: number;
  image?: string;
  grade?: string;
}

export interface FoodLogEntry {
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source: "manual";
  nutrition_meta: Record<string, unknown>;
}

const FIRST = 5; // results shown before "Show more"

const r1 = (n: number) => Math.round(n * 10) / 10;

interface RecentFood { name: string; calories: number; protein_g: number; carbs_g: number; fat_g: number }

export function FoodSearchTab({ onLog, saving, recents = [], onRelog }: {
  onLog: (e: FoodLogEntry) => void;
  saving: boolean;
  recents?: RecentFood[];
  onRelog?: (index: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoodResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<FoodResult | null>(null);
  const [close, setClose] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [amount, setAmount] = useState("1");
  const [unitId, setUnitId] = useState<AmountUnit["id"]>("serving");
  const latest = useRef(0);
  const [scanning, setScanning] = useState(false);
  const [scanLookup, setScanLookup] = useState(false);

  const runSearch = async (q: string) => {
    if (q.trim().length < 2) return;
    const request = ++latest.current; // a slow earlier search must not replace a newer one
    setLoading(true); setError(null); setResults(null); setSelected(null); setExpanded(false);
    try {
      const res = await fetch(`/api/food-search?q=${encodeURIComponent(q.trim())}`);
      const data = await res.json();
      if (request !== latest.current) return;
      if (!res.ok) { setError(data.error || "Search failed."); return; }
      setClose(data.close ?? 0);
      setResults(data.results ?? []);
      if ((data.results ?? []).length === 0) setError("No matches — try a different term or add it manually.");
    } catch { if (request === latest.current) setError("Something went wrong. Please try again."); }
    finally { if (request === latest.current) setLoading(false); }
  };
  const search = () => runSearch(query);

  // Search-as-you-type (debounced) — Open Food Facts results are cached server-side.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || selected) return;
    const t = setTimeout(() => runSearch(q), 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // "Find a healthier swap" — re-search the item name to surface higher-protein options.
  const findSwap = (name: string) => { setSelected(null); setResults(null); setQuery(name); };

  const pick = (f: FoodResult) => {
    const first = amountUnits(f)[0];
    latest.current++; setLoading(false);
    setSelected(f); setUnitId(first.id); setAmount(tidy(first.start));
  };

  const handleBarcode = async (code: string) => {
    setScanning(false);
    if (!code) return;
    setScanLookup(true); setError(null); setResults(null); setSelected(null);
    try {
      const res = await fetch(`/api/food-search?barcode=${encodeURIComponent(code)}`);
      const data = await res.json();
      if (res.status === 404) { setError(`No product found for barcode ${code}. Try searching by name.`); return; }
      if (!res.ok || !data.result) { setError(data.error || "Lookup failed."); return; }
      pick(data.result);
    } catch { setError("Lookup failed. Please try again."); }
    finally { setScanLookup(false); }
  };

  const units = selected ? amountUnits(selected) : [];
  const unit = units.find((u) => u.id === unitId) ?? units[0];
  const typed = parseAmount(amount);
  // Multiples of the listed nutrition values (per serving or per 100g)
  const qty = unit && typed ? typed * unit.factor : 0;
  const inUnit = (u: AmountUnit) => tidy(qty / u.factor);
  const step = (by: number) => {
    const next = Math.round(((typed ?? 0) + by * unit.step) * 100) / 100;
    if (next > 0) setAmount(tidy(next));
  };

  const add = () => {
    if (!selected || !qty) return;
    const q = qty;
    const scale = (v: number | undefined) => (v == null ? undefined : r1(v * q));
    onLog({
      name: `${selected.brand ? selected.brand + " " : ""}${selected.name}`.slice(0, 120),
      calories: Math.round(selected.calories * q),
      protein_g: r1(selected.protein_g * q),
      carbs_g: r1(selected.carbs_g * q),
      fat_g: r1(selected.fat_g * q),
      source: "manual",
      nutrition_meta: {
        fiber_g: scale(selected.fiber_g),
        sugar_g: scale(selected.sugar_g),
        saturated_fat_g: scale(selected.saturated_fat_g),
        sodium_mg: selected.sodium_mg != null ? Math.round(selected.sodium_mg * q) : undefined,
        source_detail: scanLookup || selected.id.match(/^\d{6,}$/) ? "barcode" : "food_search",
        barcode: selected.id,
        basis: selected.basis,
        servings: Math.round(q * 1000) / 1000,
        amount: `${tidy(typed ?? 0)} ${unit.label}`,
        grade: selected.grade,
      },
    });
  };

  const basisLabel = selected?.basis === "serving" ? (selected.serving_size || "serving") : "100g";
  const shown = results ? (expanded ? results : results.slice(0, Math.min(FIRST, close || FIRST))) : [];

  return (
    <div className="space-y-4">
      {scanning && <BarcodeScanner onDetect={handleBarcode} onClose={() => setScanning(false)} />}

      {/* Search + scan */}
      <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
        <div className="flex gap-2">
          <input
            type="text" value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") search(); }}
            placeholder="Search a food — e.g. tortilla chips, greek yogurt"
            className="flex-1 bg-surface border border-border rounded-xl px-4 py-3 text-text-primary placeholder-text-muted text-sm focus:outline-none focus:border-lime/50 transition-all"
          />
          <button onClick={search} disabled={loading || query.trim().length < 2}
            className="px-4 bg-lime text-canvas font-display font-bold rounded-xl text-sm hover:bg-lime-glow transition-all disabled:opacity-40">
            {loading ? <ForageSpinner size={16} onLight /> : "Search"}
          </button>
        </div>
        <button onClick={() => setScanning(true)}
          className="w-full flex items-center justify-center gap-2 bg-surface border border-border hover:border-lime/40 rounded-xl py-2.5 text-text-primary text-sm transition-all">
          <svg className="w-4 h-4 text-lime" fill="none" viewBox="0 0 20 20"><path d="M2 4v12M5 4v12M8 4v12M12 4v12M15 4v12M18 4v12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
          Scan barcode
        </button>
        <p className="text-text-muted text-[11px] leading-relaxed">Nutrition from Open Food Facts and USDA. Per-serving values used when available, otherwise per 100g.</p>
      </div>

      {/* Recent foods — one-tap re-log */}
      {!selected && !results && !scanLookup && recents.length > 0 && onRelog && (
        <div>
          <p className="text-text-muted text-[10px] uppercase tracking-widest font-mono mb-2 px-1">Recent · tap to re-log</p>
          <div className="flex flex-wrap gap-2">
            {recents.map((r, i) => (
              <button key={r.name + i} onClick={() => onRelog(i)} disabled={saving}
                className="flex items-center gap-2 bg-card border border-border rounded-xl px-3 py-2 text-left hover:border-lime/40 hover:bg-lime/5 transition-all disabled:opacity-50">
                <span className="text-text-primary text-xs font-medium max-w-[160px] truncate">{r.name}</span>
                <span className="num text-lime text-xs font-display font-bold">{r.calories}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {scanLookup && (
        <div className="flex items-center justify-center gap-2 text-text-secondary text-sm py-4"><ForageSpinner size={18} />Looking up barcode…</div>
      )}
      {error && !selected && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-4 text-red-400 text-sm">{error}</div>
      )}

      {/* Selected food → quantity + add */}
      {selected && (
        <div className="bg-lime/5 border border-lime/30 rounded-2xl p-5 animate-fade-in">
          <div className="flex items-start gap-3 mb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {selected.image && <NextImage unoptimized width={56} height={56} src={selected.image} alt="" className="w-14 h-14 rounded-xl object-cover border border-border flex-shrink-0" />}
            <div className="flex-1 min-w-0">
              <h3 className="font-display font-bold text-text-primary leading-tight">{selected.name}</h3>
              {selected.brand && <p className="text-text-secondary text-xs">{selected.brand}</p>}
              <p className="text-text-muted text-[10px] mt-0.5">per {basisLabel}{selected.grade ? ` · Nutri-Score ${selected.grade.toUpperCase()}` : ""}</p>
            </div>
            <button onClick={() => setSelected(null)} aria-label="Back to results" className="text-text-muted hover:text-text-primary text-sm flex-shrink-0">✕</button>
          </div>

          <div className="mb-4">
            <p className="text-text-primary text-sm font-medium mb-2">How much did you have?</p>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => step(-1)} disabled={!typed || typed <= unit.step} aria-label="Decrease amount" className="w-11 h-11 rounded-xl bg-surface border border-border text-text-primary text-lg disabled:opacity-40">−</button>
              <input type="text" inputMode="decimal" value={amount} aria-label={`Amount in ${unit.label}`} aria-invalid={!typed}
                onChange={(e) => setAmount(e.target.value)} onFocus={(e) => e.target.select()}
                className="w-20 h-11 text-center bg-surface border border-border rounded-xl text-text-primary text-base num focus:outline-none focus:border-lime/50" />
              <button onClick={() => step(1)} aria-label="Increase amount" className="w-11 h-11 rounded-xl bg-surface border border-border text-text-primary text-lg">+</button>
              {units.length > 1
                ? <select aria-label="Unit" value={unit.id} className="h-11 bg-surface border border-border rounded-xl px-3 text-text-primary text-sm"
                    onChange={(e) => {
                      const next = units.find((u) => u.id === e.target.value)!;
                      setUnitId(next.id); setAmount(qty ? inUnit(next) : tidy(next.start));
                    }}>
                    {units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
                  </select>
                : <span className="text-text-secondary text-sm">{unit.label}</span>}
            </div>
            {unit.id === "serving" && (
              <div className="flex gap-2 mt-2">
                {[["½", "0.5"], ["1", "1"], ["1½", "1.5"], ["2", "2"]].map(([label, value]) => (
                  <button key={value} onClick={() => setAmount(value)} aria-pressed={typed === Number(value)} aria-label={`${value} servings`}
                    className={`flex-1 py-2 rounded-lg border text-sm num transition-all ${typed === Number(value) ? "bg-lime/10 border-lime text-lime" : "bg-surface border-border text-text-secondary hover:border-lime/40"}`}>{label}</button>
                ))}
              </div>
            )}
            <p className="text-text-muted text-xs mt-2" role="status">
              {!typed ? "Enter an amount, like 0.5 or 1/2."
                : units.filter((u) => u.id !== unit.id).map((u) => `${inUnit(u)} ${u.label}`).join(" · ")}
            </p>
          </div>

          <div className="grid grid-cols-4 gap-2 mb-4">
            {[
              { label: "Cals", v: Math.round(selected.calories * qty), u: "" },
              { label: "Protein", v: r1(selected.protein_g * qty), u: "g" },
              { label: "Carbs", v: r1(selected.carbs_g * qty), u: "g" },
              { label: "Fat", v: r1(selected.fat_g * qty), u: "g" },
            ].map((m) => (
              <div key={m.label} className="text-center bg-surface border border-border rounded-xl p-2">
                <p className="num font-display font-bold text-text-primary text-lg leading-none">{m.v}{m.u}</p>
                <p className="text-text-muted text-[10px] mt-0.5">{m.label}</p>
              </div>
            ))}
          </div>

          {/* Healthier-swap nudge for low Nutri-Score products */}
          {selected.grade && /[de]/i.test(selected.grade) && (
            <button onClick={() => findSwap(selected.name.replace(/\b(original|classic|regular)\b/gi, "").trim())}
              className="w-full mb-3 flex items-center justify-center gap-2 bg-amber-app/10 border border-amber-app/30 text-amber-app rounded-xl py-2.5 text-sm transition-all hover:bg-amber-app/15">
              Nutri-Score {selected.grade.toUpperCase()} — find a higher-protein swap
            </button>
          )}

          <button onClick={add} disabled={saving || !qty}
            className="w-full bg-lime text-canvas font-display font-bold py-3 rounded-xl text-sm uppercase tracking-wider hover:bg-lime-glow transition-all disabled:opacity-50">
            {saving ? "Saving…" : "Add to Log"}
          </button>
        </div>
      )}

      {/* Results list */}
      {results && results.length > 0 && !selected && (
        <div className="space-y-2">
          {close === 0 && <p className="text-text-secondary text-sm px-1">No exact match. These are the nearest.</p>}
          {shown.map((f) => (
            <button key={f.id + f.name} onClick={() => pick(f)}
              className="w-full flex items-center gap-3 bg-card border border-border rounded-xl p-3 text-left hover:border-lime/30 hover:bg-lime/5 transition-all">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {f.image
                ? <NextImage unoptimized width={56} height={56} src={f.image} alt="" className="w-10 h-10 rounded-lg object-cover border border-border flex-shrink-0" />
                : <div className="w-10 h-10 rounded-lg bg-surface border border-border flex-shrink-0" />}
              <div className="flex-1 min-w-0">
                <p className="text-text-primary text-sm font-medium truncate leading-tight">{f.name}</p>
                <p className="text-text-muted text-xs truncate">{f.brand || "Generic"} · per {f.basis === "serving" ? (f.serving_size || "serving") : "100g"}</p>
              </div>
              <div className="text-right flex-shrink-0">
                <p className="num font-display font-bold text-text-primary text-base leading-none">{f.calories}</p>
                <p className="text-text-muted text-[10px]">kcal</p>
              </div>
            </button>
          ))}
          {results.length > shown.length && (
            <button onClick={() => setExpanded(true)}
              className="w-full py-3 rounded-xl border border-border text-text-secondary text-sm font-medium hover:border-lime/40 hover:text-text-primary transition-all">
              Show {results.length - shown.length} more results
            </button>
          )}
        </div>
      )}
    </div>
  );
}
