# Stratège — Complete system dossier

**Code-verified:** 2026-09-09 (UTC)  
**Repository:** `DEVCODER100/STARTEGE-MVP-MODEL`  
**Branch:** `arena/01a08544-startege-mvp-model`  
**Purpose:** explain the product, architecture, memory/RAG behavior, image system, plan output, data model, routes, security, current status, and next plan.

> This dossier describes what the checked-out code actually does. It does not assume that a cloud secret is configured or that a production database is reachable from this workspace. Where an older project note disagrees with the active code, the active code is treated as authoritative and the mismatch is called out.

---

## 1. Executive answer

### What Stratège is

Stratège is a founder-facing marketing workspace. A founder supplies business context and an everyday business moment; Stratège turns that into strategy, written content, campaign tasks, and ready-to-post visual ads. The intended product feeling is a calm strategy desk rather than a generic chatbot.

The active stack is:

- **Next.js 14 App Router + React 18 + TypeScript** for the website and server routes.
- **Tailwind CSS** and a warm editorial design system.
- **NextAuth v5** with email/password and optional Google OAuth.
- **Neon Postgres** for users, brand memory, conversations, assets, outputs, usage, and events.
- **Claude Sonnet 4.5 and Haiku 4.5 through OpenRouter** for interpretation, vision, copy, classification, strategy, and chat.
- **Ideogram 4.0 Turbo** for most non-screenshot image backgrounds and product remixes.
- **Sharp and `@napi-rs/canvas`** for resizing, compositing, safe-zone text, logos, device frames, and final JPG rendering.
- **Vercel Blob** for production image storage; local development can use `public/generated/`.
- **PostHog** for optional client analytics.

### The most important truth about RAG

**There is no conventional vector RAG system in the current code.** There is no embedding model, vector database, chunking pipeline, similarity search, or retrieved citation list.

The product has three kinds of memory instead:

1. **Static product knowledge:** `brain.md` is read from disk, cached once per server instance, capped at 60,000 characters, and appended to the chat system prompt for ordinary text chat.
2. **Relational brand memory:** the signed-in user’s `brand_profiles` row is loaded from Neon on each relevant request and interpolated into prompts or passed into image/brief functions.
3. **Conversation and artifact state:** chats, messages, pending briefs, voice samples, image metadata, and render state are stored in Neon and/or sent by the client as conversation context.

This is best described as **prompt-injected product context plus relational memory**, not vector RAG.

### The image model truth

For the active Image Studio and Chat ad engine, the image model is **Ideogram 4.0 Turbo**, but it normally generates a **text-free background**. The application then draws the headline, subhead, CTA, checklist, price, and optional logo itself using canvas. This gives the app deterministic spelling, placement, and safe-zone control.

The codebase also contains older and separate image paths that send more of the creative prompt directly to Ideogram. Those paths should not be confused with the current `lib/ad-imagegen.ts` engine.

### What the user receives

Depending on the path, the output is one of the following:

- **Chat:** assistant reply, optional generated image URL, image metadata, recommended caption, usage, debug information, and chat ID.
- **Image Studio:** final image URL, generated copy, fallback flag, usage, and optional debug prompt/decision payload.
- **Campaign generator:** structured campaign row containing platform, post type, best time, idea, hook, caption, hashtags, rationale, WhatsApp copy, and three image URLs.
- **Post generator:** three angles — behind-the-scenes, lesson, and outcome — each with hook, body, and why it works.
- **Brief interpreter:** a plan shown before generation: product source, copy, mood, platform, aspect ratio, layout archetype, uploaded-image roles, and assumptions.

---

## 2. Product surface and user journey

### Public website

- `/` — marketing landing page.
- `/pricing` — pricing and beta explanation.
- `/styleguide` — visual/design reference.
- `/login` and `/signup` — authentication entry points.

### First-run journey

1. User creates an account using email/password or Google if Google credentials are configured.
2. Middleware protects the application routes.
3. The dashboard layout checks `brand_profiles.onboarding_complete`.
4. If onboarding is incomplete, the user is sent to `/onboarding`.
5. Onboarding can read a website URL, scrape basic metadata and a dominant brand color, then let the founder correct the result.
6. The founder fills product/service, USP, goal, audience, platforms, tone, and colors.
7. The data is saved to the user’s single `brand_profiles` row.
8. The user enters the strategy desk.

### Authenticated application

- `/dashboard` — the main chat workspace, called “the desk”.
- `/task` — Image Studio: palette/style cards, natural-language description, image uploads, brief plan confirmation, and final image.
- `/library` — gallery combining Image Studio creations and chat-generated images.
- `/brand` — Brand Book: brand fields, logo, and reusable screenshot/assets.
- `/upgrade` — currently explains private beta/free access; paid plans are not active.
- `/coach` and `/shipped` — currently redirect to `/dashboard`.
- `/admin` — allowlisted activity dashboard.

