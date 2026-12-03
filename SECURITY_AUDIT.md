# Stratège security audit

## Rules (apply to all later work)
- Work on a new git branch. Don't deploy or push.
- Don't delete data, run destructive migrations or test against production.
- Never print secret values; report only file and variable name.
- Nothing is PASS without evidence (file and line, command output or test).
- Don't break existing features or lock out existing users.

## Scope
2026-12-03, `main` @ 1bd277d, branch `security-audit`. No application code changed. NextAuth stays. The uncommitted `firebase-auth` work was **not** audited.

**Evidence:** code reading, `tsc`, `next lint`, `next build`, `npm audit`, git-history and client-bundle secret scans. The app was not run and nothing was attacked, so PASS means static evidence. An earlier 46-item version (also covering cost, reliability and operations) is in commit 47acec8; its findings on those still stand.

**Stack:** Next.js 14.2.35 App Router, Neon Postgres (raw SQL), NextAuth v5 beta (Credentials + bcrypt, Google, JWT), OpenRouter/Claude, Ideogram, Vercel Blob, PostHog, Razorpay stubs. Vercel hosting is inferred from `process.env.VERCEL`; confirm.

## Problems, worst first
| # | Sev | Problem | Evidence | Proposed fix |
|---|---|---|---|---|
|P1|**Critical**|Admin takeover: admin is an unverified email match, so whoever registers that address first sees all users' data.|`lib/events.ts:4`, `app/admin/page.tsx:36`, `api/auth/register/route.ts`|Require a Google-provider session or a DB admin flag.|
|P2|**Critical**|Unlimited paid image generation, no global spend cap.|`lib/usage.ts:8`; no limiter in `image/regenerate`, `post/image`, `image/overlay`|Atomic per-user and global caps.|
|P3|**Critical**|Vulnerable packages: 3 critical, 22 high, 12 moderate.|`npm audit --omit=dev` on 1bd277d|Update `next-auth`; drop unused Clerk; plan `next` and `sharp` upgrades.|
|P4|**High**|`GET /api/brand` returns the whole user row, **including `password_hash`**, to the browser.|`app/api/brand/route.ts:16`, `lib/users.ts` (`SELECT *`)|Return only id, email, name.|
|P5|**High**|No login throttling; register limiter is per instance.|`auth.ts:36-50`, `lib/security.ts`|DB-backed limiter on login and register.|
|P6|**High**|No email verification and no password reset.|No such routes; `api/auth/register` creates usable accounts|DB tokens plus an email provider.|
|P7|**High**|Sessions cannot be revoked. A pre-registered squatter stays signed in after the real owner links Google.|`auth.ts:67` (JWT), `auth.ts:97`|Session version, or reject credential sessions once the password is removed.|
|P8|Medium|Open redirect after login: `?next=/%09/evil.example` passes the check and resolves to `evil.example`.|`components/auth/LoginForm.tsx:46-48`; confirmed with Node `new URL()`, not in a browser|Resolve against our origin and compare origins.|
|P9|Medium|Signup reveals registered emails (409); login likely differs in timing for unknown emails (not measured).|`api/auth/register/route.ts`, `auth.ts:43`|Neutral reply (needs email); dummy bcrypt compare.|
|P10|Medium|No CSP.|`next.config.mjs` headers|Report-only CSP first.|
|P11|Medium|No Origin check on POST routes (relies on SameSite=Lax).|`middleware.ts`|Check Origin.|
|P12|Medium|Unvalidated URLs fetched server-side; DNS rebinding possible; no download size cap.|`image/overlay` `baseUrl`, `brand/update` `logo_url`, `lib/net-guard.ts`, `lib/storage.ts`|Allow-list, size cap, pin IP.|
|P13|Medium|Prompt injection: only the latest message is checked, client-sent assistant turns are trusted, internal `brain.md` is in every chat prompt.|`api/chat/route.ts` (`messages`, `inspect`), `lib/brain.ts`|History from DB; public-only knowledge file.|
|P14|Medium|Uploads: public storage, no expiry; `brand-assets/upload` accepts any format `sharp` decodes (incl. SVG); size checked after buffering; originals keep EXIF.|`lib/storage.ts`, both upload routes|Allow-list formats, check length early, re-encode. Private storage is a product decision.|
|P15|Medium|Production responses include debug data and provider error reasons.|`api/chat/route.ts:438,609`, `image/studio:184`, `image/generate:54`, `post/image:105`|Strip in production.|
|P16|Medium|Weak validation on some fields; 6-character minimum password.|`brand/dna` `draft`, `image/overlay`, `auth/register`|Stricter schemas; min 8 for new passwords only.|
|P17|Low|No startup env validation; `.gitignore` misses plain `.env`.|`.gitignore:29`|Env module; ignore `.env*`.|
|P18|Low|No row-level security; admin access not logged.|`lib/schema.sql`, `app/admin/page.tsx`|Ownership tests; log admin views.|

