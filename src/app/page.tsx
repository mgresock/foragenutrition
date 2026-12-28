"use client";

import {useEffect,useRef,useState} from "react";
import Image from "next/image";
import Link from "next/link";
import {ArrowDown,ArrowUpRight,ArrowRight,Minus,Plus,Pause,Play,X,Check,RotateCcw} from "lucide-react";
import {AuthForm} from "@/components/auth/AuthForm";
import {ForageLogo} from "@/components/brand/ForageLogo";
import "./home.css";

const ingredients = [
  {name:"Grilled chicken",amount:"140 g",cost:2.15,kcal:232,protein:43,x:36,y:48},
  {name:"Cilantro rice",amount:"1 cup",cost:.42,kcal:205,protein:4,x:31,y:22},
  {name:"Avocado",amount:"½ fruit",cost:.78,kcal:120,protein:2,x:76,y:29},
  {name:"Kale & onion",amount:"1 cup",cost:.59,kcal:35,protein:2,x:70,y:70},
  {name:"Roast tomatoes",amount:"½ cup",cost:.54,kcal:32,protein:1,x:27,y:78},
];

function Bowl({selected,select}:{selected:number,select:(i:number)=>void}) {
  const [paused,pause]=useState(false);
  const food=ingredients[selected];
  const plate=useRef<HTMLDivElement>(null);
  function move(x:number,y:number) {
    const el=plate.current;
    if(!el)return;
    el.style.setProperty("--mx",x+"px");
    el.style.setProperty("--my",y+"px");
  }
  return <div className={"plating"+(paused?" held":"")} onPointerMove={e=>{
    if(paused||e.pointerType!=="mouse")return;
    const b=e.currentTarget.getBoundingClientRect();
    move(22*((e.clientX-b.left)/b.width-.5),22*((e.clientY-b.top)/b.height-.5));
  }} onPointerLeave={()=>move(0,0)}>
    <svg className="contours" viewBox="0 0 600 600" aria-hidden="true">
      {Array.from({length:26},(_,i)=><path key={i} transform={"translate(300 300) scale("+(1+i*.031)+") rotate("+(i*2)+")"} d="M-258 -62C-240 -186 -145 -249 -54 -254S180 -277 242 -116 225 170 93 236 -118 242 -193 176 -284 63 -258 -62Z" />)}
    </svg>
    <div className="bowl" ref={plate}>
      <div className="orbit"/>
      <Image src="/harvest.webp" alt="Grilled chicken and rice bowl with avocado, lime, kale and roasted tomatoes" width={1254} height={1254} priority unoptimized draggable={false}/>
      {ingredients.map(({name,x,y},i)=><button key={name} aria-label={"Inspect "+name} aria-pressed={i===selected} className="spot" style={{left:x+"%",top:y+"%"}} onFocus={()=>select(i)} onPointerEnter={()=>select(i)} onClick={()=>select(i)}><span/></button>)}
      <button className="specimen" aria-label="Next ingredient" onClick={()=>select((selected+1)%ingredients.length)}>
        <span key={food.name} aria-live="polite"><strong>{food.name}</strong><small>{food.amount} · {food.protein} g protein · ${food.cost.toFixed(2)}</small></span>
        <ArrowRight size={18}/>
      </button>
    </div>
    <button className="motion-toggle" aria-label={paused?"Play motion":"Pause motion"} onClick={()=>{move(0,0);pause(!paused)}}>{paused?<Play size={14}/>:<Pause size={14}/>}</button>
  </div>;
}