### Main user mental model

```text
Brand context → conversation or brief → structured decision → artifact
       ↑                                               ↓
       └────── stored history, feedback, assets, and reusable memory
```

### API route inventory

| Route | Method(s) | Purpose | Current state |
|---|---|---|---|
| `/api/auth/[...nextauth]` | NextAuth handlers | Credentials/Google session flow | Active |
| `/api/auth/register` | POST | Register or attach a password | Active |
| `/api/brand` | GET | Read current brand profile | Active |
| `/api/brand/update` | POST | Whitelisted atomic profile update | Active |
| `/api/brand/scrape` | POST | Read website metadata/colors | Active |
| `/api/brand/create` | POST | Placeholder response | Stub |
| `/api/brief/interpret` | POST | Founder text/uploads → plan | Active |
| `/api/chat` | POST | Text chat, ad brief, image generation, edits | Active |
| `/api/chats` | GET/POST | List/create chats | Active |
| `/api/chats/[id]` | GET/DELETE | Read/delete owned chat | Active |
| `/api/image/studio` | POST | Main dual-input Studio engine | Active |
| `/api/image/generate` | POST | Raw Ideogram generation, optional campaign update | Legacy/direct |
| `/api/image/regenerate` | POST | Older ad regeneration endpoint | Legacy/direct |
| `/api/image/overlay` | POST | Older text re-overlay endpoint | Legacy |
| `/api/upload` | POST | Authenticated image upload to Blob/local storage | Active |
| `/api/brand-assets/list` | GET | List reusable screenshot/assets | Active |
| `/api/brand-assets/upload` | POST | Store reusable asset + thumbnail | Active |
| `/api/brand-assets/[id]` | PATCH/DELETE | Edit/delete owned asset | Active |
| `/api/brand-assets/[id]/use` | POST | Increment asset usage | Active |
| `/api/campaign/generate` | POST | Structured campaign + 3 raw image URLs | Legacy/active |
| `/api/campaign/history` | GET | Last 30 campaigns | Active |
| `/api/campaign/feedback` | POST | Posted flag and outcome feedback | Active |
| `/api/post/generate` | POST | Three build-in-public angles | Active |
| `/api/post/image` | POST | Raw image for a post | Legacy/direct |
| `/api/usage` | GET | Daily usage snapshot | Active |
| `/api/events` | POST | Client copy/download events | Active |
| `/api/voice` | GET/POST | Read/save voice profile | Active |
| `/api/credits` | GET | Placeholder response | Stub |
| `/api/payment/create-order` | POST | Placeholder Razorpay endpoint | Stub |
| `/api/payment/verify` | POST | Placeholder Razorpay endpoint | Stub |
| `/api/payment/webhook` | POST | Placeholder Razorpay endpoint | Stub |
| `/api/whatsapp/reminder` | POST | Placeholder response | Stub |

---

## 3. System architecture graph

The visual architecture graph is supplied separately:

- `docs/stratege-architecture.mmd` — Mermaid source.
- `docs/stratege-architecture.svg` — standalone visual graph.
- The graph is also reproduced as a vector page in the PDF.

The high-level request path is:

```text
Browser
  → Next.js page or API route
  → NextAuth identity + Zod validation + rate limit + SSRF/security checks
  → Neon brand/profile/history reads
  → Claude/OpenRouter for reasoning, parsing, vision, or copy
  → Ideogram for a background/remix when the path needs one
  → Sharp/canvas for deterministic composition
  → Vercel Blob or local generated storage
  → Neon persistence + Library/event record
  → JSON response to the browser
```

### Main service boundaries

| Boundary | Code | Responsibility |
|---|---|---|
| Web/UI | `app/**`, `components/**`, `hooks/useChat.ts` | Pages, forms, chat state, plan confirmation, previews, downloads |
| Auth | `auth.ts`, `middleware.ts`, `app/api/auth/**` | Sessions, credentials, Google OAuth, route protection |
| Database | `lib/db.ts`, `lib/schema.sql`, `scripts/db-*.mjs` | Neon connection, retry, schema, migrations |
| Product context | `lib/prompts.ts`, `lib/brain.ts`, `brain.md` | Chat behavior and static product knowledge |
| Brief interpretation | `lib/brief-interpreter.ts`, `/api/brief/interpret` | Founder request → `ResolvedBrief` |
| Image engine | `lib/ad-imagegen.ts` | Orchestration, paths, render state, edits |
| Prompt decisions | `lib/ad-brief-parser.ts`, `lib/ad-brief-merger.ts`, `lib/ad-prompt-builder.ts` | Parse, default, resolve colors/levers, build background prompt |
| Copy/vision | `lib/ad-copy.ts`, `lib/claude.ts` | Claude calls for copy and image understanding |
| Rendering | `lib/text-overlay.ts`, `lib/device-frames.ts`, `sharp` | Final pixel composition |
| Image provider | `lib/ideogram.ts` | Ideogram generate/remix and placeholder fallback |
| Storage | `lib/storage.ts` | Blob/local storage, image loading, URL allowlist |
| Usage/security | `lib/usage.ts`, `lib/security.ts`, `lib/events.ts` | Limits, inspection, rate limiting, analytics events |

