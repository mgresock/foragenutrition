import {test,expect} from "@playwright/test";
import {day,shiftDay} from "../src/lib/day";
import {normalizeGoals,goalFromGoals,toggleGoal,withGoal,computeTargets} from "../src/lib/nutrition";
import {receiptSchema,suggestionSchema,grocerySchema} from "../src/lib/validation";

test("primary goal survives additional preferences and deliberate changes",()=>{
  for(const [legacy,id,goal] of [["lose","fat_loss","cut"],["gain","muscle_gain","bulk"],["maintain","maintain","maintain"]]){
    const goals=toggleGoal(normalizeGoals([legacy]),"eat_healthier");
    expect(goals).toEqual([id,"eat_healthier"]);
    expect(goalFromGoals(goals)).toBe(goal);
    expect(computeTargets({goal:goalFromGoals(goals)})).toEqual(computeTargets({goal:goalFromGoals(legacy)}));
    expect(withGoal(goals,"bulk")).toEqual(["muscle_gain","eat_healthier"]);
  }
  for(const id of ["performance","save_money","general_wellness","medical","eat_healthier"])
    expect(goalFromGoals([id])).toBe("maintain");
});

test("local day for a late dinner and DST",()=>{
  const zone="America/New_York";
  expect(day("2026-12-27T17:00:00Z",zone)).toBe(day("2026-12-28T02:00:00Z",zone));
  expect(day("2026-12-28T05:00:00Z",zone)).toBe("2026-12-28");
  expect(shiftDay("2026-03-09",-1)).toBe("2026-03-08");
  expect(shiftDay("2026-01-01",-1)).toBe("2025-12-31");
});

test("reject partial generated records before display or save",()=>{
  expect(suggestionSchema.safeParse({tips:[{}]}).success).toBe(false);
  expect(receiptSchema.safeParse({}).success).toBe(false);
  expect(grocerySchema.safeParse({items:[],meal_plan:[]}).success).toBe(false);
  expect(receiptSchema.safeParse({store:"Sample",total:5,items:[{name:"Rice",price:5,healthy:null,category:"Carbs"}]}).success).toBe(true);
});

test("interactive meal, shopping and food log demos work on a phone",async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  await page.getByLabel("Inspect Avocado").click();
  await expect(page.getByLabel("Next ingredient")).toContainText("Avocado");
  await page.getByLabel("More meals").click();
  await expect(page.getByText("$22.40",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:/Grilled chicken/}).last().click();
  await expect(page.getByText(/Example list · 1/)).toBeVisible();
  await page.getByText("Log harvest bowl").click();
  await expect(page.getByText("1750",{exact:true})).toBeVisible();
  await page.getByText("Yearly",{exact:true}).click();
  await expect(page.getByText("$69.99",{exact:false})).toBeVisible();
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(375);
});
