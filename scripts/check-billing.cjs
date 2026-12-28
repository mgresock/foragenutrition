// Exercise the actual route handlers with synthetic, in-memory Stripe and Supabase clients.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

const user = { id: "test", email: "demo@example.test" };
const profile = {id:user.id, stripe_customer_id:null};
let locked=false, failWrite=true, failCancel=false, deleted=false, removed=0;
let subscriptions=[], sessions=[], created=0;
const db = {
  auth: { getUser:async()=>({data:{user}}),admin:{deleteUser:async()=>{deleted=true;return {};}} },
  rpc:async()=>{if(locked)return {data:false};locked=true;return {data:true};},
  storage:{from:()=>{let files=[{id:"1",name:"image.jpg"}];return {
    list:async()=>({data:files}),remove:async()=>{removed++;files=[];return {data:[{}]};}
  };}},
  from:table=>({
    select(){return this;},is(){return this;},
    eq(col,id){
      if (table==="billing_operations"&&col==="owner_token")locked=false;
      if(table==="profiles"&&profile[col]!==id)this.missing=true;
      return this;
    },
    update(fields){this.fields=fields;return this;},delete(){return this;},
    async single(){
      if(this.missing)return {data:null};
      if(this.fields&&failWrite)return {error:{message:"Simulated database error"}};
      Object.assign(profile,this.fields);
      return {data:profile};
    },
  }),
};
const stripe={
  customers:{create:async()=>({id:"new"})},
  prices:{retrieve:async()=>({active:true,currency:"usd",unit_amount:799,recurring:{interval:"month",interval_count:1},id:"price"})},
  subscriptions:{
    list:()=>subscriptions,
    cancel:async()=>{if(failCancel)throw Error();subscriptions=[];},
  },
  checkout:{sessions:{
    list:()=>sessions,
    create:async input=>{
      const session={...input,url:"checkout",id:String(++created)};
      sessions.push(session);
      return session;
    },
    expire:async id=>{sessions=sessions.filter(s=>s.id!==id);},
  }},
  billingPortal:{sessions:{create:async()=>({url:"portal"})}},
  webhooks:{constructEvent:()=>({id:"sample",type:"invoice.paid",data:{object:{customer:"new"}}})},
};
const libs={
  "@/lib/stripe":{getStripe:()=>stripe,STRIPE_PRICES:{monthly:"price"}},
  "@/lib/supabase/server":{createClient:async()=>db},
  "@/lib/supabase/admin":{adminSupabase:db},
};
libs["./stripe"]=libs["@/lib/stripe"];
libs["./supabase/admin"]=libs["@/lib/supabase/admin"];
function load(file){
  const code=ts.transpileModule(fs.readFileSync("src/"+file+".ts","utf8"),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,
  }}).outputText;
  const out={};
  new Function("require","exports",code)(name=>libs[name]||require(name),out);
  return out;
}
libs["@/lib/billing"]=load("lib/billing");
const route=name=>load("app/api/"+name+"/route").POST;
const checkout=route("stripe/checkout"),webhook=route("stripe/webhook"),remove=route("account/delete");
const req={json:async()=>({plan:"monthly",trial:true}),text:async()=>"",headers:new Headers({"stripe-signature":"sample"})};
(async()=>{
  assert.equal((await checkout(req)).status,500);
  assert.equal(created,0);
  failWrite=false;
  assert.equal((await webhook(req)).status,500);
  const results=await Promise.all([checkout(req),checkout(req)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal(sessions[0].subscription_data.trial_period_days,7);
  assert.equal((await checkout(req)).status,200);
  assert.equal(created,1);
  sessions=[];
  const sub={id:"sub",items:{data:[{price:{id:"price"}}]},status:"canceled"};
  subscriptions=[sub];
  assert.equal((await checkout(req)).status,409);
  for(const status of ["trialing","active","past_due","unpaid","paused"]){
    sub.status=status;
    assert.equal((await (await checkout(req)).json()).url,"portal");
    assert.equal((await webhook(req)).status,200);
    assert.equal(profile.subscription_tier,["trialing","active"].includes(status)?"pro":"free");
  }
  sub.status="canceled";
  assert.equal((await webhook(req)).status,200);
  assert.equal(profile.subscription_tier,"free");
  sub.status="active";
  failCancel=true;
  assert.equal((await remove()).status,502);
  assert.equal(removed,0);assert.equal(deleted,false);
  failCancel=false;
  assert.equal((await remove()).status,200);
  assert.equal(removed,3);assert.equal(deleted,true);
  console.log("PASS billing, concurrent requests, subscription sync, and account cleanup");
})().catch(e=>{console.error(e);process.exitCode=1;});
