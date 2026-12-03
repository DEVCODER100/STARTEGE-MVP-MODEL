# Stratège launch checklist

Audited 2026-12-03, branch `security-audit` @ 7164cbd, under the rules at the top of `SECURITY_AUDIT.md`. The sections after the status table record the state before the fixes.

Evidence: code reading, `next build` output, HTML from a local production build with dummy settings, calculated contrast ratios. Not checked: the live site, Vercel/Neon/provider dashboards, a real browser pass with keyboard or screen reader.

Fixes approved and applied 2026-12-03 on branch `security-audit`; not deployed or pushed. Checked with type check, ESLint, production build, `scripts/security-fixes-test.ts`, `scripts/security-check.ts`, `scripts/runtime-check.mjs` (all passed) and one browser look at `/signup`. Logged-in screens (account page, upload dialog, task page) were **not** exercised in a browser.

## Status after fixes

|Item|Status|Evidence or what is left|
|---|---|---|
|Static public pages|PASS|build output|
|robots.txt, sitemap, noindex on private pages|PASS|runtime check; private layouts export noindex (logged-in HTML not fetched)|
|Title, description, H1, canonical, OG image|PASS|runtime check; `public/og.png`|
|301 redirects|NOT VERIFIED|need your list of old URLs|
|Alt text, lazy loading|PARTIAL|lazy loading added to in-app lists; alt wording not reviewed|
|WebP|**FAIL**|stored ads stay JPG/PNG so downloads work on social platforms; public pages use no photos. Unused PNGs in `public/` left in place|
|Organization schema, internal links|PASS|`app/(marketing)/page.tsx`, footer. Breadcrumbs not needed (no nesting)|
|Google Analytics and PostHog after consent|PARTIAL|banner with equal Accept/Reject, no script before consent (runtime check, browser). Live only once keys are set; not tested with real keys|
|Contact form|**FAIL (delivery)**|form, validation, trap field, bot check hook and rate limit pass; **no email service chosen**, so it says the message was not sent|
|Policies|DRAFT|`/privacy`, `/terms`, `/refunds`, `/cookies`; noindex, out of sitemap; TO CONFIRM items open|
|Consent on signup|PASS|unticked required box, enforced by the API; task-page save boxes now off by default. Google sign-up shows a notice only. Consent time and policy version are not recorded|
|Account deletion|PARTIAL|`/account`, `lib/account.ts`, in-memory database test. Uploads not referenced by any record, provider copies and backups are not removed. No data export|
|Data minimisation|PARTIAL|PostHog gets no name, email or query strings; prompts not logged in production. Flagged-prompt text still stored|
|Age check|OPEN|your instruction: decide later|
|Unsubscribe|N.A.|no marketing email|
|Claims|PARTIAL|examples labelled as made up; paid plan marked planned; limits and privacy wording corrected. `PricingPlans.tsx` is unused and still lists unbuilt features|
|DPDP|PARTIAL|notice and consent drafted; breach process, retention rules, processor terms, grievance contact and consent records still open|
|Licences|PARTIAL|`THIRD_PARTY_NOTICES.md`, Inter and Fraunces licences present; Anton, Archivo Black, Barlow Condensed and Orbitron licence files and image origins still needed|
|Contrast|PASS (calculated)|field borders now #8F8F8F; theme unchanged|
|Keyboard|PARTIAL|skip link, upload dialog role, Escape and focus trap added; no full keyboard or screen-reader pass|

