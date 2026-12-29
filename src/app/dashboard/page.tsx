"use client";
import {kgToLb} from "@/lib/units";
import {day} from "@/lib/day";
import {cached,cache} from "@/lib/insight-cache";
import {insightSchema} from "@/lib/validation";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import Image from "next/image";
import {ArrowUpRight, ArrowRight, Camera, Search, PencilLine, Text, GlassWater, ReceiptText, MapPin, BookOpen, ChevronRight} from "lucide-react";
import "./today.css";
import { Icon, type IconName } from "@/components/ui/Icon";
import { getSupplementEffect } from "@/lib/supplementEffects";
import { computeTargets, goalFromGoals } from "@/lib/nutrition";

interface NutritionMeta { fiber_g?: number; sugar_g?: number; sodium_mg?: number; vitamin_c_mg?: number; vitamin_d_mcg?: number; vitamin_b12_mcg?: number; calcium_mg?: number; iron_mg?: number; potassium_mg?: number; magnesium_mg?: number; }
interface MealLog { id: string; name: string; calories: number; protein_g: number; carbs_g: number; fat_g: number; logged_at: string; nutrition_meta?: NutritionMeta | null; }
interface Supplement { id: string; name: string; dose: string | null; timing: string; active: boolean; }
interface Insight { type: string; title: string; body: string; }
const CALORIE_GOAL = 2600;
const PROTEIN_GOAL = 180;

const INSIGHT_ICONS: Record<string, IconName> = {
  protein: "dumbbell", calories: "flame", timing: "clock", consistency: "chart", carbs: "leaf", fat: "droplet", general: "sparkle",
};

function computeStreak(allDates: string[]): number {
  const unique = [...new Set(allDates)].sort((a, b) => b.localeCompare(a));
  let streak = 0;
  for (let i = 0; i < unique.length; i++) {
    const expected = new Date();
    expected.setDate(expected.getDate() - i);
    if (unique[i] === day(expected)) streak++;
    else break;
  }
  return streak;
}

