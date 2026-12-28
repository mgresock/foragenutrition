"use client";

export default function GlobalError({reset}:{reset:()=>void}) {
  return <html lang="en"><body style={{background:"#101510",color:"#f6f7ed",fontFamily:"sans-serif",padding:"10vw"}}>
    <h1>Forage couldn’t load this page.</h1>
    <button style={{padding:"12px 22px",background:"#c1f56c",borderRadius:30,border:0}} onClick={reset}>Try again</button>
  </body></html>;
}
