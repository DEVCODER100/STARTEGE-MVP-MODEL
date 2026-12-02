# Brand DNA extraction test

Match = CIEDE2000 < 15. Truth is PROVISIONAL (unsigned).


**All brands with truth**

| Source | Attempted | Readable | Pass | Pass rate (of attempted) | Pass rate (of readable) | Mean primary ΔE (readable) | Category correct | Light/dark correct | Font class correct | Avg time | Claude calls |
|---|---|---|---|---|---|---|---|---|---|---|---|
| scrape | 8 | 5 | 3 | 38% (3/8) | 60% (3/5) | 13.3 | 100% (5/5) | 80% (4/5) | 60% (3/5) | 3436ms | 5 |
| render | 8 | 5 | 3 | 38% (3/8) | 60% (3/5) | 13.3 | 100% (5/5) | 80% (4/5) | 60% (3/5) | 12868ms | 5 |
| logo | 8 | 5 | 3 | 38% (3/8) | 60% (3/5) | 12.7 | n/a | n/a | n/a | 121ms | 0 |
| chips (colour only — category/look are scripted from truth) | 8 | 8 | 1 | 13% (1/8) | 13% (1/8) | 32.5 | 100% (8/8) | 100% (8/8) | 40% (2/5) | 0ms | 0 |

**All brands with truth — alternate domains**

| Source | Attempted | Readable | Pass | Pass rate (of attempted) | Pass rate (of readable) | Mean primary ΔE (readable) | Category correct | Light/dark correct | Font class correct | Avg time | Claude calls |
|---|---|---|---|---|---|---|---|---|---|---|---|
| scrape | 2 | 1 | 1 | 50% (1/2) | 100% (1/1) | 1.4 | 100% (1/1) | 100% (1/1) | n/a | 2595ms | 1 |
| render | 2 | 1 | 1 | 50% (1/2) | 100% (1/1) | 1.4 | 100% (1/1) | 100% (1/1) | n/a | 9280ms | 1 |
| logo | 2 | 1 | 0 | 0% (0/2) | 0% (0/1) | 40.6 | n/a | n/a | n/a | 42ms | 0 |
| chips (colour only — category/look are scripted from truth) | 2 | 2 | 1 | 50% (1/2) | 50% (1/2) | 11.2 | 100% (2/2) | 100% (2/2) | n/a | 0ms | 0 |

**Excluding brands whose truth is ambiguous (Sleepy Owl, Royal Enfield)**

| Source | Attempted | Readable | Pass | Pass rate (of attempted) | Pass rate (of readable) | Mean primary ΔE (readable) | Category correct | Light/dark correct | Font class correct | Avg time | Claude calls |
|---|---|---|---|---|---|---|---|---|---|---|---|
| scrape | 6 | 3 | 3 | 50% (3/6) | 100% (3/3) | 0.0 | 100% (3/3) | 100% (3/3) | 67% (2/3) | 3170ms | 3 |
| render | 6 | 3 | 3 | 50% (3/6) | 100% (3/3) | 0.0 | 100% (3/3) | 100% (3/3) | 67% (2/3) | 9761ms | 3 |
| logo | 6 | 3 | 3 | 50% (3/6) | 100% (3/3) | 0.0 | n/a | n/a | n/a | 110ms | 0 |
| chips (colour only — category/look are scripted from truth) | 6 | 6 | 1 | 17% (1/6) | 17% (1/6) | 33.9 | 100% (6/6) | 100% (6/6) | 67% (2/3) | 0ms | 0 |

**Excluding brands whose truth is ambiguous (Sleepy Owl, Royal Enfield) — alternate domains**

| Source | Attempted | Readable | Pass | Pass rate (of attempted) | Pass rate (of readable) | Mean primary ΔE (readable) | Category correct | Light/dark correct | Font class correct | Avg time | Claude calls |
|---|---|---|---|---|---|---|---|---|---|---|---|
| scrape | 2 | 1 | 1 | 50% (1/2) | 100% (1/1) | 1.4 | 100% (1/1) | 100% (1/1) | n/a | 2595ms | 1 |
| render | 2 | 1 | 1 | 50% (1/2) | 100% (1/1) | 1.4 | 100% (1/1) | 100% (1/1) | n/a | 9280ms | 1 |
| logo | 2 | 1 | 0 | 0% (0/2) | 0% (0/1) | 40.6 | n/a | n/a | n/a | 42ms | 0 |
| chips (colour only — category/look are scripted from truth) | 2 | 2 | 1 | 50% (1/2) | 50% (1/2) | 11.2 | 100% (2/2) | 100% (2/2) | n/a | 0ms | 0 |