New settings: `NEXT_PUBLIC_GA_ID`, `NEXT_PUBLIC_SITE_URL` (defaults to https://stratege.in).

## Original audit, before fixes

## A. Search and launch

| Item | Status | Evidence and gap |
|---|---|---|
|Static/server rendering of public pages|PASS|Build: `/`, `/pricing`, `/styleguide`, `/login`, `/signup` prerendered. `/login` has no `<h1>` in the served HTML (renders on the client)|
|robots.txt, sitemap.xml|FAIL|Both 404|
|noindex on login, dashboard, admin|FAIL|`/login` has no robots tag. Dashboard and admin redirect or require login but carry no noindex. `/styleguide` and `public/*.html` mock-ups are public and indexable|
|Unique title and description|FAIL|Same on every page (`app/layout.tsx:14`)|
|One H1 per public page|PARTIAL|`/`, `/pricing`, `/signup` one each; `/login` none in HTML|
|Canonical tags, Open Graph tags and images|FAIL|None|
|301 redirects for changed URLs|NOT VERIFIED|No redirects configured. Need the list of old URLs from the live site or Search Console. `/pricing/` already 308s to `/pricing`|
|Alt text|PARTIAL|`<img>` tags found carry `alt`; wording not reviewed; sample ads use `aria-label`|
|WebP and lazy loading|FAIL|Public pages draw samples in CSS (no images). In-app `<img>`: one `loading=` attribute only; stored output is JPG/PNG. About 2.6 MB of PNGs in `public/` look unused (confirm before removing)|
|Organization schema, breadcrumbs|FAIL / N.A.|No JSON-LD. Public pages are not nested, so breadcrumbs are not needed yet|
|Internal links|PARTIAL|Nav and footer link home, pricing, signup, login; footer also sends visitors to private pages and `/styleguide`|
|Google Analytics after consent|FAIL|No GA, no banner. PostHog starts without consent when its key is set|
|Search Console|NEEDS YOU|See section E|
|Contact form|FAIL|None, and no email provider|

## B. Data, cookies and third parties

**Collected:** name, email, Google profile image, password hash; brand profile, voice samples, website address; chats, briefs, posts, campaigns; uploaded photos, logos, screenshots; generated images; usage counts, events (including login method); flagged prompts, up to 2,000 characters, in `security_logs`; IP address used for rate limits (stored hashed once the migration runs). Image prompts are printed to server logs (`lib/ad-imagegen.ts:391`) and, outside Vercel, written to `logs/image-prompts.log`. `users` also has unused columns (`clerk_id`, `whatsapp_reminder`, `reminder_time`).

**Cookies and browser storage**

|Name|Purpose|Kind|
|---|---|---|
|Auth.js session, CSRF and callback cookies|Sign-in|Essential|
|`localStorage`: onboarding progress, guided tour seen; `sessionStorage`: pasted link|Function|Essential/functional|
|PostHog `ph_*` cookie and storage (library default)|Analytics|**Non-essential, set with no consent**|
|Cloudflare Turnstile (signup, if keys set)|Bot check|Essential; list in policy|

**Third parties**

|Service|Receives|When|
|---|---|---|
|OpenRouter, then Anthropic (Claude Sonnet/Haiku 4.5)|Chats, brand profile, voice samples, scraped site text, photos and screenshots|AI features|
|Ideogram|Image prompts (brand and offer details), reference images|Image generation|
|Vercel (hosting, Blob)|Everything served; files at **public** URLs|Always|
|Neon|Whole database|Always|
|PostHog (US host by default)|**Email, name**, user ID, page URLs with query strings|If key set|
|Google|Sign-in profile|Google sign-in|
|Cloudflare|IP, browser signals|Turnstile on|
|Remote browser (`RENDER_WS_ENDPOINT`)|Website addresses entered|If set|
|picsum.photos|Viewer's IP|Placeholder images in mock/fallback|
|WhatsApp (wa.me)|Message text|Only when the user clicks share|
|Razorpay (payment), email|Nothing: not built|—|

`next/font` serves the font from our own host.

## C. Legal, consent and claims

|Item|Status|Gap|
|---|---|---|
|Privacy, terms, refund, cookie policies|FAIL|None exist, and no page links to any. Drafts to be written after approval, marked DRAFT, covering AI content, output ownership, user responsibility for ad claims, and the third parties above|
|Cookie banner, equal reject|FAIL|None|
|Consent on forms|FAIL|Signup has no notice or consent. No pre-ticked consent box exists; "save to brand" boxes on the task page default on (`task/page.tsx:100-101`) and should be reviewed|
|Collect only needed data|PARTIAL|Review: flagged prompt text, prompt logging, name and email sent to PostHog, unused columns|
|Account and data deletion|FAIL|No route or button. Most tables cascade from `users`; `security_logs` does not, and Blob files must be deleted separately. No data export, correction request or retention periods|
|Unsubscribe|N.A. now|No marketing email is sent. Needed before the first one|
|Age check|FAIL|None. **Proposal: 18+ only**, an unticked "I am 18 or older" box at signup (and a step for Google sign-ups). Under DPDP anyone under 18 is a child and needs verifiable parental consent|
|Business and contact details|FAIL|None shown|

**Claims and dark patterns found**

1. `components/auth/SignupForm.tsx:55-80`, `lib/brand.ts:104`: "What founders made today" with "Posted in 4 minutes", "Used same day" for Nivaasa, which the landing page's samples treat as made up. **Reads as a fake testimonial. Remove or label as an example.**
2. `/pricing` sells Pro, credit packs, "cancel anytime"; the landing page says paid plans are not open, and no payment exists.
3. `/pricing` says "Unlimited" conversations and text; the code limits text generations to 10 a day (`lib/usage.ts:8`) and rate limits requests.
4. `/pricing` says 20 visuals a **month**; the code allows 20 a **day** per user and 200 a day in total.
5. `/pricing` says editing text on a visual is free; chat edits count against the image cap (`api/chat/route.ts:418`).
6. "High-res exports", "Priority support", "3 brand profiles", "Campaign history 30 days / Unlimited": not built.
7. "We don't train shared models on it or show it to anyone else": data goes to the providers above and images are on public URLs. Check provider terms, then reword.
8. "Most founders pick this" (`PricingPlans.tsx`, component not currently imported): unproven; remove with the file or the label.
9. No fake countdowns or hidden fees seen. GST treatment of ₹1,499 and ₹299 is not stated.

**DPDP Act 2023 and Rules 2025.** Searches report the Rules notified 13 November 2025 (one source says the 14th), with the main duties (notice, consent, security, breach notice, user rights, retention) from **13 May 2027** ([bulletin](https://dpdpaforum.org/bulletin/the-rules-2025-notified), [overview](https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Rules,_2025)). Confirm against the Gazette text; I did not read it.

|Duty|Today|
|---|---|
|Itemised plain-language notice, with how to withdraw consent and complain to the Board|Missing|
|Free, specific consent; withdrawal as easy as giving it|Missing|
|Access, correction, erasure, grievance contact, nomination|Missing|
|Security safeguards and access logs (my recollection: logs kept one year)|Partial, see `SECURITY_AUDIT.md`|
|Breach notice to users and the Board (my recollection: detailed report within 72 hours)|No process|
|Erase when no longer needed|No retention rules|
|Children: verifiable parental consent|No age check|
|Processor contracts and cross-border transfer|Providers are outside India; terms not reviewed|

## D. Licences and accessibility

|Item|Status|Evidence and gap|
|---|---|---|
|npm packages|PASS with notes|Direct: MIT, Apache-2.0, BSD, ISC. Transitive: sharp's libvips (LGPL-3.0, dynamically linked), caniuse-lite (CC-BY-4.0), dompurify (MPL or Apache), `busboy` and `streamsearch` declare nothing in the lock file. A licence notices page covers attribution|
|Fonts|PARTIAL|Only `fonts/OFL-Inter.txt` is present (Fraunces' is inside the zip). Add licence files for Anton, Archivo Black, Barlow Condensed, Orbitron, Fraunces. They are normally OFL; confirm the source of each file|
|Images and icons|NOT VERIFIED|Icons are inline SVG; origin of `public/*.png` and any device frames needs your confirmation. Google logo must follow Google's sign-in branding|
|Text contrast|PASS (calculated)|Near-black on white 19.8:1, muted 6.3:1, near-black on orange 6.35:1|
|Orange contrast|NOTE|Orange on white or white on orange is 3.12:1: fine for focus rings and large text, not small text. No such small-text use found by search|
|Control borders|FAIL|`--line-strong` 1.74:1 and `--line` 1.30:1, below 3:1 where the border is the only edge of a field. Darken `line-strong` to about #8F8F8F for fields only|
|Green and old colours|NOTE|`#087A55` remains in `PricingPlans`, `BrandBook` defaults and the unused demo, outside the white, orange, near-black theme|
|Keyboard|PARTIAL|Global focus ring (`app/globals.css:52-60`); menu closes on Escape. No skip link; asset upload dialog has no dialog role, focus trap or Escape (`AssetsManager.tsx:236`). Full keyboard walk not done|

## E. What I need from you

1. **Approve the fixes** (all of A to D, or name the parts).
2. **18+ only?** Recommended: yes.
3. **Business details** (I will not invent any): legal name and entity type, registered address, support and grievance email, grievance contact person, phone if shown, GSTIN if registered, governing city for disputes.
4. **Domain:** is `https://stratege.in` the canonical address, and which old URLs existed?
5. **Pricing:** hide paid plans until payments work (recommended), or keep them marked "planned"? What refund terms?
6. **Analytics:** Google Analytics as well as PostHog, or instead? Send the GA4 measurement ID (`G-...`).
7. **Contact form delivery:** which email service and receiving address? Add its API key to the environment yourself.
8. **Retention:** how long to keep chats, uploads, logs and deleted accounts.
9. Confirm the source of fonts and images, and whether "Nivaasa" is real and has agreed.

**Search Console (after the fixes are deployed):** add a Domain property for your domain at search.google.com/search-console; add the TXT record it shows at your DNS host; press Verify; submit `/sitemap.xml`; inspect `/` and `/pricing` and request indexing.

Legal drafts will be a starting point, not legal advice; have a lawyer review them before launch.