## Checklist
| Check | Status | Evidence / ref |
|---|---|---|
|**Secrets and config**|||
|No secrets in client, logs, repo, history|PASS (static)|Bundle and history scans: no hits. No log line prints a key or hash. Prompts and user text are logged (`lib/prompt-log.ts`).|
|Server-only env, validated; `.env` ignored|PARTIAL|P17|
|HTTPS; debug off; no internal errors|PARTIAL|HSTS in `next.config.mjs`; `lib/http.ts` generic; P15; host redirect NEEDS ME|
|DB not public; not root|NEEDS ME|Set by `DATABASE_URL` role and Neon IP settings|
|**Authentication**|||
|Argon2id/bcrypt, never logged or returned|**FAIL**|bcrypt cost 11 (`register/route.ts:42`) is fine, but P4 returns the hash|
|Sessions expire; secure cookies; reset ends sessions|**FAIL**|NextAuth default expiry and cookie flags (no override, not observed over HTTPS); no reset, no revocation: P6, P7|
|Email verification enforced|**FAIL**|P6|
|Tokens random, hashed, expiring, single-use|NOT APPLICABLE|No such tokens exist (P6)|
|No email enumeration|**FAIL**|P9; no reset flow|
|OAuth takeover by email; redirects on-site|PARTIAL|Google requires `email_verified` and drops the password (`auth.ts:78-98`); P7, P8|
|**Access control**|||
|Every private page/route checks session|PASS (static)|Non-stub routes call `getOrCreateUser()`; pages via `(dashboard)/layout.tsx`, `admin/page.tsx`. `/onboarding` relies on `middleware.ts` and its APIs. No server actions.|
|Ownership before read/change/delete|PASS (static)|`user_id` filters and ownership joins; no two-user test|
|Frontend not trusted for ID, role, price, plan, credits|PASS (static)|ID from session; no client field writes plan or credits|
|Row-level ownership on tables|PARTIAL|P18|
|Admin protected; actions logged|**FAIL**|P1, P18|
|**Input and uploads**|||
|Server validation and sanitising|PARTIAL|P16|
|SQL/command/script injection|PASS (static)|Parameterised queries; one `sql.query` with zod-whitelisted columns (`brand/update:75`); no `child_process`, `eval`, `new Function`|
|XSS incl. AI output|PASS (static)|No `dangerouslySetInnerHTML`/`innerHTML`; React escaping. SVG builders not exhaustively reviewed.|
|CSRF|PARTIAL|P11|
|SSRF|PARTIAL|P12|
|CORS|PASS|No `Access-Control-*` headers set|
|Security headers|PARTIAL|P10|
|Webhook signatures|NOT APPLICABLE|`payment/webhook` is a stub; verify before Razorpay goes live|
|Uploads and private storage|**FAIL**|P14|
|AI cannot reveal secrets or others' data|PARTIAL|No secrets or other users' data go into prompts; P13|

## Needs you
- Sign in with Google as the admin address now, if not done (P1).
- Neon: confirm the app role is not the owner, restrict IPs, check backups.
- Vercel: confirm HTTPS redirect and env variables are server-only.
- OpenRouter and Ideogram: set spending limits (P2).
- Decide: email provider (P6), private or public image storage (P14).

## Inventory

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
