import { z } from "zod";
import { grocerySchema } from "./validation";

export const budgetSchema = z.number().int().min(0).max(9999999);
export const groceryOptions = z.object({
  action:z.enum(["generate","chat"]),
  budgetCents:budgetSchema.optional(),
  preferences:z.string().trim().max(500).optional(),
});

// Zero means no limit. Omission on the server retains the legacy profile default.
export function parseBudget(value:string):number | null {
  const raw = value.trim();
  if (!raw) return 0;
  if (!/^(?:[0-9]+(?:\.[0-9]{0,2})?|\.[0-9]{1,2})$/.test(raw)) return null;
  const cents = Math.round(Number(raw)*100);
  return cents > 0 && budgetSchema.safeParse(cents).success ? cents : null;
}
export const usd = (cents:number) => "$"+(cents/100).toFixed(2);

export function estimateCents(prices:number[]) {
  let total=0;
  for (const price of prices) {
    const cents=Math.round(price*100);
    if (!Number.isSafeInteger(cents) || cents<=0 || price!==cents/100) return null;
    total+=cents;
  }
  return total;
}

// Never truncate the list or alter prices independently of the meal plan.
export async function buildWithinBudget(limit:number, generate:(feedback:string)=>Promise<unknown>) {
  let feedback="";
  let over:number|null=null;
  for(let attempt=0; attempt<2; attempt++) {
    const result=grocerySchema.safeParse(await generate(feedback));
    if(result.success){
      const total=estimateCents(result.data.items.map(i=>i.estimated_price));
      if(total!==null) {
        if(!limit || total<=limit) return {plan:result.data,total};
        over=total;
        feedback="The estimate was "+usd(total)+". Rebuild the entire plan under "+usd(limit)+" with fewer distinct ingredients, cheaper swaps and repeated meals. Keep full package prices realistic.";
        continue;
      }
    }
    feedback="Return a complete week and a positive line total in dollars and cents for every item.";
  }
  return {error:over===null ? "Couldn’t price a complete list. Try again."
    : "Couldn’t fit a full week within "+usd(limit)+". Try fewer requests, a different store or a higher limit. Your list is unchanged."};
}
