import {day} from "./day";
import type {ZodType} from "zod";
const keys = ["forage_daily_suggestions","forage_insights"];

export function clearInsights() {
  try {
    for (const key of Object.keys(localStorage))
      if (keys.some(k=>key===k || key.startsWith(k+":"))) localStorage.removeItem(key);
  } catch { /* Storage disabled. */ }
}
export function cached<T>(key:string,schema:ZodType<T>) {
  try {
    keys.forEach(k=>localStorage.removeItem(k));
    const record = JSON.parse(localStorage.getItem(key) || "null");
    if (record?.date===day() && Date.now()-record.ts<86400000)
      return schema.safeParse(record.data).data;
  } catch { /* Ignore corrupt or blocked storage. */ }
}
export function cache(key:string,data:unknown) {
  try { localStorage.setItem(key,JSON.stringify({date:day(),ts:Date.now(),data})); } catch { /* optional */ }
}