---

## 4. Memory and “RAG” — exact implementation

### 4.1 Static product knowledge (`brain.md`)

The file `lib/brain.ts` does this:

1. On the first call in a running server instance, read `brain.md` from `process.cwd()`.
2. Slice it to the first 60,000 characters.
3. Cache that string in a module variable.
4. Wrap it in an internal instruction block.
5. Append that block to `buildSystemPrompt(brand, mode)` in the **ordinary text path** of `/api/chat`.

The knowledge base is intended to let Stratège answer questions about its own pages, features, image workflow, limits, and pricing state. It is not dynamically queried by topic; the whole available block is injected.

Important limitations:

- The cache is per running server process, not a shared memory service.
- A deployment/server restart reloads the file.
- Updates to `brain.md` may not be visible until the process is restarted, depending on the runtime.
- It is appended to ordinary text chat, not automatically to every image-specific Claude call.
- It is product documentation, not a user’s private memory.

### 4.2 Brand memory (`brand_profiles`)

The onboarding and Brand Book write to one row per user. Relevant fields include:

- brand name, product/service, audience, USP;
- platforms, goal, tone/content style;
- language, city, country, budget, website;
- industry and role;
- brand colors and saved logo URL;
- onboarding completion and WhatsApp flag.

The row is read on each relevant request:

- dashboard greeting/chips;
- ordinary chat prompt construction;
- Image Studio generation;
- brief interpretation;
- campaign generation;
- brand page and asset workflows.

This is the main personalization source for image and text output.

### 4.3 Conversation memory

The UI stores an active conversation in React state. On each `/api/chat` call it sends up to 40 messages from the client state. The route also persists the latest user and assistant messages into:

- `chats` — title, mode, timestamps, `pending_brief`;
- `chat_messages` — role, content, image URL, image metadata, actions, timestamp.

When a chat is reopened, `/api/chats/[id]` fetches the full message history in chronological order and `useChat` restores it to the browser. The next request then sends that history back to the chat route.

This is **history replay**, not retrieval-augmented search. The route does not embed messages or search for semantically similar past turns.

### 4.4 Structured artifact memory

The system stores more than plain chat text:

- `chats.pending_brief` keeps a mode/color ad brief between chat turns.
- `chat_messages.actions` stores quick-reply chips.
- `chat_messages.image_meta` stores old editable-ad metadata.
- `chat_messages.image_meta.renderState` stores the v3 render state: background URL, palette, copy, mood, archetype, side, logo, product, and pending edit.
- `voice_profiles.voice_samples` stores pasted voice examples used by `/api/post/generate`.
- `brand_assets` stores reusable screenshots/assets and use counts.
- `events` stores behavior and layout-pick history.
- `daily_usage` stores post/image counters.

### 4.5 What is not present

The current repository has no evidence of:

- an embedding API call;
- a vector index or vector column;
- Pinecone, pgvector, Weaviate, Qdrant, Chroma, or similar;
- chunk IDs or document IDs used for retrieval;
- similarity ranking;
- RAG citations or source snippets;
- a scheduled memory-consolidation job.

**Correct explanation to a user:** “Stratège remembers your structured brand profile and saved conversations in its database, and it injects its own static product handbook into chat. It does not currently use vector RAG.”

---

## 5. The Image Studio plan/output flow

### Step A — Founder input

The Image Studio has two conceptual inputs:

1. **Starting-point controls:** nine color palettes and four styles append descriptive text to the textarea.
2. **Free-form description:** the textarea is the source of truth.

Quick actions include brand colors, optional saved logo, today’s date, and nearest festival. Upload roles are:

- `product_photo` — physical product hero;
- `screenshot` — SaaS/app/site screenshot path;
- `logo` — composited logo, never sent to Ideogram;
- `reference_style` — Claude vision extracts palette/mood hints only; the reference image is not composited.

### Step B — Interpretation and plan confirmation

For a non-screenshot role-tagged image, the UI calls `/api/brief/interpret` before spending an image generation.

That route:

1. authenticates the user;
2. applies generation rate limiting;
3. filters uploaded URLs through the Blob/local allowlist;
4. loads the user’s `brand_profiles` row;
5. optionally sends a resized style-reference image to Claude Sonnet for a short palette/mood note;
6. sends founder text, brand context, upload roles, and reference notes to Claude Sonnet;
7. parses and validates the JSON;
8. enforces hard product-source rules in code;
9. chooses a layout archetype and can avoid the last recent archetype;
10. returns `ResolvedBrief` plus a human summary.

