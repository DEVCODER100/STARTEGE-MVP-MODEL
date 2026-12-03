# Stratège security audit, Phase 1 (no code changed)

Date: 2026-12-03. Audited: `main` @ 1bd277d (branch `security-audit`).
**Not audited:** the uncommitted Firebase/hardening work on `firebase-auth`.

**Method:** reading code, plus `tsc` (clean), `next lint` (clean), `next build` (succeeds), `npm audit`, a git-history secret scan and a client-bundle scan. The app was **not run**: no attack tests, two-user tests or load test. A PASS means static evidence only.

## Stack
- Next.js 14.2.35 App Router, TypeScript
- Neon Postgres over HTTP (`lib/db.ts`), no ORM
- NextAuth v5 beta: Credentials + bcrypt, optional Google, JWT sessions (`auth.ts`)
- AI: Claude through OpenRouter (`lib/claude.ts`); Ideogram images (`lib/ideogram.ts`)
- Storage: Vercel Blob, local `public/generated` in dev (`lib/storage.ts`)
- Payments: Razorpay **stubbed only**. Analytics: PostHog
- Hosting: Vercel assumed from code (`process.env.VERCEL`); there is no `vercel.json`. Confirm.

## Inventory
**Pages:** `/`, `/pricing`, `/styleguide`, `/login`, `/signup`, `/onboarding`, `/dashboard`, `/brand`, `/coach`, `/library`, `/shipped`, `/task`, `/upgrade`, `/admin`.

**Server actions:** none. **Real webhooks:** none.

| API route (`app/api/`) | Auth | Rate limit (in-memory) |
|---|---|---|
| auth/[...nextauth] | NextAuth | **none** |
| auth/register POST | public | 5 / 15 min / IP |
| brand-assets/[id] PATCH, DELETE; [id]/use; list | yes | none |
| brand-assets/upload (upload) | yes | generation |
| brand GET, brand/update | yes | none |
| brand/scrape, brand/dna | yes | scrape |
| brief/interpret | yes | generation |
| campaign/generate | yes | generation |
| campaign/feedback, history | yes | none |
| chat | yes | chat 20/min |
| chats, chats/[id] | yes | none |
| events, usage, voice | yes | none |
| image/generate, image/studio | yes | generation |
| **image/overlay, image/regenerate, post/image** | yes | **none** |
| onboarding/ad, edit, read | yes | yes |
| post/generate | yes | generation |
| upload (upload) | yes | generation |
| payment/create-order, verify, webhook; whatsapp/reminder; credits; brand/create | **no** | none (stubs returning a fixed message) |

**Upload points:** `/api/upload`, `/api/brand-assets/upload`.

**Tables (`lib/schema.sql`):** users, auth_accounts, brand_profiles, voice_profiles, posts, chats, chat_messages, campaigns, daily_usage, brand_assets, generated_images, credit_transactions, subscriptions, events, security_logs.

## Fix first
1. **Admin takeover (Critical).** Admin is decided only by email (`lib/events.ts:4`, `app/admin/page.tsx:36`), and signup does not verify email. If the admin address is not yet registered, anyone can register it and read every user's email and posts. **Until fixed, sign in with Google as that address yourself.**
2. **Unlimited paid generation (Critical).** Images have no cap (`lib/usage.ts:8`); three paid routes have no rate limit; there is no global spend cap.
3. **Vulnerable auth and framework packages (Critical).** See item 46.
4. **No login throttling (High).**

## A. Secrets and config
| # | Status | Sev | Evidence | Proposed fix |
|---|---|---|---|---|
|1 No secrets in client|PASS|-|Scan of `.next/static` for key names and prefixes: no hits. Only `NEXT_PUBLIC_*` values are public by design.|-|
|2 No secrets in git|PARTIAL|Low|History scan for common key formats: no hits; no `.env*` ever tracked. `.gitignore` covers `.env*.local` but not plain `.env`.|Ignore `.env*`, allow `.env.example`.|
|3 Env validated at startup|FAIL|Low|No validator; values are checked only at point of use (`lib/db.ts`, `lib/claude.ts`).|One zod env module.|
|4 No internal errors to users|PARTIAL|Medium|`lib/http.ts` is generic. But production responses include `debug` (`api/chat/route.ts:438,609`, `api/image/studio/route.ts:184`) and provider `reason` (`api/image/generate/route.ts:54`, `api/post/image/route.ts:105`).|Strip in production.|
|5 HTTPS everywhere|NEEDS ME|Low|HSTS set in `next.config.mjs`. Redirect and domain settings are on the host.|Check Vercel domains.|