function Bench() {
  const [portions,setPortions]=useState(4);
  const [done,setDone]=useState<number[]>([]);
  const sum=ingredients.reduce((n,row)=>n+row.cost,0);
  return <section id="plan" className="paper">
    <div className="wrap bench" data-rise="">
      <div>
        <p className="serial">01 &nbsp; / &nbsp; The grocery list</p>
        <h2>One bowl.<br/>All week.</h2>
        <p className="intro">Set a grocery budget, pick your stores and build a meal plan around your goals. Check off ingredients as you shop.</p>
        <div className="adjust"><span>Meals to prep</span><button aria-label="Fewer meals" onClick={()=>setPortions(portions-1)} disabled={portions===1}><Minus/></button>
          <strong>{portions}</strong><button aria-label="More meals" onClick={()=>setPortions(portions+1)} disabled={portions===7}><Plus/></button></div>
      </div>
      <div className="ticket">
        <div className="serial spread">Example list · {done.length} / 5 <button aria-label="Reset checklist" onClick={()=>setDone([])}><RotateCcw size={17}/></button></div>
        <h3>Chicken harvest bowl</h3>
        {ingredients.map((row,i)=><button className="line-item" key={row.name} aria-pressed={done.includes(i)} onClick={()=>setDone(done.includes(i)?done.filter(x=>x!==i):[...done,i])}>
          <span>{done.includes(i)&&<Check size={16}/>}</span><b>{row.name}</b><small>{portions} × {row.amount}</small><em>${(row.cost*portions).toFixed(2)}</em>
        </button>)}
        <div className="spread total"><span>Estimated total</span><strong key={portions} aria-live="polite">${(sum*portions).toFixed(2)}</strong></div>
        <p>Sample prices per portion. Store prices and package sizes vary.</p>
      </div>
    </div>
  </section>;
}

function LogDemo() {
  const [logged,toggle]=useState(false);
  const values=[["Calories",1126,624,2200,"kcal"],["Protein",76,52,155,"g"],["Meals",2,1,4,""]] as const;
  return <section className="wrap bench log-demo" data-rise="">
    <div><p className="serial">02 &nbsp; / &nbsp; The food log</p><h2>See what<br/>adds up.</h2>
      <p className="intro">Log a meal by photo, barcode or hand. See how it fits your day, then follow your progress through the week.</p>
    </div>
    <div className="sample-log">
      <p className="serial spread">Sample day <span>Lunch</span></p>
      {values.map(([name,start,delta,target,unit])=>{
        const n=start+(logged?delta:0);
        return <div className="measure" key={name}><div className="spread">{name}<span><b>{n}</b> / {target} {unit}</span></div><div><i style={{width:100*n/target+"%"}}/></div></div>;
      })}
      <button aria-pressed={logged} className="spread" onClick={()=>toggle(!logged)}>{logged?"Remove harvest bowl":"Log harvest bowl"}{logged?<Minus/>:<Plus/>}</button>
    </div>
  </section>;
}

