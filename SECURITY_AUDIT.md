# Stratège security audit

## Rules (apply to all later work)
- Work on a new git branch. Don't deploy or push.
- Don't delete data, run destructive migrations or test against production.
- Never print secret values; report only file and variable name.
- Nothing is PASS without evidence (file and line, command output or test).
- Don't break existing features or lock out existing users.

## Scope
Re-checked from scratch 2026-12-03, branch `security-audit` @ 816bf84. Not deployed or pushed. NextAuth kept. The uncommitted `firebase-auth` work was **not** audited.

**Evidence at 816bf84:** `tsc --noEmit` exit 0; eslint on app, components, lib, hooks, middleware, auth exit 0 (`next lint` itself fails in this nested worktree: plugin conflict with the parent folder); `next build` exit 0; `scripts/security-fixes-test.ts` all passed (in-memory Postgres); `scripts/security-check.ts` all passed; `scripts/runtime-check.mjs` all passed (local production build, no database); `npm audit --omit=dev`; git history and `.next/static` secret scans: no hits. No logged-in browser test, no real database, no paid API calls.

## Problems from the first audit
| # | Now | Evidence | What is left |
|---|---|---|---|
|P1 admin takeover|PASS|`lib/access.ts:8`, `app/admin/page.tsx:40`; fix tests|Admin needs Google sign-in or `ADMIN_USER_IDS`|
|P2 image spend|PARTIAL|`lib/usage.ts:17-18,102`; every image route uses `withImages`; parallel-request test|Cap covers images, not text AI calls; simultaneous users can overshoot the global cap slightly|
|P3 packages|**FAIL**|`npm audit`: 1 critical, 11 high (was 3, 22, 12 moderate)|Major upgrades: next 16, sharp 0.35, puppeteer-core 26|
|P4 hash sent to browser|PASS|`app/api/brand/route.ts:17`, `lib/access.ts:23`; test||
|P5 login throttling|PARTIAL|`auth.ts:46-47`; signup 429 in runtime check|Counts are per server instance until the migration is run|
|P6 verification and reset|**FAIL**|No such routes|Needs an email provider|
|P7 session revocation|PARTIAL|`lib/access.ts:18`, `lib/users.ts:20`; test|No general "sign out everywhere"|
|P8 open redirect|PASS|`lib/safe-next.ts:2`; test||
|P9 enumeration|PARTIAL|`auth.ts:65` dummy compare|Signup still says an email is registered (409)|
|P10 CSP|PARTIAL|`next.config.mjs:30`; header seen at runtime|Report-only, not enforced|
|P11 Origin check|PASS|`lib/api-guard.ts:17,44`; cross-site POST got 403|Requests without an Origin header are allowed|
|P12 server-side fetches|PARTIAL|`lib/storage.ts:85,108`, `image/overlay:17`, `brand/update:30`|DNS rebinding|
|P13 prompt injection|**FAIL**|`api/chat/route.ts:243` checks latest message only; `:630` adds `brain.md`|Server-side history; public-only knowledge file|
|P14 uploads|PARTIAL|`lib/upload-check.ts:7,19`; fake and oversized file tests|Blob storage is public, no expiry|
|P15 debug in production|PASS|`api/chat:436,606`, `image/studio:183`, `image/generate:56`, `post/image:102`||
|P16 validation|PARTIAL|signup min 8 and bad input 400; URL and draft size checks|Not every field reviewed|
|P17 env|PARTIAL|`.gitignore:29`|No startup env validation|
|P18 row security, logging|PARTIAL|admin views and denials logged|No row-level security|

## Checklist
| Check | Status | Evidence / ref |
|---|---|---|
|No secrets in client, repo, history, logs|PASS (static)|Scans above|
|HTTPS, no internal errors|PARTIAL|HSTS header seen; HTTPS redirect not verified|
|Database not public, not root|NOT VERIFIED|Neon settings|
|Password hashing, never returned|PASS|bcrypt 11 (`register/route.ts:35`), P4|
|Cookies secure; sessions revocable|PARTIAL|HttpOnly, Secure, SameSite seen; P7|
|Email verification, reset, single-use tokens|**FAIL**|P6|
|Private routes need a session|PASS|401/redirect probes; stub routes return fixed text only|
|Ownership before read, change, delete|PASS (static)|`user_id` filters in every id route and `lib/brand-assets.ts`; two-user test against the app not done|
|SQL, script, command injection; XSS|PASS (static)|Parameterised queries; no `innerHTML`, `eval`, `child_process`|
|CORS|PASS|No `Access-Control-*` headers|
|Rate limits on API routes|PARTIAL|`lib/api-guard.ts`; shared store needs migration; NextAuth routes other than credentials are not limited by it|
|CAPTCHA|PARTIAL|Signup only, off until Turnstile keys are set|
|Webhook signature, replay|PASS (test)|`lib/webhook.ts:9`; fake and repeated events. Payments are still stubs|
|Duplicate submissions|PARTIAL|409 within 5s (`lib/api-guard.ts:55`); not on uploads or first ad|
|Security logging|PARTIAL|Hashed identifiers, no passwords; console only. Flagged prompts are stored in `security_logs`|

