# Forage — Project Context for Claude

## IMPORTANT: On Context Compaction
When this conversation is compacted, **always update this CLAUDE.md file first** with any new routes, components, architecture decisions, security changes, common gotchas, or env vars discovered during the session. This file is the authoritative project memory — keep it current.

**Every change, however small, also gets a Change Log entry (below) in the same commit.**

## App Overview
**Forage** — a full-stack gym-focused nutrition + grocery savings app. Helps users eat better, save money on groceries, and sync health data from wearables. Target audience: gym-goers building muscle.

## Live URL
- **The only working site is `https://foragenutrition.vercel.app`.** `foragenutrition.app` does NOT work yet (as of 2026-12-28). Never hardcode it in links; use `NEXT_PUBLIC_SITE_URL`, falling back to the vercel.app URL.
- Until the domain works, `NEXT_PUBLIC_SITE_URL` in Vercel must be `https://foragenutrition.vercel.app` (password reset links, welcome email and Stripe redirects all use it).
- Emails are still sent *from* `hello@foragenutrition.app` (`send-welcome`, `forgot-password`). Resend only sends from a domain verified in its dashboard, so check that before relying on email.
- When the domain goes live: update `NEXT_PUBLIC_SITE_URL`, the Supabase Auth Site URL + redirect URLs, the Stripe webhook URL, then this section.

