# Breathing lab: measure and bake the breathing worlds on this machine's GPU

The instruments the December 2026 living pass judged the twelve breathing worlds by
(`docs/BREATHING_WORLDS_LIVING_2026-12.md`). Each runs a private headless Chrome on the real GPU over
the DevTools protocol (`cdp.mjs`: Node 22+ built-ins only, no Playwright, no Electron), opens the
playground (`?effect=breathing`) on a Vite dev server you start yourself, and stops only the Chrome
it started.

Start a server with its own cache and a fixed port, and stop it by its port's process afterwards:

```bash
VITE_CACHE_DIR=<some temp dir> npx vite --port 5491 --strictPort --host 127.0.0.1
```

| Script | What it does |
|---|---|
| `calm.mjs <port> <world> [mood] [seconds] [extra query]` | The calm meter. Runs a world live (its own breath pattern, 30 fps cap), grabs a small frame ten times a second and prints `flash` (largest 100 ms change of the frame's mean, % of white; calm < 1.0), `localP99` (99th percentile of a block's 100 ms change, 0..255; calm < 8), `flicker` (direction changes per second of the busiest blocks; calm < 1.0), `breathSwing` (mean brightness full minus empty, % of white; legible 6..14). Pass `antialias=0` as the extra query: MSAA-only specks inflate flash. It waits 4 s after ready, because a world's first seconds sweep in. |
| `gpums.mjs <port> <world> [mood] [quality]` | GPU ms per frame (p50, p95) from timestamp queries over 12 s at the stage's own size (`stage=1`, `antialias=0`), 1920 x 1080, 30 fps cap. |
| `bench-final.mjs <basePort> <newPort> <outDir> [gpu\|calm\|both] [worlds]` | A/B of every world: base and new alternated (base, new, new, base) per world and tier in one sitting, then the calm meter on the new code (`MOODS=0,1,2,3` env). Serve the base from a worktree of the code before the change. |
| `bench-sum.mjs <outDir>/gpu-ab.jsonl` | Sums up a `bench-final.mjs` GPU run: each world and tier's readings on both sides and the lowest against the lowest. |
| `posters.mjs <port> <repoRoot> [worlds]` | Writes the Hub posters `public/assets/breathing/<id>.webp`: the frame of `scripts/capture-breathing.mjs --posters` (mood 0, seed 0.5, breath 0.85, phase 0, progress 0.8, t 12, webp 0.8) at 902 x 562 (722 x 450 at device scale 1.25). |
| `ingame.mjs <port> <outDir> [worlds\|all] [width] [height] [--webgl]` | The real game: boots `index.html?skipIntro=1`, enters Serenity Mode through its card, opens the guide on each world in turn (later worlds run the world-change path), screenshots the page and reads the stage's diagnostics and the console. |
| `patterns.mjs` | Each world's breath pattern, and the breath it gives at a moment. |

Readings of GPU time wander with the shared GPU's clock state (up to about 1.4x between sittings,
and a capped run can sit in one state throughout): only an A/B taken back to back in one sitting
counts, and compare the lowest of several runs, not the median (gotchas #1103, #1108). Do not edit
files in the served worktree while a measurement runs: Vite reloads the page.
