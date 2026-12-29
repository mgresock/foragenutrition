"use client";
import {shrinkImage} from "@/lib/image";
import {clearInsights} from "@/lib/insight-cache";
import {kgToLb,lbToKg,metricToInputs} from "@/lib/units";
import {resetTargets,withGoal,goalFromGoals,ACTIVITY_OPTIONS,GOAL_OPTIONS} from "@/lib/nutrition";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { ForageSpinner } from "@/components/ui/ForageSpinner";
import { UserAvatar } from "@/components/ui/UserAvatar";

type Unit = "imperial" | "metric";

interface ProfileFormProps {
  userId: string;
  initialProfile: { display_name: string; avatar_url: string | null };
  initialOnboarding: {
    age: number | null;
    sex: string;
    height_cm: number | null;
    weight_kg: number | null;
    target_weight_kg: number|null;
    goals:string[];
    activity_level:string;
    unit_pref: Unit;
  };
}

export function ProfileForm({ userId, initialProfile, initialOnboarding }: ProfileFormProps) {
  const router = useRouter();
  const supabase = createClient();

  const { unit_pref, height_cm, weight_kg } = initialOnboarding;
  const initUnit: Unit = unit_pref ?? "imperial";

  const initial = metricToInputs(weight_kg,height_cm,initUnit);
  const displayWeight=(kg:number|null,u:Unit)=>kg===null?"":String(Math.round((u==="imperial"?kgToLb(kg):kg)*10)/10);
  // Preserve the exact metric amounts behind rounded unit labels.
  const [source,setSource]=useState({height:height_cm,weight:weight_kg,target:initialOnboarding.target_weight_kg});
  const [unit, setUnit] = useState<Unit>(initUnit);
  const [age, setAge] = useState(initialOnboarding.age?.toString() ?? "");
  const [heightFt, setHeightFt] = useState(initial.heightFt);
  const [heightIn, setHeightIn] = useState(initial.heightIn);
  const [heightCm, setHeightCm] = useState(initial.heightCm);
  const [weight, setWeight] = useState(displayWeight(weight_kg,unit));
  const [target,setTarget]=useState(displayWeight(initialOnboarding.target_weight_kg,unit));
  const [activity,setActivity]=useState(initialOnboarding.activity_level);
  const [phase,setPhase]=useState(goalFromGoals(initialOnboarding.goals));
  const [sex, setSex] = useState(initialOnboarding.sex.replace(/^(male|female)$/i,s=>s[0].toUpperCase()+s.slice(1).toLowerCase()));
  const [displayName, setDisplayName] = useState(initialProfile.display_name ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialProfile.avatar_url);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const toHeightCm = () => {
    if (unit === "metric") return parseFloat(heightCm);
    return Math.round((parseFloat(heightFt) * 30.48) + (parseFloat(heightIn || "0") * 2.54));
  };

  const toKg=(v:string,original:number|null)=>{
    if(!v.trim()) return null;
    if(original!==null && displayWeight(original,unit)===v) return original;
    return unit==="metric"?Number(v):Math.round(lbToKg(Number(v))*1000)/1000;
  };
  const currentKg=toKg(weight,source.weight);
  const targetKg=toKg(target,source.target);
  const unitLabel=unit==="metric"?"kg":"lb";
  const currentHeight=()=>{
    const init=metricToInputs(null,source.height,unit);
    return source.height && heightFt===init.heightFt && heightIn===init.heightIn && heightCm===init.heightCm ? source.height : toHeightCm();
  };
  const switchUnit=(next:Unit)=>{
    if (unit===next) return;
    const cm=currentHeight();
    setSource({height:cm>0?cm:null,weight:currentKg,target:targetKg});
    const h=metricToInputs(null,cm>0?cm:null,next);
    setHeightFt(h.heightFt);setHeightIn(h.heightIn);setHeightCm(h.heightCm);
    setWeight(displayWeight(currentKg,next));
    setTarget(displayWeight(targetKg,next));
    setUnit(next);
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarUploading(true);
    setError("");

    const image=await shrinkImage(file).catch(()=>file);
    if(!["image/jpeg","image/webp","image/png","image/gif"].includes(image.type)||image.size>5242880) {
      setError("Use a JPEG, PNG, WebP or GIF up to 5 MB.");setAvatarUploading(false);return;
    }
    const path = userId+"/avatar."+image.type.split("/")[1];
    const {error:upErr} = await supabase.storage.from("avatars").upload(path,image,{upsert:true});
    if (upErr) { setError("Avatar upload failed: " + upErr.message); setAvatarUploading(false); return; }

    const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(path);
    const publicUrl = urlData.publicUrl + `?t=${Date.now()}`;

    const { error: profErr } = await supabase.from("profiles").update({ avatar_url: publicUrl }).eq("id", userId);
    if (profErr) { setError("Profile update failed: " + profErr.message); }
    else { setAvatarUrl(publicUrl); router.refresh(); }
    setAvatarUploading(false);
  };

  const handleSave = async () => {
    setLoading(true);
    setError("");
    setSaved(false);

    if(!currentKg || [currentKg,targetKg].some(v=>v!==null && (!Number.isFinite(v) || v<35 || v>250))) {
      setError(unit==="metric"?"Enter weights between 35 and 250 kg.":"Enter weights between 77.2 and 551.1 lb.");
      setLoading(false);return;
    }
    if(!Number.isInteger(Number(age)) || +age<13 || +age>100 || !(currentHeight()>=120 && currentHeight()<=230)) {
      setError("Check your age and height before saving.");setLoading(false);return;
    }
    if (displayName.trim()) {
      const {error}=await supabase.from("profiles").update({display_name:displayName.trim()}).eq("id",userId).select("id").single();
      if(error){setError("Could not save your name.");setLoading(false);return;}
    }

    const { error: obErr } = await supabase.from("onboarding").upsert({
      user_id: userId,
      ...resetTargets, age: parseInt(age),
      sex,
      height_cm: currentHeight(),
      weight_kg: currentKg,
      target_weight_kg:targetKg,
      goals:withGoal(initialOnboarding.goals,phase),
      activity_level:activity,
      unit_pref: unit,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });

    if (obErr) { setError(obErr.message); setLoading(false); return; }
    clearInsights();
    if (Math.abs(currentKg-(weight_kg??0))>0.001) {
      await supabase.from("weight_logs").insert({user_id:userId,weight_kg:currentKg});
    }
    const response=await fetch("/api/recompute-targets",{method:"POST"}).catch(()=>null);
    if(!response?.ok){setError("Changes saved. Retry to refresh your targets.");setLoading(false);return;}
    setSaved(true);
    setLoading(false);
    router.refresh();
  };

  const isValid = age && (unit === "imperial" ? heightFt : heightCm) && weight && sex;

  return (
    <div className="px-6 py-8 pb-24 lg:pb-8 max-w-lg">
      <div className="mb-8">
        <Link href="/dashboard/settings" className="text-text-muted text-sm hover:text-text-secondary transition-colors mb-4 inline-block">← Settings</Link>
        <h1 className="font-display font-black text-3xl text-text-primary">Body Settings</h1>
        <p className="text-text-secondary mt-1">Your phase sets your calorie and macro targets across Forage.</p>
      </div>

      <div className="space-y-5" onChange={()=>setSaved(false)} onClickCapture={()=>setSaved(false)}>
        <div className="flex bg-surface border border-border rounded-xl p-1 w-fit">
          {(["imperial", "metric"] as Unit[]).map((u) => (
            <button key={u} aria-pressed={unit===u} onClick={() => switchUnit(u)}
              className={`px-5 py-2 rounded-lg text-sm font-medium capitalize transition-all ${unit === u ? "bg-lime text-canvas font-semibold" : "text-text-secondary hover:text-text-primary"}`}>
              {u}
            </button>
          ))}
        </div>


        <Field label="Phase">
          <div className="grid grid-cols-3 gap-2">
            {GOAL_OPTIONS.map(({key,label})=><button key={key} aria-pressed={key===phase} onClick={()=>setPhase(key)}
              className={"py-3 rounded-xl border font-medium text-sm "+(key===phase?"bg-lime/10 border-lime text-lime":"bg-card border-border")}>{key==="bulk"?"Bulk":label}</button>)}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Current weight"><NumberInput label="Current weight" value={weight} onChange={setWeight} placeholder="Weight" suffix={unitLabel}/></Field>
          <Field label="Target weight"><NumberInput label="Target weight" value={target} onChange={setTarget} placeholder="Optional" suffix={unitLabel}/></Field>
        </div>
        <p className="text-sm text-text-muted">{target && weight
          ? (+weight===+target ? "At your target weight." : Math.round(Math.abs(+weight- +target)*10)/10+" "+unitLabel+" "+(+weight>+target?"above":"below")+" your target.")
          : "Target weight is optional. You can change your phase at any time."}</p>
        <Field label="Activity level">
          <select className="w-full rounded-xl border border-border bg-surface p-3 text-sm" aria-label="Activity level" value={activity} onChange={e=>setActivity(e.target.value)}>
            {ACTIVITY_OPTIONS.map(a=><option key={a.key} value={a.key}>{a.label} · {a.desc}</option>)}
          </select>
        </Field>
        {/* Avatar upload */}
        <div className="flex items-center gap-5 p-4 bg-card border border-border rounded-2xl">
          <button aria-label="Upload profile photo" disabled={avatarUploading} onClick={() => fileInputRef.current?.click()} className="relative flex-shrink-0 group">
            <UserAvatar src={avatarUrl} size={80} className="ring-4 ring-border group-hover:ring-lime/30 transition-all" />
            <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 20 20">
                <path d="M10 3v10M6 7l4-4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M3 17h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
            {avatarUploading && (
              <div className="absolute inset-0 rounded-full bg-black/60 flex items-center justify-center">
                <ForageSpinner size={20} onLight />
              </div>
            )}
          </button>
          <div>
            <div className="text-text-primary font-medium text-sm">Profile Photo</div>
            <div className="text-text-muted text-xs mt-0.5">Anyone with the photo link can view it.</div>
            <button onClick={() => fileInputRef.current?.click()} className="mt-2 text-xs text-lime hover:underline">Change photo</button>
          </div>
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
        </div>

        {/* Display name */}
        <Field label="Display Name">
          <input
            aria-label="Display name" value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your name"
            className="w-full bg-surface border border-border rounded-xl px-4 py-3 text-text-primary placeholder-text-muted text-sm focus:outline-none focus:border-lime/50 transition-all"
          />
        </Field>

        <Field label="Age">
          <NumberInput label="Age" value={age} onChange={setAge} placeholder="25" suffix="yrs" />
        </Field>

        <Field label="Biological Sex">
          <div className="flex gap-3 flex-wrap">
            {["Male", "Female", "Prefer not to say"].map((s) => (
              <button key={s} onClick={() => setSex(s)}
                className={`px-4 py-2.5 rounded-xl text-sm border transition-all ${sex === s ? "bg-lime/10 border-lime/40 text-lime font-medium" : "bg-surface border-border text-text-secondary hover:border-border-bright"}`}>
                {s}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Height">
          {unit === "imperial" ? (
            <div className="flex gap-3">
              <div className="flex-1"><NumberInput value={heightFt} onChange={setHeightFt} placeholder="5" suffix="ft" /></div>
              <div className="flex-1"><NumberInput value={heightIn} onChange={setHeightIn} placeholder="10" suffix="in" /></div>
            </div>
          ) : (
            <NumberInput value={heightCm} onChange={setHeightCm} placeholder="178" suffix="cm" />
          )}
        </Field>



        {error && <p role="alert" className="text-red-400 text-sm bg-red-400/10 border border-red-400/20 rounded-lg px-4 py-2">{error}</p>}
        {saved && <p role="status" className="text-lime text-sm bg-lime/10 border border-lime/20 rounded-lg px-4 py-2">Saved successfully.</p>}

        {!isValid && <p className="text-sm text-text-muted">Enter your age, height and current weight, then select a sex option to save.</p>}
        <button onClick={handleSave} disabled={!isValid || loading}
          className="w-full bg-lime text-canvas font-display font-bold py-4 rounded-xl uppercase tracking-wider hover:bg-lime-glow transition-all shadow-lime-sm disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2">
          {loading ? <><ForageSpinner size={16} onLight />Saving...</> : "Save Changes"}
        </button>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline gap-2 mb-2">
        <label className="text-xs text-text-secondary uppercase tracking-wider">{label}</label>
        {hint && <span className="text-text-muted text-xs">— {hint}</span>}
      </div>
      {children}
    </div>
  );
}

function NumberInput({ label,value, onChange, placeholder, suffix }: { label?:string;value: string; onChange: (v: string) => void; placeholder: string; suffix?: string }) {
  return (
    <div className="relative">
      <input type="number" step="any" aria-label={label||suffix} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="w-full bg-surface border border-border rounded-xl pl-3 py-3 text-text-primary placeholder-text-muted text-sm focus:outline-none focus:border-lime/50 transition-all num pr-9" />
      {suffix && <span className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted text-xs font-mono">{suffix}</span>}
    </div>
  );
}