## B. Auth and access
| # | Status | Sev | Evidence | Proposed fix |
|---|---|---|---|---|
|6 Private routes check auth|PASS|-|Every non-stub private route calls `getOrCreateUser()` (table above). Static check only.|Add 401 tests. Remove stubs.|
|7 Server-side permissions|PASS|-|User ID comes from the session (`lib/users.ts`). `brand/update` whitelist has no role, plan or credits column of `users`.|-|
|8 No IDOR|PASS|-|Queries filter by `user_id`: `lib/brand-assets.ts`, `chats/[id]`, ownership joins in `image/overlay` and `image/regenerate`. Not tested with two users.|Two-user tests.|
|9 Row-level ownership|PARTIAL|Medium|No RLS in `schema.sql`; isolation rests on each query. `chat_messages` is owned only through `chats`.|Tests now; RLS needs a DB role design.|
|10 DB not public / not superuser|NEEDS ME|High|Role is set by `DATABASE_URL`; not queried (no production testing).|Use a non-owner role; check Neon IP allow list.|
|11 Admin protected server-side|FAIL|**Critical**|Server check exists but trusts an unverified email (see Fix first 1).|Admin flag or user ID in DB, or require verified provider.|
|12 Admin actions logged|FAIL|Low|No admin write actions exist; viewing user data is not logged.|Log admin page access.|
|13 Secure cookies|PARTIAL|Low|NextAuth defaults, no override in `auth.ts`. Not observed over HTTPS.|Verify on staging.|
|14 Verification, reset, throttling|FAIL|**High**|No email verification or reset routes. Credentials login (`auth.ts`) has no limit. Minimum password 6. JWT sessions cannot be revoked (`auth.ts:67`).|DB tokens, DB limiter, min 8, session version column. Needs an email provider (your choice) and a migration.|

Related to 14 (**High**): someone can register a victim's email and stay signed in. When the victim later uses Google, the password is removed but the existing JWT stays valid on the same account.

## C. Input and web attacks
| # | Status | Sev | Evidence | Proposed fix |
|---|---|---|---|---|
|15 Server validation|PARTIAL|Medium|zod on most JSON routes. Weak: `image/overlay` `baseUrl` any string; `brand/update` `logo_url` any string; `brand/dna` `draft` arbitrary object.|Require `isAllowedImageUrl`; schema for draft.|
|16 XSS|PASS|-|No `dangerouslySetInnerHTML`, `innerHTML` or `eval` in `app`, `components`, `lib`. Server-side SVG builders not exhaustively reviewed.|Add CSP (20).|
|17 SQL injection|PASS|-|Tagged templates. The one `sql.query` (`brand/update:75`) takes column names from the zod whitelist and parameterised values.|-|
|18 CSRF|PARTIAL|Medium|No Origin check on custom POST routes; they rely on the default SameSite=Lax cookie.|Origin check in middleware.|
|19 CORS|PASS|-|No `Access-Control-*` headers anywhere.|-|
|20 Security headers|PARTIAL|Medium|`next.config.mjs` sets nosniff, X-Frame-Options, Referrer-Policy, HSTS. **No CSP.**|CSP, report-only first.|
|21 Webhooks|NOT APPLICABLE|-|`payment/webhook` is a stub. Before Razorpay: verify signature, store event IDs.|Build with payments.|
|22 Bot protection|FAIL|Medium|None on register or login.|Turnstile (needs your account).|
|23 SSRF|PARTIAL|Medium|`lib/net-guard.ts` checks DNS and each redirect; headless requests are intercepted (`lib/dna-render.ts`). DNS is resolved again at fetch time (rebinding); `loadImageBuffer` has no size cap; `image/overlay` fetches any public URL.|Pin the resolved IP, cap size, allow-list overlay.|

## D. Uploads and storage
| # | Status | Sev | Evidence | Proposed fix |
|---|---|---|---|---|
|24 Type by content|PARTIAL|Medium|`/api/upload` checks magic bytes. `brand-assets/upload` accepts anything `sharp` can decode (including SVG).|Allow JPG, PNG, WebP only.|
|25 Size limits|PARTIAL|Medium|8 MB and 10 MB checks run after `formData()` has buffered the body. Vercel's request limit (about 4.5 MB, **not verified here**) may reject earlier with an unfriendly error.|Check `Content-Length`; resize on the client.|
|26 Compression|PARTIAL|Low|Brand assets are resized; `/api/upload` stores the original, including EXIF location.|Re-encode with `sharp`.|
|27 Private storage|FAIL|Medium|`lib/storage.ts`: `access: "public"`; unguessable names, no expiry.|**Product decision:** keep public ad images, or move uploads to private.|