The plan contains:

```text
brand: name, palette, isStratege
product: uploaded | named | none, optional name/imageId
uploadedImages: role-tagged image URLs
copy: headline, subhead, benefits, CTA, price, discount
mood: energetic | premium | minimal | warm | bold
platform: Instagram post/story, LinkedIn, Twitter, Facebook
aspectRatio: derived platform ratio
archetype: HERO_TYPE | HERO_LEFT | BANNER_BOTTOM | SPLIT_DIAGONAL | TEXT_HEAVY
assumptions: every gap the interpreter filled
```

The UI shows “Here’s the plan”, the summary, layout label, assumptions, and the message “Nothing is charged until you confirm”.

### Step C — Confirmed generation request

On confirmation the browser calls `/api/image/studio` with the original description, role-tagged images, selected logo option, and the structured brief.

The route returns:

```json
{
  "url": "final public image URL",
  "copy": { "headline": "...", "subhead": "...", "cta": "..." },
  "fallback": false,
  "usage": { "posts": {}, "images": {} },
  "debug": {
    "prompt": "background prompt",
    "parsedFields": "optional legacy parser result",
    "mergedFields": "optional defaults",
    "levers": "palette/side/archetype decisions"
  }
}
```

The final image is inserted into `generated_images` and appears in `/library`.

### Step D — Legacy/direct studio compatibility

`/api/image/studio` still accepts older fields (`photoUrl`, `mode`, `screenshotUrl`, `frameType`) and can run the older description parser path:

```text
free text
  → parseDescription (Claude Haiku, structured nulls)
  → mergeWithDefaults (brand + deterministic seed defaults)
  → writeAdCopy (usually Haiku)
  → renderFullCanvasAd
```

This compatibility is why the codebase has both `ResolvedBrief` and the older `AdBrief`/`ParsedBrief` contracts.

---

## 6. Image-generation engine — step by step

### 6.1 Entry points

The current main engine in `lib/ad-imagegen.ts` has these paths:

- `generateAd(brand, brief, seed)` — Chat ad flow.
- `generateFromDescription(brand, options, seed)` — Image Studio full-canvas flow.
- `generateScreenshotAd(brand, options, seed)` — screenshot/SaaS flow.
- `rerenderOverBackground(state)` — free text/logo/layout edit.
- `regenerateFromState(state)` — background edit that needs another model generation.
- `editAd(...)` — legacy v2 regeneration path.

Separate legacy/raw routes also call `lib/ideogram.ts` directly:

- `/api/campaign/generate`;
- `/api/post/image`;
- `/api/image/generate`;
- legacy `/api/image/overlay` and older `lib/imagegen.ts` helpers.

### 6.2 Model roles

| Task | Model/path | What it does |
|---|---|---|
| Ordinary chat | Claude Haiku via OpenRouter | Fast answer using brand prompt + `brain.md` context |
| Campaign plan | Claude Sonnet via OpenRouter | Structured campaign JSON |
| Build-in-public post | Claude Haiku via OpenRouter | Three post angles |
| Brief interpretation | Claude Sonnet via OpenRouter | Messy request → `ResolvedBrief` |
| Legacy description parser | Claude Haiku via OpenRouter | Text → `ParsedBrief` |
| Product vision | Claude Sonnet via OpenRouter | Describe physical product only |
| Screenshot vision | Claude Sonnet via OpenRouter | Describe SaaS screenshot category/UI/style |
| Ad copy | Claude Haiku via OpenRouter | Headline, subhead, CTA, sometimes color |
| Stratège self-marketing copy | Claude Haiku + validators/fallbacks | On-brand copy and CTA restrictions |
| Background generation | Ideogram 4.0 Turbo | Text-free background or generated product |
| Exact-photo product remix | Ideogram 4.0 Turbo remix | Keeps real uploaded product with `image_weight = 68` |
| Screenshot ad | Sharp/canvas | No Ideogram call in current path; flat brand field + frame + text |

### 6.3 Prompt decisions

`pickLever(seed)` uses an FNV-1a hash to deterministically choose:

- text/product side: left, right, or center;
- render style: 3D, studio photo, or editorial;
- font descriptor;
- background descriptor.

`mergeWithDefaults` fills missing fields using:

- explicit colors if provided;
- named palette if recognized;
- one explicit color plus cream;
- a brand color from the profile;
- otherwise a seeded non-brand palette;
- brand/category-based render style;
- selected or seeded side/background/mood.

The prompt builder then produces a **background-only** instruction. The prompt includes:

- selected `bg` and `accent` colors;
- mood-specific cinematic treatment;
- text-side negative space;
- explicit product rules;
- “no text, no letters, no numbers, no logos, no UI” rules;
- “no fake dashboards/charts” rules;
- Stratège-specific banned colors and hero treatments when self-marketing.

