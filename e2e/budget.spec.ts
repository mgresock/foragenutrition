import {test,expect} from "@playwright/test";
import {parseBudget,estimateCents,buildWithinBudget,groceryOptions} from "../src/lib/grocery-budget";

const week=(prices:number[])=>({
  items:prices.map((estimated_price,i)=>({name:"Food "+i,store:"Market",category:"Other",quantity:"1 bag",estimated_price})),
  meal_plan:Array.from({length:7},(_,i)=>({day:String(i),breakfast:"Oats",lunch:"Rice",dinner:"Pasta",approx_calories:2000,approx_protein_g:110}))
});
test("grocery limits distinguish no limit from invalid or sub-cent amounts",()=>{
  expect(parseBudget("")).toBe(0);
  expect(parseBudget("35.99")).toBe(3599);
  for(const bad of ["0","-5","1.001","Infinity","1e4","100000"]) expect(parseBudget(bad)).toBeNull();
  expect(groceryOptions.safeParse({action:"generate",budgetCents:1.5}).success).toBe(false);
  expect(estimateCents([0.1,0.2,8.05])).toBe(835);
  expect(estimateCents([0,5])).toBeNull();
});
test("one cent above the limit triggers a single full-plan retry",async()=>{
  const calls:string[]=[];
  const result=await buildWithinBudget(5000,async feedback=>{
    calls.push(feedback);
    return week(calls.length===1?[49,1.01]:[49,1]);
  });
  expect(calls).toHaveLength(2);
  expect(calls[1]).toContain("$50.01");
  expect(result.total).toBe(5000);
  expect(result.plan?.items).toHaveLength(2);
});
test("reject over-budget, unpriced and partial plans without dropping items",async()=>{
  for(const invalid of [week([16,5]),week([0,5]),week([5.125]),{items:[]}]){
    let calls=0;
    const result=await buildWithinBudget(2000,async()=>{calls++;return invalid});
    expect(calls).toBe(2);
    expect(result.plan).toBeUndefined();
    expect(result.error).toBeTruthy();
  }
  expect((await buildWithinBudget(0,async()=>week([75]))).total).toBe(7500);
});