## Tech Stack
- **Next.js 15.5** (keep patched; `package.json` overrides Next's nested `postcss`) — App Router, TypeScript, `"use client"` where needed
- **Supabase** — PostgreSQL, Row Level Security (RLS), Auth (Google OAuth + email/password), Storage (avatars, food-photos)
- **Anthropic Claude API** — `claude-haiku-5-5` for text features ; `claude-sonnet-5-6` for vision (image food analysis, receipt scan). Both set in `src/lib/ai.ts`
- **OpenStreetMap Overpass API** — free, no-key local store + restaurant discovery by lat/lng radius (5 mirror endpoints tried in parallel via `Promise.any()`)
- **Nominatim geocoding** — free ZIP → lat/lng (requires User-Agent header)
- **Resend** — transactional email (password reset). `RESEND_API_KEY` env var.
- **Upstash Redis** — site-wide rate limiting via `@upstash/ratelimit` in `src/middleware.ts`. `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` env vars.
- **Whoop Developer API** — OAuth2, recovery/sleep/workout data endpoints
- **Stripe** — subscription billing (`stripe` npm package); webhooks update `profiles.subscription_tier`
- **Tailwind CSS** with shared colors and type in `tailwind.config.ts` and `src/app/globals.css`.

## Design system
Use near-black backgrounds, charcoal surfaces, off-white text and sage actions. Keep headings in sentence case and use the legacy `lime` token with dark `text-canvas` on filled buttons. The homepage bowl and ingredient controls share a square frame in `src/app/home.css`. The signed-in overview uses `src/app/dashboard/today.css`.

## Iconography (no emojis)
- **`src/components/ui/Icon.tsx`** — a clean SVG line-icon set (`<Icon name="meal|search|camera|cart|pill|flame|droplet|dumbbell|...">`). Use this instead of emojis in UI chrome — emojis read as "vibecoded". Icons are decorative (`aria-hidden`) by default since they pair with text labels; pass `title` to give a standalone icon an accessible name. Colored "tile" pattern: wrap in a `w-10 h-10 rounded-xl` span with `style={{ background: `${tint}1f`, border, color: tint }}`.
- Emojis were swept out of all visible chrome (dashboard, calories, settings, grocery, insights, social, suggestions, receipts, onboarding, billing, supplements, GoalsForm). `✓ ✕ → ↺` text glyphs are fine to keep. The `FUN_FACTS` array in `dashboard/page.tsx` still has an `emoji` field but it is **not rendered** (DailyFact uses an `info` Icon).

## Accessibility (WCAG / ADA)
- **Contrast** — use full-strength muted text on light backgrounds and check controls in hover and focus states.
- **Reduced motion**: `globals.css` has a `@media (prefers-reduced-motion: reduce)` block that neutralizes animations/transitions (the `animate-pulse-slow` empty-state icons, etc.).
- **Skip link**: `.skip-link` in `globals.css`; rendered in `dashboard/layout.tsx` (`<a href="#main-content">`) with `<main id="main-content" tabIndex={-1}>`.
- **Icon-only buttons** carry `aria-label`s (e.g. the empty-state quick-log tiles: `aria-label="Log a meal via …"`). Keep this up when adding icon-only controls.
- **E2E selectors**: calorie tab labels are now plain text ("Search", "Build", "Photo", …) — the food-search test targets `getByRole("button", { name: "Search", exact: true })`.

## Fonts
Use locally bundled Newsreader for the wordmark and home headline accent. Use DM Sans for app titles, controls, body copy and numbers. The legacy `font-display` and `font-mono` utilities use DM Sans. Use tabular figures for changing totals. Fontsource imports are in `src/app/layout.tsx`.

## Supabase Schema (key tables)

### `profiles`
**VERIFIED actual columns (introspected 2026-06-18):** `id, display_name, avatar_url, created_at, friend_code, subscription_tier, stripe_customer_id, stripe_subscription_id, ai_requests_month, ai_requests_reset_at`. That's it.
- `id` (uuid, FK → auth.users)
- `display_name`, `avatar_url`, `created_at`
- `friend_code` (text, unique — 7-char uppercase alphanumeric, auto-generated by trigger)
- `subscription_tier` (text, default 'free', CHECK IN ('free','pro'))
- `stripe_customer_id` (text, nullable)
- `stripe_subscription_id` (text, nullable)
- `ai_requests_month` (integer, default 0) — resets each calendar month
- `ai_requests_reset_at` (timestamptz) — date of last reset
- ⚠️ **Body stats / prefs are NOT on `profiles` — they live on `onboarding`**: `age, sex, height_cm, weight_kg, unit_pref, goals, meals_per_week, zip_code, weekly_budget` (keyed by `user_id`). Field names: `sex` (not `biological_sex`), `goals` (not `goal`). All reads now target `onboarding` (fixed across grocery-ai, restaurant-menu, daily-suggestions, nutrition-insights, friends/progress, and the grocery/restaurants/suggestions pages). When adding a profile read, only `id, display_name, avatar_url, created_at, friend_code, subscription_tier, stripe_*, ai_requests_*` are on `profiles`.

### `meal_logs`
- `id`, `user_id`, `logged_at`
- `name`, `calories`, `protein_g`, `carbs_g`, `fat_g`
- `source` — CHECK constraint: `('manual', 'ai_photo', 'ai_describe', 'ai_brand')`
- `nutrition_meta` (jsonb) — `{ fiber_g, sugar_g, saturated_fat_g, sodium_mg, protein_quality, carb_type, notes, vitamin_c_mg, vitamin_d_mcg, vitamin_b12_mcg, calcium_mg, iron_mg, potassium_mg, magnesium_mg }`

### `water_logs`
- `id`, `user_id`, `logged_at` (timestamptz), `ml` (integer)
- RLS: users manage own rows
- Migration: `create table if not exists water_logs (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade not null, logged_at timestamptz default now(), ml integer not null); alter table water_logs enable row level security; create policy "Users manage own water logs" on water_logs for all using (auth.uid() = user_id);`

### `supplements`
- `id`, `user_id`, `name` (text), `dose` (text, nullable), `frequency` (text default 'once daily'), `timing` (text default 'any'), `active` (boolean default true), `created_at`
- RLS: users manage own rows
- Timing values: `'any' | 'morning' | 'pre-workout' | 'post-workout' | 'evening' | 'night'`
- Frequency values: `'once daily' | 'twice daily' | '3x daily' | 'with meals' | 'as needed' | 'weekly'`
- Migration: `create table if not exists supplements (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade not null, name text not null, dose text, timing text default 'any', active boolean default true, created_at timestamptz default now()); alter table supplements enable row level security; create policy "Users manage own supplements" on supplements for all using (auth.uid() = user_id);`
- **Frequency column migration** (run if table already exists): `ALTER TABLE supplements ADD COLUMN IF NOT EXISTS frequency text DEFAULT 'once daily';`

### `whoop_connections`
- `user_id`, `access_token`, `refresh_token`, `expires_at`, `whoop_user_id`, `updated_at`

### `friendships`
- `id`, `requester_id`, `addressee_id`, `status` (`pending`/`accepted`/`declined`)

### `nutrition_groups` / `group_members`
- Group social feature tables

**RLS is enabled on all tables.** Every table needs explicit policies or queries will silently return nothing.

Key policies:
- `profiles`: SELECT USING (true) — all users can read all profiles
- `meal_logs`: full CRUD for `auth.uid() = user_id`
- `water_logs`: full CRUD for `auth.uid() = user_id`
- `supplements`: full CRUD for `auth.uid() = user_id`
- `whoop_connections`: service role only (use `adminSupabase`)

## Supabase Clients
- `src/lib/supabase/client.ts` — browser client (`createClient`)
- `src/lib/supabase/server.ts` — server client (`createClient` with cookies) — use in API routes for auth
- `src/lib/supabase/admin.ts` — service role client (`adminSupabase`) — bypasses RLS, used for Whoop, friend progress, Stripe webhook updates, forgot-password link generation

## App Routes

### Pages
```
/                               Landing / login (email/password + Google OAuth)
/auth/update-password           Password reset completion page (after clicking email link)
/onboarding/profile             Age, height, weight, sex
/onboarding/location            ZIP code
/onboarding/budget              Weekly budget slider
/onboarding/goals               Goal selection
/dashboard                      Overview: calorie ring, macros, water, vitamins, Whoop, AI coach
/dashboard/calories             Log (list) + Build (meal crafter) + AI Photo + Describe + Brand + Manual tabs
/dashboard/grocery              Store finder + AI grocery list builder
/dashboard/restaurants          Nearby restaurant discovery + AI healthy picks
/dashboard/receipts             Receipt scanner
/dashboard/social               Friend codes, QR codes, friend circle progress, groups
/dashboard/settings             Settings hub
/dashboard/settings/billing     Plan & Billing — Stripe upgrade, feature comparison
/dashboard/settings/profile     Avatar upload, display name, body stats
/dashboard/settings/goals       Nutrition goals, meals per week
/dashboard/settings/grocery     Budget, ZIP code
/dashboard/settings/supplements Daily supplement stack management
/dashboard/settings/whoop       Whoop "coming soon" placeholder
```

### API Routes
```
POST /api/analyze-food          Food analysis → macros + vitamins (Haiku + web search for text, Sonnet for photos)
POST /api/grocery-ai            Claude grocery list + chat (Haiku)
POST /api/scan-receipt          Receipt vision parse (Sonnet 5.6) — Pro only; JPEG/PNG/WebP/GIF, 10 MB max
POST /api/send-welcome          Welcome email via Resend
GET  /api/food-search           Open Food Facts lookup — ?q=<text> search OR ?barcode=<digits> scan; auth-gated, normalized to macro shape
GET  /api/nearby-stores         Overpass API store finder — parallel Promise.any() across 5 mirrors
GET  /api/nearby-restaurants    Overpass API restaurant finder by ZIP (healthTag classification)
POST /api/restaurant-menu       Claude tool_use → healthy menu picks (Haiku)
POST /api/nutrition-insights    Claude AI coaching tips from 7-day logs (Haiku)
POST /api/forgot-password       Verify account exists → send Resend reset email (3 req/10min per email)
GET  /api/geocode               ZIP→lat/lng or lat/lng→city via Nominatim (auth required, 30 req/min per IP)
GET  /api/friends/progress      Friend circle daily progress (adminSupabase)
POST /api/stripe/checkout       Create Stripe Checkout session → returns { url }
POST /api/stripe/webhook        Stripe webhook handler → updates subscription_tier in profiles
GET  /api/icon/[size]           Dynamic PNG icon generation (192, 512)
```

## Key Components
- `src/components/ui/UserAvatar.tsx` — handles avatar image with `onError` fallback to AnonAvatar; use this everywhere instead of raw `<img>`
- `src/components/ui/AnonAvatar.tsx` — SVG anonymous person silhouette
- `src/components/ui/MacroRing.tsx` — SVG donut chart for macro breakdown
- `src/components/layout/Sidebar.tsx` — Nav sidebar; accepts `initialProfile` prop from server layout (no client Supabase call); includes Supplements nav item
- `src/lib/supplementEffects.ts` — per-supplement water/vitamin/dietary effect modifiers; `getSupplementEffect(name)` returns `SupplementEffect | null`

## Server-Side Data Fetching Architecture
Dashboard data is fetched server-side to avoid exposing Supabase REST calls in DevTools Network tab.

### Layout → Sidebar pattern
- `src/app/dashboard/layout.tsx` is an **async server component** — fetches `display_name, avatar_url` from `profiles`, passes as `initialProfile` prop to `<Sidebar>`
- `Sidebar.tsx` accepts `{ initialProfile }` prop and initializes state from it — **no client-side Supabase calls**

### Settings pages — server wrapper + client form
Each settings page splits into two files:
- `page.tsx` — async server component: fetches initial data, passes as props (no "use client")
- `*Form.tsx` / `*Content.tsx` — client component: handles interactive state and save operations

| Route | Server page | Client form |
|-------|-------------|-------------|
| `/settings/profile` | `page.tsx` fetches `profiles` + `onboarding` | `ProfileForm.tsx` |
| `/settings/goals` | `page.tsx` fetches `onboarding` | `GoalsForm.tsx` |
| `/settings/grocery` | `page.tsx` fetches `onboarding` | `GroceryForm.tsx` |
| `/settings/billing` | `page.tsx` fetches `profiles` | `BillingContent.tsx` |

**Rule:** Initial reads → server-side. Write/save operations → client-side Supabase (user-triggered, acceptable). Never trust client-supplied profile/goals/weight data in AI routes — always fetch from DB server-side.

## AI Configuration
- **Text / structured features** (Describe/Brand food estimates, grocery, restaurant, insights, daily-suggestions): `claude-haiku-5-5`, set as `FAST_MODEL` in `src/lib/ai.ts`. $0.10 / $0.50 per million input/output tokens (prompts up to 100K), vs $1 / $5 for Haiku 4.5
  - It can start a reply with a thinking block: read text with `replyText()`, never `content[0]`
  - Thinking counts toward `max_tokens` and is controlled with `effort()`. Forced tool calls skip thinking. For structured output always force a tool: free-form JSON at medium effort ran out of tokens
  - `temperature`/`top_p`/`top_k`, `budget_tokens` and assistant prefill return a 400
  - Bump the `food:*` / `recipe:*` cache key versions when changing the model, or old answers are served for 30 days
- **Vision** (photo mode of analyze-food, scan-receipt): `claude-sonnet-5-6`, set as `VISION_MODEL`. $2 / $10 per million tokens, vs $5 / $25 for Opus 4.8. It always thinks and **rejects forced `tool_choice`** (400): use `auto`, check for the call, retry once
- **Do NOT use `temperature: 0`** — can cause API errors; use `tool_use` for consistency instead
- **Always use tool_use** for structured data: forced (`{ type: "tool", name: "..." }`) on `FAST_MODEL`, `auto` on `VISION_MODEL`. Exception: Describe/Brand (`src/lib/estimate.ts`) uses `auto` so the model can search the web first
- Food analysis returns: `{ name, calories, protein, carbs, fat, fiber, sugar, saturated_fat, sodium, protein_quality, carb_type, confidence, notes, vitamin_c_mg, vitamin_d_mcg, vitamin_b12_mcg, calcium_mg, iron_mg, potassium_mg, magnesium_mg }`

## Security Architecture
All API routes must follow this pattern:

### Auth + subscription gates (every AI route)
```ts
const supabase = await createClient();
const { data: { user } } = await supabase.auth.getUser();
if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

const access = await checkAiAccess(user.id, user.email ?? "");
if (!access.allowed) return NextResponse.json(access.denial, { status: 402 });
```

### Pro-only feature gate (scan-receipt, restaurant-menu image upload)
```ts
const tier = await getUserTier(user.id, user.email ?? "");
if (tier !== "pro") return NextResponse.json({ error: "...", upgrade: true }, { status: 403 });
```

### Never trust client-supplied profile data
Profile, goals, weight, zip, budget — always fetch from DB in API routes. Only accept UI-state from client (e.g. `selectedStores`, `messages`, `action`).

### Input sanitization for AI prompts (prevent prompt injection)
```ts
// Strings that go into Claude prompts must be sanitized:
const name = (body.name ?? "").toString().slice(0, 200);
const pastedMenu = (body.pastedMenu ?? "").toString().replace(/[^\x20-\x7E\n\r\t]/g, "").slice(0, 5000);
const selectedStores = clientStores.slice(0, 10)
  .map((s) => String(s).replace(/[^\w\s'&.,()-]/g, "").trim().slice(0, 80))
  .filter(Boolean);
```

### Security headers (middleware.ts)
Set on every response:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `X-XSS-Protection: 1; mode=block`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(self), microphone=(), geolocation=(self)`

### Origin for Stripe redirects
Always use `process.env.NEXT_PUBLIC_SITE_URL` — never `req.headers.get("origin")` (spoofable).

### Rate limiting (in-memory Map with TTL)
- `forgot-password`: 3 req / 10 min per email address
- `geocode`: 30 req / min per IP

## Subscription / Monetization
- `src/lib/subscription.ts` — `checkAiAccess(userId, email)` — call before every AI route
- `getUserTier(userId, email)` — returns `"pro" | "free"` — use for feature gating (not just AI quota)
- `DEV_EMAILS = ['mcgresock@gmail.com']` — always returns 'pro', never hits Stripe or usage counter
- Free tier: 15 AI requests/month; Pro: 50 a day (`AI_DAILY_LIMIT` in `src/lib/ratelimit.ts`)
- `checkAiAccess` returns `{ allowed, tier, remaining }` — return `access.denial` with status 402 when blocked. It throws if usage can't be counted
- Stripe Checkout → `POST /api/stripe/checkout` → redirects to Stripe hosted page
- Stripe webhook → `POST /api/stripe/webhook` → updates `profiles.subscription_tier`
- Stripe env vars: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_MONTHLY_PRICE_ID`, `STRIPE_YEARLY_PRICE_ID`
- Pricing: $7.99/month or $69.99/year (billed as $5.83/mo)
- **7-day free trial**: POST `/api/stripe/checkout` with `{ plan: "monthly"|"yearly", trial: true }` — adds `trial_period_days: 7` to subscription_data
- Test locally: `stripe listen --forward-to localhost:3000/api/stripe/webhook`

## Auth (email/password)
- Sign up / sign in handled in `src/components/auth/AuthForm.tsx`
- `friendlyError(msg)` function maps raw Supabase errors to human-readable text
- Password visibility toggle (eye icon SVG) for password + confirm fields
- New passwords (sign-up and reset) go through `newPasswordProblem` in `src/lib/password.ts`: 8+ characters and not in Have I Been Pwned. Sign-in has no length rule, so older 6-character passwords still work
- **Forgot password flow**:
  1. User clicks "Forgot password?" → UI shows email input
  2. Client POSTs to `/api/forgot-password`
  3. Route uses `adminSupabase.auth.admin.generateLink({ type: "recovery", email })` — verifies account exists AND gets reset URL
  4. If no account → 404 (don't send email); if found → send via Resend
  5. Email link → `auth/callback?token_hash=…&type=recovery&next=/auth/update-password` → callback runs `verifyOtp` → `/auth/update-password` page. **Never email `action_link`**: admin links use the implicit flow (session in the URL hash), which the server callback can't see and the PKCE client rejects
  6. `/auth/update-password` calls `supabase.auth.updateUser({ password })`
- **Supabase redirect URL fix**: always set `redirectTo: process.env.NEXT_PUBLIC_SITE_URL + "/auth/callback"` — never use `req.url` (would use wrong Vercel preview URL)
- `src/app/auth/callback/route.ts` — handles PKCE code exchange (`code`) and email token hashes (`token_hash` + `type` → `verifyOtp`); then redirects to `next`, which is restricted to the same origin (no open redirects)

## Calorie Tracker — Meal Builder (`/dashboard/calories` → "🧩 Build" tab)
- Craft a multi-part meal: add each food with an amount, enter macros manually OR press "✨ Estimate macros with AI" (reuses `/api/analyze-food` describe mode — counts against AI quota, per component).
- Live running total uses `MacroRing` + macro split; aggregates macros AND micros (fiber/sugar/sat-fat/sodium + 7 vitamins) across all parts via `aggregateComponents()`.
- Saved as ONE `meal_logs` row, `source: "manual"`, with every part stored in `nutrition_meta.components` (jsonb `MealComponent[]` — flattened macro+micro fields). **No DB migration needed** — reuses the existing `nutrition_meta` column.
- Viewable later: `EntryDetailModal` renders a "Meal Parts" section (per-part protein/macros) whenever `nutrition_meta.components` is present.
- The daily summary header is a macro-calculator-style hero (ring + grams + % split), replacing the old 4-stat grid.
- E2E: `e2e/meal-builder.spec.ts` (gated behind E2E_TEST_EMAIL/PASSWORD) builds → saves → reopens → edits → cleans up; also checks the Search tab + backdating controls render.

## Calorie Tracker — Food Search, Barcode, Backdating, Editing
- **🔍 Search tab** (`FoodSearchTab.tsx`): text search + **barcode scan** against Open Food Facts via `/api/food-search`. Pick a result → adjust amount (servings ×) → logs as `source: "manual"` with provenance in `nutrition_meta` (`source_detail`, `barcode`, `basis`, `servings`, `grade`). Per-serving values used when available, else per-100g.
- **Barcode scanner** (`BarcodeScanner.tsx`): camera scanner via `@zxing/browser` (EAN/UPC). **Lazy-loaded** with `next/dynamic` so @zxing only downloads when scanning starts (keeps the calorie page bundle ~16 kB, not ~135 kB). Handles camera-permission-denied gracefully.
- **Backdated logging**: a "Logging for" `datetime-local` picker (shown on every non-log tab) sets `logAt`; `saveToDb` stamps every new entry with `loggedAtISO()`. Defaults to the viewed day at current time, so logging a missed meal lands on the right day. All logging methods are available on any selected day.
- **Edit entries**: `EntryDetailModal` has an Edit (pencil) mode — change name/macros/time → `updateEntry` runs `update` + reloads the day (so a changed timestamp moves the entry). Editing totals does NOT recompute a crafted meal's `nutrition_meta.components`.
- **Photo tab**: two buttons — "Take Photo" (`<input capture="environment">`, rear camera) and "Choose from Library" (`<input>` without capture → OS photo picker, asks permission). For the Capacitor native wrap, swap to `@capacitor/camera` `getPhoto({ source: CameraSource.Prompt })`.
- **Recent foods** quick re-log (distinct names from last 21d of `meal_logs`, no table) + **Copy yesterday's meals** (re-inserts prev-day logs at same times).
- **Soft-delete + Undo** toast (re-inserts the deleted row). **Meal-time targets**: per-slot calorie pacing in day-group headers (`SLOT_FRACTION` of the computed daily target).
- **Meal builder extras**: reorder parts (▲▼ `moveComponent`), **Save as reusable template** → `meal_templates` table; templates load back into the builder. `/api/analyze-food` now itemizes (per-component) and grounds totals as the item sum; the breakdown rides in `nutrition_meta.components`.

## AI Estimator Accuracy
- `analyze-food` (Sonnet 5.6 for photos; Haiku 5.5 for describe and brand, in `src/lib/estimate.ts`) requires an `items[]` breakdown (name, portion, macros) and the route recomputes totals as the SUM of items (`groundFromItems`) — far more accurate than a holistic guess. Photo prompt uses visual scale cues; cache keys are `food:desc:v5` / `food:brand:v5`. Do NOT use `temperature: 0`.

## Dashboard Features
- **DailyFact**: `useState(FUN_FACTS[0])` + `useEffect` randomize — do NOT use `Math.random()` in useState initializer (causes SSR hydration mismatch)
- **Calorie ring** — SVG progress ring, 2600 kcal goal
- **Water tracking** — logs to `water_logs`, goal 2500ml, quick-add 250/500/750ml buttons + manual ml input field; water goal auto-increases based on active supplements (e.g. +500ml for Creatine)
- **Vitamins & Minerals** — 7 vitamins from `nutrition_meta`; shown when AI-analyzed meals exist OR supplements contribute vitamins; two-tone bars (solid = food, faded = supplement); `supplementVitaminBoost` computed from `getSupplementEffect`
- **Supplements reminder** — compact pill badges of active supplements with note tip cards below (links to /settings/supplements); notes sourced from `supplementEffects.ts`
- **Whoop widget** (not built) — recovery, HRV, resting HR, sleep, strain
- **AI Coach** — 24h cached insights (requires 3+ days of logs)

## Overpass Store/Restaurant Finder
- 5 mirror endpoints tried **in parallel** with `Promise.any()` — much faster than sequential
- **Endpoint order** (confirmed working first): `overpass.openstreetmap.fr`, `overpass.kumi.systems`, `overpass.osm.ch`, `maps.mail.ru`, `overpass-api.de` (last — returns 406 in some regions)
- Stores query uses **two indexed clauses**:
  1. `nwr["shop"~"^(supermarket|grocery|...)$"]` — shop-tag index
  2. `nwr["name"~"CHAIN_REGEX",i]["shop"]` — name search **MUST include `["shop"]`** to prevent full-text-scan timeout
- Both store and restaurant routes detect `data.remark?.includes("timed out")` and throw to trigger fallback
- `NON_GROCERY` regex filters gas stations (Mobil, Sunoco, Valero, Speedway, etc.) and non-food chains
- Stores: radius 8km first, expand to 25km if <3 results
- Restaurants: radius 5km fixed

## Restaurant Feature
- Two sections: **Discover Nearby** (ZIP → Overpass) + **Get Healthy Picks** (name + location → Claude)
- **Neither section auto-loads** — user must press the search button (prevents runaway API costs)
- `fetchNearby(zip, filter?)` accepts zip directly so it can be called before state updates settle
- Location field (city, state) is critical for niche/local restaurants
- Collapsible paste-menu textarea for when web scraping can't find the menu
- `tryFetchMenuText()` scrapes allmenus.com / menupages.com / grubhub / doordash / yelp
- `data_source`: 'web_fetch' | 'user_provided' | 'training_data'
- Menu photo scanning is Pro-only (enforced server-side via `getUserTier()`)

## Grocery Feature
- Store finder **does NOT auto-load** — user must press search button (prevents runaway API costs)
- Manual store input always visible — `addManualStore(name)` adds to both `manualStores` and `selectedStores`
- Manual stores shown as chips with 📍 icon and ✕ remove button
- The newest `grocery_lists` row is the current list. Named copies live in `saved_grocery_lists` (one row each, items as jsonb); never store them in `grocery_lists`
- Saved lists cache (`src/lib/saved-lists.ts`, `src/components/grocery/useSavedLists.ts`): localStorage per user ID. The overview is shown at once and re-checked on every visit, tab focus and change. Contents download once per `updated_at`, which only the database trigger sets. Don't put these in Upstash: they're private and change often

## PWA
- `public/manifest.webmanifest` — icons point to `/api/icon/192` and `/api/icon/512`
- `start_url: "/dashboard"`, `display: "standalone"`

## Whoop Integration (NOT BUILT)
**Status 2026-12-28:** the repo has only a "coming soon" page (`settings/whoop/page.tsx`): no `/api/whoop/*` routes and no dashboard widget. The notes below are the intended design:
- OAuth2 flow: user.id passed as `state` param
- `adminSupabase` used in callback and data routes
- Token auto-refresh in `/api/whoop/data`

## Social / Friend Codes
- 7-char uppercase alphanumeric, auto-generated by `handle_new_user` trigger
- QR codes via `api.qrserver.com`
- Friend progress: `/api/friends/progress` uses `adminSupabase` to bypass RLS on `meal_logs`

## Common Gotchas
1. **RLS silently blocks queries** — check policies first when queries return nothing
2. **`profiles` may be empty** for pre-existing Google OAuth users — backfill from `auth.users`
3. **`meal_logs.source` CHECK constraint** — must be: `('manual', 'ai_photo', 'ai_describe', 'ai_brand')`
4. **`nutrition_meta` column** — `ALTER TABLE meal_logs ADD COLUMN IF NOT EXISTS nutrition_meta jsonb;`
5. **Nominatim requires User-Agent header** — requests without it get blocked; never put personal email in User-Agent in source code
6. **adminSupabase** — use for Whoop tokens, friend progress, Stripe webhook profile updates, `generateLink` for password reset
7. **Do NOT chain `.select().single()` after insert** if RLS doesn't allow SELECT
8. **Do NOT use `temperature: 0`** with Claude API — use tool_use for consistency instead
9. **Math.random() in useState** causes SSR hydration mismatch — use `useState(stableDefault)` + `useEffect` to randomize
10. **UserAvatar component** — always use `src/components/ui/UserAvatar.tsx` instead of raw `<img>` for avatars; handles broken URLs gracefully; use `alt=""` not `alt="avatar"` to prevent alt text display on broken images
11. **`water_logs` + `supplements` tables** — must be created via SQL migration before those features work
12. **Stripe columns on profiles** — must run ALTER TABLE migration before billing works
13. **`supplements.frequency` column** — must run `ALTER TABLE supplements ADD COLUMN IF NOT EXISTS frequency text DEFAULT 'once daily';` if table existed before this column was added
14. **Overpass full-text-scan** — `nwr["name"~"..."]` without a second indexed tag causes full-text scan → ~22s timeout → empty results. Always pair name-search clauses with `["shop"]` or another indexed tag.
15. **No auto-load on grocery/restaurant pages** — removed intentionally to prevent accidental API cost. User must press Search.
16. **Sidebar profile fetch** — Sidebar no longer fetches client-side. Data comes from `dashboard/layout.tsx` server component via `initialProfile` prop.
17. **Settings pages are split** — `page.tsx` is server component (fetches data); `*Form.tsx`/`*Content.tsx` is client component (handles interaction). Don't put "use client" on `page.tsx`.
18. **Never hardcode dev email in client JS** — `mcgresock@gmail.com` dev bypass lives only in `src/lib/subscription.ts` server-side. Client code must never reference it.
19. **Stripe origin** — use `NEXT_PUBLIC_SITE_URL` env var, not `req.headers.get("origin")` (spoofable).
20. **Password reset redirect** — `generateLink` must use `redirectTo: NEXT_PUBLIC_SITE_URL + "/auth/callback"` not `req.url` (wrong Vercel preview URL).
21. **In-memory rate limiting fails on Vercel** — serverless is stateless, so `Map`-based limiters don't work across instances. Use Upstash Redis (`src/lib/ratelimit.ts`). Limiters are null/no-op when Upstash env vars are absent, so local dev works without credentials.
22. **Never instantiate SDK clients at module top-level if their key may be missing** — `new Resend(process.env.RESEND_API_KEY)` at module scope throws during `next build` page-data collection when the env var isn't set, breaking the whole build. Construct inside the handler after guarding the key (see `forgot-password`/`send-welcome` routes). Stripe uses the lazy `getStripe()` getter in `src/lib/stripe.ts` for the same reason.

23. **Onboarding must not write body stats to `profiles`** — those columns don't exist; the error blocked every signup at step 1. Write to `onboarding` only.
24. **Rate limiter fails open** — an unreachable/archived Upstash DB must not 500 the whole site (`middleware.ts` catches it).
25. **User-supplied URLs go through `fetchPublicUrl`** (`src/lib/safeFetch.ts`) — blocks private IPs and re-checks redirects.
26. **Photos go through `shrinkImage`** (`src/lib/image.ts`) before upload — Vercel rejects bodies over 4.5 MB.
27. **Stripe webhook must return 500 on DB errors** so Stripe retries. Account deletion cancels Stripe subscriptions first; checkout allows one trial per customer.
28. **`increment_ai_usage` is service-role only** — keep the `REVOKE EXECUTE` in `db/feature-tables.sql`.

## Change Log
Add an entry here for every change, newest first: what changed, where, and why.

### 2027-01-02 — Meal builder test cleans up after itself

- `e2e/meal-builder.spec.ts` closed the page before its delete finished, so a test meal was sometimes left in the test account and the next run that day failed. It now waits for the delete, and passes even when other meals are already logged. No app change.

### 2027-01-02 — Leaked password check

- Sign-up and password reset refuse passwords found in Have I Been Pwned and need 8 characters (was 6). New `src/lib/password.ts`, used by `AuthForm.tsx` and `auth/update-password`.
- Only the first 5 characters of the password's SHA-1 hash are sent. If the lookup fails or takes over 4 s, the sign-up continues.
- It runs in the browser, so someone could skip it for their own account. Supabase's built-in version needs the Pro plan (the project is on free), so its security advisor still shows the warning. If you upgrade, turn that on and remove this check.
- Tests: `e2e/password.spec.ts` (lookup stubbed).

### 2027-01-02 — Saved grocery lists

- Groceries has two tabs, Current list and Saved lists. "Save this list" keeps a named copy (items, prices and meal plan, without ticks). A saved list can replace the current list or be added to it (items with the same name and quantity are skipped), renamed or deleted. Same name = replace. Limit 50 per user.
- `db/saved-grocery-lists.sql` is applied in production (2027-01-02). On a new environment run it BEFORE deploying: the tab and the account export need the table. Owner-only RLS; column grants stop the browser setting the owner, totals or version. Tested on Postgres 16.
- Caching: see Grocery Feature. Older answers can't overwrite newer changes, lists deleted or edited on another device are picked up on the next check, another account's cache is removed, and signing out clears it. With no connection, overviews and lists already opened on the device still show on a page that is open.
- The account export includes saved lists.
- Tests: `e2e/saved-lists.spec.ts` (tables stubbed, so a test account's lists aren't touched).

### 2026-12-31 — More accurate Describe and Brand estimates everywhere

- `src/lib/restaurants.ts` (was `chipotle.ts`): published numbers for 10 chains (Chipotle, McDonald's, Chick-fil-A, Taco Bell, Wendy's, Popeyes, Raising Cane's, Panda Express, In-N-Out, Starbucks). The AI picks the item and count, the server fills in the numbers. Items the sources disagreed on were left out. To add a chain or item, add a row; a unit test checks calories fit the macros.
- New `src/lib/estimate.ts` (prompt, tool and call for Describe and Brand). They stay on Haiku 5.5, low effort, and can now use Claude's web search (max 2) for restaurants and packaged brands that aren't in the table. If the lookup fails or takes over 34 s, it answers once without searching and that answer is cached for 1 day instead of 30.
- When a search finds the whole menu item, its published total is used as one entry. Rebuilding it from ingredients gave a different answer each time (a Five Guys burger came out at 907 to 1,060). Saved menu items never need a search.
- Measured with the real AI on a preview, 14 meals with published or standard numbers. Haiku: home meals 2-3% off on average (worst 8%), 0.1-0.2 cents, or about 1.2 cents with a lookup. Sonnet 5.6: home meals under 1% off, 1-3 cents, or 4-9 with a lookup. Haiku with more thinking was no better. Change `DEFAULT_ESTIMATE` to switch.
- Limits: published sources can disagree (Five Guys lists 1,060 in some, 920 in others), and vague descriptions ("toast w butter") still vary with the assumed portion. Answers take 6-18 s.
- Each ingredient shows where its numbers came from (`nutrition_meta.components[].from`: a chain name or "web"; unset = AI estimate). Cache keys are now `v5`.
- No shared per-restaurant cache is learned from answers: users' text influences them, so one person could feed wrong numbers to everyone.

### 2026-12-31 — Chipotle meals use published servings

- Describe gave a double-brisket Chipotle bowl 679 kcal and 40.7 g protein; the published servings add up to 1,180 and 56. The AI was guessing small portions.
- New `src/lib/chipotle.ts`: when a description or brand mentions Chipotle, the AI only picks the menu item and number of servings, and the server fills in the published calories, macros and sodium. Items not on the list, and chipotle used as a flavor, keep the AI estimate. Update the table when Chipotle changes its menu.
- Describe prompt: "double" is two full servings, and restaurant chains use their published serving sizes. Other chains still rely on the AI's knowledge.
- Describe and Brand results now list each ingredient with an editable weight, like photos (`PhotoPortions`). Cache keys are now `v4`, so old wrong answers aren't reused.
- Keep ONE permanent test account for live checks; don't create and delete one each time. Never commit its password.

### 2026-12-31 — AI cost limits and prompt caching

- `checkAiAccess`: an account with no `profiles` row was never counted, so it had unlimited AI. The row is now created and counted. A database error now blocks the request instead of using a fallback that a burst could slip past.
- Pro is limited to 50 AI requests a day (was unlimited) so one account can't run up the Claude bill. Pricing text on the homepage and billing page says so. Free stays at 15 a month.
- Text sent to Claude is now capped: meal descriptions 1,000 characters, brand and product 120, grocery chat the last 12 messages of 1,000 characters and 100 list items. There was no cap before.
- `analyze-food` marks its tools and system prompt with `cache_control` (5 minutes). It only saves money when requests come close together; Redis still answers repeated descriptions for free.

### 2026-12-31 — Only everyday USDA foods lead the search

- Live, "milk" led with dried buttermilk and "bread" with cheese bread. A USDA food now leads only when its name describes the everyday version (`EVERYDAY` in `src/lib/food-rank.ts`: raw, whole, cooked, white, ...); other USDA entries rank below products. A cooked version is included when there is one.
- `/api/food-search` asks USDA for 200 plain foods instead of 25, because the basic entry is often far down its list. Slightly negative USDA carbs are shown as 0. Search cache key is now `v4`.
- Security checks run against live with a throwaway account (logged-out API access, other users' rows and storage, self-granting Pro, SSRF, off-site redirects, forged Stripe events, rate limit): no holes found. To test the rate limit, send all requests over one connection; parallel connections can have different IPs.

### 2026-12-30 — Food search fixes from real results

Live results showed "eggs" leading with Cadbury Mini Eggs and no plain eggs.
- `/api/food-search` only asks Open Food Facts for US products (it is worldwide and mostly returned European ones) and retries its random 503s. Barcode scans still cover every country.
- USDA's plain foods are now searched every time, and up to 3 lead the results. USDA products fill in when fewer than 8 results are close. This uses more USDA requests: `DEMO_KEY` allows about 10 an hour, so set `USDA_FDC_API_KEY` in Vercel.
- Entries whose calories don't fit their macros rank lower. Odd labels ("2 onz", "38 grm") and all-caps names are cleaned (`cleanServing`, `cleanName` in `src/lib/serving.ts`).
- Answers with a source missing are cached for 15 minutes instead of 7 days. Cache keys are now `v3`.

### 2026-12-29 — Partial servings, closer search results, add button

- Food search amounts: type 0.5, 1/2 or 1 1/2, use quick buttons, or switch to pieces ("slices") or grams when the label gives them (`src/lib/serving.ts`). The old box reset to 1 while typing 0.5. Entries save `nutrition_meta.amount` ("1 slices") next to `servings`.
- `/api/food-search` fetches 60 candidates and ranks them in memory by how closely the name and brand match (`src/lib/food-rank.ts`: plurals, one-letter typos, half-typed last word). It returns `close`, the number of results that match everything typed. The tab shows up to 5, then "Show more". No semantic search: embeddings would need the whole food database indexed, and they pull in similar foods rather than the one typed.
- USDA fills in when fewer than 5 results are close, or when Open Food Facts is down. Branded USDA foods now include their serving size.
- Fixed: a product with per-serving protein but no per-serving calories mixed per-100g calories into its serving. Search and barcode cache keys are now `v2`. A slow earlier search can no longer replace a newer one.
- `AddFood.tsx`: plus button in the middle of the phone tab bar, and at the bottom of the food log on larger screens. It opens a sheet of logging methods and keeps the day being viewed. Insights moved from the tab bar to the More menu.
- Tests: `e2e/food-search.spec.ts`.

### 2026-12-29 — Photo AI learns from corrections

- Editing a portion now saves the AI's guess too: `nutrition_meta.components[].ai_grams` for changed weights, `nutrition_meta.removed_parts` for removed foods. No migration.
- `analyze-food` photo mode reads the user's last 50 photo meals and puts up to 15 corrections in the prompt (`src/lib/corrections.ts`). Per user only: nobody's corrections affect anyone else.
- Skipped as not being AI mistakes: edits under 10%, and meals where every food was cut by about the same share (they ate part of it).
- No PyTorch or custom model: Claude can't be retrained that way, and there's no weighed-meal dataset to train on. The saved guess/correction pairs could become one later.

### 2026-12-29 — Photo notes and editable portions

- Photo tab: picking a photo no longer analyzes it straight away. The user can add an optional note ("6 oz chicken, ate half"), then presses Analyze photo. "Analyze again" uses another AI request.
- `analyze-food` photo mode takes a `note` form field (300 characters max) and treats it as facts about the food. Items now also return `grams`, saved in `nutrition_meta.components[].grams`.
- New `PhotoPortions.tsx` + `src/lib/portions.ts`: change a food's grams or remove it before saving, with no AI call. Always scales from the original estimate. Micronutrients only exist for the whole meal, so they're approximated: saturated fat follows fat, fiber and sugar follow carbs, the rest follow weight.
- Fixed: a failed photo analysis showed no error and no way to retry. A picked photo is no longer uploaded with a Describe or Brand entry.
- Tests: `e2e/photo-portions.spec.ts` (gated, AI stubbed) and a unit test in `e2e/release.spec.ts`.

### 2026-12-29 — Dark theme, grocery budgets and Body Settings

- Simplified the homepage and dashboard. Moved store and recipe tools under disclosures.
- Run `db/body-goals-and-list-budget.sql` after `db/forage-release.sql`. Body Settings saves the optional target in kg, activity and the primary phase in the existing onboarding record. The phase drives the existing target engine. The weight goal is a tracking milestone. Meal preferences preserve the phase.
- Generated lists use estimated line totals in cents, a single retry for invalid or over-budget responses and an atomic save via `save_budgeted_grocery_plan`. An unset list budget inherits the profile default. Zero explicitly selects no limit. Recipe imports have no estimated prices and are reported separately.

### 2026-12-29 — Photo AI moved to Sonnet 5.6

- `analyze-food` (photo mode) and `scan-receipt` moved from Opus 4.8 to `claude-sonnet-5-6` (60% lower token price). Accuracy on real meal photos has NOT been compared; if estimates look worse, change `VISION_MODEL` in `src/lib/ai.ts`.
- Low effort and `max_tokens` 12000 leave room for thinking. Meal photos use `tool_choice: auto` with one retry, because this model rejects forced tool calls.
- `analyze-food` rejects a tool call that was cut off, so a partial meal is never returned.

### 2026-12-29 — Daily suggestions fix after the Haiku 5.5 move

- `daily-suggestions`: on live, free-form JSON at medium effort took 20s+ and failed 2 of 4 calls (consistent with thinking using up `max_tokens`). It now uses a forced tool call whose schema comes from `suggestionSchema`, which skips thinking.
- `nutrition-insights`: low effort and `max_tokens` 6000, to avoid the same failure with more logs.

### 2026-12-29 — Text AI moved to Haiku 5.5

- All text features (`analyze-food` describe/brand, `grocery-ai`, `restaurant-menu`, `recipe-import`, `daily-suggestions`, `nutrition-insights`) moved from Haiku 4.5 to `claude-haiku-5-5`: newer and about 10x cheaper per token. Its tokenizer yields ~30% more tokens for the same text, so expect roughly 87% lower cost.
- New `src/lib/ai.ts` holds the model name, effort setting and `replyText()`. Three routes read `content[0]`, which breaks when a reply starts with thinking.
- Raised `max_tokens` on each route, and bumped the food and recipe cache versions so old answers aren't reused.
- Photo analysis and receipt scanning are unchanged (Opus 4.8).

### 2026-12-28 — Typography, color and the daily food log

Reworked the homepage around a food photograph with interactive ingredients and added a grocery illustration. Updated navigation, headings and data colors across the app. Combined mobile and desktop dashboard sections, moved meal actions above weekly trends, and removed randomized trivia. Day links and logging shortcuts use the food log's date and method query parameters. Only the latest log request can populate the selected day. Water totals now update after a successful save.

### 2026-12-28 — Forage redesign and release fixes

- Redesigned the public page with an interactive bowl, portions and grocery demo, sample meal log, responsive plans and native auth dialog. Replaced unsupported claims with examples. Added local fonts, app icons, reduced motion, section navigation, mobile drawer and responsive dashboard.
- Added atomic grocery and receipt saves, supplement frequency, timezone-aware summaries and streaks, consistent profile goals and recalculation, structured model validation, user-scoped caches and broader data export. Account deletion cancels billing and clears uploads.
- Checkout takes a database lease, confirms the profile write, validates recurring prices and reuses open sessions. Webhooks and billing settings reconcile current subscriptions. Missing mappings return a retryable failure.
- Updated dependencies and enabled build type and lint checks. Run npm run lint, npm run typecheck, node scripts/check-billing.cjs, npm run test:e2e and npm run build. Use dedicated test credentials only.

### 2026-12-28 — Email links and docs
- `send-welcome` and `forgot-password`: links in the emails were hardcoded to `foragenutrition.app` (not live). They now use `NEXT_PUBLIC_SITE_URL`, with vercel.app as the welcome email's fallback.
- `CLAUDE.md`: added Live URL and this Change Log; corrected the Whoop, Branches and manual setup notes.

### 2026-12-28 — Bug, billing and security pass (PR #1, merged and deployed)
**Signup and auth**
- `onboarding/profile/page.tsx`: removed the write of body stats to `profiles` (columns don't exist), which blocked every signup at step 1. Now writes only `onboarding`, including `goals: [primaryGoal]`.
- `forgot-password` + `auth/callback`: reset emails carry a `token_hash` that the callback verifies; the old `action_link` never worked with PKCE. `next` is limited to the same origin.

**Billing**
- `stripe/webhook`: a failed profile update now throws → 500 → Stripe retries. It used to return 200 and lose the event.
- `stripe/checkout`: one 7-day trial per customer. Anyone with a live subscription (active, trialing, past_due, unpaid, paused) is sent to the billing portal instead of buying a second one.
- `account/delete`: cancels Stripe subscriptions first. If that fails it returns 502 and deletes nothing, so nobody is billed after deletion.

**AI features**
- `analyze-food`: photo type and size (7 MB max) are checked before AI quota is charged.
- `scan-receipt`: `max_tokens` 1024 → 4096 (long receipts were cut off); HEIC/HEIF removed (the Claude API doesn't accept it), GIF added.
- `daily-suggestions`: averages are per logged day (were per meal); log limit 50 → 300; `max_tokens` 1200 → 2500.
- `src/lib/cache.ts`: cache keys use a sha256 of the full text, so different inputs can't share a cached answer.

**Photos and receipts**
- New `src/lib/image.ts` (`shrinkImage`): photos are shrunk in the browser before upload on the calories and receipts pages.
- `dashboard/receipts/page.tsx`: a failed scan shows an error (`scanError`) and no longer saves a blank receipt.

**Other fixes**
- `food-search`: when only salt is listed, sodium = salt / 2.5 (salt was being reported as sodium).
- `push/send`: `VAPID_SUBJECT` works with or without `mailto:`.
- `middleware.ts`: if Upstash is unreachable the rate limiter lets requests through instead of taking the site down.

**Security**
- New `src/lib/safeFetch.ts` (`fetchPublicUrl`), used by `recipe-import`: blocks private/internal addresses (SSRF).
- `db/security-hardening.sql`: revokes INSERT as well as UPDATE on `profiles` from the browser roles, so nobody can create their own row as Pro.
- `db/feature-tables.sql`: `increment_ai_usage` has `search_path = ''` and only `service_role` can execute it, so users can't reset their AI quota.
- ⚠️ Both SQL files must be run by hand in Supabase; merging doesn't apply them (see "Standing manual setup").

**Dependencies**
- `next` + `eslint-config-next` 15.3.9 → ^15.5.31, `@sentry/nextjs` → ^10.78.2, `overrides.next.postcss`, `npm audit fix`. 5 moderate advisories remain in Sentry's build tooling (need a major Sentry upgrade).

**Tested:** all 7 E2E tests and signup step 1 passed on this code against live Supabase; account deletion was checked on the previous live version (test user had no subscription). **Not tested:** real Stripe events, trial limit, subscription cancelling, AI routes, photo shrinking, real reset emails, the SQL changes.

## Auth & Password Security
- **Passwords are never stored in app tables.** All auth goes through Supabase Auth, which bcrypt-hashes credentials into the internal `auth.users` table. No `profiles`/`onboarding` column holds a password.
- Sign up: `supabase.auth.signUp` · Sign in: `supabase.auth.signInWithPassword` · Reset: `supabase.auth.updateUser({ password })` (client) + `adminSupabase.auth.admin.generateLink({ type: "recovery" })` (server, `forgot-password` route emails the link via Resend).
- The sign-in/sign-up POST goes directly from the browser SDK to Supabase — it does NOT pass through `src/middleware.ts`, so rate limiting there doesn't gate logins.

## Data Exposure / RLS Hardening
- **`profiles` SELECT must be own-row only** (`auth.uid() = id`). It must NOT be `USING (true)` — that lets any authenticated user dump every profile (including `stripe_customer_id`, `zip_code`, `weight_kg`, `age`) from the browser console with the anon key.
- The only cross-user profile read the app needs is the **friend-code lookup**, which now runs server-side via `/api/friends/lookup` (service role, returns only `{ id, display_name }`). Friend progress uses `/api/friends/progress` (service role). So locking the SELECT policy does NOT break social features.
- Rule of thumb: any time the browser needs another user's data, route it through a server API with `adminSupabase` that returns only safe fields — never widen an RLS SELECT policy to `true`.
- **Billing/quota columns must be REVOKE'd from the authenticated role.** RLS row policies don't restrict *which columns* a user updates, so with a normal `auth.uid() = id` UPDATE policy a user can self-grant Pro (`subscription_tier`) or reset their AI quota (`ai_requests_month`) from the browser. Column-level `REVOKE UPDATE/INSERT (subscription_tier, ai_requests_month, ai_requests_reset_at, stripe_customer_id, stripe_subscription_id) ON profiles FROM authenticated, anon;` blocks this. Service-role code (webhook, `subscription.ts`, checkout's customer-id write) bypasses it.
- The Stripe checkout route writes `stripe_customer_id` via `adminSupabase` (not the cookie client) precisely so that column can stay locked from `authenticated`.

## E2E Testing (Playwright)
- `playwright.config.ts` + `e2e/*.spec.ts`. Run with `npm run test:e2e`. Playwright auto-starts `npm run dev`.
- `e2e/auth.spec.ts` covers auth-page render, sign-up toggle, and password-mismatch validation (no credentials needed). A real-login test runs only when `E2E_TEST_EMAIL` + `E2E_TEST_PASSWORD` are set (dedicated confirmed test account — never a real user), otherwise skips.
- Adding Playwright does NOT affect the Next.js build/runtime — `e2e/` and the config are test-only.
- `e2e/meal-builder.spec.ts` (gated) covers: build→save→reopen→edit, Search/backdating render, Macro Calc render. Helper `scripts/run-e2e-temp-user.mjs` creates a confirmed throwaway user via service role, runs the suite with creds, then deletes it.
- **Without the service role key** (e.g. a cloud session): live Supabase requires email confirmation, so either sign up with an address whose inbox you can read, or add a user in the Supabase dashboard with Auto Confirm ticked. Keep the one permanent test account; don't delete it.
- **GOTCHA: clean `.next` before running E2E if you just ran `next build`.** The production `.next` collides with the `next dev` the test harness starts → the authed login tests time out (looks like a regression, isn't). `rm -rf .next` first. Also kill stray `node` dev servers (`reuseExistingServer` reuses a hung one on :3000).
- **Cold-compile timeouts ≠ regressions.** With a clean `.next`, parallel workers each cold-compile a heavy route on first hit; before the timeout bump this exceeded 30s and failed the calories/macros specs intermittently. `playwright.config.ts` now sets `timeout: 60_000` + `navigationTimeout: 60_000`. If a heavy spec still flakes, warm the route first (`curl` it against a running `npm run dev`) — a single `goto` always works; only the 7-way cold stampede is slow.

## Branches
- **2026-12-28: `master` is behind `main`** (PR #1 was merged straight to `main`; `master` has nothing extra). Before committing on `master`, bring it up to date: `git fetch origin && git merge --ff-only origin/main`.
- **`main` and `master` are unified** — same commit, kept in lockstep. Workflow each commit: commit on `master` (main project root) → `git push origin master:master` AND `git push origin master:main` → `git -C .claude/worktrees/<id> reset --hard origin/main`. Vercel deploys `main`. Confirm with `git rev-parse origin/main origin/master` (must match).

## Query Performance
- **Indexes live in `db/performance-indexes.sql`** — run in Supabase SQL Editor. Postgres does NOT auto-index foreign keys, so every per-user query needs them. Key one: `meal_logs (user_id, logged_at desc)` covers today's log, 7/30-day analytics, friend progress, and AI insights.
- **Every list query uses WHERE + LIMIT, no pagination.** Per-user queries filter `user_id` (+ usually a `logged_at` range) and cap rows: day views `.limit(100)`, 7-day analytics `.limit(300)`, 30-day streak `.limit(500)`, friend aggregates `.limit(1000-3000)`. Add a `.limit()` to any new list query.
- All data fetching is `async/await` (often batched in `Promise.all`) — never block on sync work. `switchToLog` selects only `id` + `.limit(1)` for the just-saved highlight.
- RLS hardening SQL: `db/security-hardening.sql`.

## Rate Limiting
- `src/lib/ratelimit.ts` — Upstash Redis-backed sliding-window limiters: `pageLimiter` (60 req/10s per IP) and `apiLimiter` (20 req/10s per IP). Both `null` if `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` unset.
- **Rate limiting is INACTIVE until Upstash env vars are set** — without them the limiters no-op (fail-open). Must add `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` to `.env.local` and Vercel for it to actually throttle.
- Enforced in `src/middleware.ts` before any auth/session work. IP from `x-forwarded-for` (fallback `x-real-ip`). Returns 429 with `Retry-After` header when exceeded.
- **Stripe webhook (`/api/stripe/webhook`) is exempt** — Stripe bursts retries; dropping those would lose subscription events.
- Middleware matcher now **includes `/api`** (rate limiting applies to API routes). API routes skip the Supabase session-refresh/redirect logic via an early `return`.

## Environment Variables
```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
ANTHROPIC_API_KEY
RESEND_API_KEY
WHOOP_CLIENT_ID
WHOOP_CLIENT_SECRET
WHOOP_REDIRECT_URI   (= [your domain]/api/whoop/callback)
STRIPE_SECRET_KEY
STRIPE_WEBHOOK_SECRET
STRIPE_MONTHLY_PRICE_ID
STRIPE_YEARLY_PRICE_ID
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
NEXT_PUBLIC_SITE_URL (= https://yourdomain.com — used for Stripe redirects and password reset links)
UPSTASH_REDIS_REST_URL    (rate limiting + AI/food cache — optional; no-op if unset)
UPSTASH_REDIS_REST_TOKEN  (rate limiting + AI/food cache — optional; no-op if unset)
CRON_SECRET               (weekly /api/recompute-targets cron — Vercel sends it as Authorization: Bearer)
USDA_FDC_API_KEY          (food-search USDA fallback — optional; falls back to DEMO_KEY)
```

## Recent feature surfaces (routes/pages)
- Pages: `/dashboard/macros` (Macro Calculator), `/dashboard/insights` (trends + achievements), `/dashboard/settings/account` (export + delete).
- Routes: `/api/food-search` (OFF + USDA), `/api/recompute-targets` (adaptive, self + weekly cron), `/api/recipe-import` (URL → ingredients/macros), `/api/account/export`, `/api/account/delete`.
- Libs: `src/lib/nutrition.ts` (Mifflin-St Jeor TDEE + adaptive), `src/lib/cache.ts` (Upstash read-through), `src/lib/units.ts` (lbs↔kg, ft/in↔cm conversions). Migrations: `db/feature-tables.sql`.

## Units (imperial / metric)
- **Storage + all computation is metric** (`onboarding.weight_kg` / `height_cm`; `nutrition.ts` is metric-only). `onboarding.unit_pref` (`'imperial'|'metric'`) persists the user's choice.
- `src/lib/units.ts` centralizes conversions: `lbToKg`/`kgToLb`, `ftInToCm`/`cmToFtIn`, `normalizeUnit`, `metricToInputs` (metric → per-unit input strings).
- Unit toggle (lbs/ft ↔ kg/cm) is on **onboarding/profile**, **settings/profile** (`ProfileForm`), and the **Macro Calculator** (`/dashboard/macros`). The calculator toggle converts in place (body stays the same) and feeds metric into `computeTargets`; Apply writes metric + `unit_pref`. E2E (`meal-builder.spec.ts` macro test) exercises both toggles.

## Error reporting and environment

- Browser replay, client reporting and the build plugin are disabled. Server error reporting requires an explicit SENTRY_DSN. The server configuration removes user, request, breadcrumbs and extra context.
- Production has the target and feature columns, protected profile fields, quota permissions, and the new db/forage-release.sql migration. Apply that migration after the prior schema and hardening scripts on new environments. Receipt and food images are private. Profile images use a public bucket.
- Set STRIPE_MONTHLY_PRICE_ID and STRIPE_YEARLY_PRICE_ID to the correct recurring prices. Keep Stripe webhook secrets server-only. The endpoint is /api/stripe/webhook. Production billing redirects currently use the Vercel hostname in src/lib/billing.ts.
- Vercel production has CRON_SECRET, VAPID and Upstash variables. Do not copy production credentials into tests. The optional USDA_FDC_API_KEY is separate.

## Push Reminders (web-push)
- `public/sw.js` (push + notificationclick), `src/lib/push.ts` (client enable/subscribe), `/api/push/subscribe` (store sub), `/api/push/send` (daily cron, CRON_SECRET-gated, nudges users who haven't logged today; cleans dead subs). Opt-in UI: `PushOptIn` on `/dashboard/settings/account`. Cron in `vercel.json` (`0 1 * * *`). Table `push_subscriptions` in `db/feature-tables.sql`.
- Needs env: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (same as public), `VAPID_SUBJECT`. No-ops gracefully without them.

## Deferred features (not built)
Swipe-to-edit/delete, pull-to-refresh, meal-prep planner.
