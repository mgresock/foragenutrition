"use client";

import { MAX_GRAMS, type PortionPart } from "@/lib/portions";

// Editable weight for each food the AI found in a photo or description. `grams[i]` is undefined
// until the user touches part i; "0" means left out.
export function PhotoPortions({ parts, adjusted, grams, disabled, learns, onChange }: {
  parts: PortionPart[];
  adjusted: (PortionPart | null)[];
  grams: (string | undefined)[];
  disabled: boolean;
  learns?: boolean; // photo corrections feed later photo estimates
  onChange: (index: number, value: string | undefined) => void;
}) {
  return (
    <div className="mb-4">
      <p className="text-text-primary text-sm font-medium">Check the portions</p>
      <p className="text-text-muted text-xs mb-3">Change a weight or remove a food and the totals update.{learns ? " Forage uses your corrections to improve your next photo estimates." : ""}</p>
      <ul className="space-y-2">
        {parts.map((part, i) => {
          const now = adjusted[i];
          return (
            <li key={i} className="flex items-center gap-2 bg-surface border border-border rounded-xl px-3 py-2">
              <div className="flex-1 min-w-0">
                <p className={`text-sm leading-tight break-words ${now ? "text-text-primary" : "text-text-muted line-through"}`}>{part.name}</p>
                <p className="text-text-muted text-xs num">{now ? `${now.calories} kcal` : "Not counted"}{part.amount ? ` · ${part.from === "web" ? "Looked up:" : part.from ?? "AI guess"} ${part.amount}` : ""}</p>
              </div>
              {part.grams ? (
                <label className="flex items-center gap-1 text-text-muted text-xs">
                  <input
                    type="number" inputMode="decimal" min={0} max={MAX_GRAMS} step="any" disabled={disabled}
                    aria-label={`Grams of ${part.name}`}
                    value={grams[i] ?? String(part.grams)}
                    onChange={(e) => onChange(i, e.target.value)}
                    className="num w-16 bg-card border border-border rounded-lg px-2 py-2 text-text-primary text-base text-right focus:outline-none focus:border-lime/50"
                  />
                  g
                </label>
              ) : null}
              <button type="button" disabled={disabled}
                aria-label={`${now ? "Remove" : "Restore"} ${part.name}`}
                onClick={() => onChange(i, now ? "0" : undefined)}
                className="w-9 h-9 flex-shrink-0 rounded-lg text-text-muted hover:text-text-primary hover:bg-card transition-all">
                {now ? "✕" : "↺"}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