## Reliability and operations
| Check | Status | Evidence / gap |
|---|---|---|
|Errors with clear message and retry|PARTIAL|`lib/client-fetch.ts`; the user can press the action again. Not exercised screen by screen|
|Timeouts on external calls|PARTIAL|OpenRouter 40s, Ideogram 45s, Turnstile 8s, scraping and downloads capped. None on Neon or Blob|
|No credit lost on failure|PASS (test)|Refund on error or fallback; a killed function can still lose one slot. Daily post limit is skipped when `only` is sent to `post/generate`|
|Loading, empty, 404, error pages|PARTIAL|`app/{loading,error,global-error,not-found}.tsx`; 404 probe. Empty states seen in code for library, assets, admin only|
|Slow queries, N+1, indexes|PARTIAL|Indexes in `lib/schema.sql`; `/admin` runs per-user subqueries; no query plans taken|
|Pagination|**FAIL**|Hard limits only: chats 30, messages 200, library 300; no next page|
|Caching, no cross-user sharing|PARTIAL|API replies `private, no-store` (`next.config.mjs:22`). Repeat AI requests are not cached|
|Error logging, health, uptime|PARTIAL|`lib/http.ts:19` console only; `/api/health` returns 503 when the database is unreachable; no monitor set up|
|Backups and restore test|NOT VERIFIED|No non-production database available|
|Load test|PARTIAL|Local, 50 concurrent, 500 requests: /, /pricing, /login, 401 API: p95 under 200ms, no errors. Database and AI paths untested|
|Vulnerable packages|**FAIL**|P3|