export default function Home() {
  const [selected,select]=useState(0);
  const [annual,setAnnual]=useState(false);
  const [mode,setMode]=useState<"signin"|"signup">("signin");
  const dialog=useRef<HTMLDialogElement>(null);
  function open(next:"signin"|"signup") {
    setMode(next);
    dialog.current?.showModal();
  }
  useEffect(()=>{
    if(location.hash==="#signin" || location.search.includes("error="))open("signin");
    if(!window.IntersectionObserver)return;
    const observer=new IntersectionObserver(entries=>entries.forEach(e=>{
      if(e.isIntersecting){e.target.classList.add("arrived");observer.unobserve(e.target);}
    }),{threshold:.12});
    document.querySelectorAll("[data-rise]").forEach(el=>observer.observe(el));
    return ()=>observer.disconnect();
  },[]);
  const start=()=>open("signup");
  return <main className="home" id="top">
    <a href="#plan" className="skip-link">Skip to interactive demo</a>
    <header className="mast"><div className="wrap spread">
      <a href="#top" aria-label="Forage home"><ForageLogo size={34}/></a>
      <nav><a href="#plan">How it works</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a></nav>
      <div><button onClick={()=>open("signin")}>Sign in</button><button className="cta" onClick={start}>Start free <ArrowUpRight size={17}/></button></div>
    </div></header>
    <div className="first">
      <div className="wrap hero">
        <div className="pitch">
          <p className="serial"><i/> Nutrition &amp; grocery planning</p>
          <h1><span>Eat well.</span><span>Spend less.</span></h1>
          <p className="intro">Turn your nutrition goals into meals you can afford. Plan your groceries, log your food and track your macros in one place.</p>
          <div className="actions"><button className="cta" onClick={start}>Get started free <ArrowRight size={19}/></button><a href="#plan"><ArrowDown size={17}/> Try the demo</a></div>
        </div>
        <Bowl selected={selected} select={select}/>
      </div>
      <div className="wrap readout">
        <div><small className="serial">Example meal &nbsp; / &nbsp; 01</small><b>Chicken harvest bowl</b></div>
        {[["Energy","624","kcal"],["Protein","52","g"],["Carbs","68","g"],["Fat","16","g"],["Est. cost","$4.48",""]].map(([label,value,unit])=><div key={label}><small className="serial">{label}</small><strong>{value}<em>{unit}</em></strong></div>)}
      </div>
    </div>
    <Bench/>
    <LogDemo/>
    <section id="pricing"><div className="wrap" data-rise="">
      <div className="spread price-head"><div><p className="serial">03 &nbsp; / &nbsp; Pricing</p><h2>Pick a plan.</h2></div>
        <div className="switch">{["Monthly","Yearly"].map((x,i)=><button key={x} aria-pressed={annual===!!i} onClick={()=>setAnnual(!!i)}>{x}</button>)}</div>
      </div>
      <div className="plans">
        <article><h3>Forage Free</h3><strong>$0</strong><p>Meal logging, macro targets and 15 AI requests per month. No card needed.</p>
          <button onClick={start}>Create free account <ArrowUpRight/></button></article>
        <article><h3>Forage Pro</h3><strong>{annual?"$69.99":"$7.99"} <small>/ {annual?"year":"month"}</small></strong><p>Unlimited AI requests for meal ideas, photo logs and grocery plans. New subscribers can try Pro free for 7 days.</p>
          <button onClick={start}>Sign up to explore Pro <ArrowUpRight/></button></article>
      </div>
    </div></section>
    <section id="faq" className="wrap questions" data-rise=""><h2>FAQs</h2><div>
      {[
        ["Do I need a subscription?","You can keep using Free. If you want more AI requests, open Plan & Billing in Settings to choose a Pro plan."],
        ["How are prices calculated?","Grocery plans use estimated prices. Scan your receipts to compare your actual spending with your budget."],
        ["Can I change my goals?","Yes. Update your goals or body stats in Settings, or use the macro calculator to apply a new target."],
        ["How accurate are photo logs?","Photo estimates can miss ingredients or get portions wrong. Check the numbers and edit your log when needed. For medical or allergy decisions, verify labels and consult a qualified professional."],
      ].map(([q,a])=><details key={q}><summary>{q}<Plus/></summary><p>{a}</p></details>)}
    </div></section>
    <footer className="wrap spread"><ForageLogo/><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><a href="#top">Back to top ↑</a></footer>
    <dialog className="auth-panel" ref={dialog} aria-labelledby="auth-title" onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
      <div><div className="spread"><ForageLogo size={26}/><button aria-label="Close" onClick={()=>dialog.current?.close()}><X/></button></div>
        <h2 id="auth-title">{mode==="signin"?"Welcome back.":"Start foraging."}</h2>
        <AuthForm mode={mode} key={mode}/>
        <p className="mt-6 text-sm text-center text-text-secondary">{mode==="signin"?"New to Forage?":"Already a member?"} <button className="text-lime" onClick={()=>setMode(mode==="signup"?"signin":"signup")}>{mode==="signin"?"Sign Up":"Sign In"}</button></p>
        {mode==="signup"&&<p className="text-xs text-text-muted text-center mt-4">By signing up you agree to our <Link className="underline" href="/terms">Terms</Link> and <Link className="underline" href="/privacy">Privacy Policy</Link>.</p>}
      </div>
    </dialog>
  </main>;
}
