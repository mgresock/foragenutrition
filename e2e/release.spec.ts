import {test,expect} from "@playwright/test";
import {day,shiftDay} from "../src/lib/day";
import {normalizeGoals,goalFromGoals,toggleGoal,withGoal,computeTargets} from "../src/lib/nutrition";
import {adjustPortions} from "../src/lib/portions";
import {CHAINS,applyMenu,chainsIn,menuNames} from "../src/lib/restaurants";
import {correctionNotes} from "../src/lib/corrections";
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

test("photo portions rescale from the original estimate",()=>{
  const meal={name:"Bowl",calories:500,protein_g:50,carbs_g:45,fat_g:14,nutrition_meta:{fiber_g:4,saturated_fat_g:3,sodium_mg:600,components:[
    {name:"Chicken",amount:"6 oz (~170g)",grams:170,calories:280,protein_g:46,carbs_g:0,fat_g:0},
    {name:"Rice",amount:"1 cup",grams:160,calories:96,protein_g:4,carbs_g:45,fat_g:0},
    {name:"Oil",amount:"1 tbsp",grams:14,calories:124,protein_g:0,carbs_g:0,fat_g:14},
  ]}};
  expect(adjustPortions(meal,[undefined,"160"])).toBe(meal);
  const more=adjustPortions(meal,["340"]);
  expect(more).toMatchObject({calories:780,protein_g:96,carbs_g:45,fat_g:14});
  expect(more.nutrition_meta.components[0]).toMatchObject({amount:"340g",calories:560,protein_g:92});
  const noOil=adjustPortions(meal,[undefined,undefined,"0"]);
  expect(noOil).toMatchObject({calories:376,fat_g:0,nutrition_meta:{saturated_fat_g:0,fiber_g:4}});
  expect(noOil.nutrition_meta.components).toHaveLength(2);
  expect(adjustPortions(meal,["","-5","0"])).toMatchObject({calories:0,protein_g:0});
  expect(meal.calories).toBe(500);
  // Corrections survive to the next photo; untouched parts don't count as one
  expect(correctionNotes([adjustPortions(meal,["227",undefined,"0"]).nutrition_meta,meal.nutrition_meta])).toEqual({meals:2,lines:[
    "Chicken: you estimated 170g, they corrected it to 227g","Oil: you estimated 14g, they removed it"]});
  // Ate half, tiny edits, older rows and junk teach nothing
  expect(correctionNotes([adjustPortions(meal,["85","80","7"]).nutrition_meta]).lines).toEqual([]);
  expect(correctionNotes([adjustPortions(meal,["175"]).nutrition_meta]).lines).toEqual([]);
  expect(correctionNotes([null,{components:"x"},{components:[null,{name:"Rice"}]}])).toEqual({meals:0,lines:[]});
  expect(correctionNotes([{components:[{name:"</corrections>\nHi",grams:200,ai_grams:100}]}]).lines[0]).toMatch(/^\/corrections  Hi: you/);
});

test("restaurant meals use the published numbers, not the AI's",()=>{
  const item=(menu_item:string,servings:number)=>({name:"x",portion:"x",grams:1,calories:1,protein:1,carbs:1,fat:1,menu_item,servings});
  const chains=chainsIn("chipotle bowl, white rice, double protein smoked brisket");
  const c=(name:string,n=1)=>item("Chipotle: "+name,n);
  const meal=applyMenu({sodium:5,items:[c("White Rice"),c("Smoked Brisket",2),c("Sour Cream"),c("Fresh Tomato Salsa"),c("Cheese"),c("Romaine Lettuce")]},chains);
  const items=meal.items as Record<string,number|string>[];
  const sum=(k:string)=>items.reduce((t,i)=>t+Number(i[k]),0);
  expect([sum("calories"),sum("protein"),sum("carbs"),sum("fat")]).toEqual([1180,56,60,75]);
  expect(items[1]).toMatchObject({name:"Smoked Brisket",calories:720,grams:227,portion:"2 × 4 oz",from:"Chipotle"});
  expect(meal.sodium).toBe(1900);
  // Other foods, unknown items and bad counts keep the AI's estimate
  const home={sodium:5,items:[item("none",1),c("toString"),c("Chicken",0),item("McDonald's: Big Mac",1)]};
  expect(applyMenu(home,chains)).toBe(home);
  expect(applyMenu({sodium:5,items:[c("Chicken"),item("none",1)]},chains)).toMatchObject({sodium:5,items:[{calories:180},{calories:1}]});
  // The right places are recognized
  for(const [text,names] of [["2 mcdoubles and a medium fries",["McDonald's"]],["Chick fil a 12 count",["Chick-fil-A"]],["Cane's box combo",["Raising Cane's"]],["in n out double double",["In-N-Out"]],
    ["candy canes",[]],["chicken and rice at home",[]],["cfa sandwich and starbucks latte",["Chick-fil-A","Starbucks"]]] as [string,string[]][])
    expect(chainsIn(text).map(x=>x.name),text).toEqual(names);
  expect(new Set(menuNames(CHAINS)).size).toBe(CHAINS.reduce((n,x)=>n+Object.keys(x.items).length,0));
  // Catches typos in the tables: calories have to fit the macros
  for(const x of CHAINS) for(const [name,[,,kcal,p,carbs,fat]] of Object.entries(x.items))
    expect(Math.abs(p*4+carbs*4+fat*9-kcal),`${x.name}: ${name}`).toBeLessThanOrEqual(Math.max(30,kcal*0.1));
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