## Needs you
1. Create a Neon branch (non-production). Run `scripts/sql/rate-limits.sql` on it, check, then approve it for production.
2. Put that branch's URL in `.env.test.local` so logged-in, two-user and database load tests can run.
3. Neon: restore the history to a past time into a new branch and compare row counts (this is the restore test). Check retention, use a non-owner role, restrict IPs.
4. Set spending limits in OpenRouter and Ideogram, and usage alerts in Vercel and Blob.
5. Admin access: set `GOOGLE_CLIENT_SECRET` (appears empty locally) or `ADMIN_USER_IDS`.
6. Optional until public launch: `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. Before payments: `RAZORPAY_WEBHOOK_SECRET`.
7. Add an uptime monitor on `/api/health`. Confirm the HTTPS redirect and server-only variables in Vercel.
8. Decide: major upgrades, email provider, private or public image storage.

No leaked keys were found, so nothing needs rotating on this evidence.

## Behaviour changes
Images capped at 20 per user and 200 in total per day; admin needs Google or `ADMIN_USER_IDS`; new passwords need 8 characters; identical AI requests within 5s get 409; no debug data in production; `logo_url` must be in our storage.

## Inventory

Taken at 1bd277d; line numbers have moved since. Added since: `app/api/health` (GET), tables `rate_limits`, `webhook_events` (not yet created in any real database).

### Pages
- app/(auth)/login/page.tsx
- app/(auth)/signup/page.tsx
- app/(dashboard)/brand/page.tsx
- app/(dashboard)/coach/page.tsx
- app/(dashboard)/dashboard/page.tsx
- app/(dashboard)/library/page.tsx
- app/(dashboard)/shipped/page.tsx
- app/(dashboard)/task/page.tsx
- app/(dashboard)/upgrade/page.tsx
- app/(marketing)/page.tsx
- app/(marketing)/pricing/page.tsx
- app/(marketing)/styleguide/page.tsx
- app/(onboarding)/onboarding/page.tsx
- app/admin/page.tsx

### API routes (methods)
- app/api/auth/[...nextauth]/route.ts 
- app/api/auth/register/route.ts POST 
- app/api/brand-assets/[id]/route.ts PATCH DELETE 
- app/api/brand-assets/[id]/use/route.ts POST 
- app/api/brand-assets/list/route.ts GET 
- app/api/brand-assets/upload/route.ts POST 
- app/api/brand/create/route.ts POST 
- app/api/brand/dna/route.ts POST 
- app/api/brand/route.ts GET 
- app/api/brand/scrape/route.ts POST 
- app/api/brand/update/route.ts POST 
- app/api/brief/interpret/route.ts POST 
- app/api/campaign/feedback/route.ts POST 
- app/api/campaign/generate/route.ts POST 
- app/api/campaign/history/route.ts GET 
- app/api/chat/route.ts POST 
- app/api/chats/[id]/route.ts GET DELETE 
- app/api/chats/route.ts GET POST 
- app/api/credits/route.ts GET 
- app/api/events/route.ts POST 
- app/api/image/generate/route.ts POST 
- app/api/image/overlay/route.ts POST 
- app/api/image/regenerate/route.ts POST 
- app/api/image/studio/route.ts POST 
- app/api/onboarding/ad/route.ts POST 
- app/api/onboarding/edit/route.ts POST 
- app/api/onboarding/read/route.ts POST 
- app/api/payment/create-order/route.ts POST 
- app/api/payment/verify/route.ts POST 
- app/api/payment/webhook/route.ts POST 
- app/api/post/generate/route.ts POST 
- app/api/post/image/route.ts POST 
- app/api/upload/route.ts POST 
- app/api/usage/route.ts GET 
- app/api/voice/route.ts GET POST 
- app/api/whatsapp/reminder/route.ts POST 

Server actions: none. Webhooks: `app/api/payment/webhook` (stub).

### Tables
users,auth_accounts,brand_profiles,voice_profiles,posts,chats,chat_messages,campaigns,daily_usage,brand_assets,generated_images,credit_transactions,subscriptions,events,security_logs

### Database queries (file:line, operation, table)
- app/(dashboard)/brand/page.tsx:8 SELECT brand_profiles
- app/(dashboard)/dashboard/page.tsx:12 SELECT brand_profiles
- app/(dashboard)/layout.tsx:19 SELECT brand_profiles
- app/(dashboard)/library/page.tsx:18 SELECT generated_images
- app/admin/page.tsx:47 SELECT posts
- app/admin/page.tsx:62 SELECT posts
- app/admin/page.tsx:69 SELECT events
- app/admin/page.tsx:76 SELECT users
- app/api/auth/register/route.ts:48 INSERT users
- app/api/brand/route.ts:13 SELECT brand_profiles
- app/api/brand/update/route.ts:54 INSERT brand_profiles
- app/api/brand/update/route.ts:75 UPDATE brand_profiles
- app/api/brand/update/route.ts:81 SELECT brand_profiles
- app/api/brief/interpret/route.ts:50 SELECT brand_profiles
- app/api/campaign/feedback/route.ts:30 UPDATE campaigns
- app/api/campaign/feedback/route.ts:33 UPDATE campaigns
- app/api/campaign/generate/route.ts:98 SELECT brand_profiles
- app/api/campaign/generate/route.ts:114 SELECT users
- app/api/campaign/generate/route.ts:121 UPDATE users
- app/api/campaign/generate/route.ts:131 INSERT credit_transactions
- app/api/campaign/generate/route.ts:167 UPDATE users
- app/api/campaign/generate/route.ts:168 INSERT credit_transactions
- app/api/campaign/generate/route.ts:179 UPDATE users
- app/api/campaign/generate/route.ts:180 INSERT credit_transactions
- app/api/campaign/generate/route.ts:203 INSERT campaigns
- app/api/campaign/history/route.ts:13 SELECT campaigns
- app/api/chat/route.ts:262 INSERT chats
- app/api/chat/route.ts:269 SELECT chats
- app/api/chat/route.ts:279 INSERT chat_messages
- app/api/chat/route.ts:285 SELECT brand_profiles
- app/api/chat/route.ts:291 SELECT chats
- app/api/chat/route.ts:301 INSERT chat_messages
- app/api/chat/route.ts:302 UPDATE chats
- app/api/chat/route.ts:311 SELECT chat_messages
- app/api/chat/route.ts:338 UPDATE chat_messages
- app/api/chat/route.ts:339 INSERT chat_messages
- app/api/chat/route.ts:343 UPDATE chats
- app/api/chat/route.ts:371 INSERT chat_messages
- app/api/chat/route.ts:372 UPDATE chats
- app/api/chat/route.ts:405 UPDATE chat_messages
- app/api/chat/route.ts:407 INSERT chat_messages
- app/api/chat/route.ts:408 UPDATE chats
- app/api/chat/route.ts:423 UPDATE chat_messages
- app/api/chat/route.ts:425 INSERT chat_messages
- app/api/chat/route.ts:429 UPDATE chats
- app/api/chat/route.ts:458 INSERT chat_messages
- app/api/chat/route.ts:462 UPDATE chats
- app/api/chat/route.ts:499 UPDATE chats
- app/api/chat/route.ts:504 INSERT chat_messages
- app/api/chat/route.ts:523 UPDATE chats
- app/api/chat/route.ts:524 INSERT chat_messages
- app/api/chat/route.ts:592 INSERT chat_messages
- app/api/chat/route.ts:597 UPDATE chats
- app/api/chat/route.ts:619 INSERT chat_messages
- app/api/chat/route.ts:623 UPDATE chats
- app/api/chat/route.ts:656 INSERT chat_messages
- app/api/chat/route.ts:660 UPDATE chats
- app/api/chats/[id]/route.ts:17 SELECT chats
- app/api/chats/[id]/route.ts:23 SELECT chat_messages
- app/api/chats/[id]/route.ts:43 DELETE chats
- app/api/chats/route.ts:15 SELECT chats
- app/api/chats/route.ts:41 INSERT chats
- app/api/image/generate/route.ts:44 UPDATE campaigns
- app/api/image/overlay/route.ts:35 SELECT chat_messages
- app/api/image/overlay/route.ts:62 UPDATE chat_messages
- app/api/image/regenerate/route.ts:39 SELECT chat_messages
- app/api/image/regenerate/route.ts:66 SELECT brand_profiles
- app/api/image/regenerate/route.ts:91 UPDATE chat_messages
- app/api/image/studio/route.ts:103 SELECT brand_profiles
- app/api/image/studio/route.ts:170 INSERT generated_images
- app/api/post/generate/route.ts:125 SELECT voice_profiles
- app/api/post/generate/route.ts:171 UPDATE posts
- app/api/post/generate/route.ts:173 UPDATE posts
- app/api/post/generate/route.ts:175 UPDATE posts
- app/api/post/generate/route.ts:177 UPDATE posts
- app/api/post/generate/route.ts:185 SELECT posts
- app/api/post/generate/route.ts:188 INSERT posts
- app/api/post/image/route.ts:95 UPDATE posts
- app/api/voice/route.ts:16 SELECT voice_profiles
- app/api/voice/route.ts:47 INSERT voice_profiles
- app/api/voice/route.ts:67 SELECT voice_profiles
- auth.ts:38 SELECT users
- auth.ts:83 SELECT auth_accounts
- auth.ts:90 SELECT users
- auth.ts:97 UPDATE users
- auth.ts:100 INSERT users
- auth.ts:108 INSERT auth_accounts
- lib/brand-assets.ts:11 SELECT brand_assets
- lib/brand-assets.ts:19 SELECT brand_assets
- lib/brand-assets.ts:25 SELECT brand_assets
- lib/brand-assets.ts:40 INSERT brand_assets
- lib/brand-assets.ts:62 UPDATE brand_assets
- lib/brand-assets.ts:73 DELETE brand_assets
- lib/brand-assets.ts:82 UPDATE brand_assets
- lib/credits.ts:8 SELECT users
- lib/credits.ts:16 UPDATE users
- lib/credits.ts:27 UPDATE users
- lib/events.ts:35 INSERT events
- lib/repeat-guard.ts:12 SELECT events
- lib/repeat-guard.ts:30 SELECT events
- lib/repeat-guard.ts:44 INSERT events
- lib/repeat-guard.ts:53 INSERT events
- lib/security.ts:80 INSERT security_logs
- lib/usage.ts:26 SELECT daily_usage
- lib/usage.ts:62 INSERT daily_usage
- lib/usage.ts:82 INSERT daily_usage
- lib/usage.ts:97 UPDATE daily_usage
- lib/usage.ts:106 INSERT daily_usage
- lib/users.ts:18 SELECT users

(Table names are extracted automatically; for multi-table queries only the first is shown.)

### Where user input enters
- **Forms:** signup, login (`components/auth`); landing link (`HeroLinkForm`); onboarding (`FirstAdFlow`, `OnboardingFlow`, `DnaReview`); chat (`ChatInput`); task/image studio page; brand book and assets (`BrandBook`, `AssetsManager`)
- **Request bodies:** every POST/PATCH route above that reads `req.json()`: auth, brand/*, brief, campaign/*, chat, chats, events, image/*, onboarding/*, post/*, voice
- **Uploads:** `api/upload`, `api/brand-assets/upload` (`formData`); pickers in `ChatInput`, `HubMenu`, `BrandBook`, `AssetsManager`, task page, onboarding
- **Path parameters:** `brand-assets/[id]`, `brand-assets/[id]/use`, `chats/[id]`
- **Query parameters:** `/dashboard?c=`, `/login?next=`, `/task?debug=`, analytics page URL (`PostHogProvider`)
- **Headers:** `x-forwarded-for`, `x-real-ip` (`auth/register`); session cookie
- **Browser storage:** onboarding progress and pending link (`localStorage`, `sessionStorage`)
- **OAuth:** Google profile email, name, image (`auth.ts`)
- **Third-party content:** scraped websites (`lib/scraper.ts`, `lib/dna-extract.ts`, `lib/dna-render.ts`) and AI output
- **AI prompts:** chat history and photo, brief text, studio description and copy, campaign brief, post input, post image context, voice samples, brand profile fields, onboarding text, scraped site text
- **Webhooks:** none live
