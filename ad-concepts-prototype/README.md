# Ad concept prototype

Standalone Python prototype, separate from the app. Needs Python 3.10+ and `requests`.

It calls Claude Sonnet 4.5 through OpenRouter, which is **paid per call**: normally 5 calls a run
(researcher, idea maker, critic, art director, fact checker), 7 if a second idea round is needed,
plus any retries. The key is read from the
`OPENROUTER_API_KEY` environment variable, else `../.env`, else `../.env.local`; it is never printed
or written. To switch models, change `MODEL` at the top of `adgen.py`. Token usage and cost are printed
to stderr after each run.

```powershell
python adgen.py "A neighbourhood bakery that bakes sourdough every morning" --customer "people who live nearby" --colors "#7a4b27" --out data/result.json
```

Other options: `--photo`, `--logo`, `--goal`, `--model`, `--history`.

Tests (offline, free):

```powershell
python -m unittest -v
```

## Notes

- Every generated concept is saved to `data/history.json`, shared across all businesses.
  Repeats are blocked by the prompt (latest 200) and by a text-similarity check (all). The check
  catches near-identical wording, not the same idea reworded.
- `cta` stays null unless the researcher quotes words from your description or `--goal` that ask for
  sales, signups or contact.
- Invented claims are guarded by prompts, a fact-check call and a number check. That reduces the
  risk; it does not remove it, so review ads before use.
- A headline that fails the fact check is rewritten by the checker in the same call (marked
  `rewritten_from`; the rewrite is not checked again by the model). If it cannot be, the next of up to
  3 backup ads is used. Dropped ads are listed in `withheld_ads`.
- No images are generated; the output holds the image prompts.
