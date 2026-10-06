# Phase 5: postflop research and proposal

Status: proposal (2026-10-06). No code yet. Decisions marked **[decide]** need the user's OK.

## 1. Solver options (licenses checked on GitHub, 2026-10-06)

| Solver | License | State | Per-combo strategy | Per-action EV | Notes |
|---|---|---|---|---|---|
| **b-inary/postflop-solver** (Rust library) | AGPL-3.0 | Development suspended (last push 2024-07); stable | `strategy()` | `expected_values_detail()` | Fast (Discounted CFR, SIMD, multithreaded; author reports faster than PioSOLVER/GTO+). Optional 16-bit compression, save/load via bincode. Pio-style range strings. |
| bupticybee/TexasSolver (C++, GUI + console) | AGPL-3.0 (author: free for personal use, commercial license on request) | Active (2026-08) | JSON dump | Not documented | ~Pio speed on flops, more RAM (1.6 GB vs 0.5 GB in its benchmark). Driven by a text command file. |
| bupticybee/TexasHoldemSolverJava | MIT | Unmaintained, superseded by TexasSolver | JSON | Unclear | Flop solve ~98 s vs Pio's ~8 s in its own benchmark. |
| noambrown/poker_solver | MIT | Active | Yes | Yes | **River only.** Not enough. |
| GTOpen postflop (already used for preflop) | **No license** | Active | Yes | Yes | Same legal caveat as preflop; heads-up CFR with CUDA. |

**Recommendation: b-inary/postflop-solver.** It's the only option with a documented API for
both per-combo strategy and per-action EVs. It's a library, so we drive it with a small Rust
program of our own, built and run in Docker with `--network none`, exactly like the GTOpen
pipeline.

**AGPL implications (not legal advice):** AGPL obligations attach to distributing the program or
offering it over a network. We do neither: it runs offline on your machine and only its *output
data* (strategies/EVs) goes into the app. Our driver links the library, so the driver itself
counts as AGPL code; keep it in `tools/` under AGPL, separate from the app. Nothing changes as
long as the site stays private; if it ever went public, the app would still not contain solver
code.

## 2. Where the ranges come from

The postflop ranges come from **our own preflop solution**, so the two layers are consistent:

- Preflop aggressor's range = their raise frequency in the preflop file (e.g. `rfi__BTN`).
- Caller's range = their call frequency (e.g. `vs_open__BB_vs_BTN`).
- Converted to weighted range strings (`AKs:0.75,...`), which postflop-solver parses directly.

If we later re-solve preflop (longer GTOpen run), the postflop ranges are regenerated from it.

## 3. Scope

### Pot types **[decide]**
v1, single-raised pots (100bb, rake-free like preflop):
1. **BTN vs BB** (most common heads-up SRP)
2. **CO vs BB**
3. **SB vs BB** (aggressor out of position: different flavour of spot)

Later: 3-bet pots (e.g. BTN vs BB 3-bet, CO vs BTN 3-bet), which have lower SPR and smaller trees.

### Flops **[decide]**
There are 1,755 strategically distinct flops. Start with a **25-flop subset**, picked by our own
script by stratifying on texture (high card, paired / unpaired, rainbow / two-tone / monotone,
connected / disconnected) and weighted by how often each texture occurs. Grow to ~95 flops
once the pipeline works. (Published subsets, like Pio's 184, are just card lists, but
generating our own avoids any question.)

### Bet tree (simple, like the preflop tree)
- **Flop:** bets 33% and 75% pot; one raise size (3x); the preflop caller does not donk-bet
  (checks to the raiser). SB vs BB: SB is the aggressor and acts first, so SB can bet first.
- **Turn:** 50% and 100% pot; raise 3x.
- **River:** 50%, 100%, all-in; raise = all-in.
- All-in becomes available automatically once a bet leaves less than ~1/3 pot behind.

### Which decisions to drill **[decide]**
Recommend **flop decisions only** for Phase 6:
1. Aggressor's c-bet decision (check / 33% / 75%)
2. Defender facing a c-bet (fold / call / raise), for each bet size
3. Aggressor facing a check-raise (fold / call / all-in)

Turn and river decisions are solved anyway (the flop strategy depends on them), but storing
them multiplies data by ~48 turn cards. Later we can add a *sample* of turn cards per flop.

## 4. Data format (proposal)

Postflop must be **per combo** (suits matter on a board), not per hand class.

`data/solutions/postflop/<potType>/<flop>.json.gz`, e.g. `srp_BTN_vs_BB/As7d2c.json.gz`:
```json
{
  "meta": { "solver": "postflop-solver <commit>", "exploitability_pct": 0.3, "placeholder": false },
  "spot": { "potType": "srp_BTN_vs_BB", "board": ["As","7d","2c"], "potBb": 5.5, "stackBb": 97.5,
            "oop": "BB", "ip": "BTN" },
  "nodes": {
    "":       { "actor": "BB",  "actions": ["check"], "...": "(forced check, not drilled)" },
    "x":      { "actor": "BTN", "actions": ["check","bet_33","bet_75"],
                "combos": ["AhAd","AhAc", "..."],
                "reach": [1, 0.5, "..."],
                "freq": [[0.1,0.6,0.3], "..."],
                "ev":   [[4.1,4.3,4.2], "..."] }
  }
}
```
- Node keys are action paths (`x` = check, `x-b33` = check then bet 33%).
- EVs in bb. Grading reuses `gradeAction()` unchanged (EV loss vs best action).
- Validated on load like the preflop files (combos legal for the board, freqs sum to 1, etc.).

### Size estimate
Per drilled node: ~1,100 combos × ~3 actions × (freq + EV). About 100 KB as JSON, ~30 KB gzipped.
About 6 drilled nodes per flop gives ~0.6 MB raw / ~0.2 MB gzipped per flop.

| Scope | Files | Raw JSON | Gzipped |
|---|---|---|---|
| 3 pot types × 25 flops | 75 | ~45 MB | ~15 MB |
| 3 pot types × 95 flops | 285 | ~170 MB | ~55 MB |
| + 6 sampled turn cards each | ×~4 | ~0.7 GB | ~0.2 GB |

Flop-only fits easily in git and on disk (C: is tight, ~4 GB free before compacting Docker's
disk). Beyond ~100 MB we'd switch to one binary/SQLite file per pot type instead of JSON.

## 5. Compute estimate

Your machine: Ryzen 7 5700X3D, 8 cores / 16 threads, 32 GB RAM (Docker sees 16 threads / ~16 GB).
A simple-tree 100bb SRP flop solve to ~0.3–0.5% pot exploitability: expect roughly 20–90 s and
1–3 GB RAM each (with 16-bit compression). **75 solves ≈ 30–90 min**, run in the background.
The exact numbers get measured on the first few solves before committing to the full batch.

## 6. Phase 6 plan (if this is approved)
1. `tools/postflop/`: Dockerfile + Rust driver (postflop-solver, pinned commit), job/out JSON.
2. `src/poker/`: board cards, combo indexing, **hand evaluator** (for "what do I have" display
   and tests), postflop spot/tree definitions: all unit-tested like the preflop code.
3. Range export from the preflop files; flop-subset generator script.
4. Converter + validator for postflop files; loader.
5. UI: board display, postflop drill mode in settings (pot type, flop texture filter), same
   grade/result panel, stats/history extended to postflop spots.
6. First batch: 1 pot type × 5 flops to measure time/size, then the full 75.