## E. Abuse and cost
| # | Status | Sev | Evidence | Proposed fix |
|---|---|---|---|---|
|28 Shared rate limiting|FAIL|**High**|`lib/security.ts` is an in-memory map (its own comment says so); many routes have none.|DB table limiter (migration).|
|29 Usage limits and credits|FAIL|**Critical**|Images unlimited (`lib/usage.ts:8`). `post/generate` with `only` skips the daily limit (`:91`). Campaigns still run at zero credits. A crash after the credit deduction gives no refund. The text-post limit itself is atomic.|Atomic image cap; limit regenerations; refund in `catch`.|
|30 Global spend cap|FAIL|**Critical**|None.|Daily counter in DB with a kill switch (migration). **You:** set spend limits in OpenRouter and Ideogram, plus Vercel spend alerts and Blob limits.|
|31 Duplicate submissions|PARTIAL|Medium|Only onboarding ad is de-duplicated, per instance (`lib/first-ad.ts` `once`). Signup is safe (`ON CONFLICT`). No charges exist yet.|Request IDs stored in DB.|
|32 Caching without leaks|PASS|-|Only cache found is keyed by user ID; private routes are `force-dynamic`. Little caching of repeats.|-|
|33 Prompt injection|PARTIAL|Medium|Regex check covers only the latest user message; client-supplied history, including `assistant` turns, is trusted. All of `brain.md` (24 KB, internal) is appended to every chat prompt (`lib/brain.ts`) and may be extractable. No other users' data goes into prompts.|Load history from DB; ship a public-only knowledge file.|

## F. Reliability and UX
| # | Status | Sev | Evidence | Proposed fix |
|---|---|---|---|---|
|34 Errors and retry|PARTIAL|Medium|No error handling on save in `BrandBook.tsx`; `ChatMessage.tsx` edit has `try/finally` with no catch; `HubMenu.tsx` upload fails silently.|Message and retry.|
|35 Timeouts, no lost credit|PARTIAL|Medium|AI calls time out, but Ideogram's 90 s exceeds the 60 s route `maxDuration`, so refunds may never run.|Timeout below route limit.|
|36 Loading states|PARTIAL|Low|`app/loading.tsx` and per-button busy states; not checked screen by screen.|Browser pass.|
|37 Empty states|PARTIAL|Low|Present in library, assets, mobile nav; other screens not checked.|Browser pass.|
|38 404 and error pages|PASS|-|`app/not-found.tsx`, `error.tsx`, `global-error.tsx`.|-|

## G. Performance and operations
| # | Status | Sev | Evidence | Proposed fix |
|---|---|---|---|---|
|39 Slow / N+1 queries|PARTIAL|Low|`/admin` runs correlated subqueries for up to 200 users. No query timing done.|Aggregate joins.|
|40 Indexes|PASS|-|`schema.sql` indexes the user/time filters used. Static only; live DB not compared.|`EXPLAIN` on a branch.|
|41 Pagination|PARTIAL|Low|Chats 30, campaigns 30, library 300. Chat messages and assets unbounded.|Paginate messages.|
|42 Error logging|PARTIAL|Medium|Console only. Full image prompts logged (`lib/prompt-log.ts`); `security_logs` stores raw input; PostHog receives email and name.|Redact; add an error tracker; update privacy policy.|
|43 Monitoring and health check|FAIL|Medium|No health route.|Add `/api/health`; **you** add an uptime monitor.|
|44 Backups and restore|NEEDS ME|High|Dashboard action.|Check Neon history retention; restore into a branch.|
|45 Load test|NEEDS ME|Medium|Not run: needs a Neon branch and mocked AI.|Provide the branch.|
|46 Packages|FAIL|**Critical**|`npm audit --omit=dev`: 3 critical, 22 high, 12 moderate. Critical: `next-auth` / `@auth/core` (non-breaking fix available), `next` (suggested fix is 16.5.0, **breaking**). High: `sharp` (0.35.x, flagged breaking).|1) Update Auth.js now. 2) Remove unused `@clerk/nextjs`. 3) Decide on `next` and `sharp` upgrades separately.|

## What I need from you
1. Sign in as the admin address (Fix first 1), if you have not.
2. A Neon **branch** URL in `.env.test.local` for Phase 2 tests.
3. Provider spend caps (item 30).
4. Decisions: email provider (14), CAPTCHA (22), private storage (27), daily image and spend limits (29, 30), Next upgrade (46).
5. Which branch to fix: `main`, or the pending Firebase-removal branch.
