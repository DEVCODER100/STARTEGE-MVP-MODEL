# Next steps (written 2026-12-03)

## Built and changed today

- Standalone Python prototype in `ad-concepts-prototype/`; no app code changed.
- Pipeline: researcher, idea maker (bans 5 obvious ideas, writes 20), critic, art director, fact checker.
- Claude Sonnet 4.5 through OpenRouter. The model is set by `MODEL` in `adgen.py`; usage and cost print
  after each run.
- Rules enforced in code: no CTA without a stated goal, empty text space in every image prompt,
  number check on headlines and CTAs, saved concept history to block repeats.
- Text-based concepts (receipts, passports, signs and so on) are now banned at the idea maker and
  critic, and the art director is told to describe only physical scenes.
- The critic now rejects strange concepts that need explaining (the 2-second normal-customer test).
- A flagged headline is now rewritten by the fact checker, else replaced by one of up to 3 backup ads.
  No new calls for this, but the art director and fact checker write more tokens.
- 8 offline tests pass.

Two paid runs were made with the bakery, both before the last three changes above: $0.0784 and $0.0838.
The first gave 3 ads. The second gave 1 ad (2 withheld) and still used text-based visuals.

## Still unverified

- Whether the real model obeys the text-based and 2-second bans (offline tests only check that the
  instructions are sent).
- Quality of rewritten headlines. The model does not check its own rewrite again; code only checks
  length and numbers.
- New cost per run. A stricter critic may trigger the second idea round (7 calls), and with only 3
  survivors there are no backup ads, so fewer than 3 ads are still possible.
- Whether the larger art director reply fits within its token limit on a real run.
- `--photo` and `--logo` with real files, `--goal` and the CTA on a real run.
- The repeat check matches similar wording, not the same idea reworded.
- The history file is shared by all businesses.

## Tomorrow

- a) One paid live run with the bakery to check the fixes.
- b) Live runs for 5 different businesses: café, gym, clothing brand, tuition centre, phone repair shop.
- c) Compare 3 concepts per business: different enough? Scroll-stopping? Any invented claims?
- d) If good, connect it to image generation.
- e) Apply text placement to onboarding's first ad, after testing the Studio fix in the browser.

Steps a and b are paid (about $0.08 per bakery run so far).

```powershell
python adgen.py "A neighbourhood bakery that bakes sourdough every morning" --customer "people who live nearby" --out data/bakery.json
```