### 6.4 Product source behavior

| User input | Current behavior |
|---|---|
| No product image and no named product | Ideogram receives an abstract-background prompt; the engine must not invent a product |
| Named product | Ideogram generates that named product on the hero side |
| Uploaded product photo, Chat `exact` mode | Ideogram remix receives the uploaded image; `image_weight = 68` tries to preserve it |
| Uploaded product photo, Image Studio role `product_photo` | Ideogram makes an abstract background; Sharp composites the real uploaded image as a floating hero |
| Uploaded product photo, Chat `lookalike` mode | Claude vision describes it; the generated description is used as a lookalike subject |
| SaaS/site screenshot | Screenshot is framed/composited pixel-perfect; current screenshot path uses a flat Sharp brand-color field and does not call Ideogram |
| Logo | Loaded from Blob/local storage and drawn by canvas in a small archetype slot; never delegated to Ideogram |
| Style reference | Claude vision extracts hints; the reference itself is never placed into the final image |

### 6.5 Ideogram client behavior

`lib/ideogram.ts`:

- model/API is locked to Ideogram v4 endpoints;
- generation uses multipart `text_prompt`, `rendering_speed=TURBO`, aspect ratio, and 1–3 images;
- remix uses multipart `image`, `text_prompt`, `image_weight`, aspect ratio, and one image;
- default aspect mapping is `4x5` unless a path supplies another ratio;
- no `IDEOGRAM_API_KEY` returns deterministic `picsum.photos` placeholders with `fallback: true`;
- non-2xx, empty responses, timeout, or other errors also return placeholders instead of crashing the image call.

### 6.6 Deterministic final rendering

After Ideogram returns a background:

1. `loadImageBuffer` loads the remote/local image.
2. Sharp cover-resizes it to the requested canvas.
3. An explicitly uploaded product image can be framed and composited into the hero half.
4. The pre-text background is stored first as `backgroundUrl`.
5. The logo is loaded if opted in.
6. `drawSplitAdText` from `lib/text-overlay.ts` draws all copy with `@napi-rs/canvas`.
7. The renderer resolves one of five archetypes:
   - `HERO_TYPE`;
   - `HERO_LEFT`;
   - `BANNER_BOTTOM`;
   - `SPLIT_DIAGONAL`;
   - `TEXT_HEAVY`.
8. Headline casing, line wrapping, maximum lines, CTA pill, benefits/checks, price, logo slot, and side mirroring come from `lib/layout-archetypes.ts`.
9. A sampled background luminance check adds a feathered scrim when text contrast is below WCAG 4.5:1.
10. The final buffer is encoded as JPG and stored.

This is why the current active engine can guarantee spelling and placement better than asking an image model to render a long poster in one shot.

### 6.7 Self-marketing brand locks

If the brand is named “Stratège”/“Stratege” or has a self-marketing flag, the code applies locks only to that generation:

- weighted palette: cream 60%, green 25%, noir 15%;
- no purple, violet, indigo, neon, bright-blue, rainbow, or generic SaaS gradients;
- no fake dashboards, graphs, charts, robot/AI imagery, or abstract data visuals;
- concrete founder moments and editorial warmth;
- banned headline-pattern validators plus curated fallbacks;
- Stratège-specific CTA vocabulary;
- strict composition: one focal point, one support element, negative space, safe zone.

A normal user brand is not forced into these colors or voice rules.

### 6.8 Prompt visibility

Prompts and decisions can be inspected through:

- server console marker from `logPromptConsole`;
- local-only `logs/image-prompts.log` when not on Vercel;
- API `debug` response;
- `/task?debug=true` or development mode debug panel.

---

## 7. Chat flow and conversational editing

### Normal text turn

1. Browser sends the current messages to `/api/chat`.
2. User identity is loaded from NextAuth.
3. Rate limit: 20 chat messages per minute per process/user bucket.
4. Latest user text is checked for jailbreak patterns.
5. Chat row and latest message are persisted.
6. Brand row is loaded.
7. If it is not an image request, the route reserves one daily post slot atomically.
8. `buildSystemPrompt` injects brand fields and `brainContext` appends the static product handbook.
9. Claude Haiku is called through OpenRouter.
10. Assistant response is stored and returned.

### Image request in Chat

1. Keyword detection looks for image nouns plus creation verbs.
2. Ambiguous follow-ups use a small Claude Haiku classifier.
3. The route starts/resumes an `AdBrief` in `chats.pending_brief`.
4. For an uploaded photo it asks exact vs lookalike.
5. It asks for a color choice if missing.
6. Claude vision describes the product if needed.
7. Claude writes on-image copy.
8. `generateAd` calls the active image engine.
9. A caption is generated separately.
10. `image_url` and v2 metadata plus v3 `renderState` are saved on `chat_messages`.