export default function DashboardPage() {
  const [supabase] = useState(createClient);
  const [goalSummary,setGoalSummary]=useState("");
  const [now,setNow] = useState<Date|null>(null);
  const [logs, setLogs] = useState<MealLog[]>([]);
  const [profile, setProfile] = useState<{ display_name: string; avatar_url: string | null } | null>(null);
  const [streak, setStreak] = useState(0);
  const [weeklyData, setWeeklyData] = useState<{ date: string; label: string; cals: number }[]>([]);
  const [insights, setInsights] = useState<Insight[] | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [tier, setTier] = useState<"free" | "pro" | null>(null);
  const [aiRemaining, setAiRemaining] = useState<number | null>(null);
  const [waterMl, setWaterMl] = useState(0);
  const [customWaterInput, setCustomWaterInput] = useState("");
  const [supplements, setSupplements] = useState<Supplement[]>([]);
  const [targets, setTargets] = useState<{ calories: number; protein_g: number; carbs_g: number; fat_g: number }>({ calories: CALORIE_GOAL, protein_g: PROTEIN_GOAL, carbs_g: 300, fat_g: 75 });

  const fetchInsights = useCallback(async (id:string,force=false) => {
    const key = "forage_insights:"+id;
    const hit = !force && cached(key,insightSchema);
    if(hit) {setInsights(hit.insights);return;}
    setInsightsLoading(true);
    try {
      const res = await fetch("/api/nutrition-insights",{method:"POST"});
      if(!res.ok) throw new Error();
      const data = insightSchema.parse(await res.json());
      setInsights(data.insights);
      cache(key,data);
    } catch {setInsights(null);}
    setInsightsLoading(false);
  }, []);

  useEffect(() => {
    setNow(new Date());
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999);
      const sevenDaysAgo = new Date(); sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const thirtyDaysAgo = new Date(); thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const [{ data: logsData }, { data: profileData }, { data: onboardingData }, { data: recentLogs }, { data: streakLogs }, { data: tierData }] = await Promise.all([
        supabase.from("meal_logs").select("id, name, calories, protein_g, carbs_g, fat_g, logged_at, nutrition_meta").eq("user_id", user.id).gte("logged_at", todayStart.toISOString()).lte("logged_at", todayEnd.toISOString()).order("logged_at", { ascending: false }).limit(100),
        supabase.from("profiles").select("display_name, avatar_url").eq("id", user.id).single(),
        supabase.from("onboarding").select("*").eq("user_id", user.id).single(),
        supabase.from("meal_logs").select("name, calories, protein_g, carbs_g, fat_g, logged_at").eq("user_id", user.id).gte("logged_at", sevenDaysAgo.toISOString()).order("logged_at", { ascending: false }).limit(300),
        supabase.from("meal_logs").select("logged_at").eq("user_id", user.id).gte("logged_at", thirtyDaysAgo.toISOString()).order("logged_at", { ascending: false }).limit(500),
        supabase.from("profiles").select("subscription_tier, ai_requests_month").eq("id", user.id).single(),
      ]);

      if (logsData) setLogs(logsData);
      if (profileData) setProfile(profileData);

      // Personalized daily targets: prefer stored targets (set via Macro Calc /
      // adaptive engine), else compute from body stats with Mifflin-St Jeor.
      const ob = onboardingData as Record<string, unknown> | null;
      if (ob) {
        const t = computeTargets({
          sex: ob.sex as string, age: ob.age as number, height_cm: ob.height_cm as number,
          weight_kg: ob.weight_kg as number, activity: ob.activity_level as string,
          goal: goalFromGoals(ob.goals),
        });
        if (typeof ob.target_weight_kg==="number") {
          const metric=ob.unit_pref==="metric";
          const value=Math.round(10*(metric ? ob.target_weight_kg : kgToLb(ob.target_weight_kg)))/10;
          const label={cut:"Cut",maintain:"Maintain",bulk:"Bulk"}[t.goal];
          setGoalSummary(label+" · "+value+(metric ? " kg" : " lb")+" goal");
        }
        setTargets({
          calories: (ob.daily_calorie_target as number) || t.calories,
          protein_g: (ob.protein_target as number) || t.protein_g,
          carbs_g: (ob.carbs_target as number) || t.carbs_g,
          fat_g: (ob.fat_target as number) || t.fat_g,
        });
      }
      if (tierData) {
        const effectiveTier = (tierData.subscription_tier as "free" | "pro") ?? "free";
        setTier(effectiveTier);
        if (effectiveTier !== "pro") {
          setAiRemaining(Math.max(0, 15 - (tierData.ai_requests_month ?? 0)));
        }
      }

      // Streak
      if (streakLogs) {
        const dates = streakLogs.map((l) => day(l.logged_at));
        setStreak(computeStreak(dates));
      }

      // Weekly bars
      if (recentLogs) {
        const days = Array.from({ length: 7 }, (_, i) => {
          const d = new Date();
          d.setDate(d.getDate() - (6 - i));
          const iso = day(d);
          const cals = recentLogs.filter((l) => day(l.logged_at)===iso).reduce((s, l) => s + l.calories, 0);
          return { date: iso, label: d.toLocaleDateString("en-US", { weekday: "short" }), cals };
        });
        setWeeklyData(days);
      }

      // Water logs for today
      const { data: waterData } = await supabase
        .from("water_logs")
        .select("ml")
        .eq("user_id", user.id)
        .gte("logged_at", todayStart.toISOString())
        .lte("logged_at", todayEnd.toISOString())
        .limit(100);
      if (waterData) setWaterMl(waterData.reduce((s, r) => s + r.ml, 0));

      // Active supplements
      const { data: suppData } = await supabase
        .from("supplements")
        .select("id, name, dose, timing, active")
        .eq("user_id", user.id)
        .eq("active", true)
        .order("created_at")
        .limit(100);
      if (suppData) setSupplements(suppData);

      if (recentLogs && recentLogs.length > 0) {
        const uniqueDays = new Set(recentLogs.map((l) => day(l.logged_at)));
        if (uniqueDays.size >= 3) {
          setShowInsights(true);
          fetchInsights(user.id);
        }
      }
    };
    load();
  }, [supabase,fetchInsights]);

  const totalCals = logs.reduce((s, m) => s + m.calories, 0);
  const totalProtein = logs.reduce((s, m) => s + m.protein_g, 0);
  const totalCarbs = logs.reduce((s, m) => s + m.carbs_g, 0);
  const totalFat = logs.reduce((s, m) => s + m.fat_g, 0);
  const remaining = targets.calories - totalCals;
  const progress = Math.min((totalCals / targets.calories) * 100, 100);

  const firstName = profile?.display_name?.split(" ")[0] || "there";
  const hour = now?.getHours() ?? 12;
  const greeting = !now ? "Welcome" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const today = now?.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  const totalFiber = logs.reduce((s, m) => s + (m.nutrition_meta?.fiber_g ?? 0), 0);
  const totalSugar = logs.reduce((s, m) => s + (m.nutrition_meta?.sugar_g ?? 0), 0);
  const totalSodium = logs.reduce((s, m) => s + (m.nutrition_meta?.sodium_mg ?? 0), 0);

  const totalVitC = logs.reduce((s, m) => s + (m.nutrition_meta?.vitamin_c_mg ?? 0), 0);
  const totalVitD = logs.reduce((s, m) => s + (m.nutrition_meta?.vitamin_d_mcg ?? 0), 0);
  const totalB12 = logs.reduce((s, m) => s + (m.nutrition_meta?.vitamin_b12_mcg ?? 0), 0);
  const totalCalcium = logs.reduce((s, m) => s + (m.nutrition_meta?.calcium_mg ?? 0), 0);
  const totalIron = logs.reduce((s, m) => s + (m.nutrition_meta?.iron_mg ?? 0), 0);
  const totalPotassium = logs.reduce((s, m) => s + (m.nutrition_meta?.potassium_mg ?? 0), 0);
  const totalMagnesium = logs.reduce((s, m) => s + (m.nutrition_meta?.magnesium_mg ?? 0), 0);
  // Supplement-based adjustments
  const supplementWaterBonus = supplements.filter(s => s.active).reduce((sum, s) => sum + (getSupplementEffect(s.name)?.waterMl ?? 0), 0);
  const supplementVitaminBoost = supplements.filter(s => s.active).reduce((acc, s) => {
    const v = getSupplementEffect(s.name)?.vitamins ?? {};
    return {
      vitamin_c_mg: acc.vitamin_c_mg + (v.vitamin_c_mg ?? 0),
      vitamin_d_mcg: acc.vitamin_d_mcg + (v.vitamin_d_mcg ?? 0),
      vitamin_b12_mcg: acc.vitamin_b12_mcg + (v.vitamin_b12_mcg ?? 0),
      calcium_mg: acc.calcium_mg + (v.calcium_mg ?? 0),
      iron_mg: acc.iron_mg + (v.iron_mg ?? 0),
      potassium_mg: acc.potassium_mg + (v.potassium_mg ?? 0),
      magnesium_mg: acc.magnesium_mg + (v.magnesium_mg ?? 0),
    };
  }, { vitamin_c_mg: 0, vitamin_d_mcg: 0, vitamin_b12_mcg: 0, calcium_mg: 0, iron_mg: 0, potassium_mg: 0, magnesium_mg: 0 });
  const supplementNotes = supplements.filter(s => s.active).flatMap(s => {
    const note = getSupplementEffect(s.name)?.note;
    return note ? [{ name: s.name, note }] : [];
  });

  const hasVitaminData = logs.some((m) => m.nutrition_meta?.vitamin_c_mg != null) || Object.values(supplementVitaminBoost).some(v => v > 0);

  const WATER_GOAL_ML = 2500;
  const adjustedWaterGoal = WATER_GOAL_ML + supplementWaterBonus;
  const waterGlasses = Math.round(waterMl / 250);
  const waterGoalGlasses = Math.round(adjustedWaterGoal / 250);

  const [savingWater,setSavingWater] = useState(false);
  const [waterError,setWaterError] = useState(false);
  const logWater = async (ml: number, custom = false) => {
    if (savingWater || !Number.isInteger(ml) || ml <= 0 || ml > 5000) return;
    setSavingWater(true);
    setWaterError(false);
    try {
      const {data:{user}} = await supabase.auth.getUser();
      if (!user) throw new Error();
      const {error} = await supabase.from("water_logs").insert({user_id:user.id, ml});
      if (error) throw error;
      setWaterMl(prev => prev + ml);
      if (custom) setCustomWaterInput("");
    } catch {
      setWaterError(true);
    } finally {
      setSavingWater(false);
    }
  };
  const macros = [
    {label:"Protein", current:Math.round(totalProtein), goal:targets.protein_g, color:"#b6e59c"},
    {label:"Carbs", current:Math.round(totalCarbs), goal:targets.carbs_g, color:"#e9bb86"},
    {label:"Fat", current:Math.round(totalFat), goal:targets.fat_g, color:"#9ec2d9"},
  ];
  const methods = [["search","Search",Search],["camera","Photo",Camera],["describe","Describe",Text],["manual","Manual",PencilLine]] as const;
  const weeklyMax = Math.max(...weeklyData.map(d => d.cals), targets.calories,1);
  const loggedDays = weeklyData.filter(d => d.cals>0);
  const dailyAverage = loggedDays.length ? Math.round(loggedDays.reduce((sum,d)=>sum+d.cals,0)/loggedDays.length) : 0;
  const number = (n:number) => Math.round(n).toLocaleString("en-US");
  return (
    <div className="today">
      <header>
        <p>{today}{streak > 1 && <span> · {streak}-day streak</span>}</p>
        <h1>{greeting}, <em>{firstName}.</em></h1>
      </header>
      <div className="day-grid">
        <div className="journal">
          <section className="day-summary" aria-label="Today’s nutrition">
            <div className="calorie-dial">
              <div>
                <svg viewBox="0 0 120 120" aria-hidden="true">
                  <circle cx="60" cy="60" r="55" stroke="#ffffff30"/>
                  <circle cx="60" cy="60" r="55" stroke="#b6e59c" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset={100-progress}/>
                </svg>
                <span>Calories</span>
                <strong>{number(totalCals)}</strong>
                <span>of {number(targets.calories)} kcal</span>
              </div>
              <p>{number(Math.abs(remaining))} kcal {remaining < 0 ? "over goal" : "left"}</p>
            </div>
            <div className="nutrients">
              <Link href="/dashboard/macros">Daily targets <ArrowUpRight size={17}/></Link>
              {goalSummary && <Link className="phase-note" href="/dashboard/settings/profile">{goalSummary}</Link>}
              {macros.map(m=><div key={m.label}>
                <p>{m.label}<span><b>{m.current}</b> / {m.goal} g</span></p>
                <div className="meter"><i style={{background:m.color,width:Math.min(100,100*m.current/Math.max(m.goal,1))+"%"}}/></div>
              </div>)}
            </div>
          </section>
          <section className="meals">
            <div className="day-heading"><h2>Today’s meals</h2><Link href="/dashboard/calories">Food log <ArrowRight size={16}/></Link></div>
            {!logs.length && <p className="invitation">What did you have {hour<11?"for breakfast":hour<15?"for lunch":hour<17?"this afternoon":"for dinner"}?</p>}
            <div className="meal-tools">{methods.map(([method,label,Symbol])=>
              <Link key={method} href={"/dashboard/calories?method="+method}><Symbol size={18}/>{label}</Link>
            )}</div>
            {logs.map(m=><Link className="entry" href="/dashboard/calories" key={m.id}>
              <time dateTime={m.logged_at}>{new Date(m.logged_at).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"})}</time>
              <span>{m.name}<small>{Math.round(m.protein_g)} g protein · {Math.round(m.carbs_g)} g carbs · {Math.round(m.fat_g)} g fat</small></span>
              <b>{number(m.calories)} kcal</b><ChevronRight size={16}/>
            </Link>)}
          </section>
          <section className="week">
            <div className="day-heading"><h2>Last seven days</h2><Link href="/dashboard/insights">Insights <ArrowRight size={16}/></Link></div>
            <p>{loggedDays.length > 1
              ? number(dailyAverage)+" kcal on average across "+loggedDays.length+" logged days"
              : loggedDays.length ? "Choose a day to review or add meals." : "Choose a day to add a meal."}</p>
            <div className={dailyAverage ? "week-bars" : "week-bars quiet-week"}>
              {weeklyData.map(d=><Link key={d.date} href={"/dashboard/calories?date="+d.date}
                aria-label={d.date+", "+number(d.cals)+" kcal"} aria-current={d.date===day()?"date":undefined}>
                {dailyAverage>0 && <small>{d.cals ? number(d.cals) : "–"}</small>}
                {dailyAverage ? <div><i style={{height:100*d.cals/weeklyMax+"%"}}/></div> : <b>{Number(d.date.slice(-2))}</b>}{d.label}
              </Link>)}
            </div>
          </section>
          {/* Micronutrients */}
          {(totalFiber > 0 || totalSodium > 0 || totalSugar > 0) && (
            <div className="bg-card border border-border rounded-2xl px-5 py-4">
              <h3 className="font-display font-bold text-text-primary text-xs uppercase tracking-wider mb-3">Fiber, sugar & sodium</h3>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: "Fiber", value: Math.round(totalFiber), unit: "g", goal: 30, color: "#b6e59c" },
                  { label: "Sugar", value: Math.round(totalSugar), unit: "g", goal: 50, color: "#e9bb86" },
                  { label: "Sodium", value: Math.round(totalSodium), unit: "mg", goal: 2300, color: totalSodium > 2300 ? "#ef4444" : "#9ec2d9" },
                ].map((m) => (
                  <div key={m.label} className="text-center">
                    <p className="text-text-muted text-[10px] uppercase tracking-wider mb-1">{m.label}</p>
                    <p className="num font-display font-bold text-lg leading-none" style={{ color: m.color }}>{m.value}<span className="text-text-muted text-xs font-normal ml-0.5">{m.unit}</span></p>
                    <div className="mt-1.5 h-1 bg-canvas rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${Math.min((m.value / m.goal) * 100, 100)}%`, background: m.color }} />
                    </div>
                    <p className="text-text-muted text-[10px] mt-0.5">/ {m.goal}{m.unit}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Vitamins & Minerals */}
          {hasVitaminData && (
            <div className="bg-card border border-border rounded-2xl px-5 py-4">
              <h3 className="font-display font-bold text-text-primary text-xs uppercase tracking-wider mb-4">Vitamins & Minerals</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "Vitamin C", food: Math.round(totalVitC), supp: Math.round(supplementVitaminBoost.vitamin_c_mg), unit: "mg", dv: 90, color: "#e9bb86" },
                  { label: "Vitamin D", food: +totalVitD.toFixed(1), supp: +supplementVitaminBoost.vitamin_d_mcg.toFixed(1), unit: "mcg", dv: 20, color: "#b6e59c" },
                  { label: "Vitamin B12", food: +totalB12.toFixed(1), supp: +supplementVitaminBoost.vitamin_b12_mcg.toFixed(1), unit: "mcg", dv: 2.4, color: "#9ec2d9" },
                  { label: "Calcium", food: Math.round(totalCalcium), supp: Math.round(supplementVitaminBoost.calcium_mg), unit: "mg", dv: 1000, color: "#b6e59c" },
                  { label: "Iron", food: +totalIron.toFixed(1), supp: +supplementVitaminBoost.iron_mg.toFixed(1), unit: "mg", dv: 18, color: "#e9bb86" },
                  { label: "Potassium", food: Math.round(totalPotassium), supp: Math.round(supplementVitaminBoost.potassium_mg), unit: "mg", dv: 4700, color: "#9ec2d9" },
                  { label: "Magnesium", food: Math.round(totalMagnesium), supp: Math.round(supplementVitaminBoost.magnesium_mg), unit: "mg", dv: 420, color: "#b6e59c" },
                ].map((v) => {
                  const total = v.food + v.supp;
                  const foodPct = Math.min(100, (v.food / v.dv) * 100);
                  const suppPct = Math.min(100 - foodPct, (v.supp / v.dv) * 100);
                  const totalPct = Math.min(100, (total / v.dv) * 100);
                  return (
                    <div key={v.label} className="bg-surface border border-border rounded-xl p-3">
                      <p className="text-text-muted text-[10px] uppercase tracking-wider mb-1.5 flex items-center gap-1">
                        {v.label}
                        {v.supp > 0 && <Icon name="pill" className="w-3 h-3 text-lime/60" title="Includes supplement contribution" />}
                      </p>
                      <p className="num font-display font-bold text-base leading-none" style={{ color: v.color }}>
                        {total}<span className="text-text-muted text-[10px] font-normal ml-0.5">{v.unit}</span>
                      </p>
                      <div className="mt-2 h-1 bg-canvas rounded-full overflow-hidden flex">
                        <div className="h-full transition-all" style={{ width: `${foodPct}%`, background: v.color }} />
                        {suppPct > 0 && <div className="h-full transition-all" style={{ width: `${suppPct}%`, background: `${v.color}55` }} />}
                      </div>
                      <p className="text-text-muted text-[10px] mt-1">
                        {Math.round(totalPct)}% DV
                        {v.supp > 0 && <span className="text-text-muted/50 ml-1">(+{v.supp} supp)</span>}
                      </p>
                    </div>
                  );
                })}
              </div>
              <p className="text-text-muted text-[10px] mt-3">Food (solid) + supplements (faded). AI estimates from logged meals.</p>
            </div>
          )}


        </div>
        <div className="extras">
          <Link className="market" href="/dashboard/grocery">
            <Image unoptimized src="/market-tote.webp" alt="" width={580} height={386}/>
            <h2>Weekly<br/>groceries</h2>
            <span>Set a budget <ArrowRight size={18}/></span>
          </Link>
          <section className="water">
            <div className="day-heading"><h2>Water</h2><GlassWater size={23}/></div>
            <p aria-live="polite"><b>{number(waterMl)}</b> / {number(adjustedWaterGoal)} ml</p>
            <div className="meter"><i style={{width:Math.min(100,100*waterMl/adjustedWaterGoal)+"%"}}/></div>
            <small>About {waterGlasses} of {waterGoalGlasses} glasses{supplementWaterBonus>0 && " · Includes supplement adjustments"}</small>
            <div>{[250,500,750].map(ml=><button key={ml} disabled={savingWater} onClick={()=>logWater(ml)}>+{ml} ml</button>)}</div>
            <form onSubmit={e=>{e.preventDefault();logWater(Number(customWaterInput),true)}}>
              <input required aria-label="Custom amount in milliliters" type="number" inputMode="numeric" min="1" max="5000" placeholder="Custom amount (ml)" value={customWaterInput} onChange={e=>setCustomWaterInput(e.target.value)}/>
              <button disabled={savingWater}>Add</button>
            </form>
            {waterError && <p role="alert">Couldn’t save your water. Please try again.</p>}
          </section>
          <nav className="shortcuts" aria-label="More tools">
            <Link href="/dashboard/suggestions"><BookOpen/>Find meal ideas <ChevronRight/></Link>
            <Link href="/dashboard/restaurants"><MapPin/>Explore restaurants <ChevronRight/></Link>
            <Link href="/dashboard/receipts"><ReceiptText/>Scan a receipt <ChevronRight/></Link>
          </nav>
          {/* Supplements */}
          {supplements.length > 0 && (
            <div className="bg-card border border-border rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Icon name="pill" className="w-4 h-4 text-lime" />
                  <h3 className="font-display font-bold text-text-primary text-xs uppercase tracking-wider">Supplements</h3>
                </div>
                <Link href="/dashboard/settings/supplements" className="text-text-muted text-xs hover:text-text-secondary transition-colors">Manage →</Link>
              </div>
              <div className="flex flex-wrap gap-2">
                {supplements.map((s) => (
                  <div key={s.id} className="flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-border rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-lime flex-shrink-0" />
                    <span className="text-text-secondary text-xs font-medium">{s.name}</span>
                    {s.dose && <span className="text-text-muted text-xs">{s.dose}</span>}
                  </div>
                ))}
              </div>
              {supplementNotes.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {supplementNotes.slice(0, 3).map(({ name, note }) => (
                    <div key={name} className="flex gap-2 px-3 py-2 bg-canvas border border-border rounded-xl">
                      <span className="text-lime text-[10px] font-bold flex-shrink-0 mt-0.5">→</span>
                      <p className="text-text-muted text-[10px] leading-relaxed">
                        <span className="text-text-secondary font-medium">{name}:</span> {note}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}


          {/* From your food log */}
          {showInsights && (
            <div className="bg-card border border-border rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-2 h-2 rounded-full bg-lime animate-pulse-slow" />
                <h3 className="font-display font-bold text-text-primary text-xs uppercase tracking-wider">AI Coach</h3>
                <span className="ml-auto text-text-muted text-xs font-mono">7 days</span>
              </div>
              {insightsLoading ? (
                <div className="space-y-3">{[1, 2, 3].map((i) => <div key={i} className="h-14 bg-surface rounded-xl animate-pulse" />)}</div>
              ) : insights ? (
                <div className="space-y-3">
                  {insights.map((insight, i) => (
                    <div key={i} className="flex gap-3 p-3 bg-surface border border-border rounded-xl">
                      <span className="text-lime flex-shrink-0 mt-0.5"><Icon name={INSIGHT_ICONS[insight.type] || "sparkle"} className="w-4 h-4" /></span>
                      <div>
                        <p className="text-text-primary text-xs font-medium mb-0.5">{insight.title}</p>
                        <p className="text-text-secondary text-[11px] leading-relaxed">{insight.body}</p>
                      </div>
                    </div>
                  ))}
                  <button onClick={() => { supabase.auth.getUser().then(({data})=>data.user && fetchInsights(data.user.id,true)); }}
                    className="text-text-muted text-xs hover:text-text-secondary transition-colors">
                    Refresh insights
                  </button>
                </div>
              ) : <Link className="text-sm underline" href="/dashboard/insights">View insights</Link>}
            </div>
          )}

          {tier==="free" && aiRemaining!==null && <Link className="usage" href="/dashboard/settings/billing">
            {aiRemaining} AI request{aiRemaining===1?"":"s"} left this month <span>Explore Pro <ArrowUpRight size={15}/></span>
          </Link>}
        </div>
      </div>
    </div>
  );
}
