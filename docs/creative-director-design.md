# Brand DNA → Creative Director → Poster pipeline — design doc

Revision 2 (2026-12-02): **Brand DNA already exists** (scraper + onboarding + `brand_profiles`). Section 2 is now an AUDIT of what exists and a list of small additions — nothing is rebuilt. The Creative Director now lives inside the personalised-plan step (§3.4). The multi-brand test now runs the real flow (§7).

Status: DESIGN ONLY. Nothing here is implemented. No images were generated for this document (the only data used is the 2026-12-01 matrix run in `benchmark/runs/2026-12-01/` and a read-only pixel probe over its saved images).

---

## 0. Where the pipeline is today, and the proposed shape

```
today:   request ─► interpreter ─► copywriter ─► preset (HASH of seed) ─► prompt ─► Ideogram ─► vision check ─► code layer
                          ▲
            brand_profiles: only brand_colors[0], logo_url (opt-in), product, tone, usp, audience reach the ads (see §2.1)

proposed:
  ONBOARDING (existing 5 screens → 7, see §2.4)
     URL → scrape (extended) → DNA review (fix in one click) → business → audience → vibe → market
        │
        ▼
  PERSONALISED PLAN step (existing slot, today a static card — see §2.1 note)
     Sonnet: DNA + answers → content plan  AND  visual_direction (= Creative Director output, stored on the brand)
        │
        ▼ per ad
  Creative Director refine (small Sonnet call or deterministic):  visual_direction + request + offer → scene/palette/fonts/layout
        ▼
  Offer-aware copywriter ─► scene-specific prompt ─► Ideogram (headline + subline + hero only)
        ▼
  Free-zone detector + deterministic margin measurement
        ▼
  Code layer: commerce block, checklist, urgency, CTA, T&Cs, logo — every element contrast-checked
        ▼
  Vision check (spelling only) → store state (free re-render later)
```

---

## 1. Why 7 of 14 scenario-A ads failed (read-only analysis)

### 1.1 Verdict: real margin misses, plus a noisy check — not spelling, not an over-strict spelling check

| Question | Answer from the data |
|---|---|
| Did any failing ad fail on spelling? | **No.** 0 spelling failures in all 16 poster runs: every headline and subline was transcribed exactly as intended. |
| What did the 7 fail on? | **Headline margin < 6% — every one of them.** Failing brands: Razer, Logitech G, Alienware, Nike, Royal Enfield, Nivaasa, Brew & Bun. |
| Is the 6% rule too strict? | The rule itself is defensible (a 4:5 post is centre-cropped to 3:4 in a profile grid, which removes ~3.3% top and bottom). Ideogram simply does not obey it: with a "fill the width" headline it sits at 3–5% from the edge. |
| Is the CHECK too strict / wrong? | **It is noisy, in both directions.** The margin numbers are Claude's visual estimates. I measured the same 14 images independently by pixel edge-detection in the headline band (crude, so treat as a cross-check, not ground truth): |