### Editing an existing generated ad

The route looks up the most recent image message and its render state.

- **Text/headline/subhead/CTA/layout/logo-slot edit:** re-draws over the stored `backgroundUrl`; no Ideogram call and no image generation count.
- **Mood/background edit:** proposes the change, asks for “yes”, then regenerates the background and consumes one image generation.
- **Legacy v2 image without render state:** falls back to the older re-generation path and may consume an image generation.

Each edit becomes a fresh assistant image message while the prior state is cleared of pending edits.

---

## 8. Plan output and artifact contracts

### Image Studio plan object

Returned by `/api/brief/interpret`:

```text
{ brief: ResolvedBrief, summary: string }
```

The user-visible plan explains:

- which brand is being used;
- whether the hero is an uploaded product, named product, or abstract/no product;
- mood and platform;
- chosen visual layout;
- assumptions filled in by the interpreter;
- that generation has not happened yet.

### Image Studio final response

Returned by `/api/image/studio`:

```text
url       final JPG URL
copy      { headline, subhead, cta }
fallback  whether Ideogram was replaced by placeholder output
usage     posts/images counters
 debug    exact prompt and parser/merger/lever decisions
```

The app inserts the URL and headline into `generated_images` and the Library unions it with chat image messages.

### Chat image response

Returned by `/api/chat` after generation:

```text
reply       ready-to-post explanation plus optional recommended caption
imageUrl    final visual URL
imageMeta   v2 copy/mode/color/lever + message id
fallback    placeholder status
usage       daily post/image snapshot
chatId      persistent conversation id
debug       prompt and image decisions
```

### Campaign response

`/api/campaign/generate` is a separate, older structured campaign path. It asks Claude Sonnet for:

- platform;
- post type;
- best local time plus reason;
- specific idea;
- hook;
- ready-to-copy caption;
- hashtags;
- why the idea works;
- optional WhatsApp status and broadcast;
- an image prompt.

Then it calls Ideogram for three image URLs, saves a `campaigns` row, and returns:

```text
{ campaign, model, fallback, imageFallback }
```

The campaign UI can mark a campaign posted and store feedback: `orders`, `likes`, or `nothing`.

### Build-in-public post response

`/api/post/generate` uses `voice_profiles` plus `lib/prompts-v2.ts`. Full generation returns three JSON angles:

```text
bts:     { hook, body, why }
lesson:  { hook, body, why }
outcome: { hook, body, why }
```

A later request can regenerate only one angle for an existing post. Full generations count against the 10/day post cap; angle regeneration is designed to be free.

### Generated image file

The active full-canvas renderer returns a JPG with one of these exact target sizes:

- `1:1` → 1080 × 1080;
- `4:5` → 1080 × 1350;
- `9:16` → 1080 × 1920;
- `1.91:1` → 1200 × 628;
- `16:9` → 1200 × 675.

Ideogram receives the nearest supported aspect; Sharp cover-crops to the exact target canvas.

---

## 9. Data model and persistence

The fresh schema is in `lib/schema.sql`; historical upgrades are in `scripts/db-migrate-*.mjs`.

| Table | Role |
|---|---|
| `users` | Local identity, plan enum, credits, reminder flags |
| `auth_accounts` | OAuth provider links |
| `brand_profiles` | One per user; core brand memory, logo, onboarding state |
| `voice_profiles` | Founder voice samples and audience/building context |
| `posts` | Three-angle build-in-public outputs and posted state |
| `chats` | Conversation container, mode, pending brief |
| `chat_messages` | History, generated image URL, image metadata, quick actions |
| `campaigns` | Structured campaign output, images, posting state, feedback |
| `daily_usage` | Per-user/date post and image counts |
| `brand_assets` | Reusable screenshots/assets, thumbnails, frame defaults, usage |
| `generated_images` | Image Studio gallery rows |
| `credit_transactions` | Future/legacy credit ledger |
| `subscriptions` | Future/legacy plan/subscription rows |
| `events` | Behavior, generation, limit, login and layout events |
| `security_logs` | Logged blocked/jailbreak inputs |

### Storage

- Production image uploads and outputs use Vercel Blob when `BLOB_READ_WRITE_TOKEN` exists.
- Local development writes generated output to `public/generated/`.
- On Vercel, missing Blob configuration fails clearly because the filesystem is read-only.
- Server-side image fetching accepts only local generated paths or Vercel Blob hostnames, which is the main URL allowlist for image routes.

---

## 10. Security, limits, and operations

### Authentication and authorization

- NextAuth JWT sessions.
- Email/password uses bcrypt hashes in `users.password_hash`.
- Google provider is registered only if both Google environment variables are present.
- All protected API routes use `getOrCreateUser()` and parameterized Neon queries.
- Per-user ownership checks protect chats, assets, campaigns, and images.

### Input/security controls

