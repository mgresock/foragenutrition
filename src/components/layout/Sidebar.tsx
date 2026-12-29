"use client";

import {useEffect,useRef} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {House,ChartNoAxesCombined,Utensils,ShoppingBasket,Users,Settings2,Calculator,ReceiptText,MapPin,Pill,BookOpen,Menu,X,ChevronRight,Plus} from "lucide-react";
import {ForageLogo} from "@/components/brand/ForageLogo";
import {AddFood} from "@/components/layout/AddFood";
import {UserAvatar} from "@/components/ui/UserAvatar";
import {createClient} from "@/lib/supabase/client";
import {userZone} from "@/lib/day";
import {clearInsights} from "@/lib/insight-cache";

const groups=[
  ["Daily",[["","Overview",House],["/calories","Food log",Utensils],["/grocery","Groceries",ShoppingBasket],["/insights","Insights",ChartNoAxesCombined]]],
  ["Planning",[["/suggestions","Meal ideas",BookOpen],["/macros","Macro calculator",Calculator],["/restaurants","Restaurants",MapPin],["/receipts","Receipts",ReceiptText],["/settings/supplements","Supplements",Pill]]],
  ["Account",[["/social","Friends",Users],["/settings","Settings",Settings2]]],
] as const;

type Profile={display_name:string;avatar_url:string|null}|null;

export function Sidebar({initialProfile:profile}:{initialProfile?:Profile}) {
  const path=usePathname();
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const db=createClient();
    const {data}=db.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")clearInsights();});
    (async()=>{
      const {data:{user}}=await db.auth.getUser();
      if(!user)return;
      const zone=userZone();
      const {data}=await db.from("onboarding").select("time_zone").eq("user_id",user.id).single();
      if(data && data.time_zone!==zone) await db.from("onboarding").update({time_zone:zone}).eq("user_id",user.id);
    })();
    return ()=>data.subscription.unsubscribe();
  },[]);
  useEffect(()=>dialog.current?.close(),[path]);
  const close=()=>dialog.current?.close();
  const menu=<nav className="sections" aria-label="All sections">{groups.map(([title,links])=>
    <div key={title}><p>{title}</p>{links.map(([route,label,Icon])=>{
      const href="/dashboard"+route;
      const active=path===href || (route==="/settings" && path.startsWith(href+"/") && !path.endsWith("/supplements"));
      return <Link key={route} href={href} onClick={close} aria-current={active?"page":undefined}><Icon size={18} strokeWidth={1.75}/>{label}{active&&<i/>}</Link>;
    })}</div>
  )}</nav>;
  // Insights stays in the menu; the middle of the tab bar is the add button
  const dock=groups[0][1].slice(0,3);
  const tab=([route,label,Icon]:typeof dock[number])=><Link key={route} href={"/dashboard"+route} aria-current={path==="/dashboard"+route?"page":undefined}><Icon size={21}/>{label}</Link>;
  return <>
    <aside className="rail hidden lg:flex">
      <Link href="/dashboard" className="pl-3"><ForageLogo size={32}/></Link>
      <Link className="add-food" href="/dashboard/calories?method=search"><Plus size={19}/>Log a meal</Link>
      {menu}
      <Link href="/dashboard/settings/profile" className="person"><UserAvatar src={profile?.avatar_url} size={34}/><span className="truncate">{profile?.display_name||"Profile"}</span><ChevronRight size={16}/></Link>
    </aside>
    <div className="topbar lg:hidden"><Link href="/dashboard"><ForageLogo size={25}/></Link>
      <Link href="/dashboard/settings" aria-label="Settings"><UserAvatar src={profile?.avatar_url} size={30}/></Link></div>
    <AddFood>{add=><nav aria-label="Quick navigation" className="dock lg:hidden">
      {dock.slice(0,2).map(tab)}
      {add}
      {dock.slice(2).map(tab)}
      <button aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}><Menu size={21}/>More</button>
    </nav>}</AddFood>
    <dialog ref={dialog} className="drawer" aria-label="Menu" onClick={e=>{if(e.target===dialog.current)close()}}>
      <div><button aria-label="Close navigation" className="float-right p-2" onClick={close}><X/></button>{menu}</div>
    </dialog>
  </>;
}
