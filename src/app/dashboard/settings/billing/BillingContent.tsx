"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

const FEATURES_FREE = [
  "15 AI requests / month",
  "Calorie & macro tracking",
  "Water & supplement logging",
  "Grocery store finder",
  "Social friend circle",
];

const FEATURES_PRO = [
  "Up to 50 AI requests / day",
  "AI photo food analysis",
  "AI grocery list builder",
  "AI restaurant picks",
  "Receipt scanner",
  "AI nutrition coaching",
  "Everything in Free",
];

interface BillingContentProps {
  tier: "free" | "pro";
  aiUsed: number;
  eligible: boolean;
  linked: boolean;
}

export function BillingContent({ tier, aiUsed, eligible, linked }: BillingContentProps) {
  const searchParams = useSearchParams();
  const [error,setError] = useState("");
  const [plan, setPlan] = useState<"monthly" | "yearly">("monthly");
  const [loading, setLoading] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);

  const successMsg = searchParams.get("success") === "true" ? tier === "pro" ? "Your Pro plan is active." : "Waiting for payment confirmation. Refresh in a moment." : "";

  async function redirectTo(path:string,body?:string) {
    setError("");
    try {
      const res = await fetch("/api/stripe/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body});
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error(data.error || "Billing unavailable. Please retry.");
      window.location.assign(data.url);
    } catch(e) {
      setError(e instanceof Error ? e.message : "Please retry.");
      setLoading(false);
      setPortalLoading(false);
    }
  }
  const handleUpgrade = (trial:boolean) => {setLoading(true);return redirectTo("checkout",JSON.stringify({plan,trial}));};
  const handlePortal = () => {setPortalLoading(true);return redirectTo("portal");};

  const aiRemaining = Math.max(0, 15 - aiUsed);
  const aiPct = Math.min(100, (aiUsed / 15) * 100);

  return (
    <div className="px-6 py-8 pb-24 lg:pb-8 max-w-2xl">
      <div className="mb-6">
        <Link href="/dashboard/settings" className="text-text-muted text-sm hover:text-text-secondary transition-colors">← Settings</Link>
      </div>
      <h1 className="font-display font-black text-3xl text-text-primary mb-1">Plan & Billing</h1>
      <p className="text-text-secondary text-sm mb-8">Manage your subscription and see what&apos;s included.</p>

      {error && <p className="mb-4 text-red-400" role="alert">{error}</p>}
      {successMsg && (
        <div className="mb-6 px-4 py-3 bg-lime/10 border border-lime/30 rounded-xl text-lime text-sm font-medium">
          {successMsg}
        </div>
      )}

      {/* Current plan badge */}
      <div className="flex items-center justify-between mb-6 px-4 py-3 bg-card border border-border rounded-xl">
        <div className="flex items-center gap-3">
          <div className={`w-2 h-2 rounded-full ${tier === "pro" ? "bg-lime" : "bg-text-muted"}`} />
          <div>
            <p className="text-text-primary text-sm font-medium">
              {tier === "pro" ? "Forage Pro" : "Free Plan"}
            </p>
            {tier === "free" && (
              <p className="text-text-muted text-xs">{aiRemaining} of 15 AI requests remaining this month</p>
            )}
            {tier === "pro" && (
              <p className="text-text-muted text-xs">Up to 50 AI requests a day · all features unlocked</p>
            )}
          </div>
        </div>
        {linked && (
          <button onClick={handlePortal} disabled={portalLoading}
            className="text-xs text-text-secondary hover:text-text-primary border border-border hover:border-border-bright px-3 py-1.5 rounded-lg transition-all disabled:opacity-50">
            {portalLoading ? "Opening…" : "Manage →"}
          </button>
        )}
      </div>

      {/* AI usage bar — free only */}
      {tier === "free" && (
        <div className="mb-6 px-4 py-3 bg-card border border-border rounded-xl">
          <div className="flex justify-between items-center mb-2">
            <span className="text-text-secondary text-xs">AI requests this month</span>
            <span className="num text-text-primary text-xs font-mono">{aiUsed} / 15</span>
          </div>
          <div className="h-1.5 bg-canvas rounded-full overflow-hidden">
            <div className="h-full rounded-full transition-all"
              style={{ width: `${aiPct}%`, background: aiPct >= 100 ? "#ef4444" : aiPct >= 80 ? "#e9bb86" : "#b6e59c" }} />
          </div>
          {aiRemaining === 0 && (
            <p className="text-red-400 text-xs mt-2">Limit reached — upgrade to keep using AI features</p>
          )}
        </div>
      )}

      {/* Plan toggle — free only */}
      {tier === "free" && (
        <div className="flex bg-surface border border-border rounded-xl p-1 mb-6 w-fit">
          {(["monthly", "yearly"] as const).map((p) => (
            <button key={p} onClick={() => setPlan(p)}
              className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${plan === p ? "bg-lime text-canvas font-semibold" : "text-text-secondary hover:text-text-primary"}`}>
              {p === "monthly" ? "Monthly" : "Yearly"}
              {p === "yearly" && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 bg-canvas text-lime rounded-full">Save 27%</span>}
            </button>
          ))}
        </div>
      )}

      {/* Plan cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        {/* Free */}
        <div className={`bg-card rounded-2xl p-5 border ${tier === "free" ? "border-border-bright" : "border-border"}`}>
          <div className="flex items-center justify-between mb-1">
            <p className="font-display font-bold text-text-primary text-sm">Free</p>
            {tier === "free" && <span className="text-[10px] px-2 py-0.5 bg-surface border border-border rounded-full text-text-muted">Current</span>}
          </div>
          <p className="num font-display font-black text-3xl text-text-primary mb-4">$0{tier !== "pro" && <span className="text-text-muted text-sm font-normal">/mo</span>}</p>
          <div className="space-y-2">
            {FEATURES_FREE.map((f) => (
              <div key={f} className="flex items-center gap-2 text-xs text-text-secondary">
                <span className="text-text-muted flex-shrink-0">·</span>{f}
              </div>
            ))}
          </div>
        </div>

        {/* Pro */}
        <div className={`bg-card rounded-2xl p-5 relative overflow-hidden border ${tier === "pro" ? "border-lime/40" : "border-lime/25"}`}>
          <div className="absolute top-3 right-3 px-2 py-0.5 bg-lime text-canvas text-[10px] font-display font-bold rounded-full uppercase tracking-wide">
            Pro
          </div>
          <div className="flex items-center justify-between mb-1">
            <p className="font-display font-bold text-text-primary text-sm">Forage Pro</p>
            {tier === "pro" && <span className="text-[10px] px-2 py-0.5 bg-lime/10 border border-lime/20 rounded-full text-lime mr-10">Current</span>}
          </div>
          <p className="num font-display font-black text-3xl text-lime mb-4">
            {tier === "pro" ? "Active" : plan === "monthly" ? "$7.99" : "$5.83"}
            {tier !== "pro" && <span className="text-text-muted text-sm font-normal">/mo</span>}
            {plan === "yearly" && tier === "free" && <span className="text-text-muted text-xs font-normal ml-1">billed $69.99/yr</span>}
          </p>
          <div className="space-y-2 mb-4">
            {FEATURES_PRO.map((f) => (
              <div key={f} className="flex items-center gap-2 text-xs text-text-secondary">
                <Icon name="check" className="w-4 h-4 text-lime flex-shrink-0 mt-0.5" />{f}
              </div>
            ))}
          </div>
          {tier === "free" && (
            <>
              <button onClick={() => handleUpgrade(false)} disabled={loading}
                className="w-full py-2.5 bg-lime text-canvas font-display font-bold text-sm rounded-xl hover:bg-lime-glow transition-all shadow-lime-sm disabled:opacity-50">
                {loading ? "Redirecting…" : "Upgrade to Pro →"}
              </button>
              {eligible && <button onClick={() => handleUpgrade(true)} disabled={loading}
                className="w-full mt-2 py-2 text-lime text-xs hover:text-lime-glow transition-colors text-center">
                Try 7 days free, then {plan === "monthly" ? "$7.99/month" : "$69.99/year"}
              </button>}
            </>
          )}
        </div>
      </div>

      <p className="text-text-muted text-xs text-center">
        {tier === "free"
          ? "Secure checkout via Stripe · Cancel anytime · No hidden fees"
          : !linked ? "Pro access is included with your account." : "To cancel or update payment method, click Manage above"}
      </p>
    </div>
  );
}