- Zod schemas validate route bodies.
- Jailbreak inspection detects common role-change/prompt-leak patterns and logs blocked attempts.
- Uploads sniff JPG/PNG/WebP magic bytes and enforce 8 MB or 10 MB caps depending on endpoint.
- Website scraping uses DNS/IP private-range checks, manual redirect validation, timeouts, and `cheerio` parsing.
- Image URL loading is allowlisted to local generated paths and Vercel Blob URLs.
- Response headers include `nosniff`, `DENY` framing, strict referrer policy, HSTS, and a restrictive permissions policy.

### Current MVP usage behavior

- **Text posts/chat generations:** 10 per day through `daily_usage.post_count`.
- **Images:** `MVP_LIMITS.images` is `null`, and `canGenerateImage()` currently always returns true. Image counts are still tracked in `daily_usage.image_count`.
- **Rate limiting:** in-memory token buckets: chat 20/min, generation 10/hour, login 5/15min. The code explicitly warns that serverless instances do not share this state, so it is best-effort rather than a global security boundary.
- **Payments:** Razorpay client/signature helper exists, but payment API route handlers currently return placeholder messages. Payments are not active.
- **Credits:** campaign code can deduct/refund `users.credits`; the current private-beta product path does not rely on paid image credits.

### External configuration

| Service | Environment variable | Used for |
|---|---|---|
| Neon | `DATABASE_URL` | Postgres connection |
| OpenRouter | `OPENROUTER_API_KEY` | Claude chat/vision/copy |
| Ideogram | `IDEOGRAM_API_KEY` | Image generation/remix |
| Vercel Blob | `BLOB_READ_WRITE_TOKEN` | Production image storage |
| NextAuth | `NEXTAUTH_URL`, `NEXTAUTH_SECRET` | Session configuration |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional OAuth |
| Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Future payments |
| PostHog | `NEXT_PUBLIC_POSTHOG_KEY`, optional host | Client analytics |
| Runtime | `NODE_ENV`, `VERCEL` | debug/storage behavior |

Secrets are expected in `.env.local` and deployment environment settings, not Git.

---

## 11. Status: built, partial, and not active

### Built in the checked-out code

- Landing, pricing, login, signup, onboarding, dashboard, Brand Book, Image Studio, Library.
- NextAuth credentials and optional Google sign-in.
- Website scrape/import for basic brand metadata.
- Brand profile editing and logo upload.
- Role-tagged image uploads and reusable Brand Book screenshot assets.
- Brief interpretation with assumptions and pre-generation confirmation.
- 9 palettes, 4 styles, 5 rendering archetypes, deterministic levers, repeat guard.
- Ideogram generate/remix client with placeholder fallback.
- Sharp/canvas deterministic text and logo overlay.
- Screenshot/device-frame path with pixel-perfect screenshot compositing.
- Chat image generation, captions, stored render state, natural-language edits.
- Text content, campaign, and build-in-public post routes.
- Library union of Image Studio and chat-generated images.
- Daily usage tracking, event logging, security logs, and optional PostHog.

### Partial or legacy

- `brain.md`, `IMAGE-WORKFLOW.md`, and `RICH-AD-WORKFLOW.md` contain historical statements that say Ideogram renders all text. The active `lib/ad-imagegen.ts` + `lib/text-overlay.ts` path now draws the final text in code. Those docs need a future cleanup pass.
- `lib/imagegen.ts`, `image-brief.ts`, `image-prompt-builder.ts`, `overlay.ts`, and `/api/image/overlay` are retained legacy paths.
- `/api/campaign/generate`, `/api/post/image`, and `/api/image/generate` use the older direct Ideogram client rather than the full render-state engine.
- Some UI components are placeholders or redirects (`GuidedEditor`, question components, Coach/Shipped pages).
- The `ResolvedBrief` plan is interpreted in `/api/brief/interpret` and passed back by the browser; the Studio route itself still supports legacy parsing for compatibility.

### Not active or still to build

- Conventional vector RAG / semantic memory retrieval.
- Payment order creation, payment verification, and webhook implementation.
- Password reset and email verification.
- Global distributed rate limiting.
- Production verification of every authenticated screen in this workspace.
- Stronger lifecycle cleanup for all intermediate background blobs.
- True model-cost accounting and user-facing image credit enforcement.
- A single unified image pipeline for every legacy route.
- Additional user-facing controls for editing a confirmed plan instead of discarding it.

---

## 12. Recommended next plan

### Phase 1 — Make the current source of truth obvious

1. Update the historical image workflow docs to state that the active engine is text-free Ideogram background + deterministic Sharp/canvas overlay.
2. Mark campaign/post/image legacy routes explicitly in the UI or consolidate them behind `lib/ad-imagegen.ts` where appropriate.
3. Align all user copy with real limits: image generation is currently unlimited in MVP even though some screens say “uses 1 credit”.
4. Add a small in-app “How this was made” debug/decision view for the plan, model path, and whether an image generation was spent.

