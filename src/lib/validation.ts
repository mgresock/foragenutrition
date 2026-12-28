import {z} from "zod";

const text = z.string().trim().min(1).max(3000);
const amount = z.number().nonnegative().max(1000000);
const tip = z.object({type:text,title:text,body:text});
export const insightSchema = z.object({insights:z.array(tip).min(1).max(10)});
export const suggestionSchema = z.object({
  date_label:text,tips:z.array(tip).min(1).max(15),
  meals:z.array(z.object({
    name:text, desc:text, cost:amount, calories:amount, protein_g:amount,
    carbs_g:amount, fat_g:amount, prep_time:text, ingredients:z.array(text).min(1).max(100),
  })).min(1).max(20),
});
export const receiptSchema = z.object({
  store:text, total:amount, aiInsight:z.string().max(4000).default(""),
  date:z.iso.date().nullish(),
  items:z.array(z.object({name:text,price:z.number(),category:text,healthy:z.boolean().nullable()})).min(1).max(500)
});
export const mealPlanSchema = z.array(z.object({
  day:text,breakfast:text,lunch:text,dinner:text,snack:z.string().nullish().transform(v=>v??undefined),
  approx_calories:amount,approx_protein_g:amount
})).max(14);

export const grocerySchema=z.object({
  items:z.array(z.object({
    name:text,quantity:text,estimated_price:amount,store:text,
    category:z.enum(["Protein","Carbs","Produce","Dairy","Fats","Other"]),
    protein:amount.nullish(),reason:z.string().max(1000).nullish(),
  })).min(1).max(500),
  meal_plan:mealPlanSchema.length(7),
});
