# Stratège system documentation pack

Generated from the checked-out repository on **2026-09-09 UTC**.

## Deliverables

- **[stratege-all-in-one-guide.pdf](./stratege-all-in-one-guide.pdf)** — the single file to share. It contains the full report, points, architecture graph, mind map, RAG/memory explanation, image model pipeline, plan/output contracts, routes, data model, security, limits, status, and next plan.
- **[stratege-system-dossier.md](./stratege-system-dossier.md)** — editable source with the full point-by-point explanation.
- **[stratege-architecture.svg](./stratege-architecture.svg)** — rendered system graph.
- **[stratege-architecture.mmd](./stratege-architecture.mmd)** — editable Mermaid graph source.
- **[stratege-mind-map.svg](./stratege-mind-map.svg)** — rendered product/system mind map.
- **[stratege-mind-map.mmd](./stratege-mind-map.mmd)** — editable Mermaid mind-map source.

## Direct answers

- **How is the image model working?** The active ad engine uses Ideogram 4.0 Turbo for a text-free background or product remix, then Sharp/`@napi-rs/canvas` composites the product/screenshot/logo and draws the final copy in a safe zone. Screenshot ads currently use a flat Sharp brand field and skip Ideogram.
- **Where does RAG memory come from?** There is no vector RAG today. Static product knowledge comes from `brain.md`; private brand memory comes from Neon `brand_profiles`; conversation/artifact memory comes from `chats`, `chat_messages`, `pending_brief`, `renderState`, `voice_profiles`, and `brand_assets`.
- **What is the plan output?** `/api/brief/interpret` returns a `ResolvedBrief` with product source, copy, mood, platform, aspect ratio, layout archetype, uploaded roles, and assumptions. The UI shows the summary and asks for confirmation before non-screenshot generation.
- **What does the final output contain?** Image Studio returns `url`, `copy`, `fallback`, `usage`, and `debug`; Chat adds `reply`, `imageUrl`, `imageMeta`, `chatId`, and optional caption; Campaign returns structured campaign fields and three image URLs; Post returns three angles: BTS, Lesson, Outcome.

## Regenerate the PDF/SVGs

```bash
python scripts/build-stratege-dossier-pdf.py
```

The generator uses only Python's standard library. No secrets or production data are included.