### Phase 2 — Make memory a real product feature

1. Keep `brand_profiles` as the authoritative structured profile.
2. Add a `memory_items` table for durable user facts, preferences, corrections, and outcomes.
3. Store source, timestamp, confidence, and user-editability for every memory item.
4. Add embeddings only when there is a clear retrieval need; use pgvector or another shared store, not in-memory maps.
5. Retrieve only a small top-k set relevant to the current request and show “why Stratège knows this” in the UI.
6. Keep `brain.md` as static product documentation, separate from private user memory.

### Phase 3 — Make generation reliable and economical

1. Standardize all image requests on one orchestrator and one response contract.
2. Keep screenshot and logo compositing outside the image model.
3. Store model name, provider, prompt hash, fallback reason, duration, and cost estimate with each generation.
4. Make generation idempotent where possible and clean up intermediate `backgroundUrl` files.
5. Enforce image quotas atomically when billing is activated.

### Phase 4 — Complete the business layer

1. Implement Razorpay order, signature verification, webhook idempotency, subscription state, and ledger reconciliation.
2. Replace in-memory rate limiting with shared atomic storage.
3. Add password reset/email verification.
4. Add admin dashboards for latency, provider errors, fallbacks, costs, and retention rather than only counts.

### Phase 5 — Make the plan/output experience the signature feature

1. Let users edit the interpreted plan directly: product source, platform, mood, layout, copy, assumptions.
2. Show the final plan beside the final artifact.
3. Let users regenerate one block (copy, background, product treatment, logo) rather than the whole asset.
4. Persist versions and compare outcomes.
5. Capture feedback back into structured memory only after the user confirms it.

---

## 13. Source map for future maintenance

| Topic | Primary files |
|---|---|
| Product knowledge | `brain.md`, `lib/brain.ts` |
| Chat orchestration | `app/api/chat/route.ts`, `components/chat/**`, `hooks/useChat.ts` |
| Brand prompt | `lib/prompts.ts` |
| Brief plan | `app/api/brief/interpret/route.ts`, `lib/brief-interpreter.ts`, `lib/resolved-brief.ts` |
| Studio route | `app/api/image/studio/route.ts`, `app/(dashboard)/task/page.tsx` |
| Image engine | `lib/ad-imagegen.ts` |
| Image API | `lib/ideogram.ts` |
| Image prompt | `lib/ad-prompt-builder.ts`, `lib/prompt-constants.ts` |
| Copy and vision | `lib/ad-copy.ts` |
| Deterministic overlay | `lib/text-overlay.ts`, `lib/layout-archetypes.ts` |
| Screenshot frames | `lib/device-frames.ts` |
| Brand locks | `lib/brand-locks.ts` |
| Memory tables | `lib/schema.sql`, `lib/db.ts` |
| Image storage | `lib/storage.ts` |
| Usage/security | `lib/usage.ts`, `lib/security.ts`, `lib/events.ts` |
| Auth | `auth.ts`, `middleware.ts`, `app/api/auth/**` |
| Legacy campaign/post paths | `app/api/campaign/**`, `app/api/post/**`, `app/api/image/generate/route.ts` |

---

## 14. Quick points / one-page cheat sheet

- Stratège is a Next.js founder marketing desk, not only a chatbot.
- Brand onboarding writes one structured profile row in Neon.
- Ordinary text chat gets the brand profile plus the static `brain.md` handbook.
- There is no vector RAG, embeddings, or similarity search today.
- Chat history is persisted in `chats`/`chat_messages` and replayed by the browser.
- Image Studio can interpret a request into a plan before generation.
- The plan contains product source, copy, mood, platform, ratio, layout, roles, and assumptions.
- Claude handles reasoning, vision, parsing, copy, and chat.
- Ideogram 4.0 Turbo handles most non-screenshot visual backgrounds and exact-product remix.
- The active ad engine asks Ideogram for no text, then Sharp/canvas draws text and logos.
- Product photos, screenshots, and logos are composited deterministically when their role requires it.
- Five archetypes control layout; seeded levers control side/render/font/background.
- Text edits can be free because the stored background is reused.
- Mood/background edits require a new image generation.
- Screenshot ads currently use a flat Sharp brand-color field and do not call Ideogram.
- Final images are stored in Vercel Blob in production or local `public/generated/` in development.
- Library combines Studio rows and chat image messages.
- Text post cap is 10/day; image cap is unlimited in current MVP code, though image counts are tracked.
- Razorpay routes are placeholders; paid billing is not active.
- Main technical risk: multiple old image workflows/docs describe different behavior.
- Main product opportunity: turn current structured memory into transparent, user-editable memory and eventually add true, scoped retrieval.

---

*End of dossier.*