| Brand | Vision L/R/T | Pixel L/R/T | Vision | Reading |
|---|---|---|---|---|
| Razer | 4/4/4 | 3.4/3.6/3.8 | FAIL | agree — real miss |
| Logitech G | 4/4/4 | 4.2/4.2/3.7 | FAIL | agree — real miss |
| Royal Enfield | 5/2/5 | 4.8/5.1/4.5 | FAIL | agree on fail (right edge 2% looks wrong) |
| Nivaasa | 4/4/5 | 3.5/6.9/5.1 | FAIL | agree — real miss |
| Brew & Bun | 4/8/5 | 4.2/4.8/4.8 | FAIL | agree — real miss |
| Alienware | 7/**2**/7 | 8.6/8.7/6.9 | FAIL | **probably a false fail** (vision's 2% right margin not supported) |
| Nike | 5/**2**/**2** | 4.9/18.6/15.0 | FAIL | disputed (pixel probe is distorted by black-on-orange text; left ≈ 5% either way, so still short) |
| Wakefit, Minimalist, Tanishq, PhysicsWallah, IronWorks, Sleepy Owl | 6–10 | 5.2–6.7 | PASS | **borderline passes**: several measure 5.2–5.9% by pixels |

So: ≥5 of the 7 failures are genuine; 1–2 are likely false fails; and ~5 passes are really borderline. Near the threshold the LLM estimate (±2–3%) is a coin flip. That is why retries behaved randomly.

### 1.2 Retries were poor value

Scenario A (14 poster runs):

| | Runs | Ideogram calls | Est. cost |
|---|---|---|---|
| Passed first attempt (ASUS, Sleepy Owl, PhysicsWallah, IronWorks) | 4 | 4 | $0.21 |
| Retried and recovered (Wakefit, Minimalist, Tanishq) | 3 | 7 | $0.32 |
| Retried twice and still failed (7 brands) | 7 | 21 | $0.95 |
| **Total** | 14 | **32** | **≈ $1.48** (+$0.012 Zoho) |

Scenario A overall: **32 Ideogram calls, ≈ $1.50** (estimate at $0.03/image + vision + text LLM calls; Ideogram's real price for 1792×2240 is unconfirmed). 21 of those 32 calls (66%) were spent on the 7 failing brands. Across all poster runs, 22 of 38 generations were retries and they rescued only 4 runs (33% of retried runs). Every retry was for margin, which the retry prompt cannot reliably change.

Per brand (scenario A):

| Brand | Ideogram calls | Retries | Result | Est. $ | Seconds |
|---|---|---|---|---|---|
| Razer | 3 | 2 | FAIL | 0.136 | 117 |
| ASUS ROG | 1 | 0 | PASS | 0.052 | 24 |
| Logitech G | 3 | 2 | FAIL | 0.136 | 60 |
| Alienware | 3 | 2 | FAIL | 0.136 | 55 |
| Nike | 3 | 2 | FAIL | 0.136 | 55 |
| Royal Enfield | 3 | 2 | FAIL | 0.136 | 55 |
| Wakefit | 2 | 1 | PASS | 0.094 | 52 |
| Minimalist | 2 | 1 | PASS | 0.094 | 38 |
| Tanishq | 3 | 2 | PASS | 0.136 | 60 |
| Sleepy Owl | 1 | 0 | PASS | 0.052 | 23 |
| PhysicsWallah | 1 | 0 | PASS | 0.052 | 29 |
| Zoho (screenshot) | 0 | – | n/a | 0.012 | 6 |
| Nivaasa | 3 | 2 | FAIL | 0.136 | 54 |
| Brew & Bun Cafe | 3 | 2 | FAIL | 0.136 | 59 |
| IronWorks Gym | 1 | 0 | PASS | 0.052 | 20 |

(Whole run: 40 Ideogram calls, ≈ $1.86; 2 of those 40 were spent on the run that halted at the cap and produced no image.)

### 1.3 What to change in the check (design)

1. **Stop asking an LLM for numbers.** Measure the headline's bounding box deterministically: Ideogram's output is a known gradient field plus a headline in the top band. Fit a smooth background from the border rows/columns, threshold the residual in the top ~35%, take the bbox. Keep Sonnet only for transcription (spelling) and "is the bottom zone clear".
2. **Policy by edge, tied to a reason.** Top ≥ 6% (grid-crop safe), left/right ≥ 5%, bottom handled by the zone logic. Tolerance ±0.5%.
3. **Fix margins by transform before retrying.** If the measured bbox is inside the margin, scale the Ideogram image to ~94% and extend the canvas with edge-replicated + gradient-blended border, then resample to the target size. A 3.5% edge becomes ≈ 6.2% with zero Ideogram cost. Cap at one visual retry after that, only for spelling or a hero that collides with the headline.
4. Keep the max-2-retry budget for spelling failures only (none occurred so far).

---

## 2. Brand DNA — audit what exists, add the minimum

### 2.1 Audit 1 — which fields reach the image prompt today (traced through the code)

`brand_profiles` columns and where they come from / go:

| Field | Collected how | Reaches the IMAGE prompt? | Where it is actually used |
|---|---|---|---|
| `brand_colors` | scraper (1 hex) + onboarding step 4 text box | **Yes, but only the FIRST hex.** | `resolveBrandColor` takes the first `#hex`; `resolveCombo("brand")` → the 2-colour pair `[darken(accent,55%), accent]` that becomes the poster's gradient colours. A user who types `#087A55, #F5F1E8, #171713` gets one colour used. |
| `logo_url` | Brand Book / Image Studio upload only (never in onboarding) | Yes, **opt-in** (`useBrandLogo`) | code-drawn logo slot, never sent to Ideogram |
| `product` | scraper (meta description!) + step 2 | **Yes, in poster mode** (and wrongly): used as the hero subject when no product is named | `generatePosterAd` falls back to `brand.product` — this is why scenario B invented products. In the Sharp path it is never used for the hero. Also copywriter "Product line", interpreter context, and the render-style regex |
| `industry` | **never asked** (not in onboarding) | Only the render-style regex | `renderForBrand` (saas/d2c/agency keywords) → affects the `render` phrase only when a product is named. Usually empty → regex falls through |
| `content_style` (tones) | onboarding step 4 chips | **No visual effect** | copywriter tone + interpreter context only. "Premium"/"Minimal"/"Bold" never change scene, palette or fonts |
| `target_audience`, `usp` | onboarding steps 2–3 | No | copywriter prompt only |
| `brand_name` | scraper (editable nowhere on the review screen) | No | copywriter/interpreter text; Stratège brand-lock detection |
| `country` | **never asked** | Only currency (new `currencyForBrand`) | default ₹ otherwise |
| `goal`, `platforms`, `language`, `city`, `whatsapp_enabled`, `budget`, `role`, `posting_time`, `website` | goal/platforms/website asked; **language, city, whatsapp, budget, role, posting_time never asked** | **No** | used by the chat system prompt (`prompts.ts`) and nothing visual. `language` is not applied to ad copy at all (the ad copywriter ignores it) |
| scraper output: `ogImage`, `headings[]`, `description` | returned by `/api/brand/scrape` | **Discarded** | onboarding saves only `website`, `brand_name`, `product`, `brand_colors` |
| `lib/creative-direction.ts` (style/layout/typography/energy classifier from industry/audience/goal) | – | **Dead** | only `resolveBrandColor` is still imported; the rest (VisualStyle, CreativeLayout, palette builders) is used only by the retired overlay flow |

**Collected but never used for images:** goal, platforms, language, city, whatsapp, budget, role, posting_time, website; tone beyond copy; scraped `ogImage`, `headings`, `description`; and 2 of 3 typed brand colours. **Never collected but needed:** industry/category, imagery style, light/dark, fonts, logo (at onboarding), country/currency, a vibe.

> **Note — "personalised plan":** in this repository onboarding step 5 ("Your strategy desk is ready") is a **static card** with hard-coded copy; there is no LLM-generated plan and no stored plan. The nearest things are the `strategy` chat mode and the marketing demo copy. If a generated plan exists in another branch or in production, point me at it; otherwise §3.4 designs it as a new step that reuses this slot.

Onboarding today: 6 chapters = **Import** (URL) → **Review** (read-only: brand, product, website, colours) → **Business** (product, USP, goal) → **Audience** (audience text + chips, platforms) → **Voice & visual** (8 tone chips + a free-text colours box) → **First post** (static). The 9 files in `components/onboarding/questions/` are 5-line unused stubs (dead code).

### 2.2 Audit 2 — the existing scraper on your 8 URLs (run 2026-12-02, plain GETs; results in `benchmark/audit/scraper-audit.json`)

Real look = checked in the in-app browser the same day.

| Site (as given) | Scraper result | Real look | Verdict |
|---|---|---|---|
| **razer.com** | name Razer · colour **#44D62C** · og image ✓ · 6 headings | black site, neon green | ✅ correct. (Product text = `Cutting-edge technology✅ Excellent engineering✅ Sustainable✅ Shop Razer's catalogue…` — the page's meta description, emoji and all; that is where the benchmark "checklist" came from.) |
| **nike.com** | redirected to nike.in · **#111111** (theme-color) · og ✓ | black/white, no brand colour on the site (orange appears only in imagery) | ✅ correct, but a "brand colour" scraper can never find Nike orange; DNA must allow a monochrome palette |
| **tanishq.com** | **403 blocked** (also `tanishq.co.in`: 403) · no colour, no name beyond the domain | warm cream/gold with maroon buttons; browser loads fine | ❌ blocked by bot protection (UA/WAF) though the site is public |
| **minimalist** (`beminimalist.co`) | **#54A5CD** (light blue) · og ✓ | white page, black wordmark, orange promo banner (#FB6900 in CSS ×1) | ❌ **wrong**: the blue is `--wizzy-primary`, a third-party search-widget variable, not the brand |
| **sleepyowl.co** | **#1774FF** (blue, from `theme-color` and the button variable) · og ✓ | hero is dark red/maroon + white, yellow "New launch" tag, black owl logo; blue is just a UI dot | ❌ **wrong/partial**: UI chrome colour, not the brand look (and the hero changes by campaign) |
| **wakefit.co** | **403 blocked** (also `www.`) · nothing | **violet/purple** + peach, white cards | ❌ blocked. (My earlier test matrix used blue `#0052CC` — wrong for this brand; the real flow would have caught it) |
| **physicswallah.com** | 114-byte JS shell → "no metadata" · name "Physicswallah" | n/a (JS app) | ❌ empty. The real site is **pw.live**: scraper then returns **#4F2FE0** (indigo ✓) but `brand_name` = the whole page title and `product` = "Homepage Revamp" (junk) |
| **royalenfield.com** | **#DAAA00** (gold) · og ✓ | dark/charcoal site, gold links, red accents (`#DA291C` appears ×21 in CSS vs gold ×8) | ⚠️ partial: gold is right as an accent, the dominant red is missed |

Score on the 8 URLs as given: **2 correct, 1 partial, 2 wrong, 3 blocked/empty.** Colours are wrong when a third-party/UI variable wins (Minimalist, Sleepy Owl) and absent when the site blocks the request (Tanishq, Wakefit) or renders client-side (physicswallah.com). The scraper never returns fonts, light/dark, imagery, or more than one colour.

What an **extended** extractor can see (same pages, read-only probe — see JSON): Razer: dark body (`#000`), `Roboto Condensed`/`Inter`, vivid colours led by `#44D62C ×117` ✓; Nike: `Nike Futura ND`/`Helvetica Now` (condensed-heavy / grotesk), light page, `#111111`; Minimalist: `DM Sans`/`Proxima Nova`, body `#FFFFFF`/text `#000000` (**monochrome brand** — vivid CSS colours are noise); Sleepy Owl: `Knockout`/`Moret`/`Rubik` (condensed + serif), brown/purple secondary colours; Royal Enfield: `GuardianSansXCond` (condensed), `Montserrat`; blocked sites: nothing. So fonts, light/dark and multi-colour lists are **extractable on the sites that respond**, and colour needs *context-weighting + a vision pass* to avoid the two failures above.

### 2.3 What to add (kept small — extends the existing profile, no new subsystem)

Store as one new column `brand_profiles.visual_dna jsonb` (+ `visual_dna_confirmed_at`). It is derived from existing columns where they already exist and filled by the changes below. Shape (every field has `value`, `source` ∈ `logo | website | photo | reference | chip | assumed | user`, `confidence` ∈ `high | medium | low`):

```json
{
  "palette":   { "primary": {…}, "secondary": {…}, "accent": {…}, "neutral": {…}, "monochrome": false },
  "light_or_dark":  { "value": "dark", … },
  "headline_font_style": { "value": "condensed-heavy", "css_fonts": ["Nike Futura ND"], … },
  "imagery_style":  { "value": "studio|lifestyle|flat-lay|illustration", … },
  "vibe":           { "value": "bold", … },
  "category":       { "value": "sports_fitness", … },
  "logo_url":       { … },
  "images":         [{ "url": "…", "role": "hero|product|lifestyle" }],
  "reference_ad":   { "palette": ["#…"], "lighting": "…", "composition": "…", "source": "reference" },
  "warnings":       ["website blocked (HTTP 403) — palette from logo + chips"]
}
```

**Additions, by cost (1 = cheapest):**

1. **3–5 colours** (scraper): weighted CSS colours (button/link/heading/header contexts), `theme-color`, up to 3 linked stylesheets, og:image/hero dominant colours. **Exclude third-party widget variables** (`wizzy`, `klaviyo`, `hotjar`, `intercom`, `zendesk`, `cx-` storefront framework defaults, etc.) and anything only in cookie/consent CSS. Add a `monochrome` flag when saturated colours are rare (Nike, Minimalist): primary = black/white, accent = the best saturated colour or *assumed*.
2. **Light/dark** (scraper): `body`/hero background colour, else og:image luminance.
3. **CSS fonts** (scraper): `font-family` + `@font-face`/Google Fonts → a **style class** (`condensed-heavy | extended-tech | geometric-sans | humanist-sans | rounded | serif-elegant | serif-soft | slab | stencil`) via a name table, Haiku fallback for unknown names.
4. **Vision pass on og:image + 1–2 hero images** (one Sonnet call, ~$0.01): returns palette hexes, light/dark, **imagery style**, vibe words. This is the fix for monochrome/UI-colour sites and the main signal for brands the CSS can't describe.
5. **Imagery style chip** (4 options: studio / lifestyle / flat-lay / illustration) — only asked when the vision pass is missing or low-confidence.
6. **Vibe chip** (single choice: bold · calm · premium · playful · warm · minimal) — replaces the current 8-tone multi-select as the *visual* driver; tones remain for copy.
7. **Optional reference ad** (existing `describeStyleReference`, extended to hexes + lighting + composition).
8. **Logo upload in onboarding** (today only in the Brand Book): palette from the logo (alpha-aware quantisation) and `logo_url`.
9. **Blocked-site rescue:** browser-like headers + one retry; if still blocked/empty → "Upload a screenshot of your homepage or Instagram profile" (feeds the same vision pass). This replaces the dead end for Tanishq/Wakefit/physicswallah.com.
10. **Clean the scraper's text fields:** strip emoji/✅ from `product`, don't use the meta description as the product when it is a marketing tagline, don't use a page title as `brand_name` (use `og:site_name`/JSON-LD `name`, then the domain), fix capitalisation (`PhysicsWallah`), save `ogImage` + `description`.

Palette construction, conflict rules and the 4.5:1 pairing validation stay as designed in revision 1 (primary = most prominent non-neutral from the highest-priority source; accent = distinct hue or **derived**; priority logo > website > photos > reference > chips > assumed; two agreeing sources ⇒ high confidence).

### 2.4 Onboarding: keep it at 7 steps (6 questions + the plan)

| # | Step (new) | Replaces / merges | Fields |
|---|---|---|---|
| 1 | **Import** — URL **or** "no website"; plus optional logo upload and optional homepage/Instagram screenshot | keeps *Import*; adds logo + screenshot inputs | website, logo_url, scrape + vision |
| 2 | **Brand DNA review** — swatches (3–5) with source tags, light/dark, headline-style chips, imagery chips, logo, "fix any field in one click" | **replaces the read-only "Review"** and **absorbs the free-text "Brand colors" box from "Voice & visual"** | visual_dna.* |
| 3 | **Business** — product/service, USP, goal, **category chip** | keeps *Business*; adds category (today `industry` is never asked) | product, usp, goal, industry |
| 4 | **Audience & channels** | keeps *Audience* unchanged (audience chips + platforms) | target_audience, platforms |
| 5 | **Vibe** — one vibe chip + up to 3 tone chips (+ optional reference ad) | **replaces "Voice & visual"** (tones stay, colour box moved to step 2, vibe added) | vibe, content_style, reference_ad |
| 6 | **Market** — country (sets currency), language | **new, tiny**; merges the never-asked country/language | country, language |
| 7 | **Your plan** — the generated personalised plan + visual direction, with "Looks right" | **replaces the static "First post" card** | plan, visual_direction |

Not asked (still optional later in Settings): city, WhatsApp, budget, role, posting time. Delete the 9 stub question components.

**Confirmation screen** = step 2 (mock-up in revision 1, unchanged): every field shows its source tag, `assumed` fields are highlighted and listed first, every edit is one click, unconfirmed DNA never blocks generation (it is marked in the Director's input), re-shown as a compact card in the Brand Book.

## 3. Creative Director (Sonnet, runs before generation)

### 3.1 Input
`brand_dna`, the founder's request, offer fields (price/old price/discount/urgency/T&Cs), uploads and their roles, aspect, the user's last 3 `scene_type`/`preset` picks (for variety), and the category-map row (as the default and the allow-list).

### 3.2 Output JSON (validated in code; enums whitelisted; invalid → category-map row)

```json
{
  "category": "tech_gaming",
  "scene_type": "dark_studio_neon",
  "scene_phrase": "the product on a glossy dark surface with a soft reflection, neon rim light from behind",
  "lighting_phrase": "cyan-and-green neon rim light, deep shadows, subtle haze",
  "render_phrase": "premium studio product photography",
  "background_phrase": "smooth dark gradient, faint particle dust",
  "motif": "light rays",
  "palette_family": "dark",
  "palette": { "bg": "#0A0A0A", "mid": "#1F6014", "accent": "#44D62C", "text": "#FFFFFF" },
  "headline_font_phrase": "ultra-condensed heavy grotesk sans-serif",
  "headline_style_class": "condensed-heavy",
  "code_font": { "display": "anton", "body": "barlow" },
  "hero": { "placement": "upper-middle", "max_height_frac": 0.5, "max_width_frac": 0.8 },
  "commerce_block": {
    "layout": "price_left_cta_right",
    "zone_frac": 0.24,
    "discount_style": "chip_inverted",
    "cta_look": "glow"
  },
  "optional": { "checklist": true, "tnc": true, "urgency": true, "logo": true },
  "copy_rules": {
    "headline_max_words": 4,
    "subline_max_words": 8,
    "no_numbers_in_headline_when_commerce_block": true,
    "no_offer_in_subline": true,
    "voice": "short, performance verbs, no exclamation marks",
    "forbidden": ["% off", "sale", "limited time", "claim now"]
  },
  "rationale": "dark gaming brand with neon accents; product named; full offer"
}
```

- **One call, cached per brand+category+offer-shape**; scene/motif variety comes from the request seed so a brand's ads still differ.
- **Fallback and guard rails in code:** if the JSON is invalid, a field is outside its enum, a palette hex is not in the DNA/derived set, or contrast pairs fail 4.5:1 → use the category-map row verbatim and log `director_fallback`. The Director may *refine* a map row; it may not leave the allow-lists (fonts, layouts, scene types).
- **Offer rules are enforced downstream in code**, not trusted to the model (see §5.3).

### 3.3 System prompt (sketch)
"You are the creative director for one social ad. You are given a brand DNA, a request and a category default. Return ONLY JSON matching the schema. Rules: palette values must come from the DNA or be a lightened/darkened tint of them; choose ONE scene; never invent a product (if none was named or uploaded, choose a typographic or abstract scene); the commerce block carries every price, discount and deadline, so the headline and subline must carry none of them; pick optional elements only if they fit the category default; keep the empty commerce zone sized for the elements you enable."

### 3.4 The Creative Director is part of the personalised-plan step

The plan step (§2.4 #7) makes **one Sonnet call** with the confirmed DNA + the onboarding answers and returns two objects:

```json
{
  "plan": {
    "first_week": [ { "angle": "…", "format": "post|story|reel", "why": "…" } ],
    "festival_hooks": ["Diwali", "…"],
    "voice_notes": "…"
  },
  "visual_direction": {
    "category": "sports_fitness",
    "scene_types": ["motion_street", "track_closeup"],      // 2–3 allowed scenes for this brand
    "palette_family": "dark", "palette": { "bg": "#…", "mid": "#…", "accent": "#…", "text": "#FFFFFF" },
    "headline_font_phrase": "ultra-heavy condensed uppercase", "code_font": { "display": "anton", "body": "barlow" },
    "commerce_block": { "layout": "full_width_bar", "discount_style": "chip_inverted", "cta_look": "flat" },
    "optional": { "checklist": false, "tnc": true, "urgency": true, "logo": true },
    "copy_rules": { "headline_max_words": 4, "no_offer_in_copy": true, "voice": "imperative, motivational" },
    "avoid": ["neon glow", "lifestyle cafe scenes"]
  }
}
```

- `visual_direction` is stored on the brand (`brand_profiles.visual_direction jsonb`), shown on the plan screen in plain words ("Dark, high-contrast street scenes, heavy condensed headlines, bottom price bar") with one-click alternatives, and is the **default input** to every later ad.
- At ad time the per-ad Director step shrinks to a **cheap refine**: pick one of the brand's `scene_types` (seeded + anti-repeat), set the commerce block from the actual offer fields, apply the request's mood overrides. It can be deterministic code (no LLM) when the request adds nothing new; an LLM call only when the user's request changes the look ("make it festive").
- The validators and the category-map fallback from §3.2 apply to both calls.
- The plan prompt receives *only* DNA + answers (no free-text from the web) to keep it injection-safe; scraped copy is passed as quoted data.

---

## 4. Category map (default row for every category; DNA refines, Director may vary within the allow-list)

| Category | Scene type | Palette family | Headline font phrase (Ideogram) | Code font (display / body) | Commerce block | Checklist | T&Cs | Urgency | Copy rules |
|---|---|---|---|---|---|---|---|---|---|
| **tech / gaming** | dark studio product on reflective surface, neon rim light, rays or particles allowed | dark | "ultra-condensed heavy grotesk" **or** "extended futuristic display sans" | Anton or Orbitron / Barlow Condensed | price left + glow CTA right; inverted discount chip | yes (≤3 spec lines) | small | yes, tracked caps | ≤4-word headline, performance verbs, specs allowed in subline, no emoji |
| **sports / fitness** | motion, street or track scene, high contrast, (runner/athlete from behind or product in action) | dark or saturated | "ultra-heavy condensed uppercase" | Anton / Barlow Condensed | full-width bottom bar: price + CTA | apparel off, gym/membership on (≤3 verbs) | small | yes | imperative, ≤4 words, motivational, no puns on deadlines |
| **food / coffee / cafe** | warm lifestyle close-up, wooden table, window light, steam, shallow depth of field | warm / earth | "rounded friendly sans" or "soft serif" | Nunito or Fraunces / Nunito | centred price ticket, CTA beneath | **never** | tiny | yes, soft ("Till 6 PM") | sensory, ≤5 words, conversational, no spec-speak |
| **skincare / beauty** | soft pastel seamless backdrop, single product + botanical prop, diffused daylight | light / pastel | "elegant high-contrast serif" | Playfair Display / Source Sans 3 | minimal: small price line + outline CTA; discount as quiet text, **no loud chip** | optional ≤2 (ingredients), default off | yes | none or soft | calm, benefit-led, no exclamation, no "SALE / % OFF" in headline |
| **jewellery / luxury** | rich dark (velvet / black marble), warm gold rim light, macro product | dark + gold | "high-contrast didone serif" | Playfair Display or Cormorant / Inter Light | centred, gold-outlined CTA, price in serif, **no chip** | **never** | yes | subtle line | understated, ≤4 words, no exclamation, no discount shouting; "price on request" allowed |
| **home / textile / sleep** | calm natural light, product in a styled room (bed / sofa), soft shadows | light / natural | "soft serif" or "humanist sans" | Lora or Fraunces / Source Sans 3 | bottom card: price left, CTA right, small discount chip | yes (≤3 comfort traits) | yes | yes | comfort and feeling over claims, ≤5 words |
| **vehicles / outdoor** | rugged location shot (dusty road / mountain pass), golden hour, product in context, light grain | earthy | "heavy stencil" or "slab serif" | Saira Stencil One or Roboto Slab / Barlow | flat rectangular plate (stamp style, not a pill): price + CTA | optional (≤3 features) | small | yes | adventure verbs, ≤4 words |
| **education / services** | bold typographic poster, flat bright colour field, geometric shapes, **no product hero** | light-bright / flat | "ultra-heavy sans" | Poppins ExtraBold or Inter Black / Inter | stacked: price block + enrol CTA; **the checklist is the hero** (3 big benefits) | **yes (large)** | yes | yes ("Batch starts Monday") | outcome promise, numbers allowed in the headline only when there is no price block |
| **SaaS** | UI screenshot in a device frame on a clean light background (no Ideogram hero) | light | "clean geometric sans" | Inter / Inter | CTA + "Free trial" line; no discount chip by default | ≤3 value props | optional | none | outcome-led, no "AI-powered/smart/supercharge", ≤6 words |

Notes: (a) fonts marked in *italics-of-need* — Playfair Display, Nunito, Lora, Source Sans 3, Saira Stencil One, Roboto Slab, Poppins — must be added under `/fonts` (all OFL). Inter stays the per-glyph fallback so ₹ always renders; each addition is checked for ₹ coverage. (b) "people in the scene" for sports/fitness is a founder-level decision (the no-invented-objects rule bans people when nothing was provided); the map allows an athlete only when category = sports and imagery style ≠ flat-lay. (c) A `general_retail` row (current default look, light streak off) covers unmapped categories.

---

## 5. Prompt: remove the global light streak and "3D octane render"

### 5.1 Where they come from (current code)
- `…with a subtle bold diagonal light streak…` — hard-coded at the end of `buildPosterPrompt` (appears in **every** poster prompt → a shared diagonal light bar in nearly every ad; a direct contributor to sameness).
- `3D octane render, dramatic studio lighting` — `RENDERS[0]` in `pickLever` and `RENDER_PHRASE["3D"]`, which `renderForBrand` returns for anything matching saas/software/app/tech; so every tech product can be told to look like a 3D render.
- `lever.bg` ("smooth diagonal gradient", "clean gradient", …) and the three `FONTS` phrases are also generic.

### 5.2 New template (all slots filled by the Director; no fixed look)

```
A {render_phrase} advertisement poster for {product_or_subject}.
Massive {headline_font_phrase} headline at the top reading "{headline}" (may break into two lines), fully inside a 6% margin from every edge.
Directly below it, a subheadline reading "{subhead}", about 3% of the poster height, normal letter spacing, inside the same margin.
{scene_phrase}. {lighting_phrase}. {background_phrase}.
{hero_rule}   // "The hero fills at most 50% of the height, centred in the upper-middle, ending above the bottom {zone}% zone."
Keep the bottom {zone}% a calm, empty zone of plain background: NO text, buttons, icons, objects, logos or shapes.
Render NO other text anywhere.
Colours: {palette_in_words_and_hex}.   // "deep near-black (#0A0A0A) fading to forest green (#1F6014), neon green (#44D62C) accents"
{motif_clause}  // optional, scene-specific
```

### 5.3 Scene-specific lighting / render / motif phrases (replace the globals)

| Scene | render_phrase | lighting_phrase | motif (optional, otherwise omitted) |
|---|---|---|---|
| dark_studio_neon (tech/gaming) | premium studio product photography | neon rim light from behind, glossy reflection, soft haze | light rays or particle dust; **diagonal streak allowed here only** |
| motion_street (sports) | cinematic sports photography, shallow depth of field | hard stadium/street light, motion blur, high contrast | speed lines allowed; no streak |
| warm_table (food/cafe) | natural lifestyle photography, macro | warm window light, steam | none |
| soft_pastel (skincare) | clean beauty product photography | diffused daylight, soft shadow | botanical prop; no streak, no glow |
| gold_velvet (jewellery) | luxury macro photography | single warm gold rim light on black | gentle sparkle; no streak |
| calm_room (home/textile) | editorial interior photography | soft natural window light | none |
| rugged_location (vehicles/outdoor) | adventure photography, light film grain | golden-hour side light, long shadows | dust haze |
| flat_typographic (education) | flat graphic poster design | none (flat colour) | geometric shapes |
| ui_device (SaaS) | not Ideogram — see §6.5 | – | – |

`3D octane render` is allowed **only** when the product is abstract/virtual (e.g. a gaming "scene" with no named physical product) and only inside dark_studio_neon.

---

## 6. Fixes

### 6.1 Text overlapping the product → detect the free zone
Cause (data): the empty bottom zone was not clear in 12 of 16 poster runs; the code layer drew the checklist over the hero (Nike, Minimalist, Tanishq, Royal Enfield, Brew & Bun…).
Design:
1. **Prevent:** the Director's `hero` box (placement, max height ≈ 0.5, ends above the zone) goes into the prompt as an explicit rule, and the hero is positioned upper-middle rather than "middle-lower".
2. **Detect (deterministic):** after Ideogram, estimate the background field from the border pixels (smooth gradient fit), take the residual map, threshold → *busy mask* (product, glow, streaks). Row-scan the bottom 45%: the lowest busy row inside the central 70% width = `product_bottom`. Free band = from `product_bottom + 2%H` to the bottom margin. Also compute the free *columns* (left/right of the product) for side layouts.
3. **Adapt the commerce block to the measured band, never overlap:** (a) full layout fits → draw; (b) band ≥ 70% of need → compact layout (inline checklist chips, smaller price) at ≥ 2.5% min size; (c) wide side columns free → side-column layout; (d) otherwise one regeneration with a tighter hero rule ("hero max 42% height"), still failing → draw only CTA + price + discount, push the rest into a warning (`checklist omitted: no free zone`) — an explicit, user-visible downgrade, not a silent drop or an overlap.
4. Add `free_zone_px` and the mask hit-ratio to the run log so the matrix can assert "overlap = 0".

### 6.2 Unreadable urgency lines → contrast check on every code-drawn element
Cause: urgency/headline accents were drawn in the accent colour even when the accent equals the background hue (e.g. red on red for Royal Enfield, cyan on cyan for Alienware) — not caught because only the whole-zone mean luminance was checked.
Design:
- After layout, for **every** element rect (checklist rows, price, old price, discount chip, urgency, CTA label, T&C, logo) sample the background in that rect (use the 20th/80th percentile, not the mean) and compute the *worst-case* WCAG ratio against the element's colour.
- Colour candidates per role, in order: palette text/accent → accent lightened/darkened → white → near-black. Pick the first ≥ 4.5:1 (≥ 3:1 for ≥ 24px bold). If none: draw a **local** feathered pill/solid chip behind just that element (never a global panel) and record `contrast_fix: scrim|chip`.
- CTA is always accent-fill + auto label colour (already) but also checked against its surroundings (≥ 3:1 for the button edge or add a thin light/dark outline).
- Every fix is logged; the matrix gains a `min_contrast_ratio` column and the assertion "all code text ≥ 4.5 (3 for large)".

### 6.3 The offer repeated three times
Cause (visible in scenario A): the discount appeared in the headline ("-41% off, Sale ends tonight"), again in the subline ("25% off plus free shaker…"), and a third time in the code layer (chip + urgency line + "Claim Now"). The copywriter received the raw description containing the offer.
Design — **one source of truth**:
1. A structured `offer` object (price, old price, discount, urgency, T&Cs) is the only place offer facts live. It is rendered only by the commerce block.
2. The copywriter receives the product/brand description **with offer facts stripped**, plus the Director's `copy_rules` (headline carries emotion/benefit; subline carries the product descriptor; no digits, %, currency, "off", "sale", deadline words when a commerce block exists).
3. **Code validator** on headline/subline: regex for digits, `%`, ₹/$/€/£, `off|sale|deal|save|discount|today only|ends|till|hurry|limited` (+ common Indian-English variants). A hit → regenerate copy once with the offending rule quoted; second hit → fall back to a safe copy template ("{Brand}. {product descriptor}.").
4. CTA verb comes from the Director (allow-list per category; "Claim Now" is banned as a generic).
5. The discount is shown as **one** element (chip or struck-through price, per category — skincare/luxury use a quiet line, never a loud chip).

### 6.4 Wrong preset choice
Cause: the preset was `POSTER_PRESET_IDS[fnv1a(lever) % 5]` — random by hash and unrelated to the brand (neon_gaming for a coffee brand, a gym and a jacket; 6 of 16 ads).
Design: presets become category-keyed families (2–3 variants each, from the map in §4). Selection = Director's `category` → family → variant by seed, with an **anti-repeat guard** (don't reuse the user's last 2 scene types/variants). A deterministic keyword/category table remains the fallback if the Director fails. New test assertion: category/preset compatibility is checked for every matrix row (e.g. skincare never gets a neon scene); preset distribution reported per category, not globally.

### 6.5 The Zoho / SaaS screenshot path
Observed (scenario A, Zoho): flat maroon background, a small floating screenshot at the right edge, a ~4%-tall headline, tiny CTA, no offer/checklist layer, no real device frame (frame PNGs were never added, so it falls back to "floating"). The Sharp text path ignores the new layout and contrast machinery.
Design:
1. **Background:** SaaS row = light, clean, derived from the DNA (tint of primary at 4–8%, soft gradient or faint grid) — no flat saturated fill.
2. **Device frames, procedurally:** draw frames in code (SVG → Sharp): browser window (chrome bar, 3 dots, URL pill), laptop bezel, phone bezel. No external PNG dependency; screenshot scaled to **60–70% of canvas width**, stacked layout for 4:5 (headline + subline on top, device in the lower 55%).
3. **Same text engine and rules:** the headline/subline use the Director's code font at ≥ 5% of image height; the commerce block (CTA + "Free trial" line + ≤3 value props) uses the shared module with the same contrast and free-zone checks (the screenshot's own bbox defines the free zone).
4. **No Ideogram, no vision spelling risk** — keep the zero-cost property; add the shared warnings/verification output so SaaS results are comparable in the matrix.
5. Brand Book assets (saved screenshots) keep working; add 2 layout options (`screen_bottom`, `screen_right`) chosen by the Director.

---

## 7. Test: run every brand through the REAL flow (design)

The hard-coded `test-matrix.json` (colours, products, bullets) is retired as the *input*. Each brand goes through the same steps a founder does, driven by a script:

```
for each brand:
  1. URL            → /api/brand/scrape (extended) — no hand-typed colours
                       blocked/empty? → the scripted "rescue": logo (text wordmark) + homepage screenshot  OR  logo + chips
  2. DNA review     → scripted accept (or a scripted fix on fields tagged assumed/low), logged
  3. scripted answers (product, USP, goal, audience, platforms, vibe chip, imagery chip, country, language)
  4. plan step      → Sonnet: plan + visual_direction (stored on a TEST user's brand profile)
  5. image flow     → request text per scenario (A: product + offer, B: "make an ad for <brand>", C: service/text-heavy)
                      → interpreter → per-ad Director → copy → prompt → Ideogram → free-zone/margin/contrast → code layer
```

Implementation notes (still design): the onboarding/plan logic moves into plain functions (`lib/onboarding-flow.ts`: `importBrand`, `buildDnaDraft`, `generatePlan`) used by **both** the route handlers and the test runner, so the test exercises production code, not a copy. A dedicated test user/brand row is created and deleted per run; the same Ideogram budget guard (default 40) applies, and the image stage runs only for brands whose DNA stage passes.

**Scripted inputs per brand** live in `benchmark/flow-script.json` and contain **only what a founder would type** (URL, product sentence, USP, goal, audience, platforms, vibe/imagery chip, country, language, offer fields for scenario A). They contain **no colours and no fonts**.

**Ground truth is separate** (`benchmark/brand-dna-truth.json`, never visible to the pipeline). From today's browser check, approximate truths already exist: Razer — black + neon green; Nike — black/white; Minimalist — white/black with orange accent; Sleepy Owl — dark red + white (+ yellow tag); Wakefit — violet/purple + peach; PhysicsWallah (pw.live) — indigo on white; Royal Enfield — charcoal + gold + red; Tanishq — cream/gold + maroon. **Exact hexes need your sign-off** (from each brand's guidelines).

**Reports (stage by stage, DNA stage costs $0 of Ideogram):**
1. *Extraction accuracy* — primary/accent vs truth by **CIEDE2000 ΔE** (match < 12, near 12–25, miss > 25), light/dark correct, font-class correct, % `assumed` fields, scrape outcome (ok / partial / blocked / JS-shell), and **blocked-site rescue success**. Baseline from §2.2 on the 8 URLs: 2 correct / 1 partial / 2 wrong / 3 blocked.
2. *Confidence calibration* — fields tagged `high` should match ≥ 90%.
3. *Plan quality* — `visual_direction.category` equals truth category; scene/palette/font choices are inside the category allow-lists; `palette_family` consistent with `light_or_dark`.
4. *Image stage* — the assertions in §8 (spelling, margins, overlap, contrast, one offer element each, preset/category match, cost, retries).
5. *Sameness* — pairwise on **scene type + palette family + layout + preset**, not just mean RGB (mean RGB over-flags dark ads).

## 8. Matrix assertions to add (so the next run measures the right things)
`spelling_ok`, `top_margin ≥ 6 / sides ≥ 5 (deterministic)`, `overlap_px = 0`, `min_contrast ≥ 4.5 (3.0 large)`, `offer_mentions_in_copy = 0 when commerce block`, `offer_elements_total == 1 each`, `preset_category_match`, `dna_palette_deltaE`, `director_fallback_used`, `retries`, `ideogram_calls`, `cost`.

## 9. Build order (when approved)
1. **Scraper audit fixes + extension** (colour weighting, third-party exclusion, fonts, light/dark, clean text fields, save `ogImage`/`description`, UA retry) + extraction-accuracy report on all 15 brands — **no images, $0 Ideogram**.
2. **Vision pass** on og:image/hero + blocked-site screenshot rescue; `visual_dna` column; onboarding steps 1–2 (logo/screenshot input, DNA review screen), steps 5–6 (vibe, market).
3. **Plan step** (`plan` + `visual_direction`), category map as fallback, validators — unit-testable without Ideogram.
4. Per-ad Director refine + scene-specific prompt builder (snapshot-tested prompts).
5. Deterministic margin measure, free-zone detector, contrast engine, offer single-source (all testable on the 17 saved images).
6. SaaS procedural frames.
7. Flow-based test (`flow-script.json`), small run (≤ 20 generations).

## 10. Open questions for you
1. **Is there a generated "personalised plan" somewhere I cannot see?** In this repo the step is a static card (§2.1 note).
2. People in sports/fitness scenes: allowed (athlete from behind) or never?
3. Margin policy: top 6% / sides 5% — agree?
4. Font additions to bundle (all OFL: Playfair Display, Nunito, Lora, Source Sans 3, Saira Stencil One, Roboto Slab, Poppins) — OK?
5. Unconfirmed Brand DNA: block generation or only warn?
6. Ground-truth brand colours: will you sign off a list?
7. Blocked sites (Tanishq, Wakefit): OK to ask the founder for a homepage screenshot when the scrape fails?
