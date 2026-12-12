# Odyssey mode: performance audit and plan (2026-12-09)

The whole Odyssey loop measured on today's main, with no code changed: the load from the menu to the
map, the map at rest and in motion, the way into an orb, play, and the way back. This page holds the
numbers, what they show, a plan to improve them in the order to take it, and how to run every
measurement again. It is the Odyssey counterpart of the theme fleet's baseline
([THEME_FLEET_240_2026-12.md](THEME_FLEET_240_2026-12.md)); the last Odyssey record before it is
[ODYSSEY_PERF_AUDIT_2026-10-28.md](ODYSSEY_PERF_AUDIT_2026-10-28.md).

**The audit had ninety minutes** (the owner's limit for the day). What it covered and what it did not
is said in §1 and §12; §13 is the handover.

## 1. Outcome

On High at the panel's 240 Hz, **Odyssey has the frame rate and loses its feel at a handful of fixed
moments.** The map and the orbs both hold 240. What a player can feel are single late frames that
come at the same point of every load, every entry and every return.

| Where | Measured | Verdict |
|---|---|---|
| Load, click to a live map | 2.45-2.46 s cold, 1.35-1.44 s warm (three runs each); fully shown 0.86 s later | 0.7 s slower cold than October's 1.54 s |
| The first six seconds of the map | cold 45-51 gaps over 11.4 ms, 13-15 over 20 ms, worst 63 ms; warm 33-38, 1-5 and 33 ms | **not smooth, every run** |
| The map at rest | 240 fps, 99 % of frames within 4.8 ms, none late | exact |
| Travel along the whole path (40 s) | 238 fps; two stretches, at 0.043 and 0.141 of the path, with gaps to 42 ms, in every session | clean from chapter 3 on; **two hitches on the way there** |
| Into an orb | playable in 2.76-3.31 s the first time (2.31-2.52 s the second); a gap over 50 ms in 8 of 16 entries, worst 124 ms | **stutters under the gate**; 0.2-1.6 s of it is the theme's build |
| Play | 237-240 fps, 99 % of frames within 4.5-5.0 ms; one gap of 26-43 ms a second or two in, in 16 of 16 first visits | **one hitch in every orb, cause found and proven** (§6); then clean |
| Back to the map | 0.66-0.67 s; then 0-12 gaps over 20 ms, worst 62 ms; the map softer after 7 of 16 returns, at its floor after six in a row | **the gate opens too early, and the map loses resolution** |
| The map's GPU time | 0.5-1.6 ms a frame on most of the path; 2.2-3.0 ms in chapters 3-4 and at the seam of chapters 5 and 6 | inside the frame's 4.17 ms everywhere; over 2.5 ms (400 fps' worth) on a fifth of the path |
| Headroom over 240 | uncapped, the map draws 297-365 frames a second on its heaviest ground and 440-1,290 elsewhere; play runs 347-486, bound by the main thread | enough for 240 everywhere; thin on chapters 3-4 and the 5/6 seam |
| Extreme | rest 240 fps at full resolution; in travel chapters 3-4 take 3.2-4.4 ms of the 4.17 and the map sheds resolution (1.5 to 1.27) | holds the rate by drawing softer |

**What it means for a player**, in the order they meet it: the map takes one and a half to two and a
half seconds to open and stutters for its first second or two; the first glide towards chapter 2
catches once; every orb's gate catches as it closes, the piece arrives two and three-quarter to three
and a third seconds after the click, and a second or two later the game drops a frame or two once;
coming back, the map appears on time and catches for half a second, and after a few orbs in a row it
is drawn at two fifths of its pixels. Between those moments everything runs at the panel's rate.

**Causes found** (a Chromium trace first, then an A/B where the game has a switch):

- **The hitch in play** is the spare GPU device for the next theme, asked for four seconds after a
  theme starts: making a device blocks the GPU process for 33 ms. With the spare switched off ten of
  fourteen entries play without a gap over 20 ms (eight of them without one late frame), and the
  entry is no slower (§6). A second, smaller cause was left; it has since been found and removed
  (the look-around sky, built 1.2 s into the first tall orb of a session: §14).
- **Under the gate**: the theme's one synchronous pipeline (62 ms), the theme's first commands on its
  device (61 ms), and the page's own 2D content being rasterised as the gate and the HUD appear
  (36 ms) (§5).
- **On the way back**: 2D raster and a style recalculation as the gate opens, and one 25 ms submit
  two seconds later (§7). The 2D raster turned out to be the gate itself, on the way in as well:
  three shapes in its drawing that the browser rasterises on the CPU, 5-21 ms a frame. Redrawn
  since with shapes the GPU draws, the same picture at 0.4 ms a frame (§14). What was left as the
  gate opens was the page's: the chapter's colours put back by a timer, a hidden card animating
  its layout, the map's button, and a gate that opened two frames after the map was shown. All four
  are changed, and the gate now opens without a late frame (§14, third part).
- **The map's first seconds**: three synchronous pipelines in its first frames, background work in
  slices sized for 60 Hz, and one large shader parsed on the GPU's own thread (§3). The background
  compiles themselves hold nothing up.

**None of it is a lack of GPU power**, and none of it needs a change of look: §11's first six steps
move work to where it is covered or spread it out. The seventh is frame rate in the fleet pass's
sense: the map's two heavy stretches against a bar of 400 fps on High, if the owner sets that bar
for Odyssey too.

## 2. Conditions and method

- **Machine**: the fleet record's laptop (RTX 5080 Laptop GPU, Ryzen 9 9955HX3D) in Performance mode,
  on AC, lid open: the panel at 240 Hz, GPU power limit 172-175 W.
- **Build**: main `96002ac88`, a production build with `VITE_DEV_HARNESS=1` served by `vite preview`
  (the fleet pass's `builds\ks-w2`, the same code).
- **Window**: Electron 44.9.3, a window the size of the display's work area (1707 × 1067 at display
  scale 1.5), WebGPU on the NVIDIA adapter, three r187. The map draws 2117 × 1287 (its pixel ratio on
  High is 1.25); an orb's theme draws 1948 × 1184 to 2117 × 1287, by theme.
- **Settings**: High unless said, Anti-aliasing on, frame-rate cap 240 with the panel's vsync ("at the
  panel"), or no cap with vsync off ("uncapped").
- **The instrument** is the repo's own `scripts/odyssey-feel-probe.mjs`, in a copy with a few
  additions (§13): one Electron process plays the loop the way a player does. It opens Odyssey from
  the menu, waits at the arrival, travels the whole path with real wheel events (40 s), then for each
  orb glides to it, enters it, lets the piece fall for 6 s, and returns to the map. It records every
  present of every canvas, the main-thread time of every frame, long animation frames with their
  scripts, every pipeline creation, and the game's own performance measures.
- **Profiles**: "cold" is a fresh Electron profile (no shader cache, no kept world bake, a new save);
  "warm" is the same profile used again.
- **Reading the tables**: a "gap" is the time between two presents of a canvas. At 240 Hz a frame is
  4.17 ms; a gap over 6.3 ms is a late frame, over 11.4 ms two or more missed, over 20 ms a hitch a
  player can see, over 50 ms one nobody misses.
- Eight orbs, one in each chapter: 3 (Geode), 8 (Koi Pond), 14 (Moonlit Greenhouse), 22 (Wolfhour),
  30 (Nimbus Veil), 41 (Astral Weave), 52 (Voltage Storm), 58 (Neon Dusk).

## 3. The load: from the menu to the map

From the click on Odyssey in the menu. "Map active" is the first frame of the live map under the
cover; the cover then fades for about 0.86 s (`board-visible`). The other columns are the game's own
spans inside `board-init`.

| Run | Map active, ms after the click | board-init | board-visible | renderer | creates | world | post + director | compiles | warmup | Pipelines sync / async | Reveal: worst gap ms | After the reveal: s | gaps > 6.3 ms | > 11.4 | > 20 | > 50 | worst |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|
| r1-240hz-high-cold | 2286 | - | - | - | - | - | - | - | - | 10 / 162 | 157.6 | 10 | - | 50 | 14 | 1 | 63.1 |
| r4a-cold-start | 2464 | 2285 | 3150 | 163 | 146 | 952 | 90 | 627 | 229 | 9 / 162 | 157.5 | 6 | 81 | 45 | 15 | 1 | 63 |
| r4b-cold-start | 2458 | 2275 | 3137 | 159 | 144 | 954 | 91 | 610 | 234 | 9 / 162 | 160.2 | 6 | 79 | 46 | 15 | 2 | 63.7 |
| r4c-cold-start | 2451 | 2289 | 3152 | 354 | 143 | 714 | 89 | 633 | 239 | 9 / 162 | 164 | 6 | 86 | 51 | 13 | 2 | 63.7 |
| r5a-warm-start | 1436 | 1310 | 2172 | 163 | 123 | 252 | 84 | 487 | 98 | 9 / 162 | 38.3 | 6 | 66 | 33 | 5 | 0 | 33.2 |
| r5b-warm-start | 1354 | 1271 | 2135 | 189 | 121 | 238 | 84 | 457 | 81 | 9 / 162 | 37.9 | 6 | 70 | 38 | 5 | 0 | 26.9 |
| r5c-warm-start | 1427 | 1286 | 2150 | 154 | 123 | 243 | 89 | 492 | 84 | 9 / 162 | 40.5 | 6 | 66 | 37 | 1 | 0 | 30.3 |
| r7-240hz-high-warm | 1457 | 1349 | 2211 | 181 | 129 | 251 | 86 | 475 | 125 | 9 / 162 | 58 | 6 | 66 | 46 | 2 | 0 | 26.3 |
| r3-gpu-high | 1456 | 1324 | 2186 | 189 | 124 | 248 | 92 | 460 | 110 | 9 / 162 | 39.9 | 6 | 68 | 48 | 3 | 0 | 29.5 |
| r8-240hz-high-nopark | 1830 | 1743 | 2607 | 186 | 155 | 868 | 91 | 221 | 108 | 9 / 162 | 73.1 | 8 | 72 | 45 | 4 | 1 | 73.1 |
| r10-240hz-high-play45 | 1488 | 1379 | 2240 | 194 | 125 | 258 | 91 | 493 | 113 | 9 / 162 | 39.4 | 8 | 77 | 46 | 3 | 0 | 28.9 |
| r11-240hz-high-travel | 1481 | 1367 | 2230 | 196 | 124 | 254 | 95 | 477 | 117 | 9 / 162 | 42.3 | 8 | 74 | 43 | 4 | 0 | 26.6 |

- **Cold, the map is active 2.45-2.46 s after the click and fully shown at 3.15 s; warm, 1.35-1.44 s
  and 2.15 s.** Three runs each agree within 20 ms.
- **Where a cold load goes**: building the world 0.71-0.95 s (0.24-0.25 s warm, when the kept bake is
  read), the first compiles 0.61-0.63 s (0.46-0.49 s warm), the warm-up render 0.23-0.24 s (0.08-0.10 s
  warm), the renderer 0.16-0.35 s, the scene's parts 0.14 s. The compiles are now the largest part of
  a warm load: a third of it.
- **The first frame of the map arrives late**: nine render pipelines (the bloom's five and four of the
  output chain) are created synchronously in the frame the map first draws. Cold, that frame is
  157-164 ms; warm, 38-41 ms.
- **The six seconds after the reveal are not smooth, cold or warm.** Cold: 45-51 gaps over 11.4 ms,
  13-15 over 20 ms and one or two over 50 ms (worst 63-64 ms, at 0.8-0.9 s) in each of three runs.
  Warm: 33-38 over 11.4 ms, 1-5 over 20 ms, worst 27-33 ms. The map is on screen and moving through
  its arrival while this happens. In those seconds 106-108 pipelines are compiled in the background
  for the chapters ahead; the frame callbacks themselves stay under 9 ms, so the gaps come from
  outside the frame's own work. The trace below says from where.
- **What the first seconds wait for** (a trace of a warm load, `r22`; the map was live at 1.43 s):

  | When | Held for | By what |
  |---|---:|---|
  | at the click (0.08 and 0.22 s) | 88.8 and 28.9 ms | two tiny commands on the GPU thread (72 and 208 bytes): most likely a device being made. Under the cover |
  | the map's first frames (1.31-1.37 s) | 23.8, 24.9 and 23.1 ms | three of the nine synchronous pipelines (the post chain's), each with its shader compiled on the GPU thread: the late first frames (30-42 ms gaps) |
  | 0.05-0.4 s after the map is live | 13-18 ms each | a chain of timer tasks on the page's main thread, seven in a row: background work cut in slices that are three or four frames long at 240 Hz |
  | 1.75 s after | 16.0 ms | one swap in the browser's compositor, as the cover is gone |
  | 2.05 s after | 20.6 ms | one fragment shader module of 106 KB created on the GPU thread, for a chapter ahead |

  Through all of it 122 pipelines compile on worker threads (1,645 ms of thread time): they hold
  nothing up. So the stutter after the reveal is not the compiles themselves; it is slices sized for
  60 Hz, and the largest shaders being parsed on the GPU's own thread.
- **Against October** ([ODYSSEY_PERF_AUDIT_2026-10-28.md](ODYSSEY_PERF_AUDIT_2026-10-28.md), an
  opening in chapter 1, `board-init`): 1.54 s cold and 1.14 s warm then, 2.28 s and 1.27-1.31 s now.
  The cold load is 0.7 s longer than it was; the world has grown since (November's rebuilds) and three
  moved from r186 to r187. Not bisected.

## 4. The map at the panel's rate

| Run | Phase | s | fps | gap p50 ms | p95 | p99 | worst | gaps > 6.3 ms | > 11.4 | > 20 | > 50 | main thread p50 / p99 / max ms | Pixel ratio |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| r1-240hz-high-cold | rest | 6 | 240 | 4.2 | 4.6 | 4.8 | 5.4 | - | 0 | 0 | 0 | 1 / 1.6 / 2.6 | 1.25 |
| r1-240hz-high-cold | travel, 0.02 to the end | 41.5 | 238.2 | 4.2 | 4.8 | 5 | 38.8 | - | 14 | 4 | 0 | 1.3 / 2.4 / 15.9 | 1.25 |
| r1-240hz-high-cold | 8 glides to orbs, together | 47.6 | 237.9 | - | - | - | 21.2 | - | 9 | 1 | 0 | - | - |
| r7-240hz-high-warm | rest | 6 | 239.3 | 4.2 | 4.6 | 4.8 | 8.4 | 6 | 0 | 0 | 0 | 1.1 / 1.6 / 3.3 | 1.25 |
| r7-240hz-high-warm | travel, 0.02 to the end | 41.5 | 238 | 4.1 | 4.8 | 5.1 | 40.3 | 53 | 13 | 5 | 0 | 1.3 / 2.4 / 21.2 | 1.25 |
| r7-240hz-high-warm | 8 glides to orbs, together | 47.6 | 238.1 | - | - | - | 22.9 | 86 | 10 | 1 | 0 | - | - |
| r11-240hz-high-travel | rest | 6 | 239.3 | 4.2 | 4.6 | 4.8 | 8.7 | 6 | 0 | 0 | 0 | 1 / 1.6 / 4.6 | 1.25 |
| r11-240hz-high-travel | travel, 0.02 to the end | 41.5 | 237.9 | 4.1 | 4.8 | 5 | 41.4 | 56 | 14 | 4 | 0 | 1.3 / 2.5 / 24.1 | 1.25 |
| r11-240hz-high-travel | travel back | 41.5 | 239.5 | 4.1 | 4.7 | 5 | 10.6 | 23 | 0 | 0 | 0 | 1.3 / 2.4 / 5.3 | 1.25 |

- **At rest the map is exact**: 239-240 fps, 99 % of frames within 4.8 ms, no gap over 8.4 ms.
- **Travelling the whole path in 40 s it holds 238 fps**, and from a tenth of the way on (chapters 3
  to 8, the space stretch and the fold included) there is not one gap over 11.4 ms.
- **Two places on the path hitch, the same way in every session, cold or warm**:
  - at 0.043 of the path (the approach to chapter 2): one main-thread frame of 16-21 ms, then seven
    to nine gaps of 16-42 ms inside a fifth of a second;
  - at 0.141 (the approach to chapter 3): two or three gaps of 12-21 ms, one main-thread frame of
    11 ms.
  Thirteen pipelines are compiled in the background during the travel. **A second pass over the same
  ground in the same session is clean**: travelling back along the whole path (`r11`) there is no gap
  over 10.6 ms and 0.23 % of frames are late. So this is the first sight of a chapter's world, paid
  once a session, not once a profile. A CPU profile of that stretch travelled in 8 s (`r23`) shows
  the same two clusters (gaps to 45 ms at the first, 19 ms at the second) with a longest main-thread
  frame of 18.7 ms and two over 12 ms in all: most of each cluster is not script, so it waits on the
  GPU's side, as the load's and the entry's hitches do. It was not traced.
- **Glides from orb to orb** (4.7-8.4 s each, across one or more chapter seams) show 0-2 gaps over
  11.4 ms each and none over 23 ms; 0.76 % of their frames are late (86 of 11,330).
- With those two stretches the travel has 0.54-0.57 % late frames (53 and 56 of 9,880 over 6.3 ms);
  the way back, without them, 0.23 %.

## 5. Into an orb

From `enterLevel` on the map to the piece under the player's control. One row an orb; the first table
is the fresh profile, the second the same orbs on the warm one.

**r1-240hz-high-cold** (High, cap 240)

| Orb | Theme | Playable, ms after entering | Entry phases (ms) | Entry: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Entry: main thread max ms | Entry: pipelines sync / async | Play: fps | Play: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Map back, ms after leaving | Return: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Map pixel ratio after |
|---:|---|---:|---|---|---:|---|---:|---|---:|---|---:|
| 3 | geode | 2857 | - | - / 13 / 4 / 3, 114.2 | 18 | 1 / 21 | 236.8 | - / 3 / 2 / 0, 36.3 | 667 | - / 11 / 2 / 1, 61.7 | 1.25 |
| 8 | koi-pond | 3290 | - | - / 24 / 7 / 0, 42 | 19.2 | 1 / 44 | 239 | - / 1 / 1 / 0, 29.5 | 666 | - / 24 / 11 / 0, 40.1 | 1.13 |
| 14 | moonlit-greenhouse | 3285 | - | - / 16 / 3 / 0, 40 | 20.4 | 1 / 48 | 238.6 | - / 1 / 1 / 0, 38.7 | 672 | - / 8 / 0 / 0, 19.8 | 1.19 |
| 22 | wolfhour | 2851 | - | - / 5 / 3 / 1, 124.3 | 22.5 | 1 / 77 | 238.9 | - / 1 / 1 / 0, 33.3 | 673 | - / 11 / 3 / 0, 27.8 | 1.25 |
| 30 | nimbus-veil | 3070 | - | - / 9 / 2 / 1, 92.6 | 19.7 | 1 / 23 | 239 | - / 1 / 1 / 0, 30.8 | 669 | - / 14 / 2 / 0, 23 | 1.25 |
| 41 | astral-weave | 2844 | - | - / 8 / 1 / 1, 99.4 | 18.3 | 1 / 27 | 238.9 | - / 1 / 1 / 0, 26.4 | 663 | - / 6 / 1 / 0, 24.6 | 1.25 |
| 52 | voltage-storm | 2960 | - | - / 6 / 1 / 1, 56.8 | 18 | 1 / 21 | 238.8 | - / 1 / 1 / 0, 27.8 | 669 | - / 6 / 0 / 0, 18.3 | 1.25 |
| 58 | neon-dusk | 3084 | - | - / 14 / 1 / 0, 44.8 | 18.5 | 1 / 32 | 237.7 | - / 1 / 1 / 0, 29.5 | 668 | - / 13 / 2 / 0, 20.3 | 1.13 |

**r7-240hz-high-warm** (High, cap 240)

| Orb | Theme | Playable, ms after entering | Entry phases (ms) | Entry: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Entry: main thread max ms | Entry: pipelines sync / async | Play: fps | Play: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Map back, ms after leaving | Return: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Map pixel ratio after |
|---:|---|---:|---|---|---:|---|---:|---|---:|---|---:|
| 3 | geode | 2760 | preparing 5, prepared 831, revealing 1334, countdown 1966, running 2671 | 27 / 8 / 1 / 1, 68.6 | 22.6 | 1 / 21 | 236.6 | 7 / 4 / 2 / 0, 43 | 665 | 37 / 10 / 3 / 1, 58.7 | 1.25 |
| 8 | koi-pond | 3286 | preparing 8, prepared 872, revealing 1509, countdown 2153, running 3234 | 55 / 19 / 7 / 0, 44.2 | 20 | 1 / 44 | 238.5 | 3 / 1 / 1 / 0, 33.5 | 664 | 54 / 28 / 12 / 1, 55.5 | 1.13 |
| 14 | moonlit-greenhouse | 3313 | preparing 6, prepared 843, revealing 1932, countdown 2574, running 3276 | 36 / 27 / 6 / 0, 46.3 | 18.6 | 1 / 48 | 236.8 | 8 / 3 / 2 / 0, 37.8 | 661 | 27 / 8 / 0 / 0, 17.8 | 1.19 |
| 22 | wolfhour | 2785 | preparing 7, prepared 828, revealing 1180, countdown 1812, running 2702 | 17 / 9 / 3 / 0, 33.9 | 13.2 | 1 / 77 | 238.7 | 1 / 1 / 1 / 0, 34.1 | 663 | 21 / 5 / 2 / 0, 24.5 | 1.25 |
| 30 | nimbus-veil | 3072 | preparing 6, prepared 894, revealing 1467, countdown 2109, running 3000 | 33 / 10 / 2 / 1, 66.9 | 21 | 1 / 23 | 238.9 | 1 / 1 / 1 / 0, 28.9 | 665 | 43 / 12 / 3 / 0, 24.6 | 1.13 |
| 41 | astral-weave | 2848 | preparing 6, prepared 835, revealing 1044, countdown 1679, running 2760 | 20 / 4 / 1 / 0, 23.1 | 21.5 | 1 / 27 | 237.1 | 9 / 1 / 1 / 0, 38.6 | 664 | 18 / 6 / 2 / 0, 23.5 | 1.25 |
| 52 | voltage-storm | 2961 | preparing 6, prepared 823, revealing 1351, countdown 1988, running 2880 | 13 / 2 / 1 / 1, 67.3 | 12.1 | 1 / 21 | 236.9 | 11 / 3 / 1 / 0, 37.4 | 664 | 27 / 5 / 1 / 0, 21.5 | 1.25 |
| 58 | neon-dusk | 3081 | preparing 7, prepared 835, revealing 1281, countdown 1927, running 3007 | 42 / 12 / 3 / 0, 39.3 | 14.8 | 1 / 32 | 238.9 | 1 / 1 / 1 / 0, 33.5 | 665 | 46 / 14 / 1 / 0, 20.1 | 1.13 |

- **The piece is playable 2.76-3.31 s after entering**, cold or warm alike (the profile does not
  matter: what is built is built once a session).
- **Where that time goes** (the warm run's phases):

  | Part | ms | What it is |
  |---|---:|---|
  | the way in, to "prepared" | 823-894 | the gate closes on the map and the level is prepared; about the same in every orb |
  | the theme's build under the gate | 209-1089 | Astral Weave 209, Wolfhour 352, Neon Dusk 446, Geode 503, Voltage Storm 528, Nimbus Veil 573, Koi Pond 637, Moonlit Greenhouse 1089 |
  | the reveal | 632-646 | fixed |
  | the Ready cue | 702, 890 or 1081 | three lengths, by the orb's kind |

  So 2.2-2.6 s of an entry is ceremony at fixed lengths, and 0.2-1.1 s is the theme being built.
- **Every entry stutters under the gate.** Each has 1-7 gaps over 20 ms. Cold, five of eight have a gap
  over 50 ms (Wolfhour 124 ms, Geode 114, Astral Weave 99, Nimbus Veil 93, Voltage Storm 57); warm,
  three of eight (Geode 69, Voltage Storm 67, Nimbus Veil 67). They fall 0.85-1.4 s after entering, as
  the theme is built: the main thread's own frames there are 12-23 ms, and the long ones (100-125 ms)
  carry no script time at all, so they are waits on the GPU's side.
- **One render pipeline is created synchronously in every entry**, about a second in (the theme's
  output pass), beside 21-77 created asynchronously.
- What is on screen meanwhile is the entry's gate, which keeps moving: a stall there shows as the
  gate's motion catching.

### What the stalls under the gate are (a trace of Geode's entry, `r17`)

Every canvas's frames go through the GPU process's main thread, so whatever holds that thread holds
the gate too. In Geode's entry it was held four times, and the entry's three largest gaps (75, 58 and
35 ms) sit on the last three:

| When, ms after entering | Held for | By what |
|---:|---:|---|
| 857 | 60.9 ms | the theme's first commands on its own device (a batch of 376 bytes; 24.8 ms of it one buffer being mapped), just after "prepared" |
| 972 and 1009 | 11.6 and 62.1 ms | two pipelines created synchronously; the long one is the theme's output pass (`renderPipeline_RenderPipeline`), its shader compiled on that thread (30 ms) |
| 1360-1395 | 9.1, 11.1 and 35.4 ms | the page's own 2D content being rasterised, as the reveal begins (the gate and the HUD) |
| 1813 and 1827 | 13.1 and 12.8 ms | the same, during the reveal |

Meanwhile the theme's 21 other pipelines compile on worker threads from 925 to 1,348 ms (1,019 ms of
thread time, the longest 212 ms): they hold nothing up.

### A second visit, and the heaviest themes

- **Entering an orb a second time takes 2.31-2.52 s**, and nothing is compiled (`r16`: three orbs
  entered twice each; the table from the run's file shows the second entries):

  | Orb | Theme | First entry: playable, theme's build, pipelines | Second entry |
  |---:|---|---|---|
  | 14 | Moonlit Greenhouse | 3,618 ms, 1,439 ms, 49 | 2,307 ms, 136 ms, none |
  | 22 | Wolfhour | 2,996 ms, 505 ms, 78 | 2,524 ms, 95 ms, none |
  | 30 | Nimbus Veil | 3,313 ms, 836 ms, 24 | 2,426 ms, 78 ms, none |

  So the ceremony alone is 2.3-2.5 s, and a first visit pays 0.5-1.3 s on top for the theme.

**r16-240hz-high-twice** (High, cap 240)

| Orb | Theme | Playable, ms after entering | Entry phases (ms) | Entry: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Entry: main thread max ms | Entry: pipelines sync / async | Play: fps | Play: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Map back, ms after leaving | Return: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Map pixel ratio after |
|---:|---|---:|---|---|---:|---|---:|---|---:|---|---:|
| 14 | moonlit-greenhouse | 2307 | preparing 6, prepared 827, revealing 963, countdown 1574, running 2274 | 25 / 7 / 5 / 0, 48 | 12.7 | 0 / 0 | 240 | 0 / 0 / 0 / 0, 5 | 671 | 45 / 5 / 2 / 0, 33.8 | 1 |
| 22 | wolfhour | 2524 | preparing 6, prepared 827, revealing 922, countdown 1539, running 2432 | 39 / 7 / 2 / 0, 30.5 | 3.9 | 0 / 0 | 237.6 | 7 / 2 / 0 / 0, 13.1 | 669 | 51 / 7 / 2 / 0, 32.1 | 0.81 |
| 30 | nimbus-veil | 2426 | preparing 6, prepared 826, revealing 904, countdown 1532, running 2423 | 41 / 13 / 2 / 0, 23.5 | 13.7 | 0 / 0 | 239.9 | 0 / 0 / 0 / 0, 4.8 | 667 | 54 / 17 / 2 / 0, 29.1 | 0.81 |

- **The fleet's heaviest themes take the longest to build** (`r13`): Neon District 1,596 ms under the
  gate (playable after 4.21 s), Spring 1,330 ms (3.79 s), Verdant Hills 993 ms (3.41 s), Grainfields
  992 ms (3.54 s), Golden Forest 663 ms (3.30 s). Their entries have the same stalls (worst 42-68 ms),
  and Neon District's has a gap of 424 ms between two of the theme's own frames while it is covered
  (main thread 31 ms at most): the largest single wait measured in an entry, not yet looked into.

**r13-240hz-high-heavy** (High, cap 240)

| Orb | Theme | Playable, ms after entering | Entry phases (ms) | Entry: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Entry: main thread max ms | Entry: pipelines sync / async | Play: fps | Play: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Map back, ms after leaving | Return: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Map pixel ratio after |
|---:|---|---:|---|---|---:|---|---:|---|---:|---|---:|
| 11 | grainfields | 3540 | preparing 5, prepared 829, revealing 1821, countdown 2458, running 3537 | 41 / 11 / 2 / 1, 56.1 | 24.3 | 1 / 41 | 239.2 | 3 / 1 / 1 / 0, 28.5 | 665 | 39 / 7 / 2 / 0, 26.4 | 1.25 |
| 12 | spring | 3788 | preparing 8, prepared 831, revealing 2161, countdown 2805, running 3697 | 22 / 5 / 3 / 1, 67.6 | 18.8 | 1 / 44 | 239.3 | 2 / 1 / 1 / 0, 31.6 | 665 | 23 / 5 / 1 / 0, 23.3 | 1.25 |
| 13 | golden-forest | 3295 | preparing 6, prepared 854, revealing 1517, countdown 2141, running 3219 | 40 / 12 / 2 / 1, 65.7 | 13.4 | 1 / 53 | 239.1 | 1 / 1 / 1 / 0, 32.9 | 666 | 24 / 7 / 0 / 0, 18 | 1.25 |
| 20 | verdant-hills | 3413 | preparing 8, prepared 861, revealing 1854, countdown 2481, running 3375 | 40 / 15 / 3 / 0, 42 | 14.5 | 1 / 45 | 238.5 | 4 / 3 / 2 / 0, 33.4 | 677 | 20 / 4 / 1 / 0, 27.1 | 1.25 |
| 59 | neon-district | 4209 | preparing 7, prepared 879, revealing 2475, countdown 3117, running 4197 | 71 / 26 / 8 / 2, 424.1 | 31.1 | 1 / 62 | 240 | 0 / 0 / 0 / 0, 5.4 | 663 | 43 / 16 / 4 / 0, 28 | 1.13 |

## 6. In the orb

Six seconds from one second after the piece is playable; nobody plays, the piece falls.

- **Play holds the panel's rate**: 236.6-239.0 fps in every orb, 99 % of frames within 4.5-4.9 ms,
  the main thread at 0.6-0.9 ms a frame.
- **The heaviest themes hold it too** (`r13`, ten seconds each): Grainfields 239.2 fps, Spring 239.3,
  Golden Forest 239.1, Verdant Hills 238.5 and Neon District 240.0, 99 % of frames within 4.5-5.0 ms,
  the main thread at 1.0-1.4 ms.
- **Every orb has one hitch a second or two in, on a first visit**: a single gap of 26-43 ms, 1.1-2.0 s
  after the piece becomes playable, in all sixteen entries of `r1` and `r7`, and in four of the five
  heavy themes. No script runs long in that frame.
- **After that it is clean**: 45 s in Moonlit Greenhouse (`r10`) ran at 239.5 fps with three late
  frames of 10,700 once the first second had passed (0.03 %), the worst 13 ms. A second visit to the
  same orb has no hitch at all (`r16`: no frame late in Moonlit Greenhouse and Nimbus Veil, the worst
  13 ms in Wolfhour).

### The hitch is the spare GPU device (traced, then proven)

A trace across the hitch in two orbs (`r18`) shows the same thing in both: the GPU process's main
thread held for **33.0 and 33.3 ms by one small command (200 bytes), 4,003 and 3,997 ms after the
entry's "prepared"**, which is when the theme takes its device. Nothing else runs long, in any
process.

That is `src/rendering/theme-device-spare.js`: a spare `GPUDevice` is kept ready so the next theme
need not wait for one, and it is asked for again `REFILL_DELAY_MS = 4000` after each hand-over. In
Odyssey that is one to two seconds into play, and making a device holds the GPU process for 33 ms on
this machine (its own header quotes 33-287 ms). The module has a switch, `?themeDeviceSpare=0`, so it
could be tested at once (`r19` three orbs, `r20` the same with the map's park left out as well, `r21`
all eight):

| Orb | Theme | With the spare (`r1`, `r7`): worst gap in play, ms | Spare off (`r19`, `r20`, `r21`): worst gap in play, ms |
|---:|---|---|---|
| 3 | Geode | 36.3, 43.0 | 38.4 (the session's first orb) |
| 8 | Koi Pond | 29.5, 33.5 | 6.1, 6.1, 12.6 |
| 14 | Moonlit Greenhouse | 38.7, 37.8 | 5.2, 5.2, 24.1 |
| 22 | Wolfhour | 33.3, 34.1 | 37.8, 38.9, 14.1 |
| 30 | Nimbus Veil | 30.8, 28.9 | 4.6, **no frame late** |
| 41 | Astral Weave | 26.4, 38.6 | 5.2, **no frame late** |
| 52 | Voltage Storm | 27.8, 37.4 | 5.2, **no frame late** |
| 58 | Neon Dusk | 29.5, 33.5 | 4.7, **no frame late** |

- **With the spare, sixteen entries of sixteen have a gap of 26-43 ms. Without it, ten of fourteen
  have no gap over 20 ms, and eight of those not one late frame in six seconds.**
- **The entry is no slower without it**: the eight entries of `r21` took 2,643-3,290 ms against
  2,760-3,313 ms in `r7`, each the same or up to 0.12 s shorter. In Odyssey the device's wait is
  hidden under the gate either way.
- **Four hitches are left, so there is a second, smaller cause**: Wolfhour in two entries of three
  (38 ms about 1.1 s into play; its trace shows the GPU thread held for 32 ms by a batch of 376 bytes
  straight after a 1.2 s timer fires on the page, and then a new pipeline being compiled for a
  `MeshBasicNodeMaterial`: something Wolfhour first makes a second into play), Geode once as the
  first orb of a session (38 ms) and Moonlit Greenhouse once (24 ms). Not traced. (Found the same
  evening: it is not Wolfhour's. It is the first tall well of a session, whatever its theme: §14.)
- With the spare off the map also kept its resolution after seven of eight returns (four and five of
  eight with it on, §7). One run: worth a second look when step 2 is measured.
- **It is not the map being parked.** The map is parked 1.2 s after an entry completes, which made it
  the first suspect; leaving the park out changes nothing (`r8`: 33-37 ms in four of four; `r20`
  against `r19`: the same).
- **It reaches past Odyssey**: every theme start in every mode asks for a refill four seconds later.

### The frame of play, uncapped

- **Uncapped, play runs at 347-486 frame callbacks a second** (`r2`: Moonlit Greenhouse 486, Geode
  420, Wolfhour 415, Nimbus Veil 400, Voltage Storm 393, Astral Weave 388, Neon Dusk 351, Koi Pond
  347): themes that run from 460 to over 1,000 fps by themselves in the fleet's bench all land
  between 347 and 486 in an orb, because here the main thread is the limit, not the GPU.
- **A CPU profile of Wolfhour uncapped** (`r15`, 407 callbacks a second, the main thread 99 % busy,
  2.46 ms a callback):

  | Share | ms a frame | What |
  |---:|---:|---|
  | 28 % | 0.68 | `queue.submit`, called by three's backend once for every render pass |
  | 27 % | 0.66 | three's own script: the render lists, bindings, node updates |
  | 5 % | 0.11 | three's other WebGPU calls (begin pass, write buffer, encoder) |
  | 24 % | 0.59 | the browser's own work between scripts |
  | 9 % | 0.21 | the theme's script |
  | 4 % | 0.10 | the game's own script (loop, HUD, board state) |
  | 2 % | 0.05 | the board's 2D renderer |

  At the panel's rate the same frame takes 1.2 ms of the 4.17 with the profiler on (`r14`), so play
  has room; the profile
  says where a faster frame would come from if a bar above 240 is set for orbs: fewer render passes a
  frame, since a submit costs the same whatever it carries.

## 7. Back to the map

From `returnToBoard` in the orb. The gate shuts, the level stops, the parked map resumes under it,
and the gate opens.

- **The map is back 661-673 ms after leaving, in every orb** (`odyssey-return-board-ready` 645-703 ms;
  October measured 640-660).
- **The gate opens onto a map that is still catching up.** In the four seconds after leaving there are
  5-28 gaps over 11.4 ms and 0-12 over 20 ms, the worst 18-62 ms. They come in three groups: as the
  gate opens (0.65-0.75 s after leaving: up to 62 ms), a few tenths later (0.85-1.2 s: up to 56 ms),
  and once more about 1.6 s after the map returned (2.0-2.4 s: 18-27 ms).
- **The map then draws softer, and a run of orbs takes it to its floor.** After five of sixteen
  returns its pixel ratio stood at 1.13 and after two at 1.19, not 1.25. The adaptive quality reads
  the return's own hitches as load and sheds resolution, and it is slow to give it back: it had not
  recovered by the end of the next glide, five to eight seconds later. Going from orb to orb, which is
  how the journey is played, it never recovers (`r16`): after two returns it stood at 1.0 and after
  four and six at **0.81, the floor**: the map drawn with 42 % of its pixels. (After the one return
  of `r10` it stood at 1.0 as well.)
  **Fixed, and the cause was another: §14** (the step is taken on the first frame back, from the
  frames recorded as the map was left).
- **Leaving the park out does not cure the return** (`r8`): the gaps are the same (worst 29-48 ms).
  So the suspicion that the map's released targets are what the first frames wait for is not borne
  out.

### What the gaps are (a trace of Geode's return, `r17`)

No pipeline is created on the way back and no script runs long (the main thread's worst frame is
12 ms). What holds the frames is a string of smaller things, in the order of the three groups:

| When, ms after leaving | Held for | By what |
|---:|---:|---|
| 654 and 667 | 11.0 and 10.1 ms | the page's 2D content rasterised on the GPU thread as the gate opens |
| 745 | 8.8 ms | the page's main thread waiting for the GPU process to finish a raster |
| 804 | 9.2 ms | a style recalculation over 1,021 elements (the map's interface coming back) |
| 940 and 1161 | 9.0 and 16.1 ms | a 2D canvas drawn from a worker, rasterised on the GPU thread |
| 1031 | 8.6 ms | one `Queue::Submit` |
| 2657 | 25.4 ms | **one `Queue::Submit`** (a batch of 544 bytes): the third group is this single submit |

The last one falls where the adaptive quality changes the map's resolution after a return, which
would mean new render targets and their first use; that link is a reading of the timing, not proven.
**Disproven since (§14):** with the resolution held steady the gap is still there.

## 8. The map's GPU time and its headroom

One row per 0.04 of the path. GPU time is the map's own render passes by timestamp query, at the
panel's rate, High, pixel ratio 1.25 (`r3`), and on Extreme at 1.5 (`r12`). The uncapped column is the
map with its adaptive resolution pinned (`r9`). The last two columns are the gaps of §4.

| Path | Orb measured there | Uncapped, resolution pinned: fps | GPU ms a frame, High (p50, worst p95) | GPU ms, Extreme | Draws | Triangles | First pass (cold): gaps > 11.4 ms, worst ms | Later pass: gaps > 6.3 / 11.4 ms, worst ms |
|---:|---|---:|---|---|---:|---:|---|---|
| 0.00 | 3 | 1241 | 0.52, 0.59 | 0.72, 0.85 | 54 | 285379 | 0, 5 | 0 / 0, 5 |
| 0.04 |  | 712 | 0.66, 1.05 | 1.28, 1.90 | 60 | 691763 | 10, 38 | 13 / 9, 42 |
| 0.08 | 8 | 990 | 0.88, 1.38 | 0.72, 1.44 | 65 | 935546 | 0, 5 | 0 / 0, 5 |
| 0.12 |  | 444 | 1.54, 2.88 | 2.20, 4.26 | 48 | 874778 | 2, 21 | 10 / 3, 17 |
| 0.16 | 14 | 453 | 2.16, 2.29 | 3.21, 3.34 | 102 | 1823325 | 0, 5 | 0 / 0, 4 |
| 0.20 |  | 314 | 2.62, 3.08 | 4.00, 4.72 | 104 | 1849579 | 0, 5 | 0 / 0, 5 |
| 0.24 |  | 334 | 2.79, 3.15 | 3.93, 4.59 | 105 | 1859517 | 0, 8 | 1 / 0, 8 |
| 0.28 | 22 | 365 | 2.42, 2.62 | 3.54, 3.74 | 97 | 1846799 | 0, 4 | 0 / 0, 4 |
| 0.32 |  | 533 | 2.23, 2.82 | 2.88, 3.87 | 90 | 1810761 | 0, 8 | 1 / 0, 8 |
| 0.36 |  | 799 | 1.05, 1.18 | 1.31, 1.51 | 83 | 1886499 | 0, 5 | 0 / 0, 5 |
| 0.40 |  | 807 | 1.05, 1.18 | 1.31, 1.44 | 66 | 1641153 | 0, 5 | 0 / 0, 4 |
| 0.44 |  | 722 | 1.08, 1.25 | 1.28, 1.51 | 57 | 1395131 | 0, 5 | 0 / 0, 4 |
| 0.48 | 30 | 584 | 1.34, 1.51 | 1.57, 1.84 | 51 | 1266041 | 0, 5 | 0 / 0, 5 |
| 0.52 |  | 554 | 1.57, 1.64 | 1.90, 2.03 | 45 | 1166711 | 0, 4 | 0 / 0, 4 |
| 0.56 |  | 580 | 1.47, 1.57 | 1.87, 2.03 | 43 | 994827 | 0, 4 | 0 / 0, 4 |
| 0.60 |  | 542 | 1.57, 2.62 | 2.03, 3.54 | 41 | 945959 | 0, 4 | 0 / 0, 4 |
| 0.64 |  | 297 | 2.95, 3.15 | 4.06, 4.59 | 38 | 868609 | 0, 4 | 0 / 0, 5 |
| 0.68 |  | 365 | 2.62, 3.21 | 3.01, 4.39 | 35 | 837967 | 0, 5 | 0 / 0, 4 |
| 0.72 |  | 557 | 1.53, 2.10 | 1.64, 2.23 | 30 | 816401 | 0, 8 | 1 / 0, 8 |
| 0.76 |  | 654 | 1.31, 1.84 | 1.41, 1.97 | 31 | 292313 | 0, 5 | 0 / 0, 4 |
| 0.80 | 41 | 1034 | 0.85, 0.92 | 0.92, 1.05 | 34 | 267879 | 0, 4 | 0 / 0, 4 |
| 0.84 |  | 859 | 0.88, 1.70 | 0.88, 1.77 | 42 | 284559 | 0, 8 | 1 / 0, 8 |
| 0.88 |  | 1034 | 0.98, 1.77 | 0.85, 1.84 | 33 | 217419 | 0, 4 | 0 / 0, 5 |
| 0.92 | 52 | 840 | 0.87, 1.31 | 0.90, 1.44 | 24 | 177029 | 0, 5 | 0 / 0, 5 |

- **The map's GPU time on High runs from 0.5 to 3.0 ms a frame along the path.** Chapter 1 costs
  0.5-0.7 ms, chapter 2 about 0.9-1.5, the space stretch 0.85-1.0. Two stretches are heavy:
  **chapters 3 and 4 (0.16-0.34 of the path) at 2.2-2.8 ms**, with 1.8 million triangles in about a
  hundred draws, and **the seam of chapters 5 and 6 (0.64-0.70) at 2.6-2.95 ms**, with half the
  triangles in 35-38 draws: the first is geometry and its shading, the second is what fills the
  screen.
- **Uncapped, the map runs from about 300 to over 1,200 frames a second**: 297-365 on those two
  stretches, 440-450 on the way into chapter 3, 550-800 through chapter 5, and 840-1,240 in chapter
  1 and in space. At rest on the arrival it draws 1,289 a second. (These are frame callbacks: the
  probe cannot count presents closer than 2 ms apart, §13.)
- **So at the panel's rate the heavy ground uses 2.4-3.0 ms of the frame's 4.17**, and holds it:
  those stretches show no late frames at 240 Hz on High. Against a bar of 2.5 ms (400 fps' worth)
  the map is over it on 0.20-0.28 and on 0.64-0.70 of the path, a fifth of the journey.
- **On Extreme the same ground costs as much as the frame has**: at pixel ratio 1.5 chapters 3 and 4
  take 3.2-4.4 ms and the 5/6 seam 4.06 ms (95 % of frames within 4.7) of the frame's 4.17, so the
  adaptive quality sheds resolution on the way: 1.5 until 0.22 of the path, then 1.35, 1.42 and 1.27
  at the end. Travel on Extreme ran at 235.7 fps with 29 gaps over 11.4 ms, the worst 52.9 ms (`r12`).
- **The first sight of chapter 3 is about 380 ms of work on the main thread.** With the adaptive
  quality switched off for the uncapped run it landed in one frame (380 ms at 0.141 of the path);
  uncapped with it on, 86 ms; at the panel's rate it is sliced into frames of 11 ms and shows as the
  two or three late frames of §4.
- **Uncapped with vsync off, the map's adaptive quality sheds resolution to its floor** (pixel ratio
  0.81 in `r2`): it reads the bursty frame times of an unsynchronised loop as load. A player cannot
  turn vsync off, so this is a trap for the bench, not a fault a player meets; `r9` pins it.

## 9. Extreme at the panel's rate

The same loop on Extreme (the map at pixel ratio 1.5, the display's own): load, rest, travel and
three orbs.

| Run | Phase | s | fps | gap p50 ms | p95 | p99 | worst | gaps > 6.3 ms | > 11.4 | > 20 | > 50 | main thread p50 / p99 / max ms | Pixel ratio |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| r6-240hz-extreme | rest | 6 | 239.7 | 4.2 | 4.6 | 4.7 | 7.7 | 2 | 0 | 0 | 0 | 1 / 1.5 / 2.2 | 1.5 |
| r6-240hz-extreme | travel, 0.02 to the end | 41.5 | 236.1 | 4.2 | 4.8 | 5.7 | 46.1 | 77 | 17 | 4 | 0 | 1.3 / 2.5 / 14.6 | 1.27 |
| r6-240hz-extreme | 3 glides to orbs, together | 22.4 | 238.8 | - | - | - | 14.1 | 22 | 2 | 0 | 0 | - | - |

**r6-240hz-extreme** (Extreme, cap 240)

| Orb | Theme | Playable, ms after entering | Entry phases (ms) | Entry: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Entry: main thread max ms | Entry: pipelines sync / async | Play: fps | Play: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Map back, ms after leaving | Return: gaps > 6.3 / 11.4 / 20 / 50 ms, worst | Map pixel ratio after |
|---:|---|---:|---|---|---:|---|---:|---|---:|---|---:|
| 14 | moonlit-greenhouse | 3614 | preparing 6, prepared 835, revealing 2260, countdown 2889, running 3593 | 34 / 21 / 4 / 1, 97.4 | 21.1 | 1 / 48 | 236.5 | 5 / 4 / 2 / 0, 38.1 | 668 | 45 / 6 / 2 / 0, 28.3 | 1.13 |
| 41 | astral-weave | 2862 | preparing 7, prepared 835, revealing 1060, countdown 1690, running 2770 | 25 / 9 / 2 / 0, 24.7 | 9.6 | 1 / 27 | 238.1 | 4 / 2 / 1 / 0, 36.1 | 670 | 16 / 4 / 1 / 0, 47.8 | 1.27 |
| 52 | voltage-storm | 3081 | preparing 6, prepared 845, revealing 1452, countdown 2092, running 2983 | 16 / 3 / 1 / 1, 66.8 | 11 | 1 / 21 | 238.7 | 1 / 1 / 1 / 0, 33.8 | 668 | 40 / 6 / 0 / 0, 19.3 | 1.35 |

- **At rest Extreme holds 240 at the display's own resolution** (pixel ratio 1.5): 239.7 fps, 99 % of
  frames within 4.7 ms.
- **In travel it gives resolution away to keep the rate**: 236 fps with 0.79 % late frames (77 of
  9,800), and by the end of the path the adaptive quality had brought the map down to 1.27. After
  the three returns it stood at 1.13, 1.27 and 1.35. On Extreme the map is rarely at 1.5 once the
  player moves: the heavy ground of §8 costs more than the frame has, and each return's hitches
  (§7) are read as load on top of it.
- **The orbs behave as on High**: playable in 2.86-3.61 s, the same hitch a second into play
  (34-38 ms), a gap of 67 and one of 97 ms under two of the three gates.
- The first Extreme load on a profile that had only seen High took 1.9 s (the world is baked again
  for the tier: 0.87 s).

## 10. The runs

All on 2026-12-09 between 14:53 and 15:43, one Electron at a time, in this order.

| Run | What | Profile |
|---|---|---|
| `r1-240hz-high-cold` | at the panel, High: load, rest, travel, eight orbs | fresh (`p1`) |
| `r4a` to `r4c-cold-start` | at the panel, High: the load only | fresh each (`p4a` to `p4c`) |
| `r5a` to `r5c-warm-start` | the same | `p1` again |
| `r2-uncapped-high` | uncapped, High: load, rest, travel, eight orbs (the map's resolution fell to its floor: §8) | `p1` |
| `r7-240hz-high-warm` | at the panel, High: `r1` again on the warm profile | `p1` |
| `r3-gpu-high` | at the panel, High, `?odysseyGpuProfile=1`: GPU time along the travel | `p1` |
| `r6-240hz-extreme` | at the panel, Extreme: load, rest, travel, three orbs | `p1` |
| `r8-240hz-high-nopark` | at the panel, High: four orbs with the map's park left out | `p1` |
| `r9-uncapped-pinned` | uncapped, High, the map's resolution pinned: rest and travel | `p1` |
| `r10-240hz-high-play45` | at the panel, High: 45 s in one orb | `p1` |
| `r11-240hz-high-travel` | at the panel, High: the travel there and back, with time per stretch | `p1` |
| `r12-gpu-extreme` | at the panel, Extreme: GPU time along the travel | `p1` |
| `r13-240hz-high-heavy` | at the panel, High: the orbs with the fleet's heaviest themes, 10 s of play each | `p1` |
| `r14`, `r15-…-play-cpuprofile` | a CPU profile of 8 s of play, at the panel and uncapped | `p1` |
| `r16-240hz-high-twice` | at the panel, High: three orbs entered twice each | `p1` |
| `r17-240hz-trace-orb3` | at the panel, High: a Chromium trace of one orb in, four seconds of play, and out (each trace holds about 3.7 s before its buffer is full) | `p1` |
| `r18-240hz-trace-hitch` | at the panel, High: two orbs, a trace from the Ready cue to 2.6 s into play | `p1` |
| `r19-240hz-nospare` | at the panel, High, `?themeDeviceSpare=0`: three orbs | `p1` |
| `r20-240hz-nospare-nopark` | the same with the map's park left out as well | `p1` |
| `r21-240hz-nospare-8` | at the panel, High, `?themeDeviceSpare=0`: the eight orbs of `r1` | `p1` |
| `r22-240hz-trace-start` | at the panel, High: a Chromium trace of the load and the 2.2 s after it | `p1` |
| `r23-240hz-travel-cpuprofile` | at the panel, High: a CPU profile of the path from 0.02 to 0.2 travelled in 8 s | `p1` |

## 11. The plan

The rule is the fleet pass's: what changes no pixel first, then what looks the same, then what looks
different and at least as good; every step measured before and after with the same probe on the same
day's main, and no step called a gain on one run. Odyssey's faults are of another kind than the
themes' were, though. The themes lacked frame rate. Odyssey has the frame rate (the map and the orbs
hold the panel's 240) and loses its feel in single late frames at fixed moments, so most steps here
are about when work is done, not how much.

### Bars to work to (proposed: the owner's to set)

| What | Proposed bar | Today |
|---|---|---|
| Play in an orb, at the panel | no gap over 20 ms; under 0.5 % late frames | one gap of 26-43 ms a second or two into every first visit, then clean |
| Into an orb | no gap over 50 ms; the piece playable within 2.5 s | a gap over 50 ms in 8 of 16 entries (worst 124 ms); 2.76-3.31 s, up to 4.2 s with the heaviest themes |
| Back to the map | no gap over 20 ms once the gate opens; the map at full resolution | 0-12 over 20 ms (worst 62 ms); softer after 7 of 16 returns, at its floor after six in a row |
| The map at rest, in travel and in glides | under 0.5 % late frames; no gap over 20 ms | rest: none late. Travel: 0.54 %, two stretches with gaps to 42 ms |
| The first seconds of the map | no gap over 20 ms after the cover lifts | 13-15 cold and 1-5 warm, worst 63 and 33 ms |
| The load, click to a live map | 2.0 s cold, 1.0 s warm | 2.45 s and 1.35-1.44 s (read with the bench's window unfocused; focused, as a player has it, on 12-11: 2.01-2.13 s and, with step 6's fifth part, 1.85-1.90 s cold and 1.14-1.25 s warm, with its sixth 1.75-1.79 s and 1.02-1.06 s, with its eighth 1.64-1.69 s and 0.94-0.98 s, with its ninth 1.57-1.69 s and 0.86-0.92 s, with its tenth 1.56-1.61 s and 0.83-0.89 s, and with its eleventh 1.58-1.61 s and 0.80-0.84 s, where a repeat launch meets the loading cover's own 0.8 s minimum: §14) |
| The map's GPU time on High | 2.5 ms a frame or less on the whole path (400 fps' worth, the fleet's bar) | 0.5-3.0 ms; over 2.5 ms on 0.20-0.28 and 0.64-0.70 of the path |

The last bar is the one that matches the themes' 400 fps. Uncapped, the map already draws above 400
on four fifths of the path and 297-365 on the rest; orbs run 347-486, bound by the main thread (§6).

### The steps, in order

**0. Make the measurement a tool.** Bring the probe's additions (§13) into
`scripts/odyssey-feel-probe.mjs`, add this audit's run list as one command, and have the report print
this page's tables. Half a day, no risk, and every later step needs it.

**1. The hitch in play: no spare device while a piece is falling.** Proven by switching it off (§6).
`src/rendering/theme-device-spare.js` asks for the next spare four seconds after a hand-over, which in
Odyssey is one to two seconds into play, and making a device holds the GPU process for 33 ms. Ask for
it where a stall cannot be seen: under the next shut gate (the return's, or the results sheet), or
while a menu is up. In Odyssey the simplest form may be to leave the spare out of entries
altogether, since switching it off cost the entry nothing here (eight orbs, each the same or
shorter); measure the menu's theme start before choosing, because that is where the spare was built
to help. The step reaches every mode. Then the smaller cause behind the four hitches that were left
(§6): trace Wolfhour's, which is the steadiest (38 ms a second in; a new pipeline for a
`MeshBasicNodeMaterial` follows it), find what it first makes then and make it with the rest of the
theme; then see whether Geode's and Moonlit Greenhouse's are the same thing. Expected: play without a
gap over 20 ms from the first frame, in every orb. No pixel changes. **Done for Odyssey: §14.**

**2. The gate opens onto a map that is ready, and the map keeps its resolution.** Two parts.
   - The return waits two frames under the shut gate (`odyssey-world-return.js`,
     `waitForAnimationFrames(2)`) and then opens. Hold the gate until the map has drawn a few frames
     at rate (say three in a row under 6 ms, with a ceiling of 250 ms), so the raster of the map's
     interface, its style recalculation and the worker-drawn canvas (§7) fall under the gate.
   - Clear the adaptive quality's window at resume and at entry, and keep the return's own frames out
     of it: today every return costs the map a step of resolution and a run of orbs takes it to its
     floor (0.81 of 1.25). Then find what the 25 ms submit two seconds after a return carries; if it
     is the change of resolution itself, this part removes it too.

   Expected: no gap over 20 ms on the way back, the map at 1.25 after every return; the return a
   tenth of a second longer at most. No pixel changes. **The resolution is done, and the stutter turned
   out to be the gate's own drawing, not the map catching up; the gate has been redrawn and the
   way back has a quarter of its late frames left. The gate now waits for even frames too, and
   three things the page did as it opened are done under it: sixteen returns without a late frame
   in the opening, for 45 ms more of return (§14, third part).**

**3. The way in.** Four things, the cheapest first. **Found on the way and done first: the charm
icons compiled one icon of four, and the rest under the gate of a session's first orb, a stall of
0.2-0.35 s for every save that holds charms (§14).**
   - The one pipeline every entry creates synchronously (the theme's output pass, 62 ms on the GPU
     thread in Geode's entry): compile it asynchronously with the theme's others. **Done (§14,
     second part): no entry creates a pipeline synchronously, and the stall at the pass is gone
     in seven orbs of eight. What holds the GPU thread under the gate now is listed there.**
   - The page's 2D raster as the gate and the HUD appear (36 ms as the reveal begins, twice 13 ms
     during it): have those layers painted once before they move, and kept between orbs instead of
     made again. **The gate's share is done (§14): the reveal has 2-6 gaps over 11.4 ms in eight
     entries where it had 45.**
   - The theme's first commands on its device (61 ms, a buffer map among them): read what they are
     with a trace of two more themes, then spread or move them. **They are the device itself
     being made, 35-39 ms in every entry. Done (§14, third part): Odyssey hands the theme a
     device made while the map rested, or at the click. The theme before's device going away
     (25-49 ms) was the largest stall left under the gate: after a cleared orb it is let go on
     the resting map too (§14, fourth part). The look-around sky's own device, the last one made
     under a gate, is the session's now (§14, fifth part).**
   - The theme's build is 0.2-1.6 s of every first entry and nothing a player can see needs it to
     wait for the click: start it when the orb's card opens (the map already prefetches the level's
     assets there), so that by the click most themes are built and the entry is its ceremony alone.
     Measured: a second entry, where the theme is already built, takes 2.31-2.52 s against 3.0-3.6 s
     (§5). A build must not hitch the map while the card is open: it runs under the same budget the
     covered build uses, and the step is measured on the map's frames as well as on the entry's.
     Look at Neon District's 424 ms wait first: it may be one fault of its own. **Done (§14,
     sixth part): with an orb's card open a second or more, its entry is the ceremony alone,
     2.3-2.8 s where it was 2.8-3.7 s, and the gate stands shut a tenth of a second. The build's
     cost is on the still map behind the card instead, and it is listed there. A Play within a
     second of the pick is not reached. Neon District's wait was not looked at. The journey's own
     flow is reached from the completion sheet instead (§14, seventh part): Continue's entry
     stands shut 0.06-0.10 s where it stood 0.3-1.3 s, and the build's cost is behind the
     sheet.**

**4. The first seconds of the map.** The trace of a warm load names four things (§3), and the
background compiles are not among them. In order: make the post chain's nine pipelines
asynchronously before the map's first frame (three of them cost 23-25 ms each in the first frames);
cut the background work that follows the map going live into slices of a millisecond or two (today
seven timer tasks of 13-18 ms run back to back in the first 0.4 s: sized for 60 Hz); create the
largest shader modules before the cover lifts, or not until the eye rests (one of 106 KB held the
GPU thread 20.6 ms two seconds in); and let the cover's fade wait for steady frames as in step 2.
Trace a cold load too: its gaps are larger (to 63 ms) and were not traced. Expected: no gap over
20 ms after the cover lifts, cold or warm. **Begun (§14): the compile that made the cover's fade
stutter now waits for the cover to be gone, and what a repeat launch pays was found: the
browser's shader cache holds 6 MiB, so most shaders are compiled again at every launch; the
game now starts with a cache of 256 MiB on Windows (second part: the owner's to accept). The
post chain's nine pipelines are compiled beside the warm-up, off the frame (third part): the
cover no longer stops just before it fades. The sea's shader, the largest in the game, is built
once and not twice (fourth part): one stop of 43-46 ms fewer after the cover in a launch that
compiles, and it was found there that with the second part's cache at work no shader module
holds the GPU thread on a repeat launch (the longest takes 1.9 ms to create). The two seconds
after the cover were read again with that cache (§14, "Step 4's leftover, read again"): half a
second of late frames, which is three's shader building in turns of 8 ms and the chapters'
build lane's coarse steps; putting the compile back in the fade moves the same loss there and
shows, so nothing was changed. Still to do: the build lane's steps over 6 ms, and, for a launch
that compiles, when the four largest modules are made (the owner's choice in the first part).**

**5. The approaches to chapters 2 and 3.** Each session's first pass at 0.043 and at 0.141 of the path
hitches for a fifth of a second (gaps to 42 ms, a main-thread frame of 16-21 ms; the first sight of
chapter 3 is about 380 ms of main-thread work when it is not sliced, §8). The later seams pass clean,
so the machinery works: these two chapters' first sight is prepared too late, or at once instead of in
slices. A CPU profile of the stretch (`r23`) shows little script in the clusters, so read them with a
trace (`--trace=travel --from=0.03 --to=0.06 --travel=3000`, and the same round 0.141: a trace holds
3.7 s), then prepare what it names earlier: during the arrival's rest, in slices. **Begun (§14):
the traces name the hoofed animals' footfall plans (a quarter of a second of work on the page's
thread as the horses and the deer load, and again for the ibex), and they are planned in a Worker
now (first part): the first travel through chapters 1 to 3 misses 7-9 refreshes against 23-27, and
its worst frame is 21-25 ms against 58-63. The clouds' shadows' footprints are worked out ahead
of their first picture (second part): the same travel misses 4-5 refreshes and has no frame over
13 ms. The "slow wheel handler" was the whole page styled again each time the camera crossed a
chapter's seam, 1,026 elements in 10 ms: the chapter's colours are worn by the map's header and
the play rail now, not by the page (third part), 142 elements in 1.7 ms, and the frame of
12.5 ms at each seam is gone. The meadow's frame was read (fourth part): every object uploaded
the world's shared values into a block of its own, 890 buffer writes a frame; they sit in the
block the objects share now, 230 writes, and the frame's work over the meadow and the first
half of the climb is 0.2-0.3 ms less. The runs of late frames that come in some launches are
not that work: each sits on a major collection of the page's heap, one a travel, wherever the
heap happens to fill (step 2's fourth part has what is left to choose there). A profile of the
whole travel (fifth part) names what runs in each late frame that comes at a fixed place, and
found a larger thing between them: for every wheel event the map asked the page whether the
event was the map's, 1 s of the page's thread in a 25 s travel; one answer stands for the scroll
now, 50 ms at a time, and that is 0.2 s. The seams' stingers' noise beds are made on the
resting map (sixth part): the frame that crosses into the sea is 9-10 ms of work against 11-12
and misses one refresh, not two. The clouds' shadows' picture is kept young while the world is
about to be drawn (seventh part): that frame is 6.4-6.5 ms of work, still one refresh missed at
240 Hz and none at 120 Hz. (The first try at it slowed the frames after it: one field added to
a frozen object of constants sent the stamp into a de-optimisation loop; §14 has the log.)
Still to do, each named there: the herds' shader builds and their models' loads, and the
ibex's rocks.**

**6. The load.** Warm, the first compiles are the largest part (0.46-0.49 s of 1.3 s); cold, the world
(0.71-0.95 s) and the compiles (0.61-0.63 s). In order: which pipelines the compile span waits for
and whether the arrival needs them all before the first frame (the chapters ahead do not); the nine
post-chain pipelines made synchronously in the warm-up render; then the larger step, starting the
map's renderer and world from the menu while the player is still choosing, which could take most of
`board-init` off the click. Against October the cold load is 0.7 s longer: bisect that first, it may
be one change. **Begun (§14): read again on 12-11, the same code loads 0.15-0.3 s slower than at
the audit, and it is the machine (a Windows update between the two), so only builds run in turn
on one day are compared, and the bars above stand against the audit's numbers. A profile of a
warm load shows the page's thread busy from the init's first line to the live map, and names
what fills it. The orbs' icons were decoded on that thread, 160-170 ms of it; they are decoded
on the browser's own threads now (first part): a warm load is 0.13 s shorter, a cold one about
0.1 s. The icons the game ships are AVIF twins of the PNG masters (second part): 8.7 MB in the
build where there were 53.3, and a web player's map downloads 4.35 MB for its orbs where it
downloaded 26.6. The forest's placements travel as arrays, not as 95,000 objects (third part):
the kept copy's read holds the page's thread 30 ms where it held it 85, a first launch's
messages and write 55 ms where they held it 123, and a warm load is 0.03-0.04 s shorter. The
mountain's sculpt plate bakes in a worker of its own from eight processors up (fourth part): a
first launch is 0.15 s shorter, and what it waits for now is the forest's chain. The relief's
bands hand the heights to the forest's worker themselves, where the page stood between them,
and the relief is cut in six bands from twelve processors up (fifth part): a first launch is
0.13-0.19 s shorter on the dev machine, 0.09 s with twelve processors, and the same as before
with fewer. Then the bench itself was found to read every load too slow: its window was not
focused, and this machine runs an unfocused program's threads slower when several are busy.
Read again focused, as a player has it: the fourth part is worth 0.05 s and the fifth 0.14 s,
every rule by processor count stands, and a first launch is 1.85-1.90 s (main: 2.01-2.13 s)
and a repeat one 1.14-1.25 s. The two noise fields the page baked at every launch (the
corridor's haze field in the director's setup, the round Earth's weather grain inside the
first compiles) ride in the world's bake now, made in a worker once and kept (sixth part): a
first launch is 0.12 s shorter and a repeat one 0.09 s, 1.75-1.79 s and 1.02-1.06 s. The
clouds' file is unpacked by a worker, not by the page between the first compiles (seventh
part): the map's init is 0.02 s shorter at every launch. The sea's reef, 0.07 s of the page's
thread at every launch, is a plate of the world's bake, made in a worker once and kept (eighth
part): a repeat launch is 0.08 s shorter and a first one 0.04-0.07 s, 0.94-0.98 s and
1.64-1.69 s. Four small rows of the world's making left the page's thread (ninth part: the two
lakes' water sheets and the hollows' mist plate ride in the world's bake, the boulders ask a
grid where the trees stand, the rail's spiral is measured without being built): a repeat
launch is 0.06 s shorter and a first one 0.04 s, 0.86-0.92 s and 1.57-1.69 s. Chapter 1's two
fixed bakes (the lava's noise volume and the shaft wall's grid: 0.05 s of the page's thread at
every launch) are kept by the page across launches (tenth part): a repeat launch is 0.04 s
shorter, 0.83-0.89 s, and a first one is the same. The orbs' icons are made into the layers
of their array by a worker, not by the page inside the first compiles (eleventh part): a
repeat launch's map is ready 0.03 s sooner, 0.80-0.84 s, which on this machine is the loading
cover's own minimum of 0.8 s (the owner's to weigh), and a first one is the same. Still to
do, in the order the profiles give. For a first launch: the forest
(0.86-0.89 s after the bake begins: the candidate sites and the shade map could be shared out
between the bands' idle workers) and then the sculpt plate (0.71-0.75 s), the page's wait for
the bake, and the kept copy's write, which clones the whole bake on the page's thread inside
the first compiles (0.05 s; a worker could write the plates it makes). For every launch:
three's building of the shaders for the first compiles (0.2 s of a repeat launch; which of
them the arrival needs), the rest of chapter 1's making (0.05 s: the sea vent's stacks and the
rocks beside the rail could be kept as the wall is), and the portal gate's warm-up, which is
what "the orbs' wall texture" was (0.035 s in an idle gap of the load; whether it still buys anything wants a
capture of the first portal). The icons' array is sent to the GPU twice, as dark glass and
then as icons. (The kept copy's read, 0.035 s of the page's thread, was tried
in a worker and gives nothing: it falls where the page waits for the renderer's device.)
Before step 7: the frame times of steps 1 to 5 were read unfocused too. The travel and the
map's GPU time along the path were read again focused on 12-12 (§14: the same two stretches
are over 2.5 ms, at 2.6-3.0 ms, with nothing added since the audit; the scene pass is all but
0.1 ms of it; in chapters 3 and 4 the forest is 1.9 ms of the frame's 3.1, and the seam is five
layers that each fill the screen; 2.2 to 2.6 of the frame's 3.1 ms follow the pixel count, and
the forest's million triangles are 0.4 ms of it: the cost is pixels shaded, not triangles; the
same standing frame reads 2.6 to 3.6 ms as the graphics card changes its own state, so a
reading for the bar wants the card's log beside it; the travel has no gap over 20 ms); the
orbs' entries and returns are still to be read again.**

**7. The map's heaviest ground, to 400 fps' worth on High.** Two stretches are over 2.5 ms a frame and
they are of different kinds (§8). Chapters 3 and 4 (0.16-0.34 of the path, 2.2-2.8 ms) draw 1.8
million triangles in about a hundred draws: geometry and its shading. The seam of chapters 5 and 6
(0.64-0.70, 2.6-2.95 ms) draws half as many triangles in a third of the draws: what fills the screen.
For each, split the GPU time by pass first, then take the fleet pass's levers one at a time, each
with an A/B and a look check: what is drawn and cannot be seen, what can be drawn at half resolution
or every other frame without showing it, what a tier should drop. Expected: 2.5 ms or less on High
along the whole path, and on Extreme a map that keeps its full resolution through chapters 3 and 4.
This is the step that can change pixels, so it comes with captures. **The first part is done
(§14). In chapters 3 and 4 the forest's 1.77 ms is 1.31 ms of shading the leaf pixels that show
(the world's air and grade 0.52, the trees' own lighting 0.79), and a depth pre-pass gives
nothing. A near tree's leaf cards now read the world's air at their corners: the frame is
0.23-0.39 ms shorter there (2.56-2.88 ms where it was 2.85-3.28), and what that does to the
picture was measured in the frame itself (99 % of the trees' pixels within 0.003 of scene-linear
light, 0.02 at the most; it does not show). Left in the forest: its lighting, its vertices, and
an exact form of this change, which was built and costs what it wins until the air's slope can
be read without its colours. The second part is done too (§14), at the seam of chapters 5 and
6: the Earth under the climb shaded its whole surface at every pixel of the sky and then
discarded it, and its rows over the level are no longer drawn while its aurora is out. The
frame is 0.3-0.4 ms shorter there, and the picture is the same (no fragment over the level
ever survived: counted). Left at the seam: the clouds, the ground and the sea under them.**

**8. The frame of play itself**, only if a bar above 240 is set for orbs. Play is bound by the main
thread (2.46 ms a callback uncapped in Wolfhour), and 28 % of that is `queue.submit`, once for every
render pass; three's own script is another 27 % (§6). Count the passes and submits a frame in three
themes, then cut passes that can be merged. It reaches every theme in every mode, so it belongs with
the fleet's work more than with Odyssey's.

**9. Measure what this audit did not** (§12), in this order: the journey flow from a finished orb to
the next, real play with keys, the other tiers, the WebGL2 backend. **The journey flow is measured
(§14, seventh part): its stages, three faults, and two of them removed. A Continue across a
chapter is not.**

### What to expect

Steps 1 and 2 are small and remove the faults a player meets in every single orb: the hitch in play,
the catch on the way back, and the map going soft. They are the first two days. Step 3 is the largest
change of feel (half a second to a second off most first entries) and the one that needs the most
care. Steps 4 to 6 are the first minute of a session. Steps 7 and 8 are frame rate in the fleet
pass's sense, and step 8 reaches past Odyssey to every mode.

## 12. Not measured in this audit

- **Finishing an orb**: the goal moment, the results sheet, and going on to the next orb from it (the
  journey flow). The probe enters from the map and leaves by `returnToBoard`. **Measured since
  (§14, seventh part), with the probe clearing the orb through its goal's own counter.**
- **Real play**: nobody pressed a key. The piece fell for 6 to 45 s; locks, clears, cascades and the
  themes' reactions to them were not exercised, nor duels and bot matches.
- **The other tiers** (Minimal, Low, Medium, Ultra), the WebGL2 backend, a 60 Hz or 144 Hz display,
  Balanced power mode, and battery.
- **Every orb**: eight of sixty were entered at the panel's rate, plus five with the heaviest themes.
- **The navigator, the orb card, Settings opened over the map, a change of tier mid-journey** (October
  found a 2.6 s frame after a tier change inside an orb; not re-checked).
- **GPU memory** across a long session, and a long session itself (an hour of orbs in and out).
- **What the hitches look like**: no capture was taken; every finding here is from frame times.
- **Causes**: one is proven by switching it off (the spare device, §6). The rest are read from one
  trace each (a warm load, Geode's entry and return, two orbs' first seconds of play) and from the
  timing; §11 says how to prove each. Still unexplained: the four hitches in play that are left
  without the spare (Wolfhour's above all), the 25 ms submit two seconds after a return, Neon
  District's 424 ms wait under the gate, the two clusters on the approach to chapters 2 and 3, and
  the cold load's larger gaps.
- **The spare device outside Odyssey**: the same refill follows every theme start in every mode; only
  Odyssey's orbs were measured.

## 13. Handover: where everything is and how to run it again

**State on 2026-12-09, 16:30.** The audit is measured and written; no game code was changed. Twenty-seven
runs are on disk. One cause is proven (the spare device, §6), more are named from traces (§3, §5,
§7), five things are still unexplained (§12). Nothing is in flight: no run, server or timer is left going. The next
session starts at §11's step 0 or step 1.

**Data.** `C:\Users\olovm\bench-runs\odyssey-2026-12\`:

- `runs\<run>\feel.json` and `session.log`: every run of §10's list; `runs\queue-*.log`: when each ran.
  The traces (`runs\r17-…\*.trace.json`, `runs\r18-…`, `runs\r22-…`, 140-310 MB each) and the CPU
  profiles (`runs\r14-…`, `runs\r15-…`, `runs\r23-…`) are there too.
- `profiles\`: the Electron profiles (`p1` is the warm one; `p4a` to `p4c` were fresh).
- `tools\`: the probe copies and the report scripts (below).
- `doc\`: the pieces this page was put together from (`node tools/build-doc.mjs` writes the page).

**The instrument.** `tools\ody-feel4.mjs` is `scripts/odyssey-feel-probe.mjs` with five additions,
made by exact-string patches (`tools\make-feel2.mjs` shows the first three; nothing in the repo is
changed):

- `late240` per canvas: gaps over 6.3 ms;
- `phaseLog`: every change of `odysseyMode.entryPhase` in a window (preparing, prepared, revealing,
  countdown, running);
- `measures`: the game's own performance measures in a window (`odyssey:mode:board-init`,
  `odyssey:world`, `odyssey:compiles`, `odyssey-return-board-ready`, …);
- per stretch of path, the time spent and the late frames (`ms`, `late` in `travel.bins`);
- `--noPark=1` (the map is not parked after an entry) and a CPU profile of play
  (`--cpuprofile=orb<N>-play`).

`tools\ody-feel5.mjs` (made by `tools\make-feel5.mjs`) adds `--traceHitch=1`: a Chromium trace from
the Ready cue to 2.6 s into play, with fewer categories so the buffer lasts.

These are worth bringing into the repo's probe as the first step of the next session.

**To run it** (from a work tree that has `node_modules`; the build is served on 4372):

```bash
# the game, built, on 4372 (PowerShell): see THEME_FLEET_400_HANDOVER_2026-12-09.md §5
cd C:/Users/olovm/repos/serenity-blocks-fleet400-main
ROOT=C:/Users/olovm/bench-runs/odyssey-2026-12
# at the panel's rate, High, the warm profile: load, rest, travel, eight orbs
node scripts/run-electron.mjs $ROOT/tools/ody-feel4.mjs --baseUrl=http://127.0.0.1:4372 \
  --out=$ROOT/runs/<name> --profile=$ROOT/profiles/p1 --fps=240 --quality=High \
  --phases=start,idle,travel,orb --orbs=3,8,14,22,30,41,52,58 --travel=40000 --watchdog=900000
# a cold load: a profile folder that does not exist yet, --phases=start --startTail=6000
# uncapped: put --disable-gpu-vsync --disable-frame-rate-limit before the script, --fps=0,
#   and --query=odysseyDisableAdaptiveQuality=1 or the map's resolution falls to its floor
# GPU time along the path: --gpu=1 --phases=start,travel
# the A/B of §6: --query=themeDeviceSpare=0 --phases=start,orb --orbs=22,8,14
# a trace: --trace=orb3-enter,orb3-exit (ody-feel4), or --traceHitch=1 (ody-feel5)
```

Every argument that looks like a URL must be `--key=value` (Electron). One Electron at a time; no
build, test or capture beside it. `tools\queue-b.sh` to `queue-g.sh` are the day's runs as they were
chained; `runs\queue-h.log` and `queue-i.log` list the last six, run by hand (both files were
overwritten by mistake that evening and rebuilt from the runs' own logs; they say so).

**To read a run**: `node tools/ody-digest.mjs <run dir>` (every phase, every canvas),
`node tools/ody-loads.mjs <run dirs>` (the load), `node tools/ody-orbs.mjs <run dirs>` (one row an
orb), `node tools/ody-path2.mjs --cold=… --warm=… --free=… --gpu=…` (the path),
`node tools/prof-split.mjs <file.cpuprofile> --from=<ms>` (a CPU profile by file and function),
`node scripts/cpuprofile-bursts.mjs <file.cpuprofile> --steady=1` (its bursts),
`node --max-old-space-size=12000 tools/trace-top.mjs <trace.json> --min=8` (the longest slices of a
trace on every thread; `--at=<ms> --win=60` for what surrounds one moment).

**Conditions, before any measurement**: Performance mode, on AC, lid open;
`nvidia-smi --query-gpu=enforced.power.limit --format=csv,noheader` near 175 W (95 W is Balanced);
the session log's first line must say `refresh 240 Hz`.

**Traps met today.**

- The probe counts a canvas's presents and merges two that fall within 2 ms, so above about 450 fps a
  canvas's "fps" reads low. Uncapped, read the frame callbacks (`raf`) instead.
- Uncapped with vsync off, the map's adaptive quality reads the bursty frame times as load and drops
  the render scale to its floor (pixel ratio 0.81 instead of 1.25): pin it with
  `?odysseyDisableAdaptiveQuality=1`, or read the GPU time instead.
- A Chromium trace with the probe's categories fills its buffer in about 3.7 s (some 300,000 events a
  second). Trace one short window, and start it late: the first trace of play missed the hitch
  because the entry's trace was full before it came.
- A frame held by the GPU process shows no script time at all: a CPU profile cannot see it. Only the
  trace's `CrGpuMain` thread names it.
- `feel.json` keeps one record an orb, so an orb entered twice shows its last entry; the first is in
  `session.log`, cut at 3,000 characters a line.
- Leaving the park out (`--noPark=1`) keeps the map drawing under the orb, and its resolution falls
  step by step (1.13, 1.0, 0.88, 0.81): read that run for the orb's frames only.
- The probe's `boardActiveMs` is polled every 100 ms; the exact load is the `board-init` measure.
- The probe's "about fps" per stretch of path is only right when the stretch's own time is recorded
  (`ms`): the travel is not even along the path.
- A fresh profile opens on the first-journey welcome; the probe cancels it and unlocks every orb.
- The campaign order renumbers the orbs: `levels.js`'s ids are not the orbs' numbers. The run's own
  `play.theme` says which theme an orb has.
- The production build is minified: a CPU profile names chunks, not functions. For names, build
  unminified (the fleet record's `main-…-unmin` build shows how).

## 14. Since the audit: what has been done

Each step is measured before and after with the same probe, on the same eight orbs, at the panel's
rate on High (§2). The runs are in `C:\Users\olovm\bench-runs\odyssey-2026-12\runs\`.

### Step 1, first half: no spare device while an orb is played (PR 444)

`holdThemeDeviceSpare()` in `src/rendering/theme-device-spare.js`; Odyssey holds the spare from the
moment the mode is selected until it is left. The gap four seconds after a theme starts (§6) was in
sixteen first visits of sixteen before; after, in none of eight in each of two runs (`s1a`, `s1b`).
The entry took 2,637-3,297 and 2,634-3,303 ms: no slower. Other modes still refill the spare four
seconds after a theme starts (§12).

### Step 1, second half: the look-around sky is built under the gate

**The cause §6 left open was not Wolfhour's.** It belongs to the first tall well of a session,
whatever theme it wears: Geode when orb 3 is entered first, Wolfhour when orb 22 is (`r19`, `r20`).
A well taller than the twenty rows on screen can be looked around (the wheel, the right stick, the
tower map), and the look has a sky of its own: a second canvas with its own GPU device
(`src/ui/infinity/ascent/ascent-sky-stage.js`). The look's director built that sky on a timer, 1.2 s
after the orb began to play, once a session. That is the 1.2 s timer, the 376-byte batch that held the
GPU thread for 32 ms and the new `MeshBasicNodeMaterial` pipeline of `r18`'s trace, and the
`<ia-sky>` canvas with one frame that the first orb of every run shows.

**The change.** Odyssey asks for the sky while the entry's gate still covers the screen
(`prepareOdysseyTowerLook` from `OdysseyMode.prepareLevelStart`, `InfinityAscent.prepareStage`). The
director's own timer finds it there. Nothing else moves: one sky a session, as before.

| The first orb of the session (orb 3, Geode) | Before: five runs | After: three runs |
|---|---|---|
| worst gap in six seconds of play, ms | 41.6, 45.4, 40.7, 41.3, 32.9 | 5.0, 5.0, 4.7 |
| late frames in play (over 6.3 ms) | 2, 2, 2, 2, 2 | 0, 0, 0 |
| the sky's first frame | in play | under the gate |
| time to playable, ms | 2,859, 2,867, 2,768, 2,876, 2,852 | 2,881, 2,866, 2,782 |

Runs: before `s2a-before`, `s2b-after`, `s2c-after`, `s2d-before`, `s2e-after`; after `s3a-after`,
`s3b-after`, `s3c-after`. Three of the five "before" runs carry "after" in their names: they ran a
first version of the change that did not take effect (it asked the board scene's camera whether the
well is tall, and the scene sets that camera up later than the entry prepares the level), so the sky
was still built in play. They are today's behaviour, measured three more times. The gaps seen while
the reveal fades up are the same before and after (12-21 ms, two to seven of them in Geode's).

**One thing changes on screen, for the better.** The sky borrows the theme's colours, but colours
that arrived before the sky was built were dropped, so the first look-around of a session wore the
default dusk (a blue haze at the foot of the screen) whatever the theme; every later one wore its
theme's. The sky now keeps the colours it is lent and wears them once built: under Geode the first
look has Geode's magenta haze. Captured in the game on both builds (`s3-look-before`,
`s3-look-after`: orb 3 first, then orb 22); the console holds the same three kinds of warning
before and after (none from the game's WebGPU) and no error. Infinity mode's first look gains its theme's colours the same way.

**Not changed: Infinity mode.** Its director still builds the sky on the timer, 1.2 s after a game
starts. The same 33 ms is to be expected there; it was not measured.

### Step 2, first part: the map keeps its resolution

**The cause is not the one §7 gives.** The adaptive quality does not shed resolution because the
return hitches. It sheds it on the first frame the map draws after it resumes, before the return has
drawn anything. A probe that logs every evaluation (`ody-feel6.mjs`, run `t2a-evals`) shows what that
evaluation reads: the 180 frames recorded as the map was last left, while the orb's gate closed over
it (75th percentile 4.8-6.2 ms against 4.3 at rest, 95th 7.6-16.5), and no GPU sample young enough
to veto the step, since the map was paused for the whole orb. So every return costs one step,
whatever the map can do: 1 → 0.9 → 0.8 → 0.7 → 0.65, a pixel ratio of 1.13, 1.0, 0.88 and then 0.81
for good. The first of those steps adds the sharpen pass, which is one pipeline created
synchronously as the gate opens. An evaluation a second later reads the return's own slow frames the
same way (75th percentile 5.4-11.4 ms); two seconds after the resume the window reads rest again.

**The change.** The adaptive quality sits out two seconds from the start of either transition (the
orb's gate closing over the map, and the resume under the return's gate) and then measures from an
empty window: `holdAdaptiveQuality()` in `src/rendering/odyssey/OdysseyBoardController.js`, called
by `resumeRendering()` and by `OdysseyMode._lockOdysseyBoardForLaunch()`. Real pressure on the map
is answered as before, two seconds later at most.

| Eight orbs in a row (3, 8, 14, 22, 30, 41, 52, 58) | Before (`t2d-before`) | After (`t2b-after`, `t2c-after`) |
|---|---|---|
| the map's pixel ratio after each return | 1.13, 1.0, 0.88, 0.81, 0.81, 0.81, 0.81, 0.81 | 1.25 after all eight, in both runs |
| pipelines created synchronously on the way back | 1 | 0, 0 |
| the map is back, ms after leaving | 664-670 | 661-675 |

The map is drawn with all its pixels for the whole journey, where it had 42 % of them from the
fourth orb on. Nothing else changes on screen.

**The stutter as the gate opens is not this, and is still there.** Over the eight returns: 417 late
frames, 33 gaps over 20 ms and a worst of 65 ms before; 341, 23 and 62.9 ms, and 377, 31 and
53.7 ms after. The worst return is Koi Pond's in all three runs (ten to twelve gaps over 20 ms).
The single gap about 2.2 s after leaving (17-31 ms, in most returns) is there after the change too,
with the resolution steady: so it is not the change of resolution, which §7 took it for.

### What the stutter on the way back is (a trace of Koi Pond's return, `t2e`)

The return's gate itself. It is a 2D canvas drawn in a worker
(`src/rendering/transitions/portal-gate.js` behind `portal-gate.worker.js`), and what the worker
draws is rasterised on the GPU process's main thread, the same thread that presents the map. In the
1.5 s after the gate starts to open that thread spends **742 ms in 115 rasters of the gate**: 5 ms a
frame when the opening is small, 19.4 ms a frame a second after leaving, 5 ms again as the gate
leaves the frame. Between 43 and 74 ms of every 100 ms. The map behind it cannot be presented at
rate through that, whatever it costs itself.

Smaller things in the same trace, all in the first tenth of a second after the gate starts to open:
three main-thread frames of 26, 11 and 19 ms (a style recalculation of 13 ms in the last), the main
thread waiting 17 ms for the GPU process, a raster flush of 14 ms. And the late one: a WebGPU
`Queue::Submit` of 18.8 ms 2.58 s after leaving, with one of 8 ms just before it.

This is the second part of step 2, and it changes what that part should be: holding the gate shut a
little longer would not help, because the cost is the open gate's own drawing. The way in uses the
same gate (§5's raster on the GPU thread).

### Step 2, second part: the gate is drawn by the GPU

**What in the gate costs.** A trace with the browser's own drawing events switched on (`t2f`, `t2g`,
`t2h`: every chapter's gate on the way back, two on the way in) names three shapes. Each is one the
browser's GPU rasteriser does not draw itself: it rasterises them on the CPU into a mask, uploads the
mask as a texture and draws that, again for every frame the gate moves.

| Shape | Where | Cost at 1440p |
|---|---|---|
| a whole ring stroked with round caps | the rim's ornament in chapters 1, 2, 5 and 8 (six rings a frame in chapter 2, which is why Koi Pond's return was the worst) | 2-4.9 ms each |
| a clip that is not a plain rectangle | round the passage, every frame of every gate (the hole on the way back, the disc on the way in), and again round the world's shafts of light | 1.0-2.7 ms, and two smaller uploads |
| an outline that is not closed, an even-odd fill | chapter 7's folded rim; the shadow round the gate on the way in | 0.7-2.1 ms each |

Part of a ring with round caps, a line, a whole ring with butt caps and a filled circle are drawn by
the GPU in 0.01-0.05 ms each.

**The change** (`src/rendering/transitions/portal-gate.js`, `portal-gate-matter.js`). The same
picture from shapes the GPU draws:

- A whole ring is stroked with butt caps (it has no ends to round); part of a ring keeps round ones.
- The passage is drawn over the whole frame and then cut down: the hole is one filled circle that
  takes the passage away, the outside of a disc is one wide ring that does. No clip is left. The
  world's shafts are drawn onto the passage before the cut; the shadow round the gate on the way in
  is that same wide ring.
- Chapter 7's outlines are closed.

| The gate's own frames on the GPU thread (traced, so the times are inflated alike) | Before | After (`t3a`) |
|---|---|---|
| chapter 2, way back: frames drawn in the window, a frame, the worst | 66, 7.0 ms, 19.7 ms | 127, 0.36 ms, 0.5 ms |
| chapter 2, way in | 212, 3.3 ms, 21.4 ms | 349, 0.36 ms, 1.0 ms |
| chapter 7, way back | 102, 2.9 ms, 5.5 ms | 167, 0.29 ms, 0.6 ms |
| chapter 7, way in | 250, 1.7 ms, 7.1 ms | 342, 0.32 ms, 0.8 ms |
| masks uploaded in those four windows | 2,050 | 0 |

Before, the other six chapters' gates on the way back cost 1.8-3.6 ms a frame (worst 4.1-8.0).

| Eight orbs in a row, 240 Hz, High, not traced | Before (`t2b`, `t2c`) | After (`t3b`, `t3c`) |
|---|---|---|
| **Way back**: late frames of the map in the four seconds after leaving, eight returns | 341, 377 | 90, 95 |
| gaps over 20 ms | 23, 31 | 8, 13 |
| worst gap, ms | 62.9, 53.7 | 32.6, 37.2 |
| Koi Pond's return alone: late frames, gaps over 20 ms, worst | 56, 10, 62.9 and 50, 12, 53.7 | 14, 1, 24.4 and 14, 1, 27.4 |
| **Way in**: late frames of the map while the gate closes over it, eight entries | 182, 189 | 6, 4 |
| gaps over 20 ms there | 9, 9 | 0, 0 |
| gaps over 11.4 ms on the theme's canvas while the gate opens onto it | 46, 45 (Koi Pond's to 84 ms) | 2, 6 (none in Koi Pond's) |
| frames the page itself missed over the eight entries | 267, 257 | 116, 115 |
| time to playable, ms | 2,797-3,657 and 2,806-3,735 | 2,778-3,617 and 2,824-3,627 |

**The look is the same.** Old and new drawing were laid side by side outside the game, every
chapter's gate at six moments of the two journeys (1,600 x 900; the harness and its sheets are in
`C:\Users\olovm\bench-runs\odyssey-2026-12\gate-ab\`): of 1.44 million pixels at most 315 differ by
more than 8 of 255, at most one by more than 24, and none by more than 37, all on the gate's edge
or on a mark of its rim. In the game both builds were captured on the way in, as the gate opens
onto the theme and on the way back (`t3-gate-shots-ody-step2a`, `-step2b`). The console holds the
same messages before and after, and no error.

**What is left on the way back.** The first three or four frames as the map is shown again, 0.64-0.70 s
after leaving: gaps of 11-33 ms in every return. In the trace (`t2e`) these are the page's main
thread (frames of 26, 11 and 19 ms, a style recalculation of 13 ms among them, a wait of 17 ms for
the GPU process), not the gate: the first bullet of step 2 as planned, a gate that opens once the
map has drawn at rate. Then single gaps a few tenths later in some returns, and the one about 2.2 s
after leaving. One more thing the traces show: while the map returns, the page's own interface is
rasterised again 110-180 times a second (570-890 rasters in five seconds, 0.4-0.8 ms each): something
in the map's interface repaints every frame. (All of this is taken up in the third part, next.)

### Step 2, third part: the gate opens on even frames

The probe was first taught to say when each late frame fell (`ody-feel7.mjs`, read by
`ody-opening.mjs`): under the shut gate, in the 0.4 s after the gate starts to open, or later. On
the build with the first two parts, eight returns twice (`t5a`, `t5b`): 61 and 39 late frames of
the map in the opening, 20 and 15 of them over 11.4 ms, the worst 22 and 25 ms.

Traces with the script's stack on every style and layout event (`--traceStacks=1`, read by
`trace-stacks.mjs`, which prints the bundle's text at each frame of a stack; runs `t5f`, `t6e`)
named four things. None of them is the map's drawing:

| What | When | What it cost |
|---|---|---|
| The page's chapter colours (`data-ody-chapter` on the root) were put back by a poll of 300 ms | anywhere in the 0.3 s after the map is back: on a frame of the opening in most returns | every element on the page restyled (1,022 of them, 11.6 ms in one frame), then the header's night turning for 1.4 s and painted every frame of it |
| The play card has `transition: all 0.4s`, and the mode takes the well's layout off the stage as the orb ends | from 0.64 s after leaving, for 0.4 s: the whole opening | on a card nobody sees, 22 properties animated, its padding and gaps among them: the well laid out every frame, the queue's three canvases resized and redrawn every frame (70 rasters sent from the page's own thread, which then waited 3-8 ms for the GPU process three times), and a style pass of 148 elements forced every frame (23 in 0.2 s) |
| The map's button came back as the gate opened | the first open frame | the header makes room for the button: a second layout, paint and raster of the header |
| The gate waited two frames before it opened | 8 ms at 240 Hz | it opened into the late frames that showing the map leaves behind (three or four, 13-30 ms) |

**The change** is four small ones and one for the passage:

- The chapter goes on the page where the mode says the map is back, and comes off where it says the
  map is out of view (`wearOdysseyChapterInView`): both under a shut gate. On the way back that is
  before the map's overlay is in the page again, so the header comes up in the chapter's night and
  there is no fade to run. The poll stays for what it is for: a seam crossed on the map.
- The well's layout goes on and comes off with every transition in the stage off for two frames
  (`data-layout-swap`, `odyssey-board-layout.js` and `keystone-solo.css`). The way in had the same
  0.4 s under its own gate.
- The map's button comes back under the shut gate (the gate covers the rail and takes the pointer
  until it opens); the map itself is unlocked as the gate opens, as before.
- The gate opens once the frames come evenly (`waitForSteadyFrames`): a stretch of 24 ms and two
  frames with no stumble in it, a stumble being a frame over 12 ms and over one and a half of the
  display's; never longer than 200 ms.
- The gate's worker draws on its own when the page has been quiet for a frame and a half of the
  display, read off its own frames. It waited a fixed 24 ms: a frame and a half at 60 Hz, six frames
  at 240 Hz, so the passage stood still through every page task of 13-23 ms.

**Measured**, eight returns in each run, two runs of each build (`t5a`/`t5b`, `t5c`/`t5d`,
`t6a`/`t6c`, `t6b`/`t6d`):

| | Before | Chapter at the flip | and the layout swap, the button | and the wait: all of it |
|---|---|---|---|---|
| The gate starts to open, ms after leaving | 652-682 | 663-695 | 661-699 | 710-738 |
| Late frames of the map in the 0.4 s of the opening | 61, 39 | 26, 37 | 9, 8 | **0, 0** |
| gaps over 11.4 ms there | 20, 15 | 9, 16 | 0, 1 | 0, 0 |
| gaps over 20 ms there | 1, 3 | 4, 3 | 0, 0 | 0, 0 |
| worst gap there, ms | 22.1, 24.6 | 23.6, 24.4 | 10.7, 12.5 | none |
| Late frames under the shut gate (not seen) | 21, 24 | 21, 21 | 24, 19 | 37, 24 |

Sixteen returns without one late frame as the gate opens. **The wait is a trade:** it costs 45 ms
of every return (the gate starts to open at a median of 720 ms after leaving, 669-691 without it)
and buys the last eight or nine missed refreshes, each a single one. Without it the third column
stands.

The passage itself, from the gate's frames on the GPU thread (traces with the browser's 2D
events; `t3a` before, `t6f` after; `trace-gate-gaps.mjs`):

| | Before | After |
|---|---|---|
| Way back, Koi Pond: gate frames a second | 131 | 215 |
| gaps over 10.5 ms, and time standing still | 15, 437 ms | 2, 173 ms |
| Way back, Voltage Storm | 179 a second; 9, 190 ms | 228 a second; 3, 48 ms |
| Way in, Koi Pond | 184 a second; 21, 410 ms | 211 a second; 10, 319 ms |
| Way in, Voltage Storm | 190 a second; 11, 355 ms | 207 a second; 10, 276 ms |

The longest stops that are left (31-77 ms) are the GPU process's own: nothing draws while it
compiles a pipeline, which is step 3.

**The look.** Both builds captured in the game on the way in and on the way back
(`t3-gate-shots-ody-step2b`, `t6-gate-shots-ody-step2c2`): the map, its header, the tray and the
orb's card are the same as the gate opens and after; the well, the queue and the HUD are the same
as the gate opens onto the theme. Two things differ by design and neither could be seen: the
header no longer turns from the default indigo to the chapter's night behind the opening gate, and
the hidden card no longer animates. The console holds the same eighteen kinds of message before
and after, and no error.

**What is left on the way back.**

- Under the shut gate, three or four late frames of 13-35 ms in every return: one style pass of
  818 elements (13 ms, forced by the map's resize reading its own size), the map's first submit
  (7.8 ms on the GPU thread) and the first raster of the map's interface (19 ms on the GPU thread
  in five pieces). Not seen now; shortening them shortens the return, since the wait ends sooner.
- One missed refresh at 1.55-1.59 s after leaving in most returns: the gate's canvas leaves the
  page and the orb's card is rendered again (82 elements restyled).
- Runs of eight to thirteen missed refreshes on the map 1.6-4 s after leaving, in some returns
  (orb 22 in most runs; orbs 8, 30 and 41 in some), at no fixed time. They are the map's own
  frames, not the return's. Traced since: each is a major collection of the page's heap and the
  browser's clean-up after it (the next two sections). Under a trace the map's script alone takes
  about 2.8 ms of the 4.17 ms a frame has at 240 Hz (Koi Pond's return), so little is spare.
- The stylesheets hold forty rules of the form `body:has(#<theme>.active) …` (each theme's look
  of the well). With them an element added to or taken from the page, anywhere, marks the stage
  and what those rules name in it for a new style pass: 130 times in the first 1.5 s of one
  return, and the passes that followed covered 86-148 elements and took 1.1-1.8 ms each. How much
  of that is theirs alone is not measured. A `data-theme` attribute on the stage would say the
  same without it; not done here, since it touches every theme's rules.
- The single gap about 2.2 s after leaving (§7) was not traced in this part.

### What the bursts on the map and in play are: major collections

The runs of eight to twenty-six missed refreshes at no fixed time (on the map 1.6-4 s after a
return, and the bursts in play below) were traced on the build of the third part. The page's own
work is the same through such a run: the same WebGPU calls and bytes a frame, read from a log of
every call (`ody-feel8.mjs`; `t7a`, `t7b`). What every such run has in it is a **major collection
of the page's script heap**: in the seven rests measured for this step, all 47 runs of three or
more missed refreshes sit on one. On this machine a major collection is, in order (`t9p`):

- marking on seven to nine worker threads for 18 ms (110 ms of their time), beside the renderer;
- a pause of 5.7-5.9 ms on the page's thread, longer than a frame at 240 Hz;
- then the browser's own collector, which owns what the page asked the browser for (canvas
  textures, passes, command buffers, styles), cleans up on the page's thread in slices of 5-12 ms:
  58 ms of them after 16 s of running, 184 ms after 28 s, 282 ms after 51 s. Every slice is longer
  than a frame, so every slice is a missed refresh.

Two kinds of garbage were told apart, with the heap read every frame (`--series`, read by
`ody-rest.mjs`) and a sampled heap profile (`--heapprofile`, read by `heap-top.mjs`):

- **What the game allocates dies young.** 60-85 MB a second on the map at rest, 28-33 in Koi
  Pond's play. A young collection takes it away two or three times a second in 0.6-0.9 ms. On the
  map at orb 22 the 82 MB/s are the horses' poses (18), the pond's birds (17.5), the deer and ibex
  (12.4), the world's update (8.6), three's rendering (22.5) and a wrapper of ours round every draw
  (2.9). None of it brings a major collection. It is left for a later step.
- **What reaches the old heap brings the major collections**: 5.4 MB a second at orb 22, 2.9 at
  orb 8, 0.75 in Koi Pond's play, every byte of it dead by the time it is collected. A profile of
  only what outlives a young collection (`--heapMinor=0`, `t8g`) named one source for nearly all
  of it: three's uniform groups.

### Step 2, fourth part: three's uniform groups without their Set

A uniforms group uploads only the uniforms that changed. three r187 tells "this one is already
queued" from a Set that it fills per changed uniform and empties after every upload
(`UniformsGroup._addedIndices`). The engine gives a Set a new table each time it is emptied and
each time it grows, in the part of the heap where the old table lives. A group lives as long as
its material, so after its first second every upload of every group left dead tables in the old
heap: 578 uploads a frame at orb 22.

**The change** (`src/rendering/three-uniform-update-ranges.js`): the two methods are replaced on
three's own class. A group counts its upload cycles and a queued range carries the number of the
cycle it was queued in, so "already queued" is a comparison of two numbers. The class is not
exported: the module takes it from the first uniforms group a renderer binds. It is asked for
wherever the game initialises a renderer (themes, the map, the breathing stage, the playground),
has a switch (`?uniformRangeCounters=0`), and its test pins the text of the three methods it
replaces and drives real groups through three's own update with and without it.

**Measured** at the panel's rate on High. The map at rest for a minute (`t9a`-`t9e`), and for
four minutes with the switch on and off on one build (`t9s`, `t9t`):

| The map at rest | Before | The new build, switch off | After |
|---|---|---|---|
| Orb 22: dead memory left in the old heap, MB a second | 5.39 | 5.22 | **0.50** |
| major collections in the minute | 6 | 11 | **2** |
| allocated in all, MB a second | 74 | 82 | 65 |
| missed refreshes in the minute | 35 | 35 | 47 |
| Orb 8: dead memory left in the old heap, MB a second | 2.87 | | **0.73** |
| major collections in the minute | 13 | | **5** |
| missed refreshes in the minute | 28 | | 31 |
| Orb 22, the last two minutes of four: major collections a minute | | 9.1 | **3.8** |
| seconds from one to the next | | 4-11 | 15-16 |
| missed refreshes a minute | | 49 | 50 |
| missed refreshes beside one collection, median and most | | 5 and 9 | 12 and 15 |
| how long such a run lasts, s | | 0.04-0.08 | 0.12-0.24 |
| worst gap in it, ms | | 8.4-13.0 | 12.5-16.7 |

| Play and the way back | Before | After |
|---|---|---|
| Koi Pond, the first 22 s of play (`t9k`, `t9l`): major collections | 2 | **0** |
| missed refreshes, worst gap | 20, 16.7 ms | **1**, 8.4 ms |
| dead memory left in the old heap, MB a second | 0.75 | 0.28 |
| Eight returns twice (`t6b`/`t6d`, `t9g`/`t9h`): late frames of the map later than 0.4 s after the gate opened | 22, 35 | **6, 17** |
| returns with a run of five or more of them | 3 of 16 | 1 of 16 |
| late frames in the 0.4 s of the opening | 0, 0 | 1, 3 (single, 6.7-9.3 ms) |
| the gate starts to open, ms after leaving (median) | 723, 720 | 730, 733 |

**What it did and what it did not.** The collections are a third to two fifths of what they were,
in play and on the map, and with them the marking threads and the pause. The bursts in play and
after a return went with them in these runs. **On the map at rest the missed refreshes did not
fall**: 50 a minute with the switch on and 49 with it off, of 14,400. They come as one run of
twelve every sixteen seconds where they came as a run of five every six or seven: fewer and
longer, and no better to the eye. A long play will show the same once its collections come.

**Why: the clean-up is the browser's, and it is paid by the frame.** The slices after a collection
are the browser's collector finalising what every presented frame left behind. It was then measured
directly (`ody-feel10.mjs`, phase `sweep`): the page is made to collect, runs eight or ten
seconds, is made to collect again, and the clean-up on its thread is read from a trace, with the
growth of the browser's heap beside it. Two runs of the same thing agree within 0.1 µs a frame. The
page's frame loops were then stopped one at a time, at orb 8 (`u1`-`u4`):

| What runs | Clean-up, µs a frame | The browser's heap grows, KB a frame |
|---|---|---|
| Everything, as the player has it | 15.8-16.6 | 13.6 |
| The same with the bloom switched off (two passes a frame for ten) | 10.2-10.5 | 8.6 |
| Less the charm icons on the card (a renderer of their own, 30 frames a second) | 0.6-2.0 less | 0.7 less |
| Less the board's game loop, hidden but running (one WebGL clear a frame) | 0.2-0.5 less | 0.15 less |
| Nothing drawn: the page and its frame callbacks | 2.0 | 3.8 |

**The map's own drawing is 12-14 of the 16 µs**, and most of that is its passes: the bloom's eight
are 5.8 µs (0.72 each), the scene and the output pass another 1.5 at that rate, and the canvas's
texture for the frame 2.5-2.7. A page with nothing but one kind of call
(`oilpan-lab\lab2.mjs`, 2,400 frames or 20,000-200,000 calls, then a forced collection) says what
each costs:

| What the page asks for | Clean-up | Browser heap |
|---|---|---|
| A frame with nothing drawn | 0.16 µs | 0.57 KB |
| The canvas's texture for the frame (`getCurrentTexture`) | 2.5 µs | 0.1 KB |
| A render pass with its own encoder, command buffer and submit | 0.38-0.44 µs | 0.2-0.37 KB |
| of that: the encoder 0.13 µs, its command buffer 0.12 µs | | |
| A texture view | 0.16 µs | 0.2 KB |
| A texture upload (`writeTexture`) | 0.07 µs | 0.26 KB |
| Six frame callbacks | 0.21 µs | 1.1 KB |
| A style written on one element, a frame | 0.34 µs | 2.1 KB |
| A buffer write, a draw, a bind, a viewport, a submit | nothing | nothing |

Depth, multisampling, timer queries and the clear colour change a pass's cost by less than a
tenth. A pass in the game costs twice the lab's.

At 240 frames a second 16 µs a frame are 3.9 ms of clean-up for every second drawn, whenever the
collection comes: one every six seconds with 25 ms behind it, or one every sixteen with 60. A
slice is 5 ms or more whatever it holds: a frame at 60 Hz has room for one, a frame at 240 Hz does
not.

**A reading withdrawn.** The first comparison with the bloom off (`t9q`, one natural collection
each way) showed no difference, and this page said for an hour that the passes were not the bulk
of it. A natural collection is too coarse a ruler. Forced, the bloom is a third.

**Two things tried that do not help.** The engine can collect the browser's heap in small pieces
at every young collection (`--js-flags=--cppgc-young-generation`): on this Electron the page never
loads with it. And a forced collection is not free: at orb 8 after eight seconds it holds the
page's thread for 50 ms (18 ms for the script heap, 31 ms of clean-up), so after a minute on the
map about a quarter of a second.

**The look.** Nothing a frame draws can change: the ranges queued, their order and the bytes sent
are three's. Checked three ways. The test compares the ranges of real groups cycle by cycle with
three's own. With every WebGPU call logged, ten seconds at orb 22 with the switch on and off sent
the same 578 buffer writes and 50.1 KB a frame, 1.390 and 1.390 million writes in all (`t9m`,
`t9n`). The gate's captures of step 2 on the new build (`t9-gate-shots-ody-step2d`) show the map,
the theme and the interface as before, and the console holds the same eighteen kinds of message
and no error.

**What is left of this.**

- The old heap still takes 0.5-0.7 MB a second on the map. 0.3 of it is two Maps of three's GPU
  timer queries, which the map keeps on for its adaptive quality's GPU reading: an entry a pass a
  frame, emptied four times a second, in the same way as the Set. The map reads only the last
  frame of each batch, so timing one frame in sixty would do. That makes collections rarer still,
  and by the paragraph above each then carries more clean-up: not done alone.
- **The clean-up itself, which is now what a player at 240 Hz meets**: the map at half its rate
  for 0.12-0.24 s every sixteen seconds, the worst gap 12.5-16.7 ms. Nothing large lowers it
  without a change of look. three gives every pass an encoder and a command buffer of its own, and
  one encoder for a chain is not safe (a buffer write between two passes is ordered by their
  submits); the bloom's levels each read the one before, so they cannot share a pass. Stopping the
  board's hidden loop and the idle loops of two renderers is right and small (under 1 µs). What is
  left are choices for the owner, none started: the bloom drawn every second frame above 120 Hz
  (2.9 µs a frame less, and a sixth of the map's GPU time); a collection asked for under the shut
  gate of every orb in the packaged game, so that a visit and a play start clean (it costs the
  quarter of a second above, unseen); or leaving it. Whether a panel of 120 or 144 Hz meets any of
  it is not measured.
- The game's own young garbage (the list above): two or three young collections a second of
  0.6-0.9 ms on a frame of 4.17.
- **In play, a well left to fill up runs late for seconds.** With nobody playing, from 24 s into
  Koi Pond's play both builds missed 13-30 refreshes a second for five seconds, with no collection
  in it (`t9l`): the well in danger, or the orb failing. Not traced. Step 8.

**To read it again** (all in `C:\Users\olovm\bench-runs\odyssey-2026-12\`; the builds are
`ody-step2c2` before and `ody-step2d` after, each with a `-nomin` twin for names in profiles):

- `tools\ody-feel8.mjs`, queued by `bash tools/queue-q.sh <build> <run> <options>`: `--series=<window>`
  keeps the time and the heap of every frame, `--heapprofile=<window>` a sampled heap profile
  (`--heapMinor=0` for only what outlives a young collection), `--gpuHooks=0` leaves the WebGPU
  calls unlogged. `tools\ody-feel9.mjs` (`queue-r.sh`) adds `--traceCats=<list>` for a trace of
  chosen categories.
- `node tools/ody-rest.mjs <run> <window>`: the collections of a window told apart, the old heap's
  growth, the runs of missed refreshes and which collection each sits on.
- `node tools/heap-top.mjs <heap profile>` (who allocates), `node tools/cpu-natives.mjs <cpu profile>`
  (the browser calls a frame makes), `node tools/trace-gc.mjs <trace>` (the collectors' events and
  the long tasks round each major collection; it reads a trace too large to parse whole).
- `tools\ody-feel10.mjs` (`queue-s.sh`; made by `make-feel10.mjs`): `--phases=start,jump,sweep
  --sweepCycles=base,charm,phaser,three,map --sweepMs=8000` measures the clean-up between two forced
  collections and stops one frame loop a cycle (by the source of its callback, so it needs the
  `-nomin` build); the phase `calls` counts every call a frame on the WebGPU, WebGL, canvas and
  DOM interfaces.
- `oilpan-lab\lab2.mjs`: the page of the second table, run with `node scripts/run-electron.mjs`
  (`--only=<ops>`, `--jsflags=<engine flags>`).

Four traps. The clean-up cannot be compared from natural collections (a handful a minute, each a
different size): force one before and one after a fixed stretch. A log of every WebGPU call is
itself the largest allocator in a heap profile: profile with `--gpuHooks=0`. A profile taken with
`--heapMinor=0` also holds what was still in the young heap when it stopped (up to 25 MB): take
the old heap's rate from `--series`. And the missed refreshes of a minute say little while a
collection comes every six to sixteen seconds: compare collections and the runs beside them, over
minutes.

### Step 3, first part: the charm icons are compiled whole

Taking the baseline for step 3 showed a stall the audit's entries did not have: in the first orb
of a session the page stood still for 0.2-0.35 s under the gate, and twelve pipelines were created
synchronously where the audit counted one. It is on every build (`v1-orb3-before` is
`ody-step2c2`, `v1-orb3-after` is `ody-step2d`, `v1-orb3-off` has `?uniformRangeCounters=0`): it
came with the probe's save, which has earned charms since the audit. A save without charms never
starts the charm icons' renderer; a save with them, which is every player after a few orbs, does.

**What it was.** The charm icons are four small models drawn by a renderer of their own
(`src/ui/odyssey/odyssey-charm-icon-stage.js`), six units apart in one scene, with a camera that
frames one of them at a time. The stage compiled its scene before its first frame with three's
`compileAsync`, which leaves out what the camera cannot see: one icon of four was compiled. The
other three were compiled on the first frame that drew them, synchronously, and that frame is the
HUD tray's, under the gate of the session's first orb: eleven pipelines in 18 ms of script and a GPU
process that then stood still. Two more pipelines are not part of a `compileAsync` at all, three's
output pass (the quad that writes the canvas) and the mipmap pipeline of the studio the icons
reflect: both were made on the stage's first frame on the map, the output pass 12-77 ms after the
map's reveal.

**What changed.** Every icon is in the compile's view (frustum culling is off for the length of
the compile and put back after), the mipmap pipeline is warmed as the themes warm theirs
(`mipmap-pipeline-warm.js`, the one format the studio uses), and the stage draws one frame nobody
sees, on its 1x1 canvas with no slot copied from it, under an async-pipeline session before it
calls itself ready, so the output pass is compiled off the frame too. A backend without the async
path (WebGL2) gets the wider compile and no extra frame. Rollback: `?charmIconsWholeWarm=0`.

**Measured** (240 Hz, High, the probe's save with all four charms, orb 3 the session's first
entry; four runs without the change on two builds, two with):

| First orb of a session | Without | With |
|---|---|---|
| Pipelines created synchronously in the entry | 12, 12, 12, 12 | 1, 1 |
| Longest gap between the page's frames, ms | 271, 338, 221, 346 | 104, 79 |
| Longest gap on the theme's canvas, ms | 260, 306, 201, 319 | 106, 80 |
| The gate starts to open, ms after the click | 1,832, 1,799, 1,793, 1,811 | 1,492, 1,495 |
| Playable, ms after the click | 3,248, 3,204, 3,194, 3,195 | 2,875, 2,901 |

| The map's start | Without | With |
|---|---|---|
| Pipelines created synchronously | 11 | 9 |
| Of them after the reveal | 1 (the icons' output pass) | 0 |
| Pipelines created asynchronously | 126 | 139 |

The first orb is a third of a second sooner because the reveal waited for the stall to pass. A
later entry is as it was (orb 8: one synchronous pipeline, 54-67 ms). The map's first three
seconds after the reveal are as they were (46-50 missed refreshes, a longest gap of 42-75 ms
before and 54 after): the output pass was not what they wait for. What is left in the first
orb's entry, 79-104 ms, is the theme's own output pass, the one every entry creates
synchronously: the next part of this step.

**The look.** The icons captured in the game before and after, on the map (the bag in the header,
the orb's card) and in an orb (the HUD tray, all four), on WebGPU and on the WebGL2 backend
(`x1-charms-before`, `x1-charms-after`, `x2-charms-webgl`): every slot live, the same share of
each slot drawn (0.30-0.38) and the same mean colour to within the turn of the studio; no console
line that was not there before.

**To read it again:** `bash tools/queue-q.sh ody-step3a <run> --fps=240 --quality=High
--phases=start,orb --orbs=3,8 --startTail=3000 --gpuHooks=0` (add `--query=charmIconsWholeWarm=0`
for the old behaviour), read with `node tools/ody-enters.mjs <run>`. The captures:
`tools\ody-feel11.mjs` (`queue-u.sh`; made by `make-feel11.mjs`) with `--charmShots=1 --fps=60`.

Two traps. An entry can only be compared with one from a save in the same state: the first entry
of a save with charms carried this stall, and one without never did, so the audit's entries (§5)
and today's are not one series. And the probe numbers canvases as it meets them: on a save with
charms the second canvas is the charm icons' own, at 30 frames a second, so a reader that took
`c2` for the theme's canvas reported 80-95 late frames an entry that were the icons' steady 33 ms.
`ody-enters.mjs` now finds the theme's canvas by its name.

### Step 3, second part: the theme's output pass is compiled off the frame

**What it was.** A theme ends its frame with one quad that writes the canvas (three's output pass:
the tone curve and the encode). Its pipeline was the one every entry created synchronously. The
async-pipeline session (`src/rendering/async-render-pipelines.js`) leaves that pass synchronous on
purpose: a theme that starts in view must not show a frame without it. In an Odyssey entry nothing
is in view. The gate is shut and already waits for the theme's pipelines, so the exception bought
nothing there and held the GPU process's main thread for as long as the pass's shader took: 62 ms
in Geode's entry (§5), 41 ms in Koi Pond's and 64 ms in Voltage Storm's (the traces below).

**What changed.** A cover that waits for the theme's pipelines can now say so:
`beginLoadingSurface(reason, { buildBudgetMs, asyncComposite: true })`. Under such a cover the
theme's session creates the output pass asynchronously with the rest
(`asyncCompositeWhileCovered`), and the reveal waits for it as it waits for the others
(`whenLoadingSurfacePipelinesSettled`). When the last such cover lifts, a pass that has still not
landed is created synchronously there and then (`uncoverComposite()`), so no theme is shown
without it: what every entry did is now what happens when the wait's ceiling is hit. The cinematic
loading surface asks for it whenever it has a build budget, which today is Odyssey's entry.
WebGPU only (the WebGL2 backend has no async session and is as it was). Rollback:
`?coveredEntryAsyncComposite=0`.

**Measured** (240 Hz, High, orbs 3, 8, 14, 22, 30, 41, 52 and 58 in one session, the save with
charms; `ody-step3a` is the build without the change, `ody-step3b` the build with it, and
`y3-step3b-off` is `ody-step3b` with the rollback):

| Eight entries a run | Without (`y1`, `y2`, `y3`) | With (`y1`, `y2`) |
|---|---|---|
| Output passes created synchronously | 8, 8, 8 | 0, 0 |
| From asked for to landed, ms | - | 23-134 |
| Landed before the gate starts to open | - | 16 of 16, the closest 141 ms before |
| Created synchronously at the lift (the fallback) | - | 0 |
| The gate starts to open, mean ms after the click | 1,612, 1,644, 1,612 | 1,576, 1,598 |
| Playable, mean ms after the click | 3,211, 3,239, 3,209 | 3,188, 3,214 |

| Longest gap on the theme's canvas, ms | Without | With |
|---|---|---|
| 3 Geode | 75, 106, 102 | 36, 35 |
| 8 Koi Pond | 73, 60, 64 | 25, 25 |
| 14 Moonlit Greenhouse | 74, 28, 50 | 30, 57 |
| 22 Wolfhour | 55, 49, 45 | 61, 55 |
| 30 Nimbus Veil | 67, 77, 85 | 47, 73 |
| 41 Astral Weave | 37, 26, 15 | 19, 38 |
| 52 Voltage Storm | 83, 74, 73 | 47, 17 |
| 58 Neon Dusk | 67, 68, 71 | 21, 50 |

Frame by frame (`--series=enter`, two more runs a build, `y4` and `y5`):

| Eight entries a run | Without | With |
|---|---|---|
| Longest gap round the output pass, orb by orb, ms | 92, 50, 79, 58, 79, 33, 75, 62 and 88, 54, 29, 58, 92, 38, 71, 67 | 50, 25, 25, 58, 38, 38, 21, 33 and 50, 21, 25, 54, 38, 42, 17, 29 |
| Frame time lost under the shut gate, ms | 2,571, 2,467 | 2,292, 2,375 |
| Gaps over 50 ms | 13, 11 | 8, 9 |
| Gaps over 20 ms | 64, 54 | 57, 59 |
| Frame time lost while the gate opens, ms | 445, 183 | 417, 283 |

So the stall at the output pass is gone in seven orbs of eight, and the entry as a whole is a
little better, not clean: about 7 % less frame time lost under the shut gate, a third
fewer gaps over 50 ms, the gate 30 ms sooner, and the opening as it was. Wolfhour is the eighth:
its output pass was already cheap (0.5 ms on the GPU thread, because the same shader had just been
compiled for a quad into a render target), and the 54-58 ms there is another stall (below).

**What the player sees is the GPU process's main thread.** The entry's gate is drawn in a worker,
so a stall of the page does not stop it: the page's frame gaps above overstate what is seen. A
stall of the GPU process's main thread does stop it, with every other canvas. Three entries traced
on each build (orbs 8, 22 and 52 in one session, `z1-trace-3a` and `z1-trace-3b`):

| GPU main thread under the shut gate | Without | With |
|---|---|---|
| Koi Pond: the longest task | 44.8 ms (the output pass, 41.4 ms) | 35.3 ms (the device being made) |
| Voltage Storm: the longest task | 68.0 ms (the output pass, 64.4 ms) | 37.8 ms (the device being made) |
| Voltage Storm: tasks of 9 ms or more, together | 241 ms | 99 ms |
| Wolfhour: the longest task | 43.6 ms (the theme before's device going away) | 48.8 ms (the same) |

Wolfhour's traced entry with the change opened 0.2 s later than the one without (1,571 against
1,364 ms). The same three orbs in the same order without a trace, twice a build (`z2`, `z3`):
1,329 and 1,262 ms without, 1,276 and 1,284 with. It was the run, not the change.

**The fallback on a real GPU** (`z5-force-composite`, the probe calling `uncoverComposite()` the
frame after the pass is asked for, so it is created synchronously while its asynchronous twin
still compiles): Koi Pond asked at 1,230 ms, forced at 1,234, the twin landed at 1,321; Voltage
Storm 1,037, 1,044 and 1,131. Both themes drew whole and the console had no line it does not
always have.

**The look.** No pixel changes: the same pipeline, made earlier. The gate captured as it opens on
Koi Pond and Voltage Storm (`z4-gate-shots-3b`) opens onto a whole theme, and the two orbs
captured 1.2 s into play with the fallback forced are whole too.

**What still holds the GPU thread under the gate** (from the same traces; the next parts of this
step, largest first):

| What | Held for | Where |
|---|---|---|
| The theme's device being made (a batch of 376 bytes, about 880 ms after the click) | 35-39 ms | every entry. The spare device is on hold in Odyssey since step 1, so each orb's theme makes its own under the gate |
| The theme before's device going away (a batch of 24 bytes; the GPU's memory falls from 500 to 283 MB) | 49 ms | Wolfhour entered second, about 900 ms after the click |
| A shader compiled inside a 128-byte batch, after an image is decoded | 27-33 ms | Wolfhour. Not yet proven: most likely the browser's own pipeline for the first image copied into a texture on a new device |
| A pipeline with no label, not one of the page's | 11-14 ms | Koi Pond |
| Shader modules of the asynchronous pipelines | 4-7 ms each | every entry |
| three's own mipmap pipeline, made synchronously when the warmed one has not landed | one synchronous pipeline | Wolfhour entered second after two seconds of play: 3 runs of 6, and 0 of 4 otherwise |

And on the page's own thread, which the gate does not show but the theme's first frames wait for:
a gap of 37-96 ms about 812 ms after the click in every entry (the blackout's work in one turn:
the theme started and the board prepared), then 33-46 ms for each of the theme's build frames.

**To read it again:** `bash tools/queue-v.sh <build> <run> --fps=240 --quality=High
--phases=start,orb --orbs=3,8,14,22,30,41,52,58 --startTail=3000 --gpuHooks=0` (add
`--series=enter` for the frame-by-frame run, `--query=coveredEntryAsyncComposite=0` for the old
behaviour), read with `node tools/ody-composite.mjs <runs>` and `node tools/ody-enter-series.mjs
<runs>`. `queue-v.sh` runs `tools\ody-feel12.mjs`, which also records when each asynchronous
pipeline lands; `queue-w.sh` runs `ody-feel13.mjs`, which adds `--forceComposite=1` for the
fallback.

Two traps. A reader that counts the frame time lost "while the gate opens" up to the moment the
board is playable gave 366 against 34 ms for one pair of runs, because a late gap fell on either
side of that moment: count to the end of the window. And one traced entry is not a measure of an
entry's length (Wolfhour above): trace for what holds a thread, time without the trace.

### Step 3, third part: the theme's device is made while the map rests

**What it was.** Every orb's theme builds its renderer on a GPU device of its own, and making a
device holds the GPU process's main thread for 35-39 ms. Since step 1 no device is made while an
orb is played (the spare device is on hold in Odyssey), which left each theme to make its own
under the gate, about 0.9 s after the click, where the passage streams over the whole screen. A
probe that logs every device request names it (`z7-devs-3c`, `y6-step3c-off`): one request from
three's own start-up in every entry, 20-70 ms after the theme before has been let go.

**What changed.** Odyssey's hold on the spare (`src/rendering/theme-device-spare.js`) still hands
out: a spare that is held or on its way goes to the next theme start, nothing is requested on a
timer, and Odyssey asks for the next one itself (`src/ui/odyssey/odyssey-resting-device.js`):

- on the map, once it has been back for 3 s and quiet for 1.2 s (drawn, no glide, no scroll or
  tap, frames in budget, no entry, return or interlude on it): the one place in the flow where
  little moves, and not before the world's answer to a cleared orb has played out (the stars
  landing and the light along the rail, up to 3.1 s from the gate's opening);
- at the click that enters an orb, when the map never came to rest: the stall then falls before
  the gate has begun to move, not in its passage.

Nothing is requested while an orb is played. A spare left from the menu serves the session's
first orb. Rollback: `?themeDeviceAtRest=0`.

**Measured** (240 Hz, High, orbs 3, 8, 14, 22, 30, 41, 52 and 58 in one session; two runs with
the change and two with the rollback on the same build, `ody-step3c`):

| Eight entries a run | Rolled back (`y6`, `y7`) | With (`y6`, `y7`) |
|---|---|---|
| Devices made under the gate | 9, 9 (eight themes and the look-around sky) | 1, 1 (the look-around sky) |
| Frame time lost under the shut gate, ms | 2,597, 2,695 | 2,342, 2,309 |
| Gaps over 20 ms | 63, 63 | 56, 54 |
| Gaps over 50 ms | 8, 12 | 9, 10 |
| The gate starts to open, mean ms after the click | 1,600, 1,587 | 1,548, 1,565 |
| Playable, mean ms after the click | 3,198, 3,190 | 3,178, 3,179 |

| The open map after each return | Rolled back | With |
|---|---|---|
| Frames late | none in 15 returns of 16 (seven in one: a collection) | one in 16 of 16 |
| That frame | - | 29-37 ms, 2.2-2.4 s after the map is live again |
| The map's resolution after the return | 1.25 in 16 of 16 | 1.25 in 16 of 16 |

Those two runs were made before the three seconds were added, with returns from orbs that had
not been cleared. With the three seconds and every return a cleared orb's (`y8-step3c2-cleared`,
build `ody-step3c2`): the frame is 29-38 ms, 3.9-4.1 s after the map is live again, in 8 returns
of 8, and it is the only late frame on the open map, the stars and the rail's light included;
the map at 1.25 after all eight.

The GPU process's main thread under the shut gate, traced (`z6-trace-3c` against `z1-trace-3b`,
the same three orbs in the same order):

| Tasks of 8 ms or more | Before | With |
|---|---|---|
| Koi Pond (the session's first orb): the longest | 35.3 ms (the device) | 16.5 ms (a pipeline with no label) |
| Koi Pond: together | 110 ms | 46 ms |
| Voltage Storm: the device being made | 37.8 ms | gone |
| Voltage Storm: together | 100 ms | 67 ms (42 ms of it the theme before's device going away) |

So the trade is plain: a stall of 35 ms leaves the passage in every entry, and one frame of
29-38 ms comes to the resting map, four seconds after it is back. The first is a catch in a
picture that streams over the whole screen; the second falls where clouds and water drift. The
map's adaptive quality does not answer one such frame: it kept its resolution every time.

**Entered in a hurry** (`z8-hurry-3c`, the next orb entered 0.6 s after the map is back, before
it has rested): the keeper asked at the click in four entries of four, 17-48 ms after it, and
each theme took that device; the page's longest gap there was 33-38 ms, before the gate moves.

**The look.** No pixel changes. Koi Pond and Voltage Storm captured 1.2 s into play on a
handed-out device (`z9-shots-3c`): whole, and the console has no line it does not always have.

**What still holds the GPU thread under the gate**, largest first:

| What | Held for | Where |
|---|---|---|
| The theme before's device going away | 25-49 ms | every entry but a session's first. The theme of the orb just left stays paused on the map (a second visit starts faster), and is let go when the next theme starts, under the gate |
| The look-around sky's own device | 32 ms | the first tall orb of a session. Its renderer could borrow the session's device, as the charm icons do |
| A shader compiled inside a 128-byte batch, after an image is decoded | 27-40 ms | Wolfhour. Not yet proven: most likely the browser's own pipeline for the first image copied into a texture on a new device |
| A pipeline with no label, not one of the page's | 13-17 ms | Koi Pond |
| Shader modules of the asynchronous pipelines | 4-14 ms each | every entry |

**To read it again:** `bash tools/queue-y.sh ody-step3c <run> --fps=240 --quality=High
--phases=start,orb --orbs=3,8,14,22,30,41,52,58 --startTail=3000 --gpuHooks=0
"--series=enter|exit"` (add `--query=themeDeviceAtRest=0` for the rollback), read with
`node tools/ody-devs.mjs <runs>` (every device made or destroyed: when, by whom, and the page's
longest gap beside it) and `node tools/ody-enter-series.mjs <runs>`. `queue-y.sh` runs
`tools\ody-feel15.mjs`, which logs every `requestDevice` and `destroy` with its caller;
`queue-z.sh` runs `ody-feel16.mjs`, which adds `--hurry=1`; `queue-a2.sh` runs `ody-feel17.mjs`,
which adds `--cleared=1` (every return a cleared orb's) and `--exitRest=<ms>`.

One trap. A request for a device shows its caller only on `requestAdapter`: `requestDevice`
runs after an await, and its stack is three lines of the bundle. Read who asked from the
adapter request just before it.

### Step 3, fourth part: a cleared orb's theme is let go while the map rests

**What it was.** The theme of the orb just left stays paused on the map, so that going back into
the same orb is quick, and it is disposed when the next theme starts: 0.83 s after the click,
under the gate. Its device going away holds the GPU process's main thread for 25-49 ms (the
24-byte batch in the traces), and the page's own turn there is 50-104 ms.

**What changed.** After a cleared orb the paused theme is not the one entered next. The return
hands it to the map's keeper (`src/ui/odyssey/odyssey-resting-device.js`), which lets it go
(`ThemeManager.releaseSuspendedTheme`) by the rule the device already follows: once the map has
been back for 3 s and quiet for 1.2 s. One piece of work a rest, each after a quiet dwell of its
own, so the two never fall on one frame: the theme first, the next orb's device after it.

- An orb left unfinished keeps its theme, for the quick way back in.
- An orb entered before the map has rested changes nothing: the theme goes when the next one
  starts, as before.
- `releaseSuspendedTheme` lets go of the theme it is given and no other: a theme parked since is
  not the keeper's.

Rollback: `?clearedOrbThemeLetGo=0`. It and `?themeDeviceAtRest=0` are independent.

**Tried first and dropped: under the return's shut gate** (`y9-step3d`, `y10-step3d`, build
`ody-step3d`). The return's passage streams as the entry's does, and its trace was clean: no task
of 6 ms or more on the GPU thread under it (`z6-trace-3c`). With the theme let go there, the gate
opened at 737-789 ms where it opened at 715-743, and the page's two frames under it were 19-29
and 30-39 ms where they were 12-17 and 21-38. The stop had only moved from one gate to the other.

**Measured** (240 Hz, High, orbs 3, 8, 14, 22, 30, 41, 52 and 58 in one session, every return a
cleared orb's, 8 s on the map after each; two runs with the change and two with the rollback on
the same build, `ody-step3d2`):

| Eight entries a run | Rolled back (`y11`, `y12`) | With (`y11`, `y12`) |
|---|---|---|
| Devices destroyed under the gate | 7, 7 | 0, 0 |
| The page's turn as the gate shuts, the seven entries after the first: median (range), ms | 79 (25-104), 71 (25-104) | 25 (21-50), 25 (21-46) |
| Gaps over 50 ms | 12, 11 | 6, 6 |
| Gaps over 20 ms | 52, 46 | 52, 48 |
| Frame time lost under the shut gate, ms | 2,254, 2,100 | 2,180, 2,117 |
| The gate starts to open, mean ms after the click | 1,589, 1,563 | 1,548, 1,552 |
| Playable, mean ms after the click | 3,190, 3,155 | 3,153, 3,150 |

The sum under the shut gate does not show the gain: the theme's own build frames make most of
it, and they swing by more between two runs of one build (Moonlit Greenhouse alone 450-600 ms)
than the 50 ms an entry gains. The gaps over 50 ms show it: half as many, and five later runs
with the change read 3-7 (`y13`-`y15`).

**The gate's opening on the orb: no finding** (corrected the same night). In these two pairs the
frame time lost as the gate opens on the orb read 359 and 401 ms rolled back and 41 and 41 ms
with the change, and the first version of this section called it a gain. More runs say it cannot
be claimed. That time comes in bursts of 80-210 ms in single entries, the major collections of
the section above, at no fixed moment: in 6 entries of 32 with the theme kept until the next
entry (four runs), and in 8 of 72 with it let go before (nine runs, `y9`-`y15`), one of which
had three. Two runs each way cannot tell a rate of one in five from one in nine.

| The way back and the open map, 16 returns | Rolled back | With |
|---|---|---|
| The return's gate opens, ms | 715-742 | 714-746 |
| The theme let go | - | 3.9-4.1 s after the map is live: one to three frames in a row, 18-75 ms together (35-52 ms in 11 of 16; the longest after Wolfhour, 71 and 75) |
| The next orb's device | one frame of 31-39 ms, 3.9-4.1 s after the map is live | one frame of 28-36 ms, 1.5 s after the theme |
| Longest frame on the open map | 38.7, 38.2 ms | 42.6, 44.7 ms |
| The map's resolution after the return | 1.25 in 16 of 16 | 1.25 in 16 of 16 |

The GPU process's main thread, traced (`z12-trace-3d2` against `z6-trace-3c`, the same three orbs
in the same order):

| Batches of 8 ms or more | Before | With |
|---|---|---|
| Wolfhour's entry: the theme before's device going away | 24.8 ms | gone |
| Wolfhour's entry: together | 136 ms | 122 ms |
| Voltage Storm's entry: the device going away | 41.9 ms | gone |
| Voltage Storm's entry: the longest, and together | 41.9 and 66 ms | 14.3 and 36 ms |
| Under the return's shut gate | none | none |
| The resting map after Wolfhour | the next device, 33.5 ms | Wolfhour's device going away, 41.3 ms at 4.6 s; the next device, 30.5 ms at 6.1 s |

So the trade is the third part's again, one step further: a stop of 25-49 ms leaves the passage
of every entry that follows a cleared orb; the resting map gets a second pause, of two frames,
four seconds after it is back and a second and a half before the device's one.

**Entered in a hurry** (`z10-hurry-3d2`, the next orb entered 0.6 s after the map is back): as
before the change. The device was asked for at the click, 11-18 ms after it, in three entries of
three, and the theme before went when the next one started, 0.83-0.84 s after the click.

**The same orb again** (`z11-same-3d2`: Koi Pond and Wolfhour each cleared, left for 8 s and
entered again). The theme was let go after all four returns and built again for the second
entry; both captured 1.2 s into that second play: whole, and the console has no line it does not
always have. The price is the kept theme's saving: a cleared orb entered again after four seconds
or more on the map enters like any other orb, 0.7-1.1 s later than with its theme kept (§5).

**What it does not reach.** The probe rests on the map. A player who picks the next orb and
presses Play within about a second of the camera settling gets the hurried path, which gains
nothing and loses nothing against before; how often players do that is not measured. If it is
often, the next step is to do both pieces of work on the map sooner: as the picked orb's card
opens, with a shorter dwell, measured on the map's frames.

**What still holds the GPU thread under the gate**, largest first: the look-around sky's own
device (38 ms, the first tall orb of a session: gone with the fifth part, below); the shader
inside a 128-byte batch in Wolfhour's entry (39 ms); the shader modules of the asynchronous
pipelines (9-18 ms each).

**To read it again:** `bash tools/queue-a3.sh ody-step3d2 <run> --fps=240 --quality=High
--phases=start,orb --orbs=3,8,14,22,30,41,52,58 --startTail=3000 --gpuHooks=0
"--series=enter|exit" --cleared=1 --exitRest=8000` (add `--query=clearedOrbThemeLetGo=0` for the
rollback), read with `node tools/ody-devs.mjs <runs>`, `node tools/ody-enter-series.mjs <runs>`
and `node tools/ody-returns.mjs <runs>`. `queue-a3.sh` runs `tools\ody-feel18.mjs`, which records
the keeper's counts after every return (`atRest`, `atEntry`, `letGo`).

### Step 3, fifth part: the look-around sky borrows the session's device

**What it was.** The sky a tall well shows while the player looks around is a renderer of its own
(`src/ui/infinity/ascent/ascent-sky-stage.js`), on a GPU device of its own. Since step 1 it is
built under the gate of a session's first tall orb, and its device is made there: the 376-byte
batch 0.88 s after the click, 32-38 ms on the GPU process's main thread. After the third and
fourth parts it was the one device still made or destroyed under a gate.

**What changed.** The sky's renderer borrows the session's warmed device
(`src/rendering/webgpu-device-warm.js`: the one the map and the charm icons run on) when one is
ready, which in Odyssey is always: the map made it. It never asks for that device itself. Two
things follow from sharing:

- a renderer on the borrowed device is let go with `releaseDisposedRenderer`, which the device's
  never-settling `lost` promise would otherwise keep alive;
- three points a device's one uncaptured-error handler at the renderer made on it last. The sky
  is the short-lived one, so the handler goes back to the renderer that had it, which reports
  the sky's errors too.

Rollback: `?lookSkySharedDevice=0`.

**Measured** (240 Hz, High, the same eight orbs, orb 3 the first tall one; `y15` on the final
build `ody-step3e2`, `y13` and `y14` on `ody-step3e`, whose path in Odyssey is the same):

| The first tall orb's entry (Geode) | Rolled back (`y13`, `y15`) | With (`y13`, `y14`, `y15`) |
|---|---|---|
| Devices made under the gate | 1, 1 | 0, 0, 0 |
| The gap 0.88 s after the click, ms | 38, 38 | none, 25, none |
| Frame time lost under the shut gate, ms | 300, 271 | 221, 221, 208 |

With the third, fourth and fifth parts together no device is made or destroyed in any of the
eight entries of a run.

The GPU process's main thread in that entry, traced (`z18-trace-3e2` against
`z18-trace-3e2-off`): batches of 8 ms or more 98 ms -> 50 ms. The device's 35.5 ms and a 13 ms
batch that followed it are gone, and the first batch of 8 ms or more now comes 1.03 s after the
click.

**The look** (`z17-look-3e2`; `z13-look-3e` against `z13-look-3e-off`). The probe scrolls up a
tall well with real wheel input in Geode and in Wolfhour: the sky is drawn on the borrowed
device (`webgpu`, ready, presence 1), the same picture as on a device of its own, in the theme's
colours, and the console has the same lines both ways.

**Infinity, entered before any Odyssey visit, is unchanged** (`z19-infinity-3e2`): no warmed
device exists there (it is made when the Odyssey map is built, not at startup), and the sky makes
its own, as before. A first version asked for the warmed device and so made it at that moment:
the same stop, and a session device Infinity never had (`z15`, `z16-infinity-3e`).

**Found on the way, outside Odyssey.** Infinity started from the menu, the first nine seconds,
the same three late frames in four runs of four (`z15`, `z16-infinity-3e` and `-off`):

| After the click | Late frame | What it is |
|---|---|---|
| 1.34 s | 41-45 ms | the look-around sky's device, made by the director's start timer, in play |
| 4.06 s | 29-37 ms | the spare device for the next theme, asked for four seconds after a theme starts: the hitch step 1 took out of Odyssey, still in every other mode |
| 4.94 s | 43-44 ms | a pipeline made synchronously in play (`ForestFlurry`, the Forest theme's flurry at its first use) |

They are not in this plan. What would take them out: hold the spare whenever a game is running
and ask for it at a pause, at game over or on the menu; build Infinity's sky under its start, as
Odyssey does under its gate; warm Forest's flurry with the theme.

**To read it again:** `bash tools/queue-a5.sh ody-step3e2 <run> --fps=240 --quality=High
--phases=start,orb --orbs=3,8,14,22,30,41,52,58 --startTail=3000 --gpuHooks=0
"--series=enter|exit" --cleared=1 --exitRest=8000` (add `--query=lookSkySharedDevice=0` for the
rollback), read with `node tools/ody-devs.mjs <runs>`. `queue-a5.sh` runs `tools\ody-feel20.mjs`,
which adds `--lookShot=1` (in play, scroll up the well with real wheel input, capture
`look-orb<N>.png` and log the look's diagnostics) and the phase `infinity`
(`--phases=infinity "--series=infinity" --infinitySecs=9000`: Infinity from the menu, with the
device log).

### Step 3, sixth part: the picked orb's theme is built behind the map

**What it was.** An orb's theme was built under its entry's gate. The gate stood shut for the
build alone, 0.3-1.4 s in the eight entries below, and the build's stalls were the stalls under
the gate (§5). The map already loaded the picked orb's theme when its card opened; it built
nothing.

**What changed.** `src/ui/odyssey/odyssey-picked-theme-build.js`. Once an orb the player may enter
has been picked and the map has been quiet for 0.3 s (drawn, no glide, no scroll or tap, frames in
budget, its own chapters built, no entry, return or interlude), the orb's theme is built hidden
behind the map and parked (`ThemeManager.buildThemeBehindLive`). Play resumes it, and the entry
is its ceremony alone. The build is the boot warm (`prewarmTheme`) run with the in-play switch's
recipe, which was written to leave the scene in front its frames: 8 ms of node builds a task,
sliced between frames, every pipeline created asynchronously, settled by the clock.

- One build a pick. Another theme still paused from the last orb is let go first, and the build
  waits a quiet dwell of its own after that: one stop of the GPU process a rest, as in the third
  and fourth parts.
- Play pressed while the theme builds parks the build as far as it got. The entry's own switch
  resumes it under the shut gate and builds the rest there, as it always did. Picking another
  orb or moving the map parks it the same way: nothing is built while the map moves.
- The orb just cleared is left alone: its theme was let go on purpose.
- The map's keeper waits while a theme builds, and asks for no device at the click of an orb
  whose theme is built or being built. A hover's guess waits too.
- A theme built here and never entered is not the player's. When the mode is left with no orb
  entered, the theme the build displaced comes back (`ThemeManager.endHiddenBuilds`); an orb that
  was entered ends through its scope, as before.
- The map must be on the WebGPU backend: only there is every pipeline created off the frame.

Rollback: `?pickedOrbThemeBuild=0`.

**Three faults found on the way, each by measuring.**

- *The map's adaptive quality read the build's frames as the map's.* The first cut cost the map
  a step of resolution at every build (render scale 1 to 0.9, pixel ratio 1.25 to 1.13), and
  the step recompiled the map's output pass synchronously: 19.6 ms on the GPU process's main
  thread inside a 58 ms gap (`z21-pick-3f`, traced). The builder holds the adaptive quality out
  (`OdysseyBoardController.holdAdaptiveQuality`) from the build's start until two seconds after
  it: pixel ratio 1.25 after every pick and every return since.
- *Built on through the closing gate, the build put its stalls in the gate's passage.* The first
  cut let a build in flight go on after Play, to use the 0.83 s the gate takes to close. With
  Play 0.6 s after arriving, Wolfhour's closing gate had seven gaps of 21-46 ms and Moonlit
  Greenhouse's four, where the gate closes without one (`z24`, `z25`; the table below). The
  build is parked at the click instead.
- *A theme built and never entered would have stayed.* The build takes the one suspended place
  the menu's paused theme had. Leaving Odyssey without entering an orb ended no scope, so nothing
  put the player's theme back: the menu would have resumed the orb's. Checked in the game
  (`z32-menuback-3f4` against `-off`): the theme manager ends in the same state both ways, the
  menu's own theme parked.

**Measured: the entry** (240 Hz, High, the same eight orbs, each orb's card open five seconds
before Play; `z22-pick-3f2-off` rolled back; with the change `z22-pick-3f2`, `z26-pick-3f2-b`,
`z29-pick-3f3` and, on the final build, `z33-pick-3f4`). Every theme was built and parked before
Play in all four runs.

| Orb | Theme | Reveal begins, ms after the click: rolled back | With (four runs) | Play begins, s: rolled back | With | Frame time lost before the reveal, ms: rolled back | With |
|---|---|---|---|---|---|---|---|
| 3 | Geode | 1,426 | 985, 991, 979, 1,156 | 2.78 | 2.33, 2.42, 2.31, 2.55 | 221 | 104, 104, 104, 288 |
| 8 | Koi Pond | 1,675 | 938, 925, 937, 947 | 3.40 | 2.75, 2.65, 2.76, 2.74 | 288 | 50, 29, 54, 42 |
| 14 | Moonlit Greenhouse | 2,269 | 941, 944, 946, 936 | 3.68 | 2.32, 2.32, 2.31, 2.32 | 621 | 29, 29, 29, 42 |
| 22 | Wolfhour | 1,265 | 943, 955, 926, 951 | 2.81 | 2.53, 2.54, 2.54, 2.56 | 241 | 46, 42, 50, 50 |
| 30 | Nimbus Veil | 1,661 | 923, 924, 928, 940 | 3.20 | 2.52, 2.52, 2.52, 2.53 | 154 | 37, 38, 50, 37 |
| 41 | Astral Weave | 1,151 | 939, 938, 938, 931 | 2.97 | 2.75, 2.74, 2.73, 2.74 | 163 | 37, 37, 38, 67 |
| 52 | Voltage Storm | 1,512 | 934, 920, 949, 936 | 3.09 | 2.53, 2.54, 2.54, 2.52 | 121 | 42, 25, 46, 50 |
| 58 | Neon Dusk | 1,483 | 928, 930, 927, 935 | 3.21 | 2.66, 2.75, 2.74, 2.74 | 221 | 38, 29, 42, 38 |

The gate is shut at 0.84-0.87 s either way, so it now stands shut for 0.07-0.13 s (Geode 0.12-0.28 s)
where it stood 0.3-1.4 s. Play begins 0.2-1.4 s sooner: what is left is the ceremony, whose length is
the orb's own. Gaps over 20 ms from the click to play: 3-19 an entry rolled back; with the
change one in 26 entries of 32, the blackout's own turn 0.81 s in (29-54 ms, as before). The six
others are Geode's four (the session's first tall orb still builds its look-around sky under the
gate: one or two more gaps of 21-25 ms in three runs, six more in the last, one of them 150 ms)
and Neon Dusk's two, whose first second on screen stutters in some runs with the change and
without it. No device is made or
destroyed in any entry. The last run was taken with the editor in front and drawing (a tenth of
the GPU); the three before it on an idle machine.

**The same entry as the display presents it** (traced, `z34-trace-enter-3f4` and `-off`: every
frame the display compositor drew, from the click until a second after play begins). The numbers
above are the page's frames, and a stall of the page's main thread is in them; the gate is drawn
off that thread and goes on through it.

| Entry | Gaps over 9 ms between presented frames | Over 20 ms | Worst, ms |
|---|---|---|---|
| Moonlit Greenhouse, rolled back | 41 | 8 | 37 |
| Moonlit Greenhouse, with | 18 | 0 | 17 |
| Wolfhour, rolled back | 32 | 2 | 41 |
| Wolfhour, with | 28 | 0 | 14 |

So the one gap left in the page's series is not on the screen. The blackout's turn is one task
of 56 ms on the page's main thread (Moonlit Greenhouse); the GPU process is idle through it and
the display presents a frame every 4-7 ms throughout. With its theme built, an entry is presented
without a gap over 20 ms from the click to play, in both entries traced. The longest left, 17 ms,
is at the reveal's first frame.

**Measured: what the build costs the map** (the five seconds with the card open, the same runs).
The build begins 0.4-1.9 s after the map arrives at the orb.

| Orb | Theme | The build, ms | Frames over 11.4 ms: with (rolled back) | Gaps over 20 ms | Worst gap, ms | Frame time lost, ms |
|---|---|---|---|---|---|---|
| 3 | Geode | 533-594 | 20-24 (11) | 4-6 (3) | 33-38 (21) | 292-326 (138) |
| 8 | Koi Pond | 755-897 | 18-23 (0) | 3-5 (0) | 33-38 (8) | 247-301 (0) |
| 14 | Moonlit Greenhouse | 1,516-1,632 | 53-73 (1) | 10-19 (0) | 33-62 (12) | 718-861 (8) |
| 22 | Wolfhour | 475-581 | 10-21 (0) | 6-10 (0) | 46-63 (11) | 242-417 (7) |
| 30 | Nimbus Veil | 846-977 | 11-19 (7) | 2-10 (2) | 29-42 (33) | 158-325 (105) |
| 41 | Astral Weave | 281-325 | 8-12 (1) | 1 (0) | 27-38 (13) | 104-134 (8) |
| 52 | Voltage Storm | 668-738 | 9-13 (0) | 2-4 (0) | 29-33 (9) | 129-162 (4) |
| 58 | Neon Dusk | 613-680 | 8-18 (1) | 2-5 (0) | 33 (8) | 121-271 (0) |

This is the price, and it is the same work that stopped the gate before: for the 0.3-1.6 s a
theme builds, the still map behind the card runs at 88-202 frames a second instead of 240
(Moonlit Greenhouse and Wolfhour at about a hundred), with gaps of 21-63 ms among them. Traced for Moonlit Greenhouse (`z21-pick-3f`, `orb14-pick`): the
page's main thread in tasks of 8-17 ms (the budgeted node builds, 0.8 s in all) and the GPU
process's main thread 0.55 s in tasks of 6-22 ms (62 shader modules of 4-16 ms each among them).
Wolfhour's worst are its own: one batch of 37 ms of shader compiling and one unlabelled pipeline
made synchronously (14 ms; whose it is was not proven), both under the gate before. Each window
also holds one gap of 27-38 ms 1.2-1.9 s after the build parks: the keeper making the next spare device, which
rolled back falls after the return instead. The build was not thinned out to spread the cost: a
short dense burst behind a card was judged better than a long mild one, and the two were not
measured against each other.

**Measured: Play pressed early.** A build begins about a second after the pick at the earliest,
so a quick Play meets a theme not yet begun, or half built.

| Run | Play, after arriving | Themes building at the click (parked before it) | Frames over 11.4 ms in the closing gate, orb by orb | Gaps over 20 ms there | Play begins, s |
|---|---|---|---|---|---|
| Rolled back (`z22-pick-3f2-off`) | 5 s | none | 1, 0, 0, 0, 1, 0, 0, 0 | 0, 0, 0, 0, 1, 0, 0, 0 | 2.78, 3.40, 3.68, 2.81, 3.20, 2.97, 3.09, 3.21 |
| First cut, built on through the gate (`z24-pick600-3f2`) | 0.6 s | 5 (0) | 2, 0, 28, 10, 0, 9, 1, 5 | 0, 0, 4, 7, 0, 1, 0, 1 | 2.87, 3.41, 2.92, 2.55, 3.29, 2.76, 2.52, 2.66 |
| First cut (`z25-pick1200-3f2`) | 1.2 s | 4 (3) | 1, 1, 39, 1, 0, 0, 1, 1 | 0, 0, 5, 0, 0, 0, 0, 0 | 2.88, 2.75, 2.40, 2.53, 2.52, 2.74, 2.54, 2.74 |
| Parked at the click (`z27-pick600-3f3`) | 0.6 s | 5 (0) | 2, 4, 21, 1, 1, 0, 1, 3 | 0, 0, 2, 0, 0, 0, 0, 0 | 2.76, 3.08, 3.10, 2.89, 2.53, 2.86, 2.53, 2.76 |
| Parked at the click (`z28-pick1200-3f3`) | 1.2 s | 5 (2) | 1, 0, 3, 0, 1, 0, 1, 0 | 0, 0, 1, 0, 0, 0, 1, 0 | 2.88, 2.76, 3.08, 2.54, 2.54, 2.76, 2.99, 2.76 |

Parked at the click, the closing gate is close to what it is rolled back: four gaps over 20 ms
in sixteen entries (21, 21, 21 and 29 ms) where the first cut had eighteen (to 46 ms). What is
left is a theme's own start, which cannot be stopped half-way: Moonlit Greenhouse's, when Play
came a tenth of a second after its build began, is the 21 frames of 12-17 ms. The price of
parking is the time the gate takes to close, which the first cut built in: a theme half built at
the click enters up to 0.7 s later than it did there (Moonlit Greenhouse 2.40 s against 3.08 s),
and still sooner than rolled back (3.68 s). An entry whose build had not begun is as it was.

**The session's first orb** (`z30-first-3f3`, `z32-menuback-3f4`, and `-off`; nothing clicked).
The arrival picks the journey's orb. The map's own pipelines are quiet 3.7-4.1 s after the map
is live; the orb's theme begins to build at 4.6-4.9 s and is parked at 5.1-5.6 s, after the
menu's paused theme has been let go. Play pressed in the first five seconds of a session enters
as before.

**The look** (`z31-shots-3f3`). The page captured while the theme builds behind the map and at
the end of the five seconds, at orbs 3, 14 and 22: the map and the card, nothing of the theme.
In play Geode, Moonlit Greenhouse and Wolfhour are whole. The console differs by one line an
orb, `Pre-warming theme (hidden)`.

**What it does not reach.**

- The journey's own flow: Continue from a cleared orb rides the rail to the next and enters it
  without a rest on the map, so that theme is still built under its gate. The ride is the map
  moving, which is where nothing is built. **Done since, from the other end: the theme is built
  behind the completion sheet (seventh part).**
- Play pressed within about a second of arriving at an orb, or in the first five seconds of a
  session.
- A player who looks at one card after another: every pick that rests a second lets the theme
  before go (its device: one stop of 25-49 ms on the still map) and builds the next. One theme
  is held at a time, as before. Left for the menu without an orb entered, the menu's theme is
  built again there, where it was only resumed.
- The map on the WebGL2 backend, and a renderer whose pipelines cannot be created off the frame.

**To read it again:** `bash tools/queue-a6.sh ody-step3f4 <run> --fps=240 --quality=High
--phases=start,orb --orbs=3,8,14,22,30,41,52,58 --startTail=3000 --gpuHooks=0 --cleared=1
--exitRest=8000 "--series=pick|enter|exit" --pick=5000` (`--pick=600` or `1200` for a quick
Play; add `--query=pickedOrbThemeBuild=0` for the rollback), read with `node tools/ody-picks.mjs
<runs>`: per orb the build, the map's frames with the card open, the closing gate, and the
entry. The display's own frames: add `--trace=orb14-enter,orb22-enter` and read each trace with
`node --max-old-space-size=14000 tools/trace-presented.mjs <trace.json> --from=0 --to=3400
"--name=^Display::DrawAndSwap$"`. `queue-a6.sh` runs `tools\ody-feel21.mjs`, which adds `--pick=<ms>`: the travel to an orb
picks it, as a click on it does, so the window opens on arrival and the fixed rest is dropped.
`queue-a7.sh` runs `tools\ody-feel22.mjs`, which adds `--firstOrb=1` (the start phase polls when
the map's pipelines go quiet and when the arrival's orb is built), `--menuBack=1` with it (the
theme manager's state on the menu before, on the map, and after leaving again, with pictures of
both menus) and `--pickShot=1` (pictures while a theme builds, at the end of the window and in
play; they cost frames, so not for the numbers).

### Step 3, seventh part: the next orb's theme is built behind the completion sheet

**What it was: the journey's own flow, measured for the first time.** Continue from a cleared
orb rides the rail to the next orb and enters it. Its stages, in the eight Continues below
(`z36-chain-3f4`: two chains of four orbs in a row from orbs 12 and 20, 240 Hz, High, the sheet
left to continue by itself):

| Stage | Length | What is on screen |
|---|---|---|
| The flourish | 4.9 s after the goal | the board's ending, over the cleared orb's theme |
| The completion sheet | until Continue, or 9.5-11.5 s by itself | the sheet over the cleared orb's theme, dimmed |
| The return's gate | 0.61-0.67 s | the gate's passage, streaming |
| The world, stars landing on the cleared orb | 0.80-0.87 s | the map |
| The ride to the next orb | 1.46-1.50 s | the map, moving |
| The entry's gate closes | 0.83-0.94 s | the gate's passage, streaming |
| The gate stands shut | 0.30-1.37 s | the same passage, held for the theme's build |
| The gate opens | 0.64 s | the next orb's theme through it |
| The Ready cue | 0.73-1.10 s | the board |

From Continue to play: 5.8-6.7 s. The sixth part does not reach this entry, because the map
never rests between the two orbs. Three faults, the first two of them the entry's:

- The gate stood shut 0.3-1.4 s for the theme's build alone, and the passage stuttered while it
  stood: on the display (traced, `z37-chaintrace-3f4`, Golden Forest to Moonlit Greenhouse) about
  25 gaps of 13-33 ms between presented frames in 1.45 s.
- From the second orb in a row the keeper has had no rest in which to make a device (third
  part), so it asks for one as the entry begins: the display stopped for 41 ms as the gate began
  to move. Six of the eight Continues made a device there.
- The cleared orb's device is destroyed at the blackout: 37 ms on the display.

**Why nothing is built after Continue.** From Continue to play nothing on screen stands still:
both gates stream, the map moves or lands its stars, and screenshots of every stage
(`z38-flowshots-3f4`) show no frame that could hide a stop. The one calm place in the flow is
the sheet before it: read for ten seconds over a dimmed backdrop, with the next orb already
known and its theme already loaded by the sheet's own prefetch.

**What changed.** `src/ui/odyssey/odyssey-journey-theme-build.js` and
`ThemeManager.buildThemeBehindActive`. Three seconds after the sheet is up (its own entrance has
played by then), the next orb's theme is built hidden behind the cleared orb's, paused, and held
aside. The build is the sixth part's (`prewarmTheme` with the in-play switch's recipe), on the
in-play switch's own terms, without the swap: the theme in front stays the active one, and
through the entry's blackout the suspended one.

- A held theme is new to the theme manager (`heldTheme`): neither active nor the suspended
  place's. The switch to it made once themes are suspended takes it: it becomes the suspended
  place's, the cleared orb's theme is let go as before, and the resume is the quick one. A switch
  to anything else, a build behind the map or `releaseHeldTheme` lets it go; a runtime failure
  drops it and replaces nothing on screen. It is one extra beside the cache's two places and is
  never evicted, so another orb picked on the map still has a place to load its theme.
- One build a sheet. Continue pressed before the three seconds builds nothing, and the entry is
  as it was. Continue pressed while the theme builds holds the build as far as it got: the
  return's gate is not built in (the sixth part's second fault), and the entry builds the rest
  under its gate.
- The theme's device is made on the sheet with the build, so the keeper asks for none at the
  entry of an orb whose theme is held or building.
- A journey that ends on the map (Map on the sheet, or on the way) keeps the theme while that
  orb is the one picked: Play takes it. Once the map is quiet with another orb picked it is let
  go, as is a theme still held when the mode is left.
- The cleared orb's theme must be on the WebGPU backend. On WebGL2 a hidden start compiles in
  front of the player, and nothing is built there (found by measuring: the first cut built it,
  `z52-webgl-3g2`; `z53-webgl-3g3` after).

Rollback: `?journeyThemeBuild=0`.

**Measured: Continue to play** (240 Hz, High; the same build with the change and rolled back,
`z54-chain-3g3` and `z55-chain-3g3-off`; the first cut measured the same, `z40-chain-3g1` and
`z41-chain-3g1-off`). Every theme was built and held before Continue in both runs with the
change.

| Continue | Theme entered | The build behind the sheet, ms | Gate stands shut, ms: rolled back | With | Continue to play, ms: rolled back | With |
|---|---|---|---|---|---|---|
| 12 to 13 | Golden Forest | 936 | 756 | 76 | 6,403 | 5,663 |
| 13 to 14 | Moonlit Greenhouse | 1,416 | 1,271 | 94 | 6,455 | 5,304 |
| 14 to 15 | Tornado | 374 | 341 | 73 | 5,951 | 5,718 |
| 15 to 16 | Fall | 925 | 859 | 98 | 6,297 | 5,505 |
| 20 to 21 | Ice Temple | 571 | 581 | 93 | 6,164 | 5,732 |
| 21 to 22 | Wolfhour | 416 | 384 | 93 | 5,811 | 5,509 |
| 22 to 23 | Himalayan Peak | 1,027 | 918 | 61 | 6,481 | 5,569 |
| 23 to 24 | High Coast | 1,179 | 1,026 | 66 | 6,590 | 5,587 |

The gate stands shut 0.06-0.10 s where it stood 0.34-1.27 s, and play begins 0.2-1.2 s sooner.
The device is made on the sheet, three seconds after it is up, and never at the gate: the
keeper made a device at six entries of eight rolled back, at none with the change.

**The same entry as the display presents it** (traced from Continue to play, the second orb of a
chain, Golden Forest to Moonlit Greenhouse: `z37-chaintrace-3f4` before, `z43-flowtrace-3g2`
after; presented frames read as in the sixth part).

| | Before | After |
|---|---|---|
| As the gate begins to move | one stop of 41 ms (the device made) | none |
| While the gate stands shut | 1.45 s, about 25 gaps of 13-33 ms | 0.1 s, none |
| At the blackout | one stop of 37 ms (the cleared orb's device destroyed) | one of 39 ms, the same |

**What it costs the sheet.** The same work that stopped the gate, now behind the sheet. On the
display (`z42-sheettrace-3g2`, the same orb): one stop of 39 ms as the device is made, then
0.86 s in which the dimmed backdrop is presented at 10-29 ms a frame, about fifty frames a
second, where the sheet otherwise runs at the panel's rate. In the page's own frames, gaps over
20 ms on a sheet: 4-20 with the change (worst 33-46 ms) against 0-5 rolled back (worst 8-50 ms;
a session's first sheet has four or five in its entrance either way). The sheet's entrance has
played by then; what the build's second slows is the dimmed theme behind it. Whether that
shows is the owner's to judge. Screenshots through the build (`z44-sheetshots-3g2`) show the
sheet as it is rolled back, and the orb entered shows its own theme whole (`z45-flowshots-3g2`).

**The corners, each run in the game** (console clean in all):

| Case | Run | Result |
|---|---|---|
| Continue 1.5 s after the sheet is up | `z46-press1500-3g2` | nothing built; the entry as rolled back (gate shut 1.39 s) |
| Continue half a second into the build | `z47-press3400-3g2` | held as far as it got; the return's gate undisturbed; the entry's gate shut 0.87 s against 1.39 s |
| Map on the sheet, then Play on the map | `z51-mapsheet-enter-3g2` | the map picks the next orb, the theme stays held, Play takes it: gate shut 0.10 s, play 2.31 s after the click, no device made |
| Map on the way, then Play | `z50-maptransit-enter-3g2` | the same outcome |
| Map on the sheet, then another orb picked | `z57-thenpick-3g4` | that orb's theme loads beside the held one; the held one is let go once the map is quiet, and the pick's own build follows (sixth part): gate shut 0.11 s, play after 2.53 s |
| The cleared orb's theme on WebGL2 | `z53-webgl-3g3` | nothing built; the entry as it was there |

The fifth case was a fault of the first cuts, found by running it (`z56-thenpick-3g3`): the held
theme and the suspended one filled the cache's two places and neither may be evicted, so the
other orb's theme was refused its load, was never built behind the map, and its entry stood shut
0.96 s (play after 3.41 s). The held theme is one extra now (`ThemeManager.countedCacheSize`).

**Found on the way.**

- *Golden Forest's ribbons.* Built under the gate, Golden Forest makes six pipelines
  synchronously 0.84 s after its goal, as its combo ribbons are first drawn (three runs of
  three rolled back). Built behind the sheet it makes them with the rest, asynchronously, in
  both runs: the theme draws its ribbons unseen while it is built hidden
  (`GoldenForestWorld.setWarming`), and a build under the gate is not a hidden one. Summer has
  the same switch. So a theme built by the map (sixth part) or behind a sheet arrives with
  those pipelines made, and one built under its gate does not.
- *The music.* As each entry begins, the music element turns to a third track for about 0.85 s
  before the orb's own at the blackout (Spring in the chain from orb 12; the map's track is
  another). With the change and rolled back alike, so not this step's. Whether it is audible was
  not checked.
- *The WebGL2 backend* (`z53-webgl-3g3`, two Continues): Continue to play took 8.0 and 9.9 s,
  the gate stood shut 2.2 and 2.8 s with the page's frames 21-242 ms apart, and Moonlit
  Greenhouse's gate took 2.3 s to open, in 13 of the page's frames. Not compared with the change
  rolled back there: nothing is built on that backend either way.

**What it does not reach.**

- Continue pressed within three seconds of the sheet, or while the theme builds: the entry
  builds what is left under its gate.
- The stop at the blackout: the cleared orb's device destroyed, 37-39 ms on the display inside
  the streaming gate. On the map's own way in it was moved to the resting map (fourth part);
  the flow has no rest. Letting a theme's GPU resources go piecemeal before its device is the
  idea not tried.
- A Continue across a chapter (the flow waits there for a choice): not measured.
- The WebGL2 backend, and a renderer whose pipelines cannot be created off the frame.

**To read it again:** `bash tools/queue-a8.sh ody-step3g4 <run> --fps=240 --quality=High
--phases=start,orb --orbs=12,20 --pick=5000 --flow=1 --flowChain=4 --play=4000 --series=flow`
(add `--query=journeyThemeBuild=0` for the rollback), read with `node tools/ody-flow.mjs
runs/<run>`: per Continue the stages, the build behind the sheet, the devices made and
destroyed, and the page's frames stage by stage. `queue-a8.sh` runs `tools\ody-feel23.mjs`
(generated by `tools\make-feel23.mjs`), which adds `--flow=1` (the orb is cleared through its
goal's own counter and the flow followed to the next orb's play), `--flowChain=<n>` Continues in
a row, `--flowPress=<ms>` (Continue clicked that long after the sheet), `--flowMap=<ms>` and
`--flowMapTransit=<ms>` (Map on the sheet, or on the way), `--flowThenPick=<orb>` and
`--flowThenEnter=1` (another orb picked on the map, then Play), `--flowTrace=1|sheet` with
`--flowTraceHop=<n>` (a trace of that Continue, or of its sheet) and `--flowShots=1|sheet`
(pictures; they cost frames, so not for the numbers). The display's own frames: `node
--max-old-space-size=14000 tools/trace-presented.mjs <trace.json> --from=0 --to=8200
"--name=^Display::DrawAndSwap$" --gap=12`. The page's frame series is the page's: the map's ride
is drawn by the page, a gate is not, so a gate is judged by the display's frames.

### Step 4, first part: the cover fades over a quiet map

**What a repeat launch really is.** Every load in §3 called "warm" was the first launch on a
fresh copy of a used profile: the probe's queue copied the profile before each run. A profile that
is kept, as a player's is, loads slower from its second launch on. On today's build (`3g4`,
240 Hz, High; `s4a-start-3g4`, four launches in a row on one profile, and `s4f-base`, two more later):

| Launch | Map live, ms after the click | world | compiles | warm-up |
|---|---:|---:|---:|---:|
| First on a new profile | 2,837 | 1,220 | 555 | 188 |
| Five later ones | 2,082-2,204 | 302-338 | 830-876 | 174-219 |

The world's bake is kept from the first launch on (0.9 s saved), and the compiles get 0.3 s
longer, not shorter. The reason is the browser's own shader cache, which is the section after
this one. All numbers below are from kept profiles.

**What it was.** The map goes live under the loading cover, and the cover then fades for 0.87 s.
In that fade the page presented 38-63 frames where the panel had room for 209, with 15-19 gaps
over 20 ms and one to three over 50 (worst 71-92 ms), in every launch. A trace of one
(`s4b-trace-start-3g4`) names the work:

- The world of Act II is not drawn where the map opens, so its shaders are left out of the load
  and compiled once the map is live (the "post-reveal" compile, since October). It starts in the
  same task that makes the map live: the fade has it from its first frame to its last.
- On the main thread: 557 ms of the fade's 870 are three's compile, which works for 8 ms or more
  and then waits one frame, so the page presents a frame every 12-30 ms for as long as it runs.
- On the GPU process's main thread: 251 ms creating 41 shader modules. The two fragment modules
  of the sea's surface (145 KB of WGSL each: one material, built once for each of its two passes,
  which the fourth part below makes one) take 47 and 44 ms, the next three 30, 23 and 21.
  (This line said "the world's ground" until 2026-12-10: wrong, the ground's module is 118 KB.)
  The display presents nothing while one is parsed: twelve gaps of 20-60 ms between presented
  frames in the fade, which is the cover's own fade stepping, not only the map behind it.

**What changed.** `src/rendering/odyssey/warmup/reveal-hold.js` and
`OdysseyBoardController._drainDeferredCompilesAfterReveal`. The compile left for after the reveal
now waits for the cover to be gone: the mode already tells the board so
(`startDeferredBackgroundLoading()` with no delay, called when the cover's fade has ended), and
that call opens the hold. If the call never comes the hold opens by itself after 2.5 s; a map
that is left before then compiles nothing. A map brought up without a cover opens the hold as
soon as it is shown. The focus on the level is finished before the cover fades, so the map the
compile now runs over is standing still.

Rollback: `?odysseyHoldRevealCompiles=0`.

**Measured** (the same build with the change and rolled back, three launches each on one kept
profile: `s4g-hold`, `s4g-off`; and with the world compiled under the cover instead,
`?odysseyDeferSeamCompiles=0`: `s4d-nodefer`). The page's own frames; "lost" is the time over one
frame's length in all gaps together.

| | Rolled back | With the hold | The world compiled under the cover |
|---|---|---|---|
| Map live, ms after the click | 2,059-2,107 | 2,085-2,164 | 2,683-2,847 |
| The fade (0.87 s): frames of 209 | 47-56 | 179-184 | 190-197 |
| gaps over 20 ms / over 50 ms | 13-17 / 2 | 2-4 / 0 | 2 / 0 |
| worst gap, ms | 58-79 | 29-33 | 29-33 |
| lost, ms | 626-655 | 92-100 | 62-75 |
| The two seconds after it: frames of 480 | 390-409 | 270-286 | 383-405 |
| gaps over 20 ms / over 50 ms | 2-7 / 0 | 17-19 / 2-3 | 4-7 / 0 |
| worst gap, ms | 34-38 | 54-63 | 33-46 |
| lost, ms | 246-313 | 742-792 | 242-337 |

**What it is and is not.** The hold does not remove the late frames: it moves them. The fade
runs clean and the same work then costs the standing map its first 0.5-0.6 s (the sum of the two
"lost" rows is about 0.9 s either way). The reason to take it is where they land: in a fade every
pixel of the screen changes with every frame and a stepped fade shows; on a map at rest only the
clouds and the water move. The load is the same length.

On the display (`s4i-trace-hold` against `s4b`): no presented gap over 15 ms in the fade, where
there were twelve of 20-60 ms; after the cover has gone, four of 29-62 ms and about nine of
12-23 ms within 0.6 s.

**The owner's choice.** The third column removes the late frames altogether, for 0.6 s more
under the cover: nothing is left to compile when the map goes live. It is one switch today
(`?odysseyDeferSeamCompiles=0`) and one line to make the default. Kept as it is because the plan's
bar for the load (§11) is the other way; with the shader cache working (next section) the same
choice costs 0.4 s and lands at today's load.

**Found on the way, not done.**

- *The cover itself stops just before it fades.* The post chain's nine pipelines are created
  synchronously in the warm-up's first frame, 0.1-0.3 s before the map goes live: on the display
  one stop of 108 ms and three of 27-36 ms, under the cover, whose own animation they stop. The
  plan's first item for this step: done in the third part below.
- *Two seconds after the map goes live*, with or without the change: three or four gaps of
  21-33 ms as the background loading begins (its timer is 1.8 s), and one of 33-42 ms where the
  next orb's device is made (third part of step 3).
- *A first launch* was not measured with the change: its compiles are of another size (the
  driver's own cache is empty too).

**To read it again:** `bash tools/queue-b1.sh ody-step4a <profile> <run> --fps=240 --quality=High
--phases=start --startTail=6000 --series=start` (add `--query=odysseyHoldRevealCompiles=0` for the
rollback, `--query=odysseyDeferSeamCompiles=0` for the third column), read with `node
tools/ody-start.mjs runs/<run>...`: per launch the spans of the load, the pipelines created
synchronously, and the page's frames under the cover, in the fade and in the two seconds after.
`queue-b1.sh` keeps the profile between runs where `queue-a8.sh` copies a fresh one: launch it
once before the runs that count. A trace: `--startTail=2500 --trace=start
--traceBufferKb=600000`, then `tools/trace-presented.mjs` for the display's frames and
`tools/trace-window-tasks.mjs <trace> --from=<ms> --to=<ms> --min=7 --kids=4
--threads=CrGpuMain|CrRendererMain` for what each long task spent its time in.

### What a repeat launch pays: the browser's shader cache holds 6 MiB

**The fact.** The browser keeps the compiled form of every WebGPU shader (the driver compiler's
output, which is the slow part of a pipeline) in a cache of its own, in the profile. That cache
is 6 MiB, in memory and on disk, and the Odyssey map alone sends it 318 shader modules, 2.5 MB of
WGSL. Read from the browser's source for the version the game ships (Electron 44.9.3) and then
measured:

- The game sends the same shaders at every launch: the 318 modules of two launches compared byte
  for byte (`s4c-shaders`), 317 distinct, 2,512,833 characters, identical.
- At start the browser pushes every stored entry through the 6 MiB memory cache, least recently
  used out first, and a miss in memory is a miss: the disk is not asked again. What survives
  depends on the order the entries come off the disk, which is why the first launch on a fresh
  copy of a profile is fast and every later one slow.
- A trace of a repeat launch counts it: about 260 of the map's 300 shader stages are compiled
  again by the driver's compiler (8 s of worker-thread time across the cores), 29-33 are found
  in the cache, and 680 compiled blobs are sent back to be stored again.

**What it costs** (240 Hz, High, kept profiles; the size lifted to 256 MiB for the comparison,
the game's code unchanged: `s9a-launcher`, and loaded from files as the packaged game is,
`f1a-file` against `f2a-file-launcher`):

| | 6 MiB, as shipped | 256 MiB |
|---|---|---|
| Map live, ms after the click | 2,059-2,204 | 1,685-1,780 |
| compiles | 830-898 | 552-585 |
| warm-up | 172-219 | 55-60 |
| The fade, rolled back: gaps over 20 ms / worst | 13-19 / 58-92 ms | 8-13 / 33-42 ms |

A repeat launch's load is 0.4 s shorter with the cache working, and the first frames after it
lighter, because pipelines come back from the cache in a millisecond instead of being compiled.
Every theme's build very likely pays the same way; that was not measured. The whole cache of a
bench profile after two days of sessions is 75 MB.

**The same three choices with the cache working** (`s9b-cache-hold`, `s9b-cache-off`,
`s9b-cache-nodefer`, three launches each):

| | Rolled back | With the hold | The world compiled under the cover |
|---|---|---|---|
| Map live, ms after the click | 1,661-1,693 | 1,659-1,666 | 2,056-2,122 |
| The fade: frames of 209 | 92-110 | 180-188 | 194-200 |
| gaps over 20 ms / worst gap, ms | 9-11 / 33-42 | 2-3 / 25-29 | 0-1 / 13-33 |
| lost, ms | 437-475 | 67-92 | 17-50 |
| The two seconds after it: frames of 480 | 401-410 | 318-330 | 400-405 |
| gaps over 20 ms / worst gap, ms | 4 / 33-37 | 10-13 / 33-42 | 4-5 / 37-42 |
| lost, ms | 233-267 | 546-596 | 250-262 |

**Why it is not lifted here.** The size has a command-line switch, but the browser does not pass
it on to the GPU process, where the memory cache lives: set in the app alone it changes nothing
that lasts (measured: `s5a-cache256`, `s6b-switch-check`). The one way found that reaches the GPU process without
unsandboxing it is a second switch meant for debugging. Whether the game should start with it is
a decision of its own, so it is a change of its own: the next part.

**For every number on this page:** a load measured on a freshly copied profile is the fast case.
Quote a kept profile for "a repeat launch", and compare like with like.

### Step 4, second part: a shader cache the size of the game

**What changed.** `electron/gpu-shader-cache.js`, called from `electron/main.js` once the game
holds its single-instance lock. On Windows the game now starts with two switches of the browser:
the cache's size for the browser process (256 MiB), and the same size handed to the GPU process
through the browser's launcher prefix, which is put in front of the GPU process's command line.
Given the game's own executable followed by the size switch, the GPU process starts as it always
does (the same binary, the same sandbox: its command line carried no sandbox switch in any run
below) and finds the size on its own command line.

**Why it needs a guard.** The prefix is split on spaces and a quoted path does not survive. Given
the packaged game's own path (`...\Serenity Blocks\Serenity Blocks.exe`) the GPU process cannot
be started, and the browser then ends the app: no window, no message. So:

- The launcher is one token or nothing: the executable's own path when it has no space in it,
  else its 8.3 short path (asked of Windows once, 30 ms, and kept), checked to exist and to be
  the same file. Where a drive keeps no short names the cache stays as the browser ships it.
- Every launch writes "pending" to `gpu-shader-cache.json` in the user's data folder before it
  sets the switches, and "ok" five seconds after the game's page has loaded or when the game
  quits in the ordinary way. A launch that finds "pending" knows the one before it died at
  start: it starts without the launcher and writes "failed", and so does every launch after it,
  for that executable and that Electron version. A GPU process the browser reports as unable to
  start writes "failed" at once.
- Nothing is set off Windows, in a second instance, with `SERENITY_SHADER_CACHE=0` in the
  environment, or when somebody has put a launcher on the command line themselves. If the state
  file cannot be written, nothing is set.

**Checked in the real app** (the game's own `electron/main.js` on throwaway profiles, the GPU
process's command line read from Windows while it ran):

| Case | Outcome |
|---|---|
| The development Electron (no space in its path), two launches | set; the GPU process carries the switch; "ok" |
| The same, killed 1.5 s after it started | "pending" is left; the next launch starts without the launcher and writes "failed"; the one after it stays so |
| `SERENITY_SHADER_CACHE=0` | nothing set, nothing written |
| Electron in a folder with spaces and brackets, two launches | set through the short path; "ok" |
| A packaged-style copy, `...\pkg test (x86)\Serenity Blocks\Serenity Blocks.exe`, the game loaded from its files, three launches | set through the short path; the GPU process carries the switch; "ok" |
| A launcher that cannot be started, put on the command line by hand | the browser reports the GPU process as "launch-failed" nine times and ends the app (exit 0x80000003); the reports reach the game's main process before the end |

The packaged-style copy is the stock Electron binary under the game's name, with the game's own
main process and files beside it: Windows' application control on this machine refuses a newly
built unsigned executable. A launch of an installer's build is the check still owed.

**Measured.** The tables of the section before this one are this change, with the switches given
on the probe's command line there and by the game's own start here.

A theme's build gains too. Four orbs entered, four launches each (`t1-orbs-default`,
`t1-orbs-cache`): three of the themes were built behind the map before the click either way
(sixth part of step 3) and their entries are the same length. Moonlit Greenhouse, the heaviest,
still builds under its gate: the gate stands shut 0.37-0.41 s with the large cache against
0.54-0.74 s, and play begins 2.65-2.68 s after the click against 2.78-3.01 s.

Memory, one launch each to the resting map: the GPU process's largest working set 526 MB with
the large cache against 722 MB, its private bytes 2.05 GB against 2.28. Fewer shaders are
compiled, which is where a GPU process's memory peaks. The browser hands the stored entries to
the GPU process at start and it keeps them in memory: at most the 256 MiB, 75-88 MB in the bench
profiles.

**What it costs, and what is not known.**

- It is a debugging switch of the browser, used for something it was not made for. A later
  Electron may drop it or split it differently; the state is kept per Electron version, so a new
  version proves itself again on its first launch.
- The worst a machine it was not tried on can see: one launch that does not start, then the game
  as it is today.
- A game that is killed, crashes or loses power in its first seconds, before "ok" is written,
  gives the launcher up for that version though nothing was wrong with it. Deleting
  `gpu-shader-cache.json` lets it try again.
- Where the game's path has a space in it (every installed copy), the GPU process runs under the
  executable's short name: `SERENI~1.EXE` in Task Manager's details, and to anything that finds
  a process by its name (a driver's profile, a setting made for the game in Windows' graphics
  settings). The game asks for the fast GPU itself, so that choice does not hang on it.
- Up to 256 MiB of disk in the user's data folder in place of 6.
- Tried on one machine (Windows 11, an NVIDIA GPU) and one Electron (44.9.3). Not on AMD or
  Intel graphics, not from an installer's build, not started by Steam, not on a drive without
  short names (the code leaves the cache alone there; that path is covered by unit tests only).

Rollback: `SERENITY_SHADER_CACHE=0` for one machine; for the game, the one call in
`electron/main.js`.

**To read it again:** the load with and without it: `bash tools/queue-b1.sh ody-step4a <profile>
<run> --fps=240 --quality=High --phases=start --startTail=6000 --series=start`, with
`"--chromeSwitch=gpu-launcher=<electron.exe, no space in the path>
--gpu-disk-cache-size-kb=262144,gpu-disk-cache-size-kb=262144"` for the large cache (the probe
has its own main process, so the switches are given by hand), each on its own kept profile and
after one launch that does not count. Loaded from files as the packaged game is: `queue-f1.sh`,
and `queue-f2.sh <exe>` for an Electron in another folder. How many shaders a launch compiles:
a trace (`--trace=start --traceBufferKb=600000`), then `node --max-old-space-size=14000
tools/trace-count.mjs <trace.json> "--name=CompileShaderDXC|DawnCachingInterface::CacheHit|
GpuHostImpl::StoreBlobToDisk"`. The probe logs `gpu sandboxed=... inProcess=...` for every run.

### Step 4, third part: the post chain is compiled beside the warm-up

**What it was.** When the load's compiles are done the board draws the journey once under the
cover (the warm-up), so that the live map meets nothing for the first time. Those are also the
first frames drawn through the post chain, and its own full-screen quads are in no compile before
them: the bloom's five passes and four variants of the output pass, nine pipelines, each created
synchronously in the frame that met it, 0.1-0.26 s before the map goes live. A pipeline created
that way is compiled on the GPU process's main thread, which presents the display too: one stop
of 108 ms and three of 27-36 ms on the display (`s4i-trace-hold`), in the cover's last quarter
second, and the cover's own animation stands still for them.

**What changed.** `OdysseyBoardController._beginCoveredWarmPipelines` and
`_endCoveredWarmPipelines`, round the warm-up, and a session option `quadsOnly` in
`src/rendering/async-render-pipelines.js`. For the length of the warm-up a quad of the post chain
asks for its pipeline asynchronously: the frame skips that quad's draw and goes on, and the nine
compile side by side, off the GPU thread. Nobody sees a frame without them: the cover is up. When
the warm-up has drawn its frames the load waits for what is still compiling (24-35 ms in every
run; 1.5 s at most, and a composite still missing then is created at once, as it always was), and
the session ends before the map goes live.

Scene objects are left out on purpose. The warm-up is there to give each of them its whole first
draw, the pipeline and the uploads together, and a skipped draw would leave that to the live map.

Rollback: `?odysseyWarmPipelinesAsync=0`.

**Measured** (240 Hz, High; the same build with the change and rolled back, turn and turn about
on one kept profile, three launches each: `w5-async`, `w5-sync`; a first launch on a new profile,
two each: `w5-first-async`, `w5-first-sync`; and with the large cache of the second part, three
each: `w4-async-cache`, `w4-sync-cache`):

| | Rolled back | With the change |
|---|---|---|
| **A repeat launch, the cache as the browser ships it** | | |
| Map live, ms after the click | 2,065-2,126 | 1,984-1,999 |
| the warm-up | 177 | 95-96 |
| pipelines created synchronously in the load | 9 | 0 |
| **A first launch** | | |
| Map live, ms after the click | 2,879-2,904 | 2,624-2,779 |
| the warm-up | 177-196 | 103-105 |
| pipelines created synchronously in the load | 9 | 0 |
| **A repeat launch, the cache at 256 MiB** | | |
| Map live, ms after the click | 1,647-1,710 | 1,670-1,754 |
| the warm-up | 56-65 | 53-72 |

Of a first launch's difference only the warm-up's 0.08 s is this change: the rest is the world's
bake, which ran 1,249-1,373 ms across the four launches.

On the display, from the click to 0.3 s after the map is live (2.4 s; `w4-trace-async` against
`s4i-trace-hold`, the cache as shipped):

| | Before | After |
|---|---|---|
| Frames presented, of 576 | 463 | 501 |
| Gaps over 20 ms, ms (at ms after the click) | 118 (87), 33 (205), 38 (975), 24 (1,550), **108 (1,839), 35 (1,947), 36 (1,984), 27 (2,059)** | 103 (90), 36 (253), 35 (1,203), 22 (1,661), 24 (1,951), 22 (2,103) |
| The map goes live at | 2,075 | 2,093 |

The four stops before the map goes live are gone. What the display still shows under the cover
is one stop of 0.1 s in the first tenth of a second after the click (the mode starting) and four
or five of 22-38 ms across the two seconds of the load. The page's own frames stop for far longer
under the cover (one gap of 330-350 ms where the world is built, in every launch), and the
display does not: the cover's animation is the compositor's.

**What it is and is not.**

- With the cache as the browser ships it the load is 0.08 s shorter and the cover no longer
  stops just before it fades. That is every first launch, every launch after an update of the
  game or the driver, and every machine where the second part is off (not Windows, or its guard
  has given the launcher up).
- With the large cache working there is nothing to gain: the nine pipelines come back from the
  cache in a millisecond each, and the two columns are the same load.
- The fade and the two seconds after it are unchanged (the fade 181-184 frames of 209 with the
  change and 185-186 without; the two seconds 274-286 and 279-283).
- The picture is unchanged: the map after the load, captured with the change and rolled back
  (`w4-shot-async`, `w4-shot-sync`), has the same bloom and the same composite, and no run logged
  a console error.

**To read it again:** `bash tools/queue-b1.sh ody-step4d <profile> <run> --fps=240 --quality=High
--phases=start --startTail=6000 --series=start` (add `--query=odysseyWarmPipelinesAsync=0` for the
rollback; a profile name that does not exist yet is a first launch), read with `node
tools/ody-start.mjs runs/<run>...`: "pipelines sync" is the count, with the time of each. The
display: a trace as in the first part, then `node --max-old-space-size=14000
tools/trace-presented.mjs runs/<run>/start.trace.json --from=0 --to=2400
"--name=^Display::DrawAndSwap$" --gap=20`. A capture of the map: `--phases=start,orb --orbs=3
--play=1500 --startTail=2500 --charmShots=1 --fps=60` (the map is captured as the orb phase begins).

### Step 4, fourth part: the sea builds one shader for its two passes

**What it was.** The largest shader in the game is the sea's surface: 145 KB of WGSL. The sea is
transparent and two-sided, and three draws such a material in two passes, its back faces and then
its front faces, so that where the surface folds over itself the far side is laid down before the
near one. Three's `frontFacing` node writes the constant `false` into the shader of the back-face
pass and the rasteriser's bit into the other's, so the two passes' fragment shaders differ by one
word, and three keeps one shader module for each text: the sea's 145 KB were sent, parsed and
checked twice. A module is created on the GPU process's main thread, which presents the display
too, and the sea's two are in the compile that follows the cover (first part): two stops of
43 ms back to back on the standing map, 0.4 s after the cover has gone (`w9-trace-two`).

**What changed.** `src/rendering/odyssey/world/raster-front-facing.js`, read by the sea's
`faceUnder` in `odyssey-world-renderer.js`. The sea reads the rasteriser's bit in both passes and
turns it over in the back-face pass with a uniform, which three sets before each pass's draw (each
pass is a render object of its own, with its own uniform buffer). The text is then the same in
both passes and three shares one module between them. The sea is drawn in two passes as before,
by two pipelines as before.

Rollback: `?odysseySeaTwoShaders=1`.

**A fault on the way, caught before anything was committed.** The first cut read the bit as it
is in both passes, on the reasoning that a pass which draws only back faces reads `false` there.
It does not. Three draws a back-face pass by naming the other winding the front (`frontFace` in
the pipeline; the same call on WebGL2) and culling what is then the back, so the bit is `true`
for every fragment that pass draws; three's own node hides this behind its constant. The unit
test of that cut (the same text in both passes) passed, the captures from above the sea and of
the seabed were right, and the capture from under the sea looking up at it (orb 10) showed the
underside shaded as the top: blue water with foam where the pale ceiling belongs. The numbers of
that cut (`w6`, `w7`) are not used here. Checked since, three ways:

- *Three's behaviour is pinned.* `tests/unit/odyssey-sea-one-shader.test.js` reads three's own
  lines that set the winding, the cull and the constant, on both backends: an upgrade of three
  that changes them fails there, and says why.
- *Exactly, on the real GPU, outside the game* (`bench-runs\odyssey-2026-12\face-check\`): a
  plate, and a ball at half opacity, plain and mirrored, seen from the front and from behind,
  drawn in two passes, in a forced single pass, as back faces only, as front faces only and
  opaque two-sided: 40 combinations. Three's node and the new one give the same pixel in
  40 of 40 on WebGPU and in 40 of 40 on the WebGL2 backend; the first cut differs in 12 on
  each, so the check does tell them apart. On WebGPU the two-pass material creates one fragment
  module with the new node and two with three's.
- *In the game.* The map captured under the sea looking up (orb 10), above it (orb 11) and at
  orb 8, with the change and rolled back (`w8-shots-one`, `w8-shots-two`): the same picture, and
  no error in either log.

**Measured** (240 Hz, High; one build, `ody-step4f`, with the change and rolled back, turn and
turn about on one kept profile, three launches each: `w9-one`, `w9-two`; a first launch on a new
profile, two each: `w9-first-one`, `w9-first-two`; with the large cache of the second part,
seven launches in a row each: `w14-one-row`, `w14-two-row`; a trace of each: `w9-trace`,
`w11-trace-cache`; the shaders of a launch: `w9-shaders`):

| | Rolled back | With the change |
|---|---|---|
| Shader modules created in a launch | 361 | 360 |
| WGSL sent to the GPU process, characters | 2,689,947 | 2,544,869 |
| **A repeat launch, the cache as the browser ships it** | | |
| Module creations of 15 ms or more after the cover, ms on the GPU thread | 24, **43, 43**, 16, 20, 26 | 24, **46**, 20, 22, 27 |
| the same, in all | 172 | 139 |
| The two seconds after the fade: frames, of 480 | 275-283 | 284-294 |
| time lost to late frames, ms | 758-775 | 675-733 |
| gaps over 20 ms; the worst, ms | 19; 58-62 | 14-19; 58-67 |
| Map live, ms after the click | 1,991-2,035 | 2,003-2,052 |
| **A first launch** | | |
| The two seconds after the fade: frames, of 480 | 209, 224 | 231, 231 |
| time lost to late frames, ms | 938, 1,046 | 929, 938 |
| Map live, ms after the click | 2,820-2,839 | 2,784-2,790 |
| **A repeat launch, the cache at 256 MiB** | | |
| Module creations of 2 ms or more on the GPU thread, anywhere in the launch | none | none |
| The two seconds after the fade: frames, of 480 | 315-333 | 319-334 |
| time lost to late frames, ms | 533-633 | 529-600 |
| gaps over 20 ms; the worst, ms | 9-14; 33-42 | 8-12; 34-46 |
| Map live, ms after the click | 1,648-1,709 | 1,617-1,738 |

The map's GPU time a frame, at rest with the sea in view (`w10-gpu`, three launches each, by
timestamp query, pixel ratio 1.25):

| The view | Rolled back: median, 95 % within, ms | With the change |
|---|---|---|
| Under the sea, looking up at it (orb 10) | 2.75, 2.95 | 2.75, 2.95 |
| Above the sea (orb 11) | 3.15, 3.34-3.41 | 3.15, 3.34-3.41 |
| At orb 6 | 1.25, 1.64-1.77 | 1.25, 1.77 |

**What it is and is not.**

- It takes one stop of 43-46 ms off the standing map, 0.4 s after the cover has gone, in a
  launch that compiles its shaders: a first launch, a launch after an update of the game or the
  driver, and every launch where the large cache of the second part is not at work (with the
  cache as the browser ships it, that is every launch). The page's own frames in those two
  seconds lose about 60 ms less (three launches each way).
- On the display, one trace each way (2.85-4.7 s after the click): the two stops of 42 and 43 ms
  are one of 49. The same pair of traces has more small gaps with the change than without (eleven
  over 20 ms against eight; 331 frames presented against 343), which one trace each cannot
  settle: the three untraced launches each way say the opposite.
- With the large cache at work there is nothing to gain, and that is the larger finding: there
  no module holds the GPU thread at all. Creating the sea's takes 43-46 ms without the cache and
  the longest creation of the whole launch takes 1.9 ms with it (`w11-trace-cache`: 274-317
  modules in 33-37 ms), so every module stop named in this part and in the first part's list is
  gone from a repeat launch by the second part alone.
- The load is not touched: the sea's shader is in the group compiled after the cover.
  With the large cache the launches were first run turn and turn about, as everywhere else in
  this record, and there the change's went live later: 1,619-1,772 ms against 1,613-1,704 over
  fourteen pairs (`w9-cache`, `w11-cache`, `w12-cache`), 48 ms in the mean, whichever of the
  two came first in the pair. It is not the change: launched seven times in a row each, the
  two are the same (the table: means 1,682 and 1,678), and so is the change against itself
  with a parameter that nothing reads (`w13-plain`, `w13-dummy`, six each: 1,623-1,683 and
  1,615-1,691). Why a launch that follows the other variant on that profile is the later one,
  and only one way round, was not found. A player's launches are in a row.
- A frame costs the GPU what it did. The sea's top and its underside were already behind their
  own run-time switches (the eye's depth), and the face only chooses between them.
- The sea is still the largest module, and it is created once: 46 ms. After it the ground
  (118 KB, 24-37 ms from trace to trace), the two cloud layers (74 KB each, 16-23 ms) and, 2.3 s
  after the map is live, the fold of chapter 7 (106 KB, 26-28 ms). Their size is not repetition
  that a tidier build would remove: of each text 8-11 % is an expression written a second time
  (0.2 % of the fold's), and they compress like any code (to 16-17 %). What is left for them is
  when they are made: the owner's choice of the first part, or the cache of the second.

**Found on the way.** At rest with the timestamp queries on, the map costs the GPU 3.15 ms a
frame at orb 11 and 2.75 ms at orb 10: both over the 2.5 ms that step 7 proposes as its bar, on a
stretch (0.13-0.16 of the path) that the audit's table, read while travelling, has at 1.5-2.2. An
orb's own view is not the travelling camera's: step 7 should read the orbs at rest too.

**To read it again:** `bash tools/queue-b1.sh ody-step4f <profile> <run> --fps=240 --quality=High
--phases=start --startTail=6000 --series=start` (add `--query=odysseySeaTwoShaders=1` for the
rollback), read with `node tools/ody-start.mjs runs/<run>...`. The modules of a launch:
`--shaderHashes=1` writes `shaders.json` (time, label, size and hash of each). The GPU thread: a
trace as in the first part, then `node --max-old-space-size=14000 tools/trace-slices.mjs
runs/<run>/start.trace.json "--name=APICreateShaderModule" --thread=CrGpuMain --min=15`. The GPU
time at rest: `--gpu=1 --phases=start,jump,idle --jumps=10 --idle=8000`. The sea from both sides:
`--fps=60 --phases=start,orb --orbs=8,10,11 --pick=2500 --pickShot=1 --play=300 --startTail=1500`
writes `pick-orb<N>-end.png`: orb 10 looks up at the underside, orb 11 down at the top, and a
change that depends on the face needs both. The exact check: from the work tree, `node
scripts/run-electron.mjs <face-check>/main.mjs "--tree=<work tree>" "--out=<face-check>/result.json"`
(add `"--webgl=1"` for the WebGL2 backend), then `node <face-check>/read.mjs
<face-check>/result.json`.

### Step 5, first part: the herds' steps are planned off the page's thread

**What it was.** The first travel of a session through chapters 1 to 3 (0 to 0.2 of the path in
24 s, after ten seconds of rest) missed 21-29 refreshes, most of them in two places: 9-14 at the
dive into chapter 2 (0.04-0.06 of the path, the worst frame 54-67 ms) and 6-10 at chapter 3's first
sight (0.14-0.16, the worst 17-25 ms). The shader cache makes no difference to either (the same
with 6 MiB and with 256), no pipeline is built on the frame, and the frames themselves are short
(3-5 ms of work): something else holds the page's thread.

A trace and a CPU profile of each place (`x2-*`) name it: the hoofed animals' **footfall plans**.
A plan walks an animal through its whole loop, five minutes of hoof steps (`planFootfalls` in
`odyssey-horse-band.js` and `odyssey-deer-herd.js`): 12-27 ms for each of the seven wild horses,
6-14 ms for each of the five red deer, 8-11 ms for each of the four ibex. The herds load as the
camera comes within 0.03 of their window, which is 0.05 of the path for the horses and the deer
and 0.149 for the ibex: exactly the two places. The loaders planned one animal a task "so
planning never holds a frame", but the tasks ran back to back: at the dive twelve tasks of
7-41 ms, 245 ms of work in 0.3 s, and the page showed frames of 33, 67, 50, 33, 33, 21, 29 and
25 ms while it did.

**What changed.** The plans are made in a Worker (`composition/odyssey-footfall-plans.js`). A
herd's schedules are built from its config alone and a plan reads, of the model, only where each
foot stands under the body, so the worker is sent the config and those offsets, builds the same
herd and plans the same steps (`odyssey-footfall-plan-core.js`; 27 KB of pure math, no renderer).
Each plan comes back as it is done and is put on the page's own animal. The page's thread is the
fallback, one animal a task as before: where there is no Worker, where it fails to start or stops
answering (ten seconds), and for any animal whose plan did not come back.
`?odysseyFootfallsOnMain=1` plans on the page as before.

**Measured** (build `ody-step5a`, the 256 MiB cache, three launches each in turn; the page's own
frame series, missed refreshes / worst frame in ms):

| | The whole travel | The dive (0.04-0.06) | Chapter 3's first sight (0.14-0.16) | Frames drawn |
|---|---|---|---|---|
| Before (main, `ody-step4f`) | 25, 25 / 67, 54 | 14, 10 / 67, 54 | 6, 10 / 21, 21 | 5,958, 5,970 |
| Plans on the page (the switch) | 27, 23, 23 / 58, 58, 63 | 12, 11, 11 / 58, 58, 63 | 6, 6, 5 / 21, 25, 21 | 5,977, 5,988, 5,977 |
| Plans in the worker | **7, 9, 9 / 21, 25, 25** | **1, 3, 1** / 21, 25, 25 | **1, 2, 2 / 12, 13, 13** | 6,070, 6,069, 6,051 |

In the 3 s window round the dive (`x4-trace-dive` against `x2-trace-dive`), the eight frames of
21-67 ms are gone: five frames of 12-17 ms are left, three of them where the herds' materials are
compiled.

**Checked.** The job gives the page's own plans for every herd the game has (the wild horses, the
red deer, the tarn's deer and the ibex: every step of every hoof equal, through a structured clone
each way), and the page ends with a plan on every animal whatever the worker does (it fails, fails
part of the way, says it failed, answers for another herd, never answers): 19 tests,
`tests/unit/odyssey-footfall-plans.test.js`. Found by the first of them before anything ran in the
game: the tarn deer's config carries a function (the distance to the water, which only the pose
reads) and a function cannot be sent, so that herd would have fallen back to the page without a
word. A config is sent as data, without its functions. Captures at the orbs that look at the
animals (15 and 17: the horses and the deer; 25: the ibex), plans from the worker and from the
page: the herds stand and walk the same (`x6-shots-*`).

**What is left on this stretch, each named:**

- **The clouds' shadows, the worst frame left (21-29 ms, in every run, at 0.0475 of the path).**
  The picture of the clouds' shadows (`world/odyssey-cloud-shadows.js`) is first drawn in the first
  frame that draws the world, whole, and that frame also worked out the footprint of every cloud
  that throws a shadow, two facings each (`cloudFootprint`, 0.15 ms each, 11-14 ms of the frame in
  the profile `x5-prof-pre`). **Done in the second part, below:** the footprints are worked out
  ahead, one a frame, and the first picture only stamps.
- **The herds' materials are compiled live** a few seconds after they load: three or four frames
  of 12-21 ms (26-35 new buffers, 130-180 KB, three or four textures; about 40 ms of shader
  building on the page's thread in a tenth of a second).
- **At chapter 3's first sight:** one frame of 14-17 ms of which the wheel handler takes 13.7 in
  the profile (`shouldHandleWheelEvent`; the probe drives the travel with wheel events and a
  player's wheel pays the same: **read in the third part, below: the handler is not slow, it
  makes the browser style the whole page again, and that is gone**), the ibex's own load task
  (9.5 ms, 6.8 of it the tops of the rocks they perch on), and one frame that makes 83 buffers and
  58 bind groups (something drawn for the first time; 17 ms, and 18 ms on the display).

**A trap in the reading.** The display's swaps (`Display::DrawAndSwap`) keep their rhythm through
a stall of the page's thread: the compositor swaps the old picture again. The trace of the dive
before the change shows no gap over 13 ms on the display while the page drew nothing new for
67 ms. A stall of the page's thread is read from the page's own frame series (`--series=`); the
display's trace shows what the GPU side holds.

**To read it again:** the travel, `bash tools/queue-b1.sh ody-step5a p-s9 <run> --fps=240
--quality=High --phases=start,travel --from=0 --to=0.2 --travel=24000 --startTail=10000
--series=travel` with the large cache's switches (add `--query=odysseyFootfallsOnMain=1` for the
plans on the page); per stretch, `phases.travel.bins` of `feel.json`. One place: `--from=0.045
--to=0.07 --travel=3000` (the dive), `--from=0.14 --to=0.165` (chapter 3), `--from=0.03 --to=0.06
--travel=3600` (the clouds' shadows), each with `--trace=travel --traceBufferKb=600000` or
`--cpuprofile=travel`. The captures: `--fps=60 --phases=start,orb --orbs=15,17,25 --pick=9000
--pickShot=1 --play=300 --startTail=1500` writes `pick-orb<N>-end.png`.

### Step 5, second part: the clouds' shadows' footprints are worked out ahead

**What it was.** After the first part, the worst frame of a session's first travel through
chapters 1 to 3 was one frame of 21-29 ms at 0.0475 of the path, in every run. It is the first
frame that draws the world. The picture of the clouds' shadows
(`world/odyssey-cloud-shadows.js`: 192 × 192 cells, stamped with the footprint of every cloud
that throws a shadow) is drawn whole in that frame, and the frame also worked out every footprint
it stamps, two facings a cloud (`cloudFootprint`, 0.15 ms each): 11-14 ms of it in the profile
`x5-prof-pre`. After that frame a footprint is only worked out when a cloud is born with a shape
or a facing not yet seen.

**What changed.** The footprints are worked out ahead, one a frame, while the world is not drawn.
The board calls the world's `update` only while the world is drawn, so the world has a second,
small entry for the other frames (`warmWhileHidden(time)`): once the shapes' distance field has
landed it places the clouds for that moment (`place(time)` of `odyssey-clouds.js`, the placing
that `update` begins with, and nothing drawn) and asks the shadows for one missing footprint
(`warm(states)`). When none is missing it looks again every two seconds, for a cloud born since.
The first picture then finds its footprints made and only stamps. The world's own `update` does
the same on the climb back from space (late chapter 5, where the picture is not drawn either).
`?odysseyCloudShadowsCold=1` leaves every footprint to the frame that draws the picture, as
before.

**A first cut that did nothing, and why.** The first build (`ody-step5b`) warmed only in the
world's `update`, while `uClimb` is not 1, on the reading that "the climb" is the way up into
chapter 2. It is not: `uClimb` is the ascent out of chapter 5, and on the way into chapter 2 the
world's `update` is not called at all until the frame that draws it. Three launches each way
(`x7-*`) showed the same frame of 21-25 ms with it and without. Nothing of that build is quoted
below.

**Measured** (build `ody-step5c`, the 256 MiB cache, three launches each in turn; the page's own
frame series, missed refreshes / worst frame in ms; `x8-*`):

| | The whole travel | The dive (0.04-0.06) | Chapter 3's first sight (0.14-0.16) | Frames drawn |
|---|---|---|---|---|
| Footprints in the first picture's frame (the switch) | 6, 6, 8 / 25, 25, 29 | 1, 1, 1 / 25, 25, 29 | 3, 2, 2 / 17, 13, 17 | 6,075, 6,068, 6,066 |
| Footprints worked out ahead | **4, 5, 5 / 13, 13, 13** | **0, 0, 2 / 8, 8, 13** | 1, 1, 1 / 13, 13, 13 | 6,074, 6,077, 6,087 |

No frame of the travel is longer than 13 ms now (one missed refresh at 240 Hz at a time); from
the audit's 21-29 missed refreshes and a worst frame of 54-67 ms, the same travel misses 4-5.

**What it costs: nothing seen.** The footprints are worked out in the first seconds of the map,
0.15 ms a frame until they are done. The start series, three launches each (`x9-start-*`): live
after 1,626, 1,557 and 1,625 ms with it against 1,634, 1,628 and 1,579 without; the two seconds
after the cover's fade lose 438, 558 and 471 ms to late frames (359, 334 and 353 frames drawn)
against 508, 466 and 537 (344, 350 and 338).

**Checked.** The first picture is the same picture to the byte with the footprints worked out
ahead and without, and stamps the same number of cells; a call works out no more than it is asked
for; nothing is worked out before the shapes land, and what stood in for them is thrown away when
they do; placing the clouds gives the places `update` gives (three new tests and one widened in
`odyssey-clouds.test.js`). Captures at 0.05, 0.06, 0.1 and 0.2 of the path with it and without
(`x9-shots-*`): the shade on the mountain's slopes at 0.2 falls in the same places; consoles
clean.

**A trap in the bench.** The first launch of a new build on a profile bakes the world afresh:
`x8-warm-1` was live after 2,462 ms (the world's part 1,355 ms against about 300). It is the
build's first launch, not the change: the other five launches are live after 1,639-1,700 ms.

**What is left on this stretch** is what the first part named, less the clouds' shadows: the
herds' materials compiled live (with this build the travel's worst frame is 13 ms, so they cost a
missed refresh each and no more), and at chapter 3's first sight the wheel handler's one slow
frame, the ibex's load task and the frame that makes 83 buffers.

**To read it again:** the first part's travel command on build `ody-step5c`, with
`--query=odysseyCloudShadowsCold=1` for the footprints in the first picture's frame; the start,
`--phases=start --startTail=6000 --series=start` read with `node tools/ody-start.mjs`; the
captures, `--fps=60 --phases=start,shots --shots=0.05,0.06,0.1,0.2 --shotSettle=2500
--startTail=1500`.

### Step 5, third part: the chapter's colours are worn by the header and the rail, not by the page

**What it was.** The "slow wheel handler" the first part left at chapter 3's first sight is not
slow. The map's header and the play rail's tray take the glass of the chapter the world is
showing, and the chapter was written on the page's root (`data-ody-chapter` on `<html>`, by
`src/ui/odyssey/odyssey-chapter-look.js`), where the stylesheet turns it into inherited custom
properties (`--ody-hue-rgb`, `--ody-glass-rgb` and five more, `public/styles/odyssey-shared.css`).
A property that changes on the root changes for every element of the document, so each time the
camera crossed a chapter's seam the browser styled the whole page again: **1,026 elements in
9.7-11.1 ms** (`UpdateLayoutTree`, in the traces of both seams). The wheel handler reads the map's
rectangle, which makes the browser do that pending work at once: that is its 13.7 ms in the
profile. On the page it is one frame of 12.5 ms among frames of 4, in the middle of a glide, at
every seam and every time it is crossed (not only a session's first). The same restyle was paid
when the chapter was taken off and put back under a gate, on the way into an orb and back.

**What changed.** The two that show the world's chapter wear it themselves: the map's overlay
(`#odyssey-board-overlay`: the header, the charm chip, the arrival card) and the play rail
(`#sb-play-rail`). `wearOdysseyChapter` writes the attribute on those two and never on the root,
and the tray's rule reads the rail's own attribute (`body #sb-play-rail[data-ody-chapter]`, the
weight the old rule had). Everything else that shows a chapter's colours already wore its own:
the orb card, the briefing, the chapter sheet, the outcome sheets, the navigator, the finale. A
wearer that is not in the page yet is dressed by the next call that finds it (the watch reads the
world's chapter every 0.3 s), and the header's own refresh dresses a newly built overlay at once,
so it cannot come up in the default night and then turn. There is no switch: nothing is drawn
differently.

**Measured** (build `ody-step6a` against today's main, `ody-step5c`; the 256 MiB cache, profile
`p-s9`; runs `y3-*` and `y4-*`). The restyle itself, in a trace of each seam's crossing:

| | Elements styled | Time |
|---|---|---|
| Main, as the header turns to chapter 2 | 1,026 | 11.1 ms |
| Main, to chapter 3 | 1,026 | 9.7 ms |
| Now, to chapter 2 | 142 | 1.7 ms |
| Now, to chapter 3 | 142 | 1.7 ms |

The page's own frames at those two moments of the first travel (0 to 0.2 of the path in 24 s;
the header turns 8.5 s in, at 0.071 of the path, and 17.8 s in, at 0.148). The longest frame
within 0.12 s of the moment, six launches each, ms:

| | To chapter 2 | To chapter 3 |
|---|---|---|
| Main | 12.5, 12.5, 12.5, 12.6, 12.4, 12.6 | 12.6, 12.5, 12.5, 12.5, 12.5, 12.5 |
| Now | **4.4, 4.3, 4.4, 4.3, 8.4, 4.3** | **8.4, 8.4, 4.4, 8.4, 4.3, 8.4** |

The three launches of the second part (`x8-warm-*`, the same code as main) read 12.5, 12.6, 12.5
and 12.6, 12.5, 12.5: a frame of 12.5 ms at each seam in nine launches of nine before, in none
of six after. Into chapter 2 the frame is on time in five launches of six. Into chapter 3 a
frame of 8.4 ms is left in four launches of six, one refresh missed: the
restyle's 1.7 ms falls on a frame that already carries 3-4 ms of work on the page's thread,
against the 4.2 ms a refresh gives.

**The whole travel's count does not show it, and the tables above it were loosely named.** The
first two parts' tables count frames longer than 11.4 ms (two refreshes or more missed at 240 Hz)
and call them missed refreshes; a frame of 8.3 ms, one refresh missed, is not in that count. By
both counts the whole travel is the same with the change and without. Frames over 11.4 ms: 5, 10,
5, 4, 7 and 7 on main (4, 5 and 5 in the second part's launches) and 4, 11, 6, 6, 5 and 1 now.
Frames over 6.3 ms: 16, 34, 22, 16, 36 and 25 on main (41, 37 and 27) and 32, 39, 28, 38, 31 and
15 now. What rules the count comes in some launches and not in others: runs of frames of 8.3 ms,
one refresh missed each, where the frame's own work leaves a 240 Hz refresh no room. The longest
is between 0.12 and 0.14 of the path, as the meadow comes into view: 25 and 17 frames over
6.3 ms in two launches of the new build, 19 in one of main's, 7 or fewer in the other twelve.
For half a second there the frame's work on the page's thread is 2.8-3.5 ms at the median and
3.3-4.9 ms at the 90th percentile (1.5 ms in chapter 1 and 2.0 in chapter 2; 1,200 buffer writes
a frame against 140 and 300). Shorter runs of six to nine frames come at 0.03 of the path
and near 0.2: five in the new build's six launches, none in main's six of the
same sitting, three in main's three of the second part. Nothing in the change runs at those
places (it writes to the page only when the chapter turns), and
main's own launches differ as much between its two sittings; fifteen launches do not settle
whether the builds differ there. **The meadow's frame is the next thing to read on this
stretch.** The claim of this part is the two moments, the same in every launch, and the traces.

**Checked.** Captures at 0.02, 0.1, 0.2 and 0.45 of the path, in four chapters, with the change
and without (`y3-shots-*`): the header's night, the charm chip and the tray have the same colour
to half a level of 255 in each (ember, deep sea, bottle green, violet), and the orb card keeps
its own chapter's. Consoles clean. Tests: the wearers and nothing else are written, the root
never; a wearer that comes into the page later is dressed; an overlay built under a running watch
is dressed at once (`tests/unit/odyssey-chapter-look-ui.test.js`, eight tests); the stylesheet
has no rule left on the root's chapter (`odyssey-chapter-looks.test.js`).

**What is left on this stretch, each named:**

- **The meadow's frame at 240 Hz** (above): 1,200 buffer writes a frame at 0.12-0.14 of the path.
  **Read in the fourth part, below: the writes are a quarter of what they were and the frame's
  work a tenth less; the runs of late frames there are the page's major collections, which come
  at no fixed place.**
- **The herds' materials, compiled live** a few seconds after they load: 35-47 new buffers in a
  frame, 17 + 13 + 13 ms in one trace and 29 ms in one frame in another (`y3-trace-dive-*`).
- **A task of 8 ms on the page's thread 0.65 s after the header turns to chapter 3** (a promise's
  continuation, `RunMicrotasks` 7.5-7.9 ms in both traces; probably the ibex's load task the first
  part's profile named, most of it the tops of the rocks they perch on: not confirmed in these
  traces): a frame of 12.5 ms, or two of 8.4.
- **The clouds' shadows' first picture**, which still stamps in one frame: 11-14 ms of work at
  0.0475 of the path, a frame of 12.5 ms in four launches of nine and of 8.4 ms in the other five.

**To read it again:** the seam, `--from=0.045 --to=0.07 --travel=3000` and `--from=0.14
--to=0.165` with `--trace=travel --traceBufferKb=600000`, then `node --max-old-space-size=14000
tools/session-1210/trace-restyles.mjs <run>/travel.trace.json` (every style recalculation of a
millisecond or of 100 elements). The travel, the first part's command, read with
`node tools/session-1210/travel-seams.mjs <runs> --at=5.7,8.5,17.8,18.45 --within=0.12` (frames
over 6.3 and over 11.4 ms per stretch, and the longest frame round each moment). The captures,
`--fps=60 --phases=start,shots --shots=0.02,0.1,0.2,0.45 --shotSettle=3000 --startTail=1500`.

### Step 5, fourth part: the world's shared values are uploaded once a render, not once an object

The third part named the meadow's frame as the next thing to read: three times chapter 1's
buffer writes, and the heaviest frame of the map on the page's thread.

**What the writes were.** A tally of every `writeBuffer` over the meadow (0.13 to 0.15 of the
path; `tools/ody-feel24.mjs --wbTally=1` records each write's buffer, offset and length): 919
writes a frame into 212 buffers. 574 of the 919 went into one material's per-object block of
uniforms (464 bytes): some 46 objects of that material are drawn, and each object's block was
written again every frame in about twelve pieces of 4 to 12 bytes.

**Why.** A TSL `uniform()` belongs to three's *object* group: a block for each drawn object,
compared and uploaded object by object, every frame. The world renderer declares 73 values that
the whole world reads alike (the sun's direction, the sky's and the mists' colours, the clock,
the centre of the ground's detail), and on a travel a dozen of them change every frame. So every
object of every world material uploaded the same dozen changes into a block of its own.

**The change.** `world/odyssey-world-uniform.js`: `worldUniform(value)` is
`uniform(value).setGroup(renderGroup)`, and the world renderer's 73 declarations use it. three's
render group is the block the camera's matrices already live in: one block for the objects of a
render (one for every set of such values that some material reads), compared and uploaded once a
render call. The values and the shaders' arithmetic are the same. A value an object sets for
itself stays a plain `uniform()` (the swimmers' phases in `composition/odyssey-ocean-visitors.js`,
`world/raster-front-facing.js`, the level nodes' fog): nothing in `src/rendering/odyssey` sets a
world value from `onObjectUpdate` or `onBeforeRender`, which is what the shared block requires.
Read in three r187 before relying on it: a shared block is keyed by the set of uniforms it holds
(sorted by node id, hashed to 53 bits), the shader's struct is written after that sort, so the
declaration and the packed buffer agree on both backends; it is cloned for each render context;
and it is refreshed when the group's version moves, which three does once a render call.

**Measured.** The travel from 0 to 0.2 of the path in 24 s at 240 Hz on High, six launches a
build in two sittings (main's code, the change, main's code, the change: `y6-travel-*`,
`y8-travel-*`), and the climb from 0.2 to 0.62 in 50 s, two launches a build (`y6-long-*`). The
frame's work is the frame callback's time on the page's thread, which the probe records in
tenths of a millisecond.

| Stretch | Buffer writes a frame | Frame's work, median, ms | 90th percentile, ms |
|---|---|---|---|
| Lava (0-5 s) | 136-137, now 136-138 | 1.5, 1.5, 1.5, 1.5, 1.6, 1.6, now 1.6 six times | 2.0-2.1, now 2.0-2.2 |
| Sea (6-13 s) | 262, now 241 | 1.9 four times, 2.0, 2.0, now 2.0 five times, 2.1 | 2.5, now 2.5-2.6 |
| **Meadow (15-24 s)** | **890, now 230** | **2.5, 2.4, 2.6, 2.4, 2.6, 2.6, now 2.4, 2.3, 2.3, 2.3, 2.4, 2.3** | **3.0-3.3, now 2.9-3.0** |
| Climb, first 10 s | 883, now 235 | 2.6, 2.6, now 2.3, 2.3 | 3.1-3.2, now 2.8-2.9 |
| Climb, 10-20 s | 781, now 262-264 | 2.3, 2.3, now 2.1, 2.1 | 2.8-2.9, now 2.6 |
| Climb, 20-30 s | 545, now 269 | 1.9, 1.9, now 1.8, 1.8 | 2.4, now 2.3-2.4 |
| Climb, 30-40 s | 357, now 244 | 1.8, 1.7, now 1.7, 1.7 | 2.2, now 2.1-2.2 |
| Climb, 40-50 s | 255, now 222 | 1.7, 1.6, now 1.7, 1.6 | 2.1, now 2.1 |

Over the meadow and the first half of the climb the frame's work is 0.2-0.3 ms less, a tenth
of it. In the lava and the sea few objects read these values and nothing shows: the first
sitting read a tenth of a millisecond more with the change, the second read main's code at that
level in two launches of three, and the tallies there (one launch each) read a tenth less with
the change (lava 145 and 146 writes a frame, 1.7 and 1.6 ms; sea 293 and 276, 2.1 and 2.0 ms).
The meadow's tally, one launch each: 919 writes a frame into 212 buffers, now 263 into 150; the
frame's work under the tally's own wrapper 2.9 ms at the median and 3.5 at the 90th percentile,
now 2.5 and 3.0.

**What it does not change: the late frames.** Frames over 6.3 ms in the travel: 34, 20, 28, 29,
32 and 16 with main's code, 35, 22, 30, 35, 37 and 30 with the change. Over 11.4 ms: 6, 4, 4,
3, 7 and 1, and 3, 3, 4, 5, 9 and 1. The longest frame is 13 ms in ten launches and 17 ms in two
of the change's first sitting, at places already named: the clouds' shadows' stamping frame (the
third part's list) and a frame that makes eleven new buffers at 11.6 s. The runs of late
frames still come in some launches and not in others. Stretches of 0.02 of the path with
fourteen late frames or more: two in main's six launches (15 as the meadow comes into view, 17
in the sea), three in the change's six (14 in the sea, 23 and 26 at the meadow); twelve
launches do not settle whether the builds differ in them. **But those runs are not the page's
thread running out of room**, which is what the third part supposed: its work there is
2.3-2.6 ms of a refresh's 4.2 ms, less with the change, and the runs come no less often; in
one of them the frames are 12.5 ms apart while the callback takes 2 to 4 ms.

**What those runs are: the major collections of the page's heap**, the thing "What the bursts
on the map and in play are" describes for the map at rest. The probe records the heap every
frame (`node tools/session-1210/travel-heap.mjs <runs> --drop=35 --list`). On the travel the
heap fills at 67-81 MB a second, a young collection empties 25 MB of it (once a second in the
lava, three or four times a second over the meadow), and in the twelve launches a major
collection comes once in the 25 s (in one launch not at all, in one twice): 36-71 MB freed in
a frame whose callback takes 5-8 ms. Each of the five stretches named above has it. Round it
are 5-8 late frames within a fifth of a second when it comes in the first six seconds of the
travel and 7-23 when it comes later: of a launch's 16-37 late frames, 5-23. It comes where the heap happens to fill, at 2.9 to 19.5 s of the travel
in these launches, which is why the runs moved from launch to launch and why no place on the
path explains them. What outlives a young collection on the travel (`--heapprofile=travel
--heapMinor=0 --gpuHooks=0`, `y9-heap-old-7a`: 2.1 MB a second sampled, the chapters' loading
and the probe's own record included) has one source that is not loading: three's GPU timer
queries, whose two Maps take 0.29 MB a second (`beginRender` 0.17, `_resolveQueries` 0.12),
as at rest. That and the clean-up's own cost are the fourth part of step 2's leftovers, and
the choices there are the owner's; nothing new was found to do here.
The heap fills at 72-81 MB a second with main's code and at 67-70 with the change, but the
probe's log of every WebGPU call allocates on each call and the change makes 660 fewer calls a
frame over the meadow, so how much of that is the game's is not measured. Without the log the
change's build fills at 63 MB a second and has the same one major collection a travel
(`y9-nohooks-7a-*`, two launches; its frame's work over the meadow is 2.2-2.3 ms there).

**Checked: the picture.** Captures at ten stops from 0.05 to 0.62 on WebGPU on High, at four
stops on the WebGL2 backend and at four on the lowest tier, with the change and without
(`y6-shots-*`), each pair compared over the world's part of the frame in 48 cells
(`tools/session-1210/png-grid-diff.mjs`), and looked at. Seventeen of eighteen pairs agree to
within what two launches of one build differ by: the whole picture's mean colour within half a
level of 255 at eight stops, within 1.1 at four more and within 5 at the other five, where the
mist and the petals differ from launch to launch (the largest, at 0.28: 4.7 levels, and 16 in
the worst cell; two launches of main's own code at 0.2 differ by 3.7 levels, and by 14 in the
worst cell, where the valley's mist drifts). The eighteenth, the WebGL2 backend at 0.08,
had no haze in the sea with the change. It was that build's first launch on that backend: on a
profile that has never run it, main's code shows the same sea without its haze at that stop
(`y8-cold-gl-*`), and on later launches both builds show the haze (two more launches each,
`y7-shots-gl-*`: the whole picture within 0.3 levels at 0.08, 0.1 and 0.12). **Found by it and
not looked into: on the WebGL2 backend's first launch of a build, the sea's haze is not yet
drawn three seconds after arriving at 0.08.** Consoles: no error, warning or validation message
in any of the launches above. Tests (`world/odyssey-world-uniform.test.js`): the helper's
uniform is in the render group and a plain one in the object group; built to WGSL and to GLSL,
it is declared in the render block and the plain one in the object's; the world renderer has no
plain `uniform(` left.

**Not done here.** The world's other modules still declare their own values with `uniform()`
(`odyssey-evening.js` nineteen, the ocean's scenery, the cloud sea, the composition modules).
After this change no one family of writes stands out over the meadow (263 a frame into 150
buffers), so they were left; a tally of a stretch names them if one turns out heavy.

**To read it again:** the travel is the first part's command; `node
tools/session-1210/travel-work.mjs <runs>` prints each stretch's work and writes, and
`travel-seams.mjs` the late frames. The tally: `PROBE=ody-feel24.mjs bash tools/queue-b2.sh
<build> p-s9 <run> --fps=240 --quality=High --phases=start,travel --from=0.13 --to=0.15
--travel=2400 --startTail=8000 --series=travel --wbTally=1` (the travel record's `wbTally`).
The captures: `tools/session-1210/queue-y6.sh`, then `png-grid-diff.mjs <a.png> <b.png> ...`.

### Step 5, fifth part: a profile of the whole travel, and the wheel's answer held for the scroll

**What a profile of the travel says.** One first travel with the CPU profiler on (0 to 0.2 of
the path in 24 s, a sample every 0.56 ms; `z2-prof-travel-7a`) names what runs in each late
frame that comes at a fixed place. The frames' lengths are from the launches without the
profiler; the times of what runs are the profile's.

| Into the travel | Frame | What runs on the page's thread |
|---|---|---|
| 3.56 s | 12.5 ms | the sea's visitors' model as it lands: 4 ms reading its meshes |
| 5.68 s, the seam into the sea | 12.5 ms, or one or two of 8.4 | the world's first drawn frame: its update 5.0 ms (3.0 of it the clouds' shadows' picture drawn whole), the seam's stinger 2.7 ms (1.9 of it making a noise bed for the first time), the draw 2.2 |
| 6.57 s | 8.3 ms | the wild horses' model as it lands: 3 ms, and 4 ms posing them 0.2 s later |
| 7.56 s | two of 8.3 ms | three builds the shaders of something just loaded from their graphs: 7.3 and 7.4 ms |
| 7.8 s | two of 8.3 ms | a draw of 10 ms (not read further); the swans' model as it lands, 3 ms |
| 10.7-10.8 s | 8.4, 12.5, 12.5, 8.3 ms | three more builds: 8.1, 13.7 and 13.8 ms |
| 11.58 s | 12.5 ms | a build: 11.0 ms |
| 18.45 s | 12.5 ms, or two of 8.3 | the ibex's model as it lands: 8.9 ms, 6.8 of it the tops of the three rocks they stand on (`buildPerchTops`) |
| 20.81 s | 8.4 ms | a build: 8.6 ms |

So "the herds' live compile" is three's own work on the page's thread, not the GPU's: seven
turns of 7-14 ms, 70 ms in all, each the build of shaders from their graph (`compileAsync`).
"The ibex's load task" is confirmed and is mostly the rocks. A herd loads when the camera is
within 0.03 of its window and compiles when the map rests, or after 4 s: a player who stops at
each orb meets these on a resting map, and only a travel that does not stop meets them in a
glide. The seam into the sea is the one of them a player glides through.

**The wheel handler, 1 s of the 25.** The same profile has the map's wheel handler on the stack
for 998 ms of the travel's 25.9 s, 927 ms of it in the question it asks first: is this wheel
event the map's? To answer, each event read where the map lies on the page
(`getBoundingClientRect`, 119 ms), what is topmost under the pointer (`elementFromPoint`,
490 ms), and, for that element and each one round it up to the page's root, its computed style
and its scroll height (200 ms; `src/utils/wheel-routing.js`). Each of those makes the browser
bring the page's styles and layout up to date at once, in the middle of the frame. A scroll is
a run of wheel events at one place: the frames' own work on that travel is 10.5 s, so the
question cost a tenth again on top, for every wheel event, in every chapter.

**What changed.** Two things in `OdysseyBoardController`. One answer stands for the wheel
events that follow at the same place over the same element, for 50 ms
(`ODYSSEY_WHEEL_ROUTE_HOLD_MS`, `shouldHandleWheelEvent`). A paused or inactive board still says
no at once and forgets the answer; another place or another element is asked at once. And the
map's height, which the handler read for every event and needs only for a wheel that counts in
pages, is read only for those: with the question no longer asked, that read was the next thing
to make the browser lay the page out (96 ms of the travel after the first change alone). What
it changes for a player: a sheet or a veil that comes up under a scroll that is already running
takes the wheel up to 50 ms later than it did (three frames at 60 Hz), and the map takes it
back up to 50 ms after one leaves. The shared helpers are untouched, so the Ascent's wheel
routes as before, and the layout editor asks the board and gets the same answer for the same
event.

**Measured** (main's code, `ody-step7a`; the answer held, `ody-step9a`; with the height read
only for pages, `ody-step9b`, which is what is in; the 256 MiB cache, profile `p-s9`, builds
run in blocks; runs `z3-travel-7a-*`, `z5-*`, `z7-*`).

The profile, one launch each, ms of the travel's 25.9 s:

| | Main's code | The answer held | And the height (what is in) |
|---|---|---|---|
| Wheel handler on the stack | 998 | 305 | **205** |
| of it the question | 927 | 175 | 167 |
| of it `elementFromPoint` | 490 | 89 | 85 |
| of it the handler's own code | 10 | 96 | 5 |
| The page's thread busy | 12,608 | 12,439 | 11,881 |

One question in twelve is still asked at 240 frames a second and takes a fifth of the time, not
a twelfth: a question asked after frames that did not ask costs about twice as much (not looked
into). The frames' work, median and 90th percentile, ms (the probe sends its wheel event from
inside a frame's callback, so the handler's time is in this number; a real wheel's event comes
before the frame's callbacks, on the same thread):

| Stretch | Main's code, nine launches | The answer held, six | And the height, three |
|---|---|---|---|
| Lava (0-5 s) | 1.5-1.6 and 1.9-2.2 | 1.4-1.5 and 1.9-2.0 | 1.5 and 1.9-2.0 |
| Sea (6-13 s) | 1.9-2.1 and 2.4-2.7 | 1.7-1.9 and 2.3-2.5 | 1.8-1.9 and 2.4-2.5 |
| Meadow and the climb's start (15-24 s) | 2.2-2.4 and 2.8-3.0 | 2.1-2.2 and 2.7-2.8 | 2.2 and 2.7-2.8 |

A tenth of a millisecond a frame, which is what 0.8 s over 6,100 frames comes to. **The late
frames are not told apart**, as in the fourth part, where a major collection rules the count.
Frames over 6.3 ms in a travel: 24, 29, 25, 31, 23, 25, 35, 34 and 32 with main's code; 31, 26,
23, 35, 24 and 28 with the answer held; 28, 34 and 25 with what is in. Over 11.4 ms: 1, 4, 3,
2, 5, 3, 2, 9 and 5; 4, 1, 2, 2, 6 and 1; 2, 6 and 3.

**What this is worth to a player.** The probe's scroll is the heaviest there is, a wheel event
every frame at 240 Hz. A touchpad or a free-spinning wheel sends an event every 8-16 ms or
so (the usual rates, not measured here), and there one question in four or five is asked; a
notched wheel turned slowly sends its events further apart than 50 ms, and there each is asked
as before. So the gain is 0.15 ms for each wheel event that is not asked: the page's thread,
not the picture.

**Checked.** Every wheel event of every travel was the map's in all three builds (none fell
through, the element under the pointer was the map's canvas, each travel ends at 0.2019-0.2020
of the path). On the real page (`z6-wheelcheck-*`, probe `ody-feel25.mjs`): a scrolling sheet
and a wheel-locked veil were each put under the pointer in the middle of a run of wheel events
on the map. With main's code the map lets go of the wheel at once. With the answer held it
keeps it at once and 20 ms later, and has let go by 65 ms; an event on the cover itself is never
the map's; and when the cover is gone the map takes the wheel again. Consoles: no error,
warning or validation message in any launch. Tests (`odyssey-board-controller.test.js`): a run
of events at one place reads the map's place once; the answer is asked again after the hold,
and at once for another place or another element; a "no" is held the same way; a paused or
inactive board says no at once and keeps nothing; a clock that steps back keeps nothing; the
map's height is read for a wheel that counts in pages and for no other. Nothing that is drawn
was touched, so there are no captures.

**Tried and not shipped: the frame at the seam into the sea.** Two parts of that frame can be
done ahead, and a build did both (`ody-step8a`): the clouds' shadows' picture was kept young
while the world was about to be drawn (redrawn every 0.5 s within 0.02 of the path of where the
world draws, laid in slices as any redraw is), so the first drawn frame went on from it; and
the stinger's noise beds were made while the map rested. The frame's work went from 10.4-13.6 ms
to 6.6-7.2 ms (six launches each, `z3-*`), one refresh missed there in place of one or two.
**But the shadows' ordinary redraw then ran ten times slower for the rest of the travel**: 49 ms
a second in the profile against 4.9 (`z3-prof-travel-8a` against `z2-prof-travel-7a`), from
about a second after the dive, with the laying loop and the stamp both slow in their own code,
which is what code that is no longer running compiled looks like. The frames' work at the 90th
percentile rose from 2.4-2.7 ms to 3.0-3.2 over the sea and from 2.7-3.0 to 3.2-3.5 over the
meadow, and a travel's frames over 6.3 ms from 23-31 to 31-40. The cause was read afterwards
from the browser's de-optimisation log ("why the attempt at the seam's frame slowed the
shadows", below); outside the game the same module runs at the same speed before and after,
kept or not (3.3 ms a second in node). A gain of one refresh at one moment is not worth a risk to every frame after it, so
none of it is in. The attempt is kept as a patch beside the runs
(`dive-frame-attempt-2026-12-11.patch`). The sound's part, which touches no drawing code, was
then measured alone and is in: the sixth part. What to do first if the shadows' part is taken
up again is in the section named above.

**A trap this showed.** A change can leave a frame's work the same at the median and raise it
for one frame in six: read the 90th percentile per stretch (`travel-work.mjs`) for every build,
and when a function's time is in doubt, sum its runs in a profile of each build
(`prof-at-stats.mjs`), not only the frame counts.

**What is left on this stretch**, each named above: the seam into the sea's frame (the clouds'
shadows' picture drawn whole, 3 ms of its 9-10, could be done ahead, not safely yet), the herds' shader builds and their models' loads
(on a resting map for a player who stops at the orbs), the ibex's rocks (6.8 ms that could be
worked out when the world is built, or in the Worker that plans their steps), and the sea's
visitors' model at 3.56 s.

**To read it again:** the travel, the first part's command with `--cpuprofile=travel`; then
`node tools/session-1210/prof-window.mjs <run>/travel.cpuprofile --min=7 --top=10` (the busy
runs and what holds them), `prof-tree.mjs <profile> <build dir> --from=<ms> --to=<ms>` (one
run's call tree, with the built file's text where the build has no name), `prof-at.mjs` and
`prof-at-stats.mjs <profile> <file part> <line> <column>` (every run of one function, and its
runs per stretch). The profile's clock runs 0.29 s ahead of the frame series'. The dive's
frame: `node tools/session-1210/travel-moment.mjs <runs> --from=5.3 --to=6.1`. The wheel check:
`PROBE=ody-feel25.mjs bash tools/queue-b2.sh <build> p-s4 <run> --fps=60 --quality=High
--phases=start,wheelcheck --startTail=3000` (`tools/session-1210/queue-z6.sh`).

### Step 5, sixth part: the seams' stingers' noise beds made while the map rests

**What it is.** The frame that crosses into the sea also plays the seam's stinger, and a
stinger's tones lie over beds of noise. The first time a bed of a kind and a length is wanted it
is made, 65,536 samples filled on the page's thread: in the profiles of main's code the stinger
is 2.3-2.7 ms of that frame (fifth part). This is the sound's part of the attempt that was not
shipped, taken alone: it touches no drawing code.

**What changed.** While the map rests (no glide, no hand on it), the board has the sound manager
make the beds of the stingers of the two seams round the camera, the one ahead first, one stinger
a call and each once (`OdysseyBoardController._prepareSeamStingers`,
`SoundManager.prepareOdysseyStinger`). Nothing sounds, and no audio context is made for it; while
no sound effect may play (muted, or no context yet) nothing is made and the next rest asks
again. Not under the loading cover, and not in the three seconds after it has gone
(`ODYSSEY_SEAM_STINGER_REST_MS`): a first cut made the bed as soon as the map was live, which is
under the cover's fade (1.8 ms in a frame there, `z8-prof-start-10a`), the moment step 4 cleared.
A stinger's tones are one list now (`odysseyStingerTones`), read by the seam that plays them and
by the rest that prepares them, so the two cannot drift apart. The beds live where every noise
bed lives (sixteen beds, 4 MB, the oldest dropped): one that is dropped before its seam is made
at the seam, as before, and so is the bed of a player who sets off within those three seconds.

**Measured** (`ody-step10b`, which is what is in, and the first cut `ody-step10a`, against the
fifth part's build `ody-step9b`; profile `p-s9`, builds in blocks; runs `z9-*`, `z8-*` and
`z7-travel-9b-*`).

| The frame that crosses into the sea | Before, six launches | First cut, three | What is in, three |
|---|---|---|---|
| Its work, ms | 10.8, 11.3, 12.0, 10.9, 11.0, 11.9 | 9.9, 10.4, 10.5 | **9.4, 10.0, 9.1** |
| Refreshes missed by it at 240 Hz | two in each | one, one, two | **one in each** |
| The stinger in it (CPU profile, one launch each) | 2.3 ms | 1.0 ms | 0.6 ms |

A millisecond and a half of that frame, and one refresh. The frames' work on the rest of the
travel is the same: median and 90th percentile 1.5 and 2.0 ms in the lava (1.5 and 1.9-2.0
before), 1.9 and 2.4 in the sea (1.8-1.9 and 2.4-2.5), 2.2 and 2.7-2.8 over the meadow (2.2 and
2.7-2.8). **The attempt's trap is not here:** the clouds' shadows' stamp is on the stack for
57 ms of this build's profiled travel and 68 ms of the first cut's, against 68 ms before and
673 ms in the attempt's.

**Where the making went.** On the resting map, about three seconds after the cover had gone in
the launch profiled (`z9-prof-start-10b`): one run of 2.0 ms, both of that stinger's beds. In
that launch it fell at the end of a busy stretch the standing map already has there (a theme
warmed behind the map and three's shader builds: frames of 4-7 ms of work from 5.5 to 5.7 s
after the launch, in the first cut's launch too, which made its bed earlier). The frames'
series has a frame of 5.7 ms of work there and no late frame after it. No moment of the
standing map is promised quiet; this one is at least not the cover's fade and not a glide.

**One launch to know of.** In the first of the three launches a major collection of the page's
heap came 0.04 s after the seam (55 MB freed), and the frame after it was 24.9 ms. It is the
fourth part's finding, not this change: that frame's callback took 3.4 ms. Of the 41 travels
measured this night (every build), 28 have no frame over 12.5 ms, eight have one of 16.7 ms,
one of 20.8 and four of 25 ms: this one, one of main's code, one of the fifth part's build and
one of the attempt's.

**Checked.** Tests: each of the seven seams' stingers makes the beds it plays over (two, one or
none) and nothing that sounds, no gain node and no timer; the seam that then plays it makes no
bed; nothing is made while muted or without a context; an unknown stinger still falls back when
played (`sound-manager-performance-lifecycle.test.js`); the board asks for the seam ahead, then
the one behind, one a call and each once, never on a glide or under the player's hand, never
under the cover nor within the rest after it, and asks again while no sound may play
(`odyssey-seam-stingers-ahead.test.js`). Consoles: no error, warning or validation message.
Nothing that is drawn was touched and nothing sounds that did not, so there are no captures and
there was nothing to listen to.

**To read it again:** the travel as in the first part, then `node
tools/session-1210/travel-moment.mjs <runs> --from=5.3 --to=6.1` (the seam's frame) and
`prof-tree.mjs <profile> <build dir> --from=5990 --to=6030 --min=0.5 --depth=14` (what runs in
it, on the profile's clock). When the beds are made: the same launch with `--phases=start
--cpuprofile=start`, then `prof-find.mjs <run>/start.cpuprofile <build dir>
odysseyStingerTones`. The queues: `tools/session-1210/queue-z8.sh` and `queue-z9.sh`.

### Step 5: why the attempt at the seam's frame slowed the shadows, and what cures it

Read after the sixth part, so that the next try starts from the cause. Nothing in the game was
changed by this section; the seventh part, after it, ships the cure.

**The browser's own log names it.** One travel of each build with the engine's de-optimisation
log on (runs `z10-deopt2-*`, one launch each; the log slows the page, so these are not timing
runs). Bail-outs of
compiled code inside the clouds' shadows' module, over the map's start and the travel:

| Build | Bail-outs in the module | Of them in the stamp (one cloud's shadow laid) |
|---|---|---|
| Main's code (`ody-step10b`) | 28 | 1 ("wrong map", in fully optimised code) |
| The attempt (`ody-step8a`) | 1,042 | **1,002**: 605 at one read and 397 at another |
| The attempt, the stamp entered only for a cloud that throws a shadow (`ody-step11x`) | 1,098 | 1,054, at the same two reads |
| **The attempt, its new constant kept out of the constants object (`ody-step11y`)** | **11** | **1, as on main** |

Every place that loops in the attempt is at, or one step after, a read of the module's frozen
object of constants (`CLOUD_SHADOWS`; the stamp's two are `C.level` and the line that reads
`C.across`), each time "insufficient type feedback for generic named access" in code of the
engine's middle tier, which is thrown away and compiled again without what it lacked. The
attempt had added one field to that object (`keep: 0.5`, between two others). With the same
number kept in a constant of its own beside the object, and the object as main has it, nothing
loops. Why one more field does this to the engine
was not looked into; the first guess (the stamp compiled while only its early return had ever
run) was tested and is wrong, which is the third row.

**The cure, timed** (`ody-step11y` against `ody-step10b`, three launches each on `p-s9`,
`z11-*` and `z9-*`). The seam's frame: 6.4, 7.1 and 7.3 ms of work against 9.1, 9.4 and 10.0.
At 240 Hz it still misses one refresh; its work is now under the 8.3 ms of a 120 Hz refresh,
which main's is not. The frames' work on the rest of the travel is the same (median and 90th
percentile 1.4-1.5 and 1.9-2.0 ms in the lava, 1.8-1.9 and 2.4 in the sea, 2.2 and 2.8 over the
meadow), and the stamp is on the stack for 69 ms of a profiled travel, as on main (57-68).
**Not shipped by this section:** it changes when the shadows' picture is drawn, so it wanted its
captures on both backends and on the lowest tier, and the attempt's tests carried over. The
seventh part has them. The patch as it was first measured, against main after the sixth part,
is beside the runs (`seam-frame-shadows-constant-outside-2026-12-11.patch`).

**The rule this leaves:** do not add a field to a frozen object of constants that hot code
reads, in a change whose point is speed, without reading this log; a new constant can stand
beside the object. Main's code has no such loop anywhere on this travel: in its whole log no
place bails out more than 83 times (the most are loops that bake a texture once), and the most
in the world's own code is 31.

**Also seen on main, small.** The shadows' `update` bails out where it marks the picture new
(`tex.needsUpdate = true`) once for every finished picture, 17-18 times a travel, in optimised
code that is left in place and so never learns it. A function that sorts the creatures' places
does the same 31 and 10 times. Neither is worth a change by itself.

**To read it again:** the travel as in the first part, with `no-sandbox` and `js-flags=--trace-deopt
--trace-deopt-verbose --redirect-code-traces` added to its `--chromeSwitch=` list. Each process
then writes `code-<pid>-<n>.asm` into the folder the launch runs in, which is the work tree:
**move them out before anything is staged.** (`--redirect-code-traces-to=<one file>` does not
work here: every process writes the one file and the page never comes up; that was
`tools/session-1210/queue-z10.sh`.) The largest file is the page's. Then `node
tools/session-1210/deopt-top.mjs <log> <build dir>` (the places that bail out most) and
`deopt-at.mjs <log> <build dir> odyssey-gameplay-reveal <line> <column from> <column to>` (one
span of a built file, by function, place and reason).

### Step 5, seventh part: the clouds' shadows' picture is kept young while the world is about to be drawn

**What the frame was.** The world's first drawn frame is the frame that crosses into the sea,
the longest of a first travel (sixth part: 9-10 ms of work). In it the clouds' shadows' picture
was drawn whole, because the picture is only redrawn while the world is drawn and so was older
than the jump it allows: about 3 ms.

**What changed.** While the world is not drawn but the camera is near where it will be (within
0.02 of the journey, a little more than the way from one orb to the next, on either side of the
world's stretch: `isWorldSoonAtProgress`, `odyssey-world-act-gate.js`), the picture is kept
young: begun again every half second and laid a slice a frame, as every redraw is
(`keepDue` and `keep`, `odyssey-cloud-shadows.js`; called from the world's `warmWhileHidden`,
once the footprints of the second part are all worked out). The first drawn frame then goes on
from a picture at most that old. The half second is a constant of its own beside the module's
frozen constants, for the reason the section before this one gives; a test holds it out of that
object. A camera that arrives faster than one picture is laid finds none, and the first drawn
frame draws it whole as before. The lowest tier has no clouds' shadows and does none of this.

**Measured** (`ody-step12a` against main's `ody-step10b`, three launches each on `p-s9`, the
travel of the first part; runs `z12-travel-12a-*` and `z9-*`):

| | Main (`ody-step10b`) | This part (`ody-step12a`) |
|---|---|---|
| Work in the frame that crosses into the sea, ms | 9.1, 9.4, 10.0 | **6.4, 6.4, 6.5** |
| Refreshes it misses at 240 Hz | one | one |
| Frames' work in the lava, median and 90th percentile, ms | 1.5 and 2.0 | 1.5 and 1.9-2.0 |
| The same over the last 2.6 s before the world is drawn, where the picture is now kept | 1.5 and 2.0 | 1.5 and 2.0-2.1 |
| The same in the sea | 1.9 and 2.4 | 1.9 and 2.4-2.5 |
| The same over the meadow | 2.2 and 2.7-2.8 | 2.2 and 2.7-2.8 |
| The stamp on the stack in a profiled travel, ms | 57 | 62 |
| Bail-outs of compiled code in the shadows' module, and of them in the stamp (one launch with the log) | 28 and 1 | 11 and 1 |

The frame still misses one refresh at 240 Hz. Its work is now under the 8.3 ms of a 120 Hz
refresh, which main's is not. In one of the three launches the heaviest frame of the crossing
is 10.4 ms, 0.03 s after the seam's own frame (6.4 ms there too): a major collection that freed
59.5 MB, one a travel wherever the heap fills, as on every build (step 2's fourth part).

**What it costs.** The redraws before the world is drawn: within the noise of the travel's
frames (the fourth row). A map that rests within that distance of the world's stretch (the orbs
just before the sea) goes on redrawing the picture every half second. Measured with the camera
creeping from 0.035 to 0.0366 of the journey for ten seconds (two launches of each build, runs
`z14-rest-*`): the frames' work is the same with and without, median 1.3-1.4 ms against 1.4,
90th percentile 1.8 against 1.8, 99th 2.2-2.3 against 2.3, the longest frame 2.8-3.2 against
3.0-3.3, and no frame over a 240 Hz refresh in either. A CPU profile of the same ten seconds
(`z14-rest-prof-12a`) has the redraws on their half-second beat: 23 runs of 0.3-0.8 ms, 12 ms
in all.

**The picture.** Settled captures of both builds at 0.06 (the dive: no shadow in view, the
bubbles and the lava move), 0.1, 0.15 and 0.2 on WebGPU, at 0.1, 0.15 and 0.2 on the WebGL2
backend, and at 0.05 and 0.08 on the lowest tier (runs `z13-shots-*`, `z12-shots-min-*`). From
0.1 on, the two builds' frames agree to a mean of 0.1-1.2 levels of 255 per cell of a grid of
eight by six, the worst cell 3.7; what differs is what moves (birds, petals, cloud edges). The pairs at
0.06 and 0.2 and the WebGL2 frame at 0.15 were looked at: the same scenes, the clouds' shadows
on the meadow's slopes in both. The consoles of the nine launches of this part hold only the
usual lines. Tests: the kept picture equals a whole draw of the same clouds to the byte, and
the first drawn frame after it lays a slice, not the whole
(`odyssey-clouds.test.js`); where "soon" holds (`odyssey-world-act-gate.test.js`).

**To read it again:** the travel as in the first part, then `node
tools/session-1210/travel-moment.mjs <runs> --from=5.3 --to=6.1` and `travel-work.mjs <runs>
--windows=3-5.6`; the log as in the section before this one. The queues:
`tools/session-1210/queue-z12.sh`, `queue-z13.sh` and `queue-z14.sh` (the map at rest).

### Step 6: where the load stands, and what a warm load is made of

Read on 12-11, before anything was changed (main's code as build `ody-step12b`, 240 Hz, High;
the probe's load runs, `--phases=start`; queue `tools/session-1211/queue-a1.sh`, runs `l1-*` to
`l5-*`).

> **These loads were read with the bench's window unfocused**, which this machine runs slower
> than a player's focused game: by 0.58 s on a first launch and 0.2 s on a repeat one
> ("Step 6: the bench's window was not focused, and the load read again as a player has it", below). The comparisons in this section are between runs of the same kind and
> stand; the seconds are not a player's.

**The load today.** With the shader cache the desktop game starts with (256 MiB, step 4's
second part): the map is active 2.70-2.81 s after the click on a profile that has never run
(three launches) and 1.66-1.70 s on one that has (four). With the browser's own 6 MiB cache,
which is what the web build gets: 2.80-2.88 s and 1.74-1.86 s. A second block two hours later
read main at 1.49-1.63 s warm (six launches, below).

**The same code loads slower than at the audit, and it is the machine.** The audit read 2.45 s
cold and 1.35-1.44 s warm (§3). Three things were tried, each against the other:

- *Not the game.* The audit's own build (`ks-w2`) under today's probe: 2.74 s cold, 1.66-1.69 s
  warm. The build of step 1 (`ody-step1`): 1.64-1.67 s warm. Main: 1.66-1.70 s. All the same.
- *Not the probe.* With the probe's log of WebGPU calls switched off (`--gpuHooks=0`) the map's
  init is 1.47-1.50 s against 1.46-1.52 s with it on. The audit's build under the audit's own
  probe (`scripts/odyssey-feel-probe.mjs`) is active at 1.59-1.61 s today, where the same pair
  read 1.35-1.44 s on 12-09.
- *When.* Every warm run of this work, in order, has one step: between the audit's runs (12-09,
  14:58-15:42) and the next (18:15) every span of the load grows by about a quarter. Between
  the two the machine restarted and Windows installed an update (KB5135566, build
  26300.10248). The power plan, the GPU's power limit, the display's rate and Electron's
  version are what they were.

So a load read today is 0.15-0.3 s longer than the audit's number for the same code, and the
machine's own spread from hour to hour is 0.1 s. The bars of §11 (2.0 s cold, 1.0 s warm) were
set against the audit's numbers. From here on only builds run in turn on the same day are
compared. The comparison with October (§3: 0.7 s longer cold) has not been bisected for the
same reason: it needs October's code built and run today.

**What a warm load is made of** (a CPU profile, `l5-prof-warm`; `tools/session-1211/prof-busy.mjs`
gives the busy time per stretch). From the start of the map's init to the live map the page's
thread has no idle stretch: 1,540 ms of script, of the browser's own work and of collection in
the 1,800 ms round the load, and what is left lies before the init and after the map is live.
The load is bound by that thread's work, not by a wait. By task, on the stack:

| What | ms |
|---|---:|
| three builds the shaders of the first compiles (`compileAsync` 187, `buildAsync` 123, the post chain's target 55) | 365 |
| The world is made (`createOdysseyWorld`): the reef and the sea's floor 97, the boulders placed 34, the shore's distance field 32, the forest's chunks 31, the field's bake 18 | 323 |
| The orbs' icons are read (`getImageData`, under `LevelNodeManager._backfillCoreAtlas`) | 173 |
| Chapter 1 is built | 127 |
| The director is set up; of it one 512 px noise bake is 86 | 123 |
| The kept bake of the world is read from IndexedDB, on the page's thread | 93 |
| Collection | 51 |
| The clouds' data is decoded | 48-51 |
| The path is built | 41 |
| The particles' sprites are baked | 37 |
| The journey's warm-up | 35 |

Each row is a candidate; the first part below takes the third.

### Step 6, first part: the orbs' pictures are decoded off the page's thread

**What it was.** Every orb's window shows its theme's icon. The 63 icons (512 px PNG files) are
drawn into one 256 px canvas and read back into the layers of one array texture
(`LevelNodeManager._backfillCoreAtlas`). The code waited for `image.decode()` first, which was
meant to keep the decode off the page's thread, and does for an image the page paints. A draw
into a canvas that is read back does not use that decode: it decodes the file again, inside
the draw, on the page's thread. 2.7 ms an icon, 160-170 ms for the 63, and the icons land while
the map's init is running, so the init waits for each.

**What changed.** The file is fetched and handed to `createImageBitmap`, which decodes on the
browser's own threads and gives back pixels; the same draw and the same read follow
(`decodeThemeIcon`, `src/rendering/odyssey/theme-icon-decode.js`). The image element is kept
as the second way in: for an SVG icon (no bitmap is made from an SVG file; none of the 63 is
one today, the folder's pattern allows it) and for a page that cannot fetch the file.

**Measured alone** (the 63 icons, the game's own calls, in an Electron window;
`tools/session-1211/icon-blit-bench.mjs` and `icon-format-decode-bench.mjs`):

| | Page's thread held, ms | Longest single hold, ms | Pixels |
|---|---:|---:|---|
| The element, `decode()`, then draw and read | 161-168 | 4.5 | |
| Fetch, `createImageBitmap`, then the same draw and read | 15-16 | 1.0 | the same: 0 of 16.5 million bytes differ |

All 63 are in hand 68 ms after they are asked for.

**Measured in the load** (`ody-step13a` against main's `ody-step12b`; warm loads in turn, six
each, each build on its own profile; cold loads on profiles that had never run; the 256 MiB
cache; queue `tools/session-1211/queue-a2.sh`, runs `l8-*`):

| | Main (`ody-step12b`) | This part (`ody-step13a`) |
|---|---|---|
| Warm: the map's init (`board-init`), ms | 1405-1461, median 1431 | **1290-1329, median 1298** |
| Warm: the map active, ms after the click | 1491-1628, median 1590 | **1433-1483, median 1456** |
| Warm: of the init, the span that waits for the first compiles, ms | 489-523 | 415-451 |
| Cold: the map's init, ms | 2530, 2618 (2559, 2623, 2633 two hours before) | 2474, 2493, 2510 |
| Cold: the map active, ms after the click | 2686, 2779 (2704, 2785, 2805 two hours before) | 2635, 2644, 2678 |
| `getImageData` on the stack in a profiled warm load, ms | 173 | 15 |

Warm, the load is 0.13 s shorter, and every launch of this part is under every launch of
main. Cold it is about 0.1 s shorter: a cold load waits for the world's bake, and some of the
icons' work fell in that wait. The frames after the cover are what they were (the same gaps,
the same count).

**The picture.** Settled captures of both builds at 0.01, 0.1, 0.3, 0.55 and 0.8 of the
journey on WebGPU, at 0.01 and 0.3 on the WebGL2 backend and on the lowest tier (queue
`queue-a3.sh`, runs `l9-shots-*`). From 0.1 on the pairs agree to a mean of 0.1-1.9 levels of
255 per cell of the grid of eight by six. At 0.01 the lava's light and its embers move between
two launches; the front orb was cut out of each pair and looked at: the same picture in its
window on all three. The consoles of the launches hold only the usual lines, and no icon's
read failed.

**The desktop game** loads its page from disk. A page loaded that way, in a window with the
game's web preferences, fetches its own files and gets a bitmap from them, and a missing file
rejects, which sends the icon to the element as before
(`tools/session-1211/file-origin-fetch.mjs`).

**Tests:** `theme-icon-decode.test.js` (the bitmap way for any raster file; an SVG icon goes
to the element unfetched; a failed fetch or a failed bitmap falls back; a file neither way can
read rejects for the caller to report).

**To read it again:** `bash tools/session-1211/queue-a2.sh` (new profile names each time), then
`node tools/ody-loads.mjs runs/l8-warm-*`; the profile with `node
tools/session-1210/prof-self.mjs runs/<run>/start.cpuprofile <build dir> --from=0 --to=3000
--top=400`.

### Step 6, second part: the icons the game ships are a sixth of the size

The owner's question on 12-11: must the icons be PNG, or can a smaller format look as good?

**What it was.** The 63 icons are 512 px PNG files, 26.6 MB together (0.42 MB each), and the
build held every one twice: a hashed copy, which the map and the web's Themes tab load, and a
copy under `assets/theme-thumbnails/`, which the desktop's Themes tab loads. 53.3 MB of a build
of 581 MB. A web player's map asks for all 63 when it opens.

**What was measured** (the 63 icons encoded each way with libvips;
`tools/session-1211/imgtools/icon-formats.mjs`). The middle columns compare the decoded file
with its master at 512 px, laid over black and over white; the last two are the pixels the
map's orbs get, at 256 px through the game's own calls, colour times alpha, in levels of 255
(`icon-format-decode-bench.mjs`):

| Format | All 63, MB | Worst icon against its master, dB | Largest single step | At the orbs' size: mean | largest |
|---|---:|---:|---:|---:|---:|
| PNG (the masters) | 26.6 | | | | |
| WebP, lossless | 15.6 | the same picture | 0 | 0.004 | 2 |
| WebP, near-lossless (60) | 10.4 | 47.5 | 4 | 0.32 | 3.4 |
| AVIF, quality 95 | 6.5 | 43.6 | 21 | | |
| **AVIF, quality 90** | **4.35** | 39.3 | 33 | 0.63 | 12 |
| AVIF, quality 85 | 3.3 | 37.0 | 60 | 0.77 | 24 |
| WebP, lossy, quality 90 | 3.1 | 30.4 | 173 | 1.16 | 55 |

(The lossless file's 2 levels are a rounding of the disc's see-through rim between two
decoders. AVIF was encoded with full colour resolution, 4:4:4.) Lossy WebP is the worst for
its bytes: it halves the colour's resolution, and at four times its size the small neon
lettering of Neon Quarter's icon is duller. Near-lossless WebP and AVIF were not told from the
master at four times their size (close-ups of the hardest icons: Chromatic Impasto, Neon
Quarter, Geode, Starlight, Galaxy; `icon-sheet.mjs`, `icon-crop.mjs`).

**What changed.** Each master keeps its place and its use (`src/themes/<id>/<id>-theme-icon.png`:
the icon bake writes it, the tests and the Odyssey's passage palettes read it), and gets a twin
beside it, `<id>-theme-icon.avif`, at quality 90. The game loads the twins and the masters are
no longer in the build. The registry still names the master; the lookup finds its twin, the
same path with another extension (`theme-icon-resolver.js`). The two places that gather the
icons (`LevelNodeManager.js`, `theme-thumbnail-manifest.js`) and the build's copy for the
desktop (`scripts/theme-thumbnail-assets.js`) take the twins.

A twin is made by `node scripts/bake-theme-icon-runtime.mjs`, which needs an encoder (sharp)
that is not one of the repo's packages: a twin is made once, when an icon changes, and nothing
in the build or the tests needs the encoder. `theme-icon-runtime.manifest.json` holds each
master's hash and its twin's, and `tests/unit/theme-icon-runtime.test.js` fails when a master
has changed and its twin has not been made again. The script makes the same bytes each run.

**Measured** (`ody-step14a` against the first part's `ody-step13a`):

| | PNG (`ody-step13a`) | AVIF twins (`ody-step14a`) |
|---|---|---|
| The icons in the build, both copies, MB | 53.3 | **8.7** |
| The whole build, MB | 581.1 | **536.5** |
| What a web player's map downloads for its orbs, MB | 26.6 | **4.35** |
| Warm: the map active, ms after the click (six each, in turn) | 1413-1502, median 1438 | 1403-1499, median 1436 |
| Cold: the same | 2633, 2735 | 2649, 2705, 2733 |
| Page's thread held to read the 63, ms | 12-16 | 12-16 |

The load from this machine's own disk is what it was: the decode is on the browser's threads
either way. Without the first part it would not be: the element's way holds the page's thread
260 ms for the 63 AVIF files against 146-168 ms for the PNG files.

**The picture.** The map at the same stops as the first part, on WebGPU, on the WebGL2 backend
and on the lowest tier (queue `tools/session-1211/queue-a4.sh`, runs `l12-shots-*`): the front
orb was cut out of each pair at 0.01 and at 0.3, where it is 270 px across, and looked at:
the same picture. The Hub's Themes tab (`hub-themes-shot.mjs`): every icon asked for loaded
from its `.avif`, 512 px, none fell back to its glyph, and the two builds' captures agree to a
mean of 0.2-0.3 levels a pixel with none over 24. The consoles hold only the usual lines.

**Which browsers.** The desktop game's own browser reads AVIF. On the web it needs a browser
of 2023 or later (by the browsers' own release notes: Chrome 85, Firefox 93, Safari 16.4,
Edge 121; not tried here). An older one shows the Themes tab's glyphs and dark glass in the
orbs, and nothing else changes. If that floor is too high, near-lossless WebP reads everywhere
the game runs, at 10.4 MB: change `THEME_ICON_RUNTIME` in the script and the two `.avif` in
`theme-thumbnail-manifest.js` and `theme-thumbnail-assets.js`, and run the script.

**Left here.** The build still holds two copies of each twin (4.35 MB to save by having the
desktop's Themes tab load the hashed ones). The orbs use 256 px of the 512; a second, smaller
twin for the map was not made.

**To read it again:** `node tools/session-1211/imgtools/icon-formats.mjs <src/themes> <out>`
(sharp installed in that folder), `icon-format-decode-bench.mjs` and `hub-shot.sh <build>
<profile> <run>` as Electron scripts, `bash tools/session-1211/queue-a4.sh`.

### Step 6, third part: the forest's placements travel as arrays

The profile's row "the kept bake of the world is read from IndexedDB, on the page's thread".

**What it was.** The forest's scatter is 23,798 placements on High, each an object of 26 to 28
fields with three small arrays in it: 95,193 objects. They make two trips whole, and both are
the browser's structured clone, which rebuilds every object on the thread that receives it: from
the bake's worker to the page on a first launch, and into and out of the copy kept across
launches on every one after. Read by part on a real kept copy
(`tools/session-1211/idb-read-bench.mjs`): the whole record's read holds the page 55-76 ms; a
clone of the relief (12.6 MB of typed arrays) is 4 ms, of the textures (12.1 MB) 5-8 ms, of the
forest's shade (16.8 MB) 3.5 ms, and of the placements 58 ms. The time is the objects, not the
megabytes.

**What it is now.** The placements travel as columns: one typed array a field (numbers in
`Float64Array`, the six text fields as a list of their values and an index a tree), 236 bytes a
tree, 5.6 MB for High (`world/odyssey-forest-wire.js`). The worker packs the forest and hands the
buffers over; the loader makes the objects and keeps the packed form for the copy it writes; the
store keeps the forest packed and hands back the forest itself, so nothing outside those three
files sees a difference. A copy kept before this still reads. The trip is exact or it is not
taken: the packer learns the fields from the placements (names, order, which trees lack one),
and a value it has no column for makes it return nothing, and the forest goes as it always did.

**How the objects are made is most of it, and only a cold run shows it.** A load unpacks the
forest once, before the engine has optimised anything, so each way was timed on a page that had
never run it (`forest-wire-cold-bench.mjs`, six fresh pages each, the real High forest):

| On the page's thread | ms |
|---|---:|
| The browser's clone of the forest as objects (what it was) | 59-85 |
| The clone of the packed forest | 8 |
| Unpack: each placement written as one object with its fields spelled out | 3.4-3.9 |
| Unpack: the fields added one at a time under names read from the columns | 22-24 |
| Unpack: each placement begun as a copy of a ready one, then written by those names | 49 |

The last way beats the one above it once the engine has warmed to both (16 ms against 25) and
takes twice as long cold: a loop run again and again says little about one run. So the
scatter's own fields are spelled out in the module
(`PLACEMENT_FIELDS`), the loop by name stays for any other shape, and a test fails when the
scatter's fields and that list part ways.

**Measured** (against the second part's `ody-step14a`, High, 240 Hz, the desktop game's shader
cache. Two builds of this part: `ody-step15a`, and `ody-step15b` with one small change after
it, the packed forest held only when a copy will be written. The profiles and the first block
of loads are `15a`'s, `queue-a5.sh`, runs `l13-*`; the loads in the table are `15b`'s,
`queue-a7.sh`, runs `l15-*` and `l16-*`).

| The page's thread, in a profiled load | Before, ms | After, ms |
|---|---:|---:|
| A launch that has a kept copy: the record's read | 85 | 30 |
| A first launch: the workers' messages are taken in (the forest's is one of them) | 39 | 10 |
| A first launch: the copy is written | 84 | 45 |

(`tools/session-1211/prof-incl.mjs` on the four profiles.) What is left of the read is the
copy of 41 MB of typed arrays and the unpacking, 7 ms under the profiler. The
page's own report of long frames agrees on the write: 76 and 83 ms of script in the idle
callback before, 42 ms and under its 50 ms threshold after.

| Load, ms after the click | Before | After |
|---|---|---|
| Warm, the map's init (nine launches each, in alternating blocks of three) | 1,277-1,306, median 1,288 | 1,218-1,262, median 1,250 |
| Warm, the map active | 1,362-1,462, median 1,393 | 1,324-1,439, median 1,356 |
| Cold, the map active | 2,727, 2,762 | 2,646, 2,733, 2,774 |

The first block, six launches each with `15a`: the init 1,269-1,303 (median 1,279) against
1,238-1,262 (median 1,246), the map active 1,378-1,400 against 1,325-1,374, and cold 2,563 and
2,660 against 2,546, 2,644 and 2,703. In both blocks every launch of the new build has a
shorter init than every launch of the old.

A warm load is 0.03-0.04 s shorter: less than the 55 ms of work taken off the thread, because
part of the read used to fall while the page waited for the GPU's device (that span was
192-204 ms in eight of nine launches before and 152-169 ms in all nine after). A cold load is
unchanged within its spread: the forest arrives while the page waits for the bake, and the copy
is written while it waits for the compiles. (The cold launch at 2,774 was taken straight after
a build and the test suite; the two taken in turn with the old build's read 2,646 and 2,733.)
Frames over 20 ms in the six seconds after a cold reveal: 21 to 23 before (four launches) and
22 to 27 after (five), where the morning's runs of the two older builds read 20 to 27.

**Checked.** The forest that comes back is the forest that went in: on the real scatter every
field of every placement, in its order, compared with `Object.is` (so -0 and NaN count), the
buckets in their order holding the very placements, the floor and the shade byte for byte
(`tests/unit/odyssey-forest-wire.test.js`, and "difference: none" on the kept High forest in
`forest-wire-bench.mjs`). The forest's stretch was captured on the three surfaces, each against
the second part's capture: WebGPU from a fresh bake (the worker's message), the WebGL2 backend
from the copy that run kept (the record's read; its world step is 347 ms where a bake's is
1,299), the lowest tier from a fresh bake. The same trees stand in the same places; the grid's
cells differ by 0.5-1.7 levels, which is the butterflies and the clouds. No console line names a
bake, an error or a failure in the 24 runs.

**Left here.** The 30 ms left in the read is the typed arrays' own copy. Reading the record in a
worker and handing the buffers over would take it off the page, at the price of a worker's
start on every launch; not done. The packing itself runs in the worker and was not tuned.

**To read it again:** `idb-read-bench.mjs`, `forest-wire-bench.mjs` and
`forest-wire-cold-bench.mjs` as Electron scripts against a served build and a profile that holds
a kept copy (`--module=<odyssey-forest-wire.js>`), `bash tools/session-1211/queue-a5.sh` and
`queue-a7.sh`,
`after-reveal-gaps.mjs`, `console-flags.mjs` and `prof-incl.mjs` on its runs. A kept copy is
keyed by the build: each build needs a profile of its own to be warm.

### Step 6, fourth part: the mountain's sculpt plate bakes in a worker of its own

The profile's row "a first launch waits for the world's bake".

> **Read again on 12-11 with the game's window focused, as a player's is** ("Step 6: the bench's window was not focused, and the load read again as a player has it", below).
> Every number in this section was read with the bench's window unfocused, which this machine
> runs slower. Focused, this part is worth 0.05 s on the whole machine, not 0.15 s, and 0.16 s
> with eight processors; the rule (apart from eight processors up) stands.

**What it was.** A launch that has no kept copy of the world's bake (the first, and the first
after an update) makes the bake in workers, and the world's making waits for them: the world
step is 1.26-1.28 s of a 2.7 s load, where a launch with a kept copy takes 0.3 s for it. The probe
keeps the bake's own report now (the `world-bake landed` line: when it landed, and each lane's
time), and the report names the lane the page waited for (`ody-step15b`, four first launches):

| Lane | ms |
|---|---:|
| The relief, three bands at once | 253-313 each |
| The sun's fields, after the relief | 303-311 |
| The forest, after the relief | 768-837 |
| The four plates that depend on nothing, in a row in one worker: the ground's atlas 20-29, the detail 124-144, the macro 371-412, the mountain's sculpt plate 855-921 | 1,420-1,474 |
| **The bake has landed, after it began** | **1,476-1,533** |

The plates' worker was the last in, a quarter of a second after the forest, and the sculpt
plate was more than half of it. The four depend on nothing and not on one another: they ran in
a row because one worker held them.

**What it is now.** The sculpt plate (with the tarn's and the north lake's plates, which ride on
its record) is baked by a worker of its own, started with the others (`lane: 'sculpt'`; the
plates' worker is told to leave it). The other three take 571-610 ms together, the sculpt plate
923-1,032 ms, and the bake waits for the forest's chain instead. Machines that report fewer than
eight processors keep the four in one worker, as before: see "Smaller machines" below.

**Measured** (against the third part's `ody-step15b`, High, 240 Hz, the desktop game's shader
cache; first launches, the two builds in turn, every launch on a new profile. Two builds of this
part: `ody-step16a`, which gave the sculpt plate its worker from four processors up, and
`ody-step16b`, from eight, which is the same thing on this machine. Three blocks:
`queue-b1-a10.sh` with `16a`, runs `l18-*`; `queue-b1-a14.sh` and `queue-b1-a15.sh` with `16b`,
runs `l22-*` and `l23-*`).

| A first launch: the map active, ms after the click | Before | After |
|---|---|---|
| First block, four each | 2,668, 2,685, 2,718, 2,723 | 2,464, 2,510, 2,538, 2,541 |
| Second block, three each | 2,607, 2,641, 2,798 | 2,564, 2,593, 2,603 |
| Third block, six each | 2,683, 2,735, 2,737, 2,765, 2,790, 2,815 | 2,556, 2,570, 2,598, 2,615, 2,618, 2,637 |
| All thirteen: the median | 2,723 | 2,570 |
| The bake has landed, after it began | 1,343-1,562 | 1,206-1,324 |
| The world step | 1,161-1,368 | 1,058-1,163 |

A first launch is 0.15 s shorter by the medians (0.18, 0.05 and 0.14 s in the three blocks), and
within each block every launch of the new build is shorter than every launch of the old. The
second block's gap is the smallest because two of its old launches baked the sculpt plate in
0.73 and 0.77 s, where the other eleven took 0.84-0.92: in the row it is the plate whose time
moves most. Apart it takes longer than in the row, 0.92-1.03 s (likely because nothing has
warmed the engine to the noise the plates share; not measured), and still lands before the
forest. A launch that has a kept copy starts no worker and is unchanged: the init 1,247-1,279
before and 1,243-1,295 after with `16a` (six launches each, in alternating blocks), and
1,259-1,290 in three launches of `16b`.

**Smaller machines.** One more worker is one more thing for the processors to share, so the
same two builds were run with the game confined to some of the machine's processors
(`affinity-run.mjs`: the launcher confines itself and then starts the game, so every process of
the game is born confined; the file server is not). The page reads the whole machine's count
whatever the confinement, so the band count a smaller machine would pick was given by hand
(`?odysseyBakeBands=2` under eight processors), and in every row the new build had the sculpt
plate apart. Three first launches each, in turn (`queue-b1-a11.sh` and `queue-b1-a13.sh`, runs
`l19-*` and `l21-*`):

| The game confined to | Relief bands | Before: the map active, ms | With the sculpt plate apart |
|---|---:|---|---|
| 2 cores | 2 | 5,680, 5,918, 6,119 | 6,056, 6,086, 6,100 |
| 2 cores, two threads each | 2 | 4,129, 4,152, 4,199 | 4,053, 4,120, 4,135 |
| 4 cores | 2 | 3,110, 3,115, 3,148 | 3,081, 3,094, 3,132 |
| 6 cores | 2 | 2,404, 2,431, 2,456 | 2,418, 2,441, 2,452 |
| 4 cores, two threads each | 3 | 2,831, 2,861, 2,923 | 2,648, 2,661, 2,700 |
| 6 cores, two threads each | 3 | 2,616, 2,664, 2,748 | 2,399, 2,422, 2,514 |
| The whole machine: 16 cores, two threads each (the blocks above) | 3 | 2,607-2,815, median 2,723 | 2,464-2,637, median 2,570 |

From eight processors up it is 0.15-0.24 s. Under eight it gives nothing and costs nothing
that shows, for two reasons the lanes' times give. At two and four cores the lanes take turns
and each one's own time stretches (at four cores a band's worker takes 0.75-0.91 s where it
takes 0.32 on the whole machine, and the sculpt plate alone 1.45-1.83 s where it takes 1.0), so
the bake lands when its work is done however the work is cut: 2.00-2.06 s after it began
before, 1.94-2.02 s after. And at six cores, with the relief in two bands, the forest's chain is
as long as the four plates in a row: the bake landed at 1,451-1,456 ms before and 1,413-1,426
after. So the rule is the one the bands already follow: from eight processors the sculpt plate
has its own worker, under eight it stays with the others (`request.sculptApart ?? cores >= 8`;
a test holds the rule at 2, 4, 6, 8 and 32).

(Seen in passing, not looked into: confined to six cores of one thread each, this machine loads
faster than with all of itself, 2.40-2.46 s against 2.61-2.82, and it is the compiles, 0.40-0.42
s against 0.52-0.57. The numbers in a row above compare within the row only.)

**What a first launch waits for now, and why more bands do not help.** The bake lands when the
forest does: the relief's bands, then the forest's 789-852 ms. The relief is cut in three bands
on this machine, a choice of August, when the plates' lane hid whatever more bands could give;
so the band count was read again with the sculpt plate apart (`queue-b1-a12.sh`, runs `l20-*`,
three first launches each, in turn):

| Relief bands | A band's worker, ms | The bake has landed, ms | The map active, ms |
|---:|---|---|---|
| 3 | 320-329 | 1,265, 1,298, 1,321 | 2,491, 2,579, 2,604 |
| 4 | 277-290 | 1,290, 1,304, 1,322 | 2,570, 2,602, 2,603 |
| 6 | 204-213 | 1,259, 1,276, 1,322 | 2,561, 2,590, 2,636 |
| 8 | 183-186 | 1,126, 1,274, 1,307 | 2,429, 2,577, 2,589 |

The bands finish 0.14 s sooner at eight than at three and the bake lands no sooner (but for one
launch in twelve). What the forest's job waits for after the
bands is therefore not the bands' own work. Their results go to the page's thread, which merges
them and posts the forest's job and the sun's, and the page is making the renderer and
chapter 1 just then (the renderer's step and the creates', about 0.2 s each). Whether that
hand-over is the wait is the next thing to measure; the band count stays at three.

**Checked.** The bake is the same bake: the copy a first launch keeps was read out of six
profiles (two launches of the old build, two of `16a`, two of `16b`) and hashed array by array
(`idb-bake-hash.mjs`): 107 arrays (the relief, the sun's fields, the atlas and its four fields,
the detail, the sea's lace, the macro, the sculpt plate, the tarn, the lake, the forest's
columns and buckets), none differs. The world was captured with `16a` from a fresh bake at five
stops on WebGPU, and at the forest's stop and the summit's on the WebGL2 backend and on the
lowest tier, each against the third part's capture: the same mountain, the same trees and
boulders in the same places; what differs between two launches is the butterflies, the leaves
in the air and the birds. No console line names a bake, an error or a failure in the 92 runs. The worker's lanes
have a test of their own now (`tests/unit/odyssey-world-bake-worker.test.js`: which stages
each lane posts, the sculpt plate's three buffers in its transfer list, an error reported as an
error), beside the loader's (the lanes started, the plate that lands is the sculpt lane's, every
worker stopped).

**Left here.** A first launch waits for the forest's chain: the relief's bands, the hand-over,
the scatter (0.8 s in one worker, not profiled yet). When that chain is shorter than a second
the sculpt plate is last again: it is computed texel by texel and could be cut in bands as the
relief is. And while the bake is out the page waits: the world step is 1.06-1.16 s where a
launch with a kept copy takes 0.3 s for it, so about 0.8 s of a first launch is the page
waiting. The post chain and the director come after the world step; whether they need the
world, and so could be made in that wait, was not read.

**To read it again:** `bash tools/session-1211/queue-b1-a10.sh` (the two builds, cold and
warm), `queue-b1-a11.sh` and `queue-b1-a13.sh` (confined; `affinity-run.mjs <mask> <command>`),
`queue-b1-a12.sh` (the bands), `queue-b1-a14.sh` (the final build); the bake's lines are in each
run's `feel.json` under `console`; `idb-bake-hash.mjs` as an Electron script against a profile
that holds a kept copy.

### Step 6, fifth part: the relief's bands hand the heights to the forest's worker themselves

The profile's row "a first launch waits for the world's bake", where the fourth part left it:
whether the hand-over between the relief's bands and the forest's job is what the bake waits for.

> **Read again on 12-11 with the game's window focused, as a player's is** ("Step 6: the bench's window was not focused, and the load read again as a player has it", below).
> Every number in this section was read with the bench's window unfocused. Focused, this part
> is worth 0.14 s on the whole machine (the hand-over 0.08 s, six bands 0.06 s more), and the
> band rule stands.

**What it was.** The forest and the sun's fields are computed on the whole relief. The relief is
baked as row bands, each in a worker; every band went to the page, the page merged them, and
then it posted the two jobs, each with a copy of the merged heights, back to two of those
workers. To see who waited for whom, the bake's messages were stamped on the clock the page
shares with its workers (`performance.timeOrigin + performance.now()`): when a job began, when
its result left the worker, when the page took it in. Read with the fourth part's code and the
stamps (`ody-step16c`; four first launches at three bands and two at eight, `queue-b1-a16.sh`,
runs `l25-*`):

| ms after the bake began | Three bands | Eight bands |
|---|---|---|
| The jobs begin in the workers | 52-73 | 75-102 |
| A band's work | 262-335 | 124-187 |
| The last band's rows leave its worker | 382-407 | 263-288 |
| The page takes them in | 435-474 | 465-491 |
| The forest's job begins | 438-477 | 469-494 |
| The forest's work | 812-870 | 838-841 |
| The forest is in | 1,278-1,345 | 1,307-1,335 |

The page takes the bands in 0.44-0.49 s after the bake began whenever they are done: that is
when it comes up from the renderer's step and the creates. With three bands the forest's job
began 56-87 ms after the last band had left its worker (a band's message waited 53-130 ms for
the page); with eight bands the relief was done 0.12 s sooner and the job began no sooner,
0.2 s after it could have. That is why more bands gave nothing in the fourth part.

**What it is now.** The bands' workers hand the heights to each other. The page joins each
band's worker to the two that owe a job with a `MessageChannel`, and posts every band's worker
one message: its rows to bake, its ports, and, for band 0's worker, "then the sun's fields on
the whole relief", for band 1's, "then the forest". A worker bakes its band, sends a copy of
the height rows down each port (the band itself still goes to the page whole), and a worker
that owes a job starts it when it holds every band's rows, its own and the others'
(`mergeReliefMirror` builds from them the mirror the page's merge builds; a test holds the two
byte-equal whatever order the rows come in). The page still merges the bands, for its own
mirror and the height texture, and nothing waits for it; it no longer copies the merged heights
twice (4.2 MB each) for the two jobs. With one band (`?odysseyBakeBands=1`) the one worker
plants the forest and then bakes the sun's fields, as the page had it do. `?odysseyBakeViaPage=1`
is the way it was. The stamps stay: the bake's result carries its timeline and the board's
`world-bake landed` trace line prints it.

And the relief is cut in six bands where there are twelve processors or more (two under eight
and three from eight, as before): with the hand-over, more bands show. "The band count" below
has the measurements.

**Measured** (against the fourth part's `ody-step16b`, High, 240 Hz, the desktop game's shader
cache; first launches, the builds in turn, every launch on a new profile; the whole machine,
32 processors. Two builds of this part: `ody-step17a`, the hand-over with the band count as it
was and given by hand, and `ody-step17b`, the final one. `queue-b1-a17.sh`, runs `l26-*`, four
each; `queue-b1-a21.sh`, runs `l28-*`, six each).

| A first launch: the map active, ms after the click | Before (`16b`) | After |
|---|---|---|
| First block: the hand-over alone, three bands (`17a`) | 2,516, 2,586, 2,605, 2,613 | 2,510, 2,516, 2,527, 2,566 |
| First block: the hand-over, six bands | | 2,394, 2,396, 2,411, 2,445 |
| First block: the hand-over, eight bands | | 2,306, 2,363, 2,381, 2,393 |
| Second block: the final build (`17b`: six bands here) | 2,535, 2,536, 2,539, 2,552, 2,560, 2,618 | 2,370, 2,388, 2,402, 2,421, 2,443, 2,444 |
| Second block: the bake has landed, after it began | 1,272-1,327 | 1,114-1,146 |
| Second block: the world step | 1,075-1,137 | 920-1,009 |

A first launch on this machine is 0.13 s shorter by the second block's medians (2,546 against
2,412) and 0.19 s by the first's (2,596 against 2,404), and in both every launch of the new is
shorter than every launch of the old. The hand-over alone, at three bands, is 0.07 s (medians
2,596 and 2,522). In the final build's six launches the forest's job began 273-290 ms after the
bake did, 1-2 ms after the last band was done; the page took that band in at 423-496 ms, as
late as it always did, and nothing waited for it. A launch that has a kept copy starts no
worker and is unchanged: the init 1,274, 1,277 and 1,307 ms before, 1,250, 1,302 and 1,316
after (three launches each, in turn).

**The band count, and smaller machines.** The same builds with the game confined to some of
the machine's processors, as in the fourth part (`affinity-run.mjs`; the page reads the whole
machine's count whatever the confinement, so the band count was given by hand, and the sculpt
plate has its worker in every row, which under eight processors the game would not give it).
First launches in turn, three to eight a cell (`queue-b1-a18.sh`, `-a19.sh`, `-a20.sh`, runs
`l27-*`). Medians of the map active, ms; the number of launches in brackets:

| The game confined to | Before (`16b`) | The hand-over, same bands | Other band counts, with the hand-over |
|---|---|---|---|
| 2 cores of two threads, 2 bands | 4,110 (3) | 4,152 (3) | |
| 4 cores, 2 bands | 3,110 (8) | 3,131 (8) | |
| 6 cores, 2 bands | 2,468 (3) | 2,464 (3) | |
| 4 cores of two threads: 8 processors, 3 bands | 2,724 (6) | 2,708 (6) | four 2,705 (6), six 2,743 (3) |
| 6 cores of two threads: 12 processors, 3 bands | 2,444 (3) | 2,413 (6) | four 2,381 (6), six 2,353 (6) |
| 8 cores of two threads: 16 processors, 3 bands | 2,446 (3) | 2,369 (3) | six 2,255 (6), eight 2,241 (6) |
| 12 cores of two threads: 24 processors | | | six 2,405 (4), eight 2,403 (4) |
| The whole machine: 32 processors, 3 bands (the first block above) | 2,596 (4) | 2,522 (4) | six 2,404 (4), eight 2,372 (4) |

Under twelve processors nothing changes that these launches can show, and the stamps say why.
On 4 cores the last band is done 0.95-1.16 s after the bake began and the page took the bands
in within 23 ms: its busy stretch is long over, so there was no wait to take away (the same on
2 cores of two threads, within 1 ms, and on 6 cores, within 34). On 8 processors, at three
bands, the last band is done at 504-552 ms and the page took the bands in within 50 ms; at four
and at six bands the relief is done at most 0.05 s sooner (457-512 and 461-551 ms), since the
bands take turns on the same processors, and the forest's own work is that much longer
(1.00-1.07 s against 0.95-1.06). From twelve processors up the bands have processors of their
own, and six are ahead of three: at twelve the last band is done at 282-325 ms against 371-423
and a first launch is 0.06 s shorter (the bake landed at 1,194-1,253 ms against 1,240-1,301);
at sixteen, 258-293 against 382-393 and 0.11 s (1,093-1,117 against 1,178-1,244); on the whole
machine 0.12 s. Eight bands are no better than six at sixteen or at twenty-four, and 0.03 s
better at thirty-two on four launches each: not worth two more workers. So: six from twelve,
three from eight, two below (`defaultBandCount`; a test holds it at 2, 4, 6, 8, 11, 12, 16
and 32 processors). (The rows compare within the row only: they were read at different hours.)

**Checked.** The bake is the same bake at every band count. The copy a first launch keeps was
read out of nine profiles and hashed array by array (`idb-bake-hash.mjs`; `hash-profiles.sh`):
three of `16b` (three bands twice, two bands), two of the final build (six bands), four of
`17a` (two, three, four and eight bands). 107 arrays each, none differs. The world was captured
with the final build on the profile the fourth part's captures were taken on, its first run
there a fresh bake through the hand-over: five stops on WebGPU, the forest's stop and the
summit's on the WebGL2 backend and on the lowest tier (which bakes afresh too, a smaller
relief in six bands), each against the fourth part's capture: the same mountain, the same
trees and boulders in the same places; what differs is the butterflies, the leaves in the air
and the birds. (Captures on never-used profiles, each a fresh bake on its own backend, show
the same world framed without the map's header and panel.) No console line names a bake, an
error or a failure in this part's 142 runs. The hand-over has a test file of its own
(`tests/unit/odyssey-world-bake-handover.test.js`, real bakes and real ports: a band sends its
rows down every port; a job begins only when the last band is in, and its bytes equal the
direct bake's; one band plants the forest and then bakes the sun's fields; rows that do not
cover the plate are reported as an error, which sends the bake to the page's thread), beside
the loader's (one message a worker, its ports in the transfer list and joined as said; through
the page as before; no forest to plant; the band counts).

**Left here.** The forest and the sculpt plate now land together: the forest 1,117-1,146 ms
after the bake began (the bands' 0.2 s, then 0.84-0.86 s of scatter in one worker, not
profiled), the sculpt plate at 1,033-1,094 ms (0.95-1.01 s of work; it is computed texel by
texel and could be cut in bands as the relief is). The next 0.1 s of a first launch needs both
shortened. The bands are uneven, 148-217 ms in one launch (the rows over the mountain cost
more); strips dealt out in turn would even them, for 0.05 s at most by those times. And the
page still
waits: the world step is 0.92-1.01 s where a launch with a kept copy takes 0.28-0.31 s for it.

**To read it again:** `bash tools/session-1211/queue-b1-a16.sh` (the stamps before the change),
`queue-b1-a17.sh` and `queue-b1-a21.sh` (the builds in turn), `queue-b1-a18.sh`, `-a19.sh` and
`-a20.sh` (confined; `queue-b1-aff.sh <mask> <build> <profile> <run>`); `bake-timeline.mjs
<runs>` prints a launch's stamps as a table and `cold-summary.mjs <run prefix>` a group's
launches; `hash-profiles.sh <build> <profiles>` hashes kept copies. The probe keeps the whole
`world-bake landed` line now (6,000 characters; it kept 300).

### Step 6: the bench's window was not focused, and the load read again as a player has it

Found on 12-11 while looking for the fifth part's successor. It corrects numbers in this
record; nothing in the game was wrong.

**What was found.** The probe opened the game's window shown but not focused
(`win.showInactive()`), so that a bench would not take the keyboard from whoever sat at the
machine. On this machine (Ryzen 9 9955HX3D, Windows 11 build 26300) a program whose window is
not the focused one has its threads run slower when several of them are busy at once. A
player's game is focused. The bake's own jobs, run in workers of an otherwise idle page of the
same Electron (`tools/session-1211/worker-speed/`: the jobs bundled as one worker script, each
timed alone and then together as the bake starts them; two launches focused, four not):

| ms of work | Focused | Not focused |
|---|---|---|
| The sculpt plate, alone | 520-523 | 545-578 |
| The forest, alone | 532-541 | 612-625 |
| Six relief bands at once, each | 94-133 | 134-198 |
| As the bake begins (six bands, the plates and the sculpt plate at once): the three plates | 327-339 | 443-520 |
| ... the sculpt plate | 551-553 | 676-771 |
| As the bake goes on (the forest, the sun's fields and the sculpt plate at once): the forest | 535-547 | 625-659 |
| ... the sun's fields | 169-171 | 231-241 |
| ... the sculpt plate | 544-547 | 700-911 |

One job alone is 4-17 % slower without the focus; several at once are 15-65 % slower. Three
Chromium switches that keep a page from being treated as a background one
(`disable-renderer-backgrounding`, `disable-backgrounding-occluded-windows`, the EcoQoS feature
off) change nothing (two of the four unfocused launches had them, one all three and one the
first): it is how Windows runs the threads, not Chromium's doing. Which rule of Windows it is
was not read.

**In the game.** The fifth part's build (`ody-step17b`), the window focused and not, in turn
(`queue-b1-a24.sh`, first launches, runs `l31-*`; `queue-b1-a26.sh`, launches with a kept copy,
runs `l33-*`):

| ms | Focused | Not focused |
|---|---|---|
| A first launch: the map active, after the click | 1,855, 1,876, 1,893 | 2,366, 2,456, 2,465 |
| ... the world step | 655-711 | 929-1,012 |
| ... the first compiles | 421-426 | 525-559 |
| A launch with a kept copy: the map active | 1,142, 1,147, 1,250, 1,252 | 1,377, 1,404, 1,419, 1,447 |
| ... the map's init | 1,057-1,082 | 1,240-1,307 |
| ... the world step | 227-237 | 275-285 |
| ... the first compiles | 338-361 | 434-463 |
| ... late frames in the six seconds after the reveal: over 6.3 ms | 58-60 | 77-85 |
| ... over 11.4 ms | 28-32 | 44-46 |

A first launch is 0.58 s shorter focused, and a launch with a kept copy 0.2 s. **Every load in
this record before this section was read unfocused**: the audit's 2.45 s and 1.35-1.44 s (§3),
the "Today" of the load's bar (§11), "where the load stands" above, and the five parts of
step 6. So were the frame times and the GPU times of steps 1 to 5; see "Not read again" below.

**The probe.** `--focus=1` opens the window with `show()` and `focus()`, and the run's log and
its `feel.json` say whether the window had the focus when it opened and after the load
(`focus {asked, atOpen, afterStart}`). A focused bench takes the keyboard for the fifteen
seconds of each launch. Every launch that asked for the focus kept it to the end (the 7 above
and the 30 and 63 below), and none that did not ask had it. Runs are compared only with runs of
the same kind of window. The repo's own probe (`scripts/odyssey-feel-probe.mjs`) has the same
switch now and writes the same record. The other benches that time a window open it unfocused
still (`scripts/theme-fleet-bench-worker.mjs`, `scripts/breathing-gpu-bench.mjs`,
`scripts/breathing-stage-change-probe.mjs`): what the focus is worth to their readings was not
measured.

**The fourth and fifth parts, read again focused** (`queue-b1-a25.sh`, runs `l32-foc-*`: first
launches, six of each build in turn, every launch on a new profile; the whole machine):

| | The map active, ms after the click | Median | The bake has landed, ms |
|---|---|---:|---|
| Main, the third part (`ody-step15b`) | 2,013, 2,042, 2,047, 2,068, 2,095, 2,131 | 2,058 | 1,033-1,078 |
| The fourth part (`16b`): the sculpt plate apart | 2,004, 2,006, 2,009, 2,011, 2,021, 2,038 | 2,010 | 981-1,033 |
| The fifth part (`17b`): the hand-over, six bands | 1,851, 1,852, 1,854, 1,888, 1,889, 1,900 | 1,871 | 862-888 |
| The fifth part with three bands (`?odysseyBakeBands=3`) | 1,911, 1,915, 1,921, 1,938, 1,954, 2,022 | 1,930 | 927-949 |
| The fifth part through the page (`?odysseyBakeViaPage=1`), six bands | 1,850, 1,887, 1,901, 1,919, 2,031, 2,072 | 1,910 | 868-1,029 |

- **The fourth part is worth 0.05 s** on this machine as a player has it, not the 0.15 s its
  section gives. Focused, the four plates in a row take a second, not a second and a half (the
  ground's atlas 19-20 ms, the detail 102-110, the macro 260-278, the sculpt plate 587-636), so
  the plates' lane was only just the last in. With eight processors it is worth more: see the
  rules below.
- **The fifth part is worth 0.14 s** (its section: 0.13-0.19 s), and every launch of it is
  shorter than every launch of the fourth part. Of that the hand-over at three bands is 0.08 s
  and six bands 0.06 s more.
- **What the hand-over takes away, focused.** The page is busy from about 0.22 to 0.39 s after
  the bake begins. Three bands are done at 0.27-0.29 s, inside that: in five launches of six
  the page had them 75-112 ms late (7 ms in the sixth). Six bands are done at 0.20-0.24 s,
  mostly just before it: through the page, four launches of six began the forest 3 ms after
  the last band and two began it 145 and 151 ms after, and those two are the 2,031 and the
  2,072. With the hand-over the forest began 0-2 ms after the last band in all twelve
  launches (six bands and three).

The fifth part's timeline, focused (six launches; ms after the bake began):

| | Its work | In at |
|---|---|---|
| The six relief bands | 95-152 each | the last at 204-217 |
| The sun's fields | 201-210 | 409-425 |
| The three plates | 420-446 | 486-514 |
| The sculpt plate | 655-687 | 722-757 |
| The forest | 649-686 | 867-893 |

**The rules by processor count, read again focused.** The rules were set on unfocused
launches, where everything that runs at once is slowed, so each was read again
(`queue-b1-a27.sh`, runs `l34-*`: the game confined to some of the machine's processors as in
the fourth part, the window focused, first launches in turn within a row, three a cell). A
lever was added for it: `?odysseyBakeCores=N` lays the bake out as a machine that reports N
processors would (how many bands, whether the sculpt plate has its worker), since the page
reads the whole machine's count whatever the confinement; the fourth and fifth parts had to
give the band count by hand and could not ask for the plates together. The map active, ms:

| The game confined to | As the game lays it out there | Other layouts |
|---|---|---|
| 2 cores of two threads | two bands, the plates together: 4,153, 4,171, 4,255 | the sculpt plate apart: 4,185, 4,194, 4,244 |
| 4 cores | two bands, together: 2,967, 2,970, 3,044 | the sculpt plate apart: 3,108, 3,113, 3,114. Three bands: 2,952, 2,988, 3,014. Through the page: 2,987, 3,049, 3,066 |
| 6 cores | two bands, together: 2,347, 2,388, 2,398 | the sculpt plate apart: 2,407, 2,411, 2,414. Three bands: 2,410, 2,451, 2,506 |
| 4 cores of two threads: 8 processors | three bands, the sculpt plate apart: 2,514, 2,536, 2,602 | the plates together: 2,648, 2,698, 2,699. Two bands: 2,568, 2,605, 2,619. Six bands: 2,553, 2,593, 2,609. Through the page: 2,494, 2,539, 2,615 |
| 6 cores of two threads: 12 processors | six bands, apart: 2,108, 2,144, 2,161 | three bands: 2,132, 2,214, 2,222. Four bands: 2,087, 2,130, 2,184. Through the page: 2,123, 2,206, 2,231 |
| 8 cores of two threads: 16 processors | six bands, apart: 1,930, 1,939, 2,001 | three bands: 1,994, 2,013, 2,026. Eight bands: 1,976, 2,004, 2,016 |
| The whole machine: 32 processors (the block above) | six bands, apart: median 1,871 | three bands: 1,930. Through the page: 1,910 |

Every rule stands. The sculpt plate apart is worth 0.16 s at eight processors (more than on
the whole machine), nothing at six cores or at two cores of two threads, and costs 0.14 s at
four cores: apart from eight up, as it is. Three bands are the best of two, three and six at
eight processors, and two are as good as three or better under eight. Six bands are ahead of
three by 0.07 s at twelve and at sixteen processors and by 0.06 s on the whole machine; four
bands read the same as six at twelve, eight no better than six at sixteen. By the medians the
hand-over is 0.08 s at four cores, nothing at eight processors and 0.06 s at twelve, and the
launches overlap in each: three a cell do not settle it, and nowhere is it a loss. No rule was
changed; the loader's notes quote these numbers now. (The rows compare within the row only.)

**Against the bars.** A first launch is 1.85-1.90 s on this machine with the fifth part (main,
the third part: 2.01-2.13 s), under the proposed 2.0 s. A launch with a kept copy is
1.14-1.25 s, the map's init 1.06-1.08 s of it, against the proposed 1.0 s. Both bars were
proposed against the audit's unfocused numbers and are the owner's to set.

**Not read again.** The first three parts of step 6 (the icons' decode, the AVIF twins, the
forest's arrays) were measured unfocused and not re-read: each takes work off the page's own
thread, which the focus slows least. The frame times and GPU times of steps 1 to 5, and the
theme fleet's frame rates, were read unfocused too. Each was a comparison of two builds under
the same window, so what a step took away it took away; how large it is for a player may
differ, as the fourth part's did. The late frames after the reveal in the table above say the
unfocused readings are the worse ones there too. To be read before step 7 quotes a frame time
as a player's.

**Left here: what the forest's job is made of.** The forest is the last of the bake to land,
0.87-0.89 s after it begins: the bands' 0.21 s, then 0.65-0.69 s of one worker. Its job run
alone in Node and profiled by function (`tools/session-1211/scatter-prof/`; cold, as the
worker runs it; 23,798 placements): finding the candidate sites 0.20 s (half of it
`forestGroundAt`, which says what wood grows at each), the planting passes 0.10 s, each
grove's light 0.05 s, the floor, the fields and the buckets 0.06 s; then the shade map 0.18 s
(0.13 s of it splatting each crown) and the packing 0.04 s. No one function holds it. The
candidates and the shade map are each a sum over independent sites, so they could be shared
out between the bands' workers, which stand idle once the relief is whole; the sculpt plate,
in at 0.72-0.76 s, is then the last and would need its bands too. The page waits meanwhile:
the world step is 0.69-0.72 s on a first launch and 0.23 s with a kept copy.

**To read it again:** `bash tools/session-1211/queue-b1-a24.sh` and `-a26.sh` (focused against
not), `queue-b1-a25.sh` (the builds, focused), `queue-b1-a27.sh` (confined and focused);
`cold-summary.mjs <run prefix>` and `bake-agg.mjs <run prefix>` (the lanes and the timeline
over a group of launches) from `runs/`; `grep "focus {" <run>.log` for whether a launch kept
the focus.

### Step 6, sixth part: the two noise fields ride in the world's bake

On 12-11, on the fifth part's code as the focused reading left it (`ody-step17d`). Every load in
this section was read with the game's window focused.

**What a repeat launch's page is busy with.** A launch with a kept copy waits for no bake: its
1.14 s is the page's own thread. A CPU profile of one (`l37-prof-warm-foc`; `--cpuprofile=start`
slows the load by about a fifth, so the rows are to be read against each other, not against the
tables), from the init's first line to the live map, 1,345 ms sampled. Each row with all it
calls:

| | ms |
|---|---:|
| Three's building of the shaders for the first compiles | 249 |
| ... of it the round Earth's weather grain, baked when the sky's shader is built | 53 |
| The world's making (`createOdysseyWorld`) | 251 |
| ... of it the sea's scenery | 80 (the rocks' geometry 59 of it) |
| ... the boulders placed, each tried against every tree | 27 |
| ... the lake's mask | 25 |
| Chapter 1's environment | 106 |
| The director's setup (`setupDirector`) | 98 |
| ... of it the corridor's haze field, baked | 70-73 |
| The clouds' data, unpacked | 43 |
| The orbs' wall texture | 31 |
| The path (`buildPath`) | 31 |
| The kept copy, read back | 30 |
| Garbage collection | 61 |
| In no function | 155 |

Two of the rows are arithmetic with the same answer at every launch: the corridor sheets' haze
field (512 x 512, one byte a texel, four 5-octave fBm reads each: 62-74 ms run cold in Node) and
the round Earth's weather grain (256 x 256, four floats a texel: 49-52 ms). Neither reads the
world or the quality tier. The page baked both on its own thread at every launch, each where it
was first asked for.

**What was done.** The two fields are a plate of the world's bake, `noise`, beside the ground's
atlas and the sun's fields: a first launch makes them in a worker, they are kept in IndexedDB
with the rest of the bake, and every later launch reads them back with the rest.

- `composition/odyssey-corridor-fbm-bake.js` (new, no three in it) holds the haze field's
  arithmetic, moved word for word out of `odyssey-corridor-field.tsl.js`, which now only makes
  the texture. `odyssey-earth-weather-bake.js` had no three in it already.
- Each of the two modules keeps its own bake as the fallback, and takes a field made elsewhere
  (`seedCorridorFbmData`, `seedEarthWeatherNoise`) only when it has none yet and the field has
  the right type and length: a field in use is never swapped under its texture.
- `world/odyssey-world-bake-noise.js` (new) is the plate: the worker's job, the check a kept
  copy must pass, and `seedNoiseFields`, which the board calls the moment the bake lands, ahead
  of the director's setup and the sky's shader build.
- A kept copy without the plate, or with fields of another size, reads as a miss
  (`isUsableStoredWorldBake`) and the bake runs once more.
- With no worker (the bake's synchronous twin), in a test or in the playground, the modules
  bake their own as before. The bytes are the same either way.

**Where the job runs.** On the first band's worker, behind the sun's fields
(`mirrors[0].after`; through the page, posted after the sun's fields' job). The fields need
nothing from the relief, so any worker could make them; that one is free long before the bake
lands on every size of machine, where the plates' worker is the last in on some. That worker is
retired by the noise job now, its last, and not by the sun's fields. On the whole machine (six
first launches): the job begins 408-439 ms after the bake, takes 143-158 ms beside the forest
and the sculpt plate, and is in at 551-589 ms; the forest is in at 856-894 ms.

**Measured** (`queue-b1-a28.sh`, runs `l38-*`: the build before, `ody-step17d`, and the build
with the plate, `ody-step18a`, in turn; six first launches each, every one on a new profile,
then six launches each with a kept copy; the whole machine; every launch kept the focus and no
console line was flagged):

| ms | Before (`17d`) | With the plate (`18a`) |
|---|---|---|
| A first launch: the map active, after the click | 1,838, 1,852, 1,868, 1,888, 1,897, 1,959 | 1,752, 1,753, 1,753, 1,766, 1,768, 1,789 |
| ... median | 1,878 | 1,760 |
| ... the post chain and the director | 81-92 | 24-25 |
| ... the first compiles | 396-438 | 348-372 |
| ... the world step | 656-709 | 659-711 |
| ... the bake has landed | 864-894 | 863-897 |
| A launch with a kept copy: the map active | 1,128, 1,136, 1,140, 1,140, 1,141, 1,141 | 1,024, 1,036, 1,053, 1,055, 1,056, 1,060 |
| ... median | 1,140 | 1,054 |
| ... the map's init | 1,045-1,066 | 942-965 |
| ... the post chain and the director | 81-88 | 21-23 |
| ... the first compiles | 343-364 | 294-328 |
| ... the world step | 227-230 | 225-232 |

A first launch is 0.12 s shorter and a launch with a kept copy 0.09 s; every launch of the new
build is shorter than every launch of the old, in both. The bake lands when it did: the job
rides a worker that had nothing left to do. The six seconds after the reveal read the same
(frames over 11.4 ms, first launches: 42-53 before, 46-51 after; with a kept copy 29-32 and
29-34).

**Smaller machines** (`queue-b1-a29.sh`, runs `l39-*`: first launches, the game confined to
some of the machine's processors and laid out as such a machine with `?odysseyBakeCores=N`,
the two builds in turn, three each; every launch kept the focus, no console line flagged). The
map active, ms:

| The game confined to | Before (`17d`) | With the plate (`18a`) |
|---|---|---|
| 2 cores of two threads | 4,135, 4,214, 4,214 | 4,059, 4,083, 4,122 |
| 4 cores | 2,985, 3,035, 3,060 | 2,980, 3,014, 3,110 |
| 6 cores | 2,351, 2,355, 2,414 | 2,222, 2,223, 2,310 |
| 4 cores of two threads: 8 processors | 2,571, 2,585, 2,585 | 2,410, 2,502, 2,523 |
| 6 cores of two threads: 12 processors | 2,068, 2,089, 2,122 | 1,959, 1,965, 2,018 |

No size loses. At four cores it is even: the bake lands 0.06 s later by the medians
(2,005-2,123 ms against 1,926-2,028; the page and three workers already fill four cores, so
the job's time comes out of the others'), and the page gets that back in what it no longer
bakes. At the other sizes a first launch is 0.08-0.13 s shorter by the medians.

**The same bytes.** A test pins the SHA-256 of each field (`odyssey-world-bake-noise.test.js`);
the haze field's old code, cut from the commit before and run, gives the pinned hash. The kept
copies were read back out of the profiles and hashed (`hash-profiles.sh`): the new build keeps
109 arrays where the old kept 107, two profiles of the new build agree in every one, and
against the old build's the only difference is the two added arrays, which hash to the pinned
values.

**The look.** Captures of the two builds at five stops of the path, from the high air into
space (0.56, 0.62, 0.66, 0.70, 0.80: the corridor's sheets are the cloud banks of the first
four and the nebula sheets of the last, and the round Earth is in the frame at 0.70), the new
build twice (the fields from the worker, then from the kept copy), then on the WebGL2 backend
and on the lowest tier at 0.66 and 0.80 (`queue-b1-a30.sh`, runs `l40-shots-*`). No console
line was flagged in any of the seven runs. The frames looked at side by side match by eye
(0.66 and 0.70 on WebGPU, 0.80 on WebGL2; the lowest tier's 0.66 draws as it should); every
pair was compared pixel by pixel. The scene moves between any two captures: the mean
difference is 0.6-1.0 levels of 255 between the new build's own two and 0.6-1.6 before against
after. The largest was read further: at 0.66 the foot of the frame was 2 and 4 levels brighter
in the new build's two captures than in the old build's one. Repeated, twice more each in turn
(`queue-b1-a31.sh`, runs `l41-shots-*`), the old build's three captures read 154.9-159.5 there
and the new build's four 156.9-159.0: the scene's own slow drift, inside which the two builds
cannot be told apart (`png-diff.ps1`, `png-diff-grid.ps1`, `png-region-mean.ps1`).

**Against the bars.** A first launch is 1.75-1.79 s on this machine, under the proposed 2.0 s.
A launch with a kept copy is 1.02-1.06 s, the map's init 0.94-0.97 s of it, against the
proposed 1.0 s. The bars are the owner's to set.

**Left, for every launch, in the profile's order.** Three's building of the shaders is the
largest (0.2 s without the grain) and the least simple: which of the first compiles the arrival
needs. The world's making is next: the sea's rocks 0.06 s, the boulders' placing 0.03 s (each
boulder is tried against every tree), the lake's mask 0.03 s. Then the clouds' data, unpacked
on the page (0.04 s; its unpacking has no three in it and could be a worker's), the orbs' wall
texture and the path (0.03 s each). For a first launch the forest's job is still the last in
(the section above).

**To read it again:** `bash tools/session-1211/queue-b1-a28.sh` (the two builds, focused, first
launches and launches with a kept copy), `queue-b1-a29.sh` (confined), `queue-b1-a30.sh` and
`-a31.sh` (the pictures); `cold-summary.mjs <run prefix>` and `bake-agg.mjs <run prefix>` from
`runs/`; `prof-top.mjs <cpuprofile> --from=100 --to=1450` for the profile's rows and
`prof-where.mjs <cpuprofile> <build dir> <names>` for the source behind a minified name.

### Step 6, seventh part: the clouds' file is unpacked by a worker

On 12-11, on the sixth part's code (`ody-step18b`: the sixth part's final tree, the same built
code as `18a`). Every load here was read with the game's window focused.

**What was found.** The next row of the sixth part's profile that is no three's and no
world's: the clouds' data. `clouds.dat` (3.7 MB, a gzip of predicted planes, 16.9 MB inside) is
asked for when the world is made; the browser fetches and gunzips it, and then the page turned
the planes back into the four 3D grids itself (the shapes' distance field, the sun's light, the
air's, the billow noise: 17.7 MB): 55 ms of arithmetic in that profile, run a few milliseconds at
a time between the first compiles, from 0.98 s to 1.61 s of the profiled launch, 43 ms of it
before the map was live.

**What was done.** A worker unpacks the file.

- `world/odyssey-cloud-unpack.js` (new, no three in it) holds the unpacking, moved word for
  word out of `odyssey-cloud-data.js`, with `unpackVolumesNow` for a thread that has no frame
  to let through.
- `world/odyssey-cloud-data.worker.js` (new; 3 KB built) says when it is up, answers the
  file's bytes with the four grids, and hands the file back with the reason if it cannot
  unpack it. The bytes and the grids change hands by transfer, not by copy.
- `odyssey-cloud-data.js` starts the worker as the file is asked for, so that it is up when
  the bytes are. The page still fetches and gunzips: both are the browser's own threads' work,
  and the page's fetch is the one known to reach the file on every host the game runs on.
- The page unpacks the file itself, as before, where there is no worker, where it fails
  before it is up, where it hands the file back, where it fails with the file in hand (the
  file is then read again) and where it has not answered in eight seconds; each but the first
  leaves a line on the console.

**Measured** (`queue-b1-a32.sh`, runs `l42-*` and `l43-*`: the build before, `ody-step18b`, and
the build with the worker, `ody-step19a`, in turn; twice four first launches each, every one on
a new profile, and twice eight launches each with a kept copy; the whole machine; every launch
kept the focus and no console line was flagged). Medians, with the ranges:

| ms | Before (`18b`) | With the worker (`19a`) |
|---|---|---|
| A launch with a kept copy (16 each): the map's init | 942 (921-982) | 920 (899-929) |
| ... the first compiles | 306 (292-321) | 274 (264-287) |
| ... the warm-up render | 44 (41-53) | 46 (44-55) |
| ... the board visible, after the click | 1,805 (1,783-1,845) | 1,783 (1,761-1,793) |
| ... the map active, after the click | 1,042 (1,015-1,065) | 1,027 (1,002-1,052) |
| A first launch (8 each): the map's init | 1,596 (1,528-1,616) | 1,566 (1,549-1,603) |
| ... the first compiles | 364 (333-380) | 339 (334-369) |
| ... the map active, after the click | 1,736 (1,698-1,808) | 1,726 (1,676-1,801) |

The map's init is 0.02 s shorter at every launch. With a kept copy the first compiles are
shorter in every launch of the new build than in any of the old, and all but one of the old
build's inits are longer than every one of the new build's.
The map-active reading says 0.015 s by the medians and its ranges overlap: the tenth of a
second before the init varies by more than the gain. First launches vary by more still, and
eight each do not tell the map-active readings apart; their init and compiles agree with the
others. The six seconds after the reveal read the same (frames over 11.4 ms with a kept copy:
25-33 before, 24-31 after; over 20 ms: 5-8 and 5-9).

That is less than the 55 ms of work taken off the page. A fifth of it already ran after the map
was live; where the rest of the difference goes was not traced. A profile of a launch of the
new build (`l45-prof-warm-19a`) confirms where the work is: the unpacking, 39 ms of the page's
own time in the load before, is not among the page's functions.

**Smaller machines** (`queue-b1-a33.sh`, runs `l44-*`: first launches confined and laid out as
in the sixth part, the two builds in turn, three each). The map active, ms: at four cores
2,935, 2,961, 2,991 before and 2,794, 2,949, 2,968 with the worker; at two cores of two
threads 4,002, 4,043, 4,106 and 3,996, 4,017, 4,068. Even: the file is asked for when the
world is made, after the bake has landed, so the worker does not run beside the bake's.

**The same bytes, the same look.** A test runs the worker's own code on the shipped file and
compares its four grids with the stepped unpacking's; another runs the page's side against a
stand-in worker through every way of failing. Captures of the two builds with the clouds in
the frame (`queue-b1-a34.sh`, runs `l46-shots-*`: 0.56, 0.66, 0.70 on WebGPU; the new build at
0.66 and 0.80 on the WebGL2 backend and on the lowest tier, against the sixth part's captures
there): the clouds stand as they did, no console line was flagged, and pixel by pixel the pairs
differ as two captures of one build do (mean 0.7-1.1 levels of 255).

**Left, for every launch.** As the sixth part lists it, less the clouds' data: three's building
of the shaders, the world's own making (the reef's rocks 0.06 s, the boulders' placing 0.03 s,
the lake's mask 0.03 s), the orbs' wall texture and the path. The reef's rocks are
`buildReefRockGeometry` (`world/odyssey-ocean-reef.js`): arithmetic on the relief and the rail,
the same at every launch, so a plate of the world's bake as the forest's placements are.

**To read it again:** `bash tools/session-1211/queue-b1-a32.sh <prefix> 18b 19a 4 8` (any two
builds, focused, first launches and launches with a kept copy), `queue-b1-a33.sh <prefix> 18b
19a 3 "0x55 4" "0xF 4"` (confined), `queue-b1-a34.sh` (the pictures); `prof-when.mjs
<cpuprofile> <names>` for when a function runs in a profile.

### Step 6, eighth part: the sea's reef rides in the world's bake

On 12-11, on the seventh part's code (`ody-step19b`: the seventh part's final tree). Every load
here was read with the game's window focused.

**What was found.** The row the seventh part left first in the world's own making: the sea's
scenery, 83 ms of the page's thread in a repeat launch's profile (`l45-prof-warm-19a`), 63 ms of
it the reef's rock and 5 ms its kelp. The reef is the island's underwater flank: the stacks, the
needle, the kelp tower and the gardens the orbs of chapter 2 look at, 233,391 vertices of rock
on the high lane and 167,688 on the low. All of it is arithmetic on the relief, on the stretch
of the rail that runs through open water, on the sea's level, the quality lane and the direction
the light comes down in (it is baked into the rock). None of that changes between launches, and
the page worked it out on its own thread at every one.

**What was done.** The reef is a plate of the world's bake, `reef`, beside the forest's
placements and the noise fields: a first launch makes it in a worker, it is kept in IndexedDB
with the rest of the bake, and every later launch reads it back.

- `world/odyssey-ocean-reef.js` has no three in it now. Its builders return arrays
  (`buildReefRockData`, `buildReefKelpData`, `buildReefPoolData`), the arithmetic untouched, and
  `openWaterRail` is the rail's stretch through open water, moved out of the world's renderer so
  that the worker and the page ask one function.
- `world/odyssey-ocean-reef-geometry.js` (new) is the page's half: it wraps the arrays as
  geometries without copying them, and keeps the old builders' names for the page's own build.
- `world/odyssey-world-bake-reef.js` (new, no three in it) is the plate: the worker's job
  (`bakeReefData`: the plan, the rock, the kelp, and what they were made from), the shape a kept
  copy must have (`isReefData`), and `reefDataFits`, which the scenery asks before it draws a
  plate: the open water, the sea's level, the lane and the light's direction it was made from
  must equal, number for number, what the page would build from.
- A plate that does not fit, or no plate (the bake's synchronous twin, a test, the playground),
  and the page plants its own reef as before: the bytes are the same either way.
- The board asks for the plate with the world's rail, the sea's level, the lane and the light's
  direction (`readWorldBuildOptions`), and they are part of the bake's key: the other lane is
  another kept copy. A kept copy without the plate reads as a miss and the bake runs once more.
- The gardens' pools are built on the page as before, from the plate's plan: 726 vertices.

The plate is 13.1 MB (the rock 12.1 MB, the kelp 0.9 MB): the bake's worker bundle is 799 KB
where it was 769, the kept copy is 13 MB larger, and the session's bake, which outlives the
board as CPU memory, holds the arrays the geometries held alone before.

**Where the job runs.** On the first band's worker, behind the sun's fields and the noise
fields; that worker is retired by the reef's job now, its last. The job needs the relief:
where the bands hand the heights over themselves, that worker has put it together for the sun's
fields already; where the page merges them, it posts the worker a copy with the job. On the
whole machine (six first launches): the noise fields are in 533-567 ms after the bake begins,
the reef's job takes 84-103 ms beside the forest's and the sculpt plate's and is in at
617-664 ms, the sculpt plate at 718-759 ms and the forest, still the last, at 863-899 ms.

**Measured** (`queue-b1-a32.sh l47 19b 20a 6 12`: the build before and the build with the
plate, in turn; six first launches each, every one on a new profile, then twelve launches each
with a kept copy; the whole machine; every launch kept the focus and no console line was
flagged). Medians, with the ranges:

| ms | Before (`19b`) | With the plate (`20a`) |
|---|---|---|
| A launch with a kept copy (12 each): the map active, after the click | 1,031 (1,003-1,052) | 953 (935-976) |
| ... the map's init | 917 (905-933) | 853 (838-861) |
| ... the world step | 224 (221-228) | 153 (149-156) |
| ... the first compiles | 272 (261-289) | 284 (269-297) |
| ... the warm-up render | 46 | 48 |
| ... the board visible, after the click | 1,779 (1,767-1,795) | 1,715 (1,700-1,724) |
| A first launch (6 each): the map active, after the click | 1,727 (1,710-1,769) | 1,684 (1,638-1,692) |
| ... the map's init | 1,576 (1,563-1,605) | 1,519 (1,502-1,558) |
| ... the world step | 691 (669-696) | 626 (616-657) |
| ... the first compiles | 338 (327-375) | 347 (337-363) |
| ... the bake has landed | 862 (851-878) | 876 (867-902) |

A launch with a kept copy is 0.08 s shorter and a first launch 0.04 s; every launch of the new
build is shorter than every launch of the old, in both. The world step gives back 0.07 s, what
the profile said the rock and the kelp took. A profile of a launch of the new build
(`l50-prof-warm-20a`, read with `prof-has.mjs`, which finds a function in a minified build by a
literal in its text) confirms it: the rock's and the kelp's builders are in no sample, and the
sea's scenery is 7 ms where it was 83.

**What a first launch does not get whole.** A first launch was read three times (`l47-*`, six
each; `queue-b1-a32.sh l52 19b 20b 8 0`, eight each; `queue-b1-a38.sh l54 19b 20b 8`, eight
each, with the write timed): 0.04, 0.07 and 0.07 s shorter by the medians (1,727 to 1,684 ms,
1,830 to 1,764, 1,750 to 1,676; the machine differs from round to round, the builds within one
do not), where a repeat launch gets 0.08 s. The bake lands 4-20 ms later by the medians of the
rounds: the reef's job runs beside the forest's. And its first compiles read 8-9 ms longer each
time, which is the kept copy's write. The page writes the copy at its first idle moment, which
falls in the first compiles, 1.26-1.39 s after the click, and the put clones the whole bake on
the page's thread: 47-56 ms with the plate where it was 39-42 (the probe's `--bakeWriteLog=1`).
The write is on disk 65-87 ms after its put begins. With the write swallowed (`--noBakeWrite=1`,
`queue-b1-a37.sh`, runs `l53-*`, eight first launches each) the two builds' compiles read the
same (343 and 344 ms by the medians) and a first launch is 0.08 s shorter, as a repeat one is.
With a kept copy the first compiles read 12 ms longer by the medians, the ranges overlap, no
write runs there, and what fills them was not traced.

**One frame that varies more.** Every first launch has one long frame just after the cover is
gone: the fourth step's leftover (below). In the old build it read 65.6-73.5 ms in 22 first
launches; in the new build 60.2-83.8 ms, six of the 22 longer than the old build's longest and
four shorter than its shortest (medians: 68.9, 69.4 and 68.4 ms before; 71.1, 71.1 and 68.1
after). A repeat launch's reads the same in the two builds (31-37 and 32-39 ms, twelve each).
Two causes were tried and neither is shown. The write: without it the two builds read alike in
eight launches each (57.5-68.4 and 66.3-74.6 ms), yet it is on disk 1.1 s before that frame,
and how it would reach the frame is not known. Garbage collection: none falls in the frame (profiles of
first launches, `queue-b1-a39.sh`, runs `l55-prof-*`, read with `prof-frame.mjs`). In that frame
the page does the same in both builds: it waits 43-44 ms for the GPU's side, draws for 4-5 ms,
and three builds shaders for a compile that warms ahead, 8 and 10 ms of it in the old build's
two profiles and 15 ms in the new build's one. Which part of that build meets the stall is a
matter of timing, and everything ahead of it is 0.06 s earlier now; that is a reading of three
profiles, not a finding. It is left with the fourth step's leftover. The rest of the six
seconds after the reveal read the same: frames over 20 ms, 8-16 before and 7-15 after (22 first
launches each), and 5-9 in both with a kept copy.

**Smaller machines** (`queue-b1-a33.sh l48 19b 20a 3 …`: first launches, the game confined to
some of the machine's processors and laid out as such a machine with `?odysseyBakeCores=N`, the
two builds in turn, three each; every launch kept the focus, no console line flagged). The map
active, ms:

| The game confined to | Before (`19b`) | With the plate (`20a`) |
|---|---|---|
| 2 cores of two threads | 4,029, 4,048, 4,050 | 4,006, 4,030, 4,083 |
| 4 cores | 2,911, 2,947, 2,994 | 2,861, 2,950, 2,968 |
| 6 cores | 2,222, 2,226, 2,242 | 2,189, 2,201, 2,214 |
| 4 cores of two threads: 8 processors | 2,328, 2,501, 2,522 | 2,372, 2,401, 2,426 |
| 6 cores of two threads: 12 processors | 1,915, 1,943, 1,944 | 1,874, 1,886, 1,964 |

No size loses. At two cores of two threads and at four cores it is even: the bake lands 0.03 s
later by the medians (2,811-2,886 ms against 2,806-2,816; 2,004-2,032 against 1,992-2,044), the
job's time coming out of the others', and the page gets that back in what it no longer builds.
At six cores the bake lands 0.06 s later (1,383-1,436 ms against 1,340-1,375) and the map is
still live 0.03 s sooner.

**The same bytes.** `reef-prof/hash.mjs` builds the reef on the real relief and rail twice: with
main's code (the builders as they were) and with this tree's job, the plate passed through a
structured clone as a worker's message and the kept copy pass it, then wrapped by the page's
half. Every array has the same SHA-256 (the rock's five, the kelp's three, the pools' four), the
plan's JSON is the same, and so are the bounding spheres and the 29 points of open water, on the
high lane and on the low. In the repo, `odyssey-world-bake-reef.test.js` holds the job to the
page's builders array for array, runs the worker's `reef` lane for real, sends the plate through
a transfer, and builds the world three times: with a plate that fits (the world draws the
plate's own arrays), with none, and with the other lane's (the page plants its own, the same
bytes).

**The look.** The rail's camera sees little of the reef (kelp in a corner of the frame at 0.09
of the path), so the probe learned to stand where a player does: `--phases=start,focus
--focusShots=<orbs>` travels to an orb and captures its close-up. The close-ups of orbs 6 to 10,
which face the stacks, the gardens and the kelp tower (`queue-b1-a36.sh`, runs `l51-focus-*`):
the old build, the new build twice (the plate from the worker, then from the kept copy), then
orbs 7 and 9 on the WebGL2 backend and on the lowest tier, for both builds. No console line was
flagged in any run. Looked at side by side (orb 8 on WebGPU, orb 9 on WebGL2, orb 7 on the
lowest tier), the reef stands the same: every stack, coral and frond in its place. Pixel by
pixel the scene moves between any two captures (fish, the drifting motes): the mean difference
is 1.7-2.4 levels of 255 between the new build's own two captures and 0.9-2.1 before against
after, on every backend and tier. The rail's frames were captured too (`queue-b1-a35.sh`, runs
`l49-shots-*`, 0.075 to 0.13 of the path, both backends, the lowest tier): no console line
flagged, and the frames at 0.09 match by eye.

**Against the bars.** A first launch is 1.64-1.69 s on this machine in the first round
(1.65-1.73 and 1.69-1.84 s in the other two), under the proposed 2.0 s. A launch with a kept
copy is 0.94-0.98 s, under the proposed 1.0 s for the first time. The bars are the owner's to
set.

**Left, for every launch.** Three's building of the shaders for the first compiles (0.2 s, the
largest and the least simple), then the small rows of the world's making and the map's: the
boulders' placing (0.03 s: each is tried against every tree), the lake's mask (0.03 s), the
orbs' wall texture and the path (0.03 s each). For a first launch the forest's job is still the
last in, and the kept copy's write clones the whole bake on the page's thread inside the first
compiles (0.05 s): a worker could write the plates it makes, and the page would clone nothing.

**To read it again:** `bash tools/session-1211/queue-b1-a32.sh <prefix> 19b 20b 6 12` (`20b` is
this tree's build, file for file the same bytes as `20a`), `queue-b1-a33.sh <prefix> 19b 20b 3
"0xF 4" "0x55 4" "0x555 6" "0xFF 8" "0xFFF 12"` (confined), `queue-b1-a35.sh` and `-a36.sh`
(the pictures), `-a37.sh`, `-a38.sh` and `-a39.sh` (first launches without the write, with it
timed, and profiled);
`cold-summary.mjs <run prefix>` from `runs/`; `prof-has.mjs <cpuprofile> <build dir>
"rock=sides:30,rings:34"` for a function's time by a literal in it; `node
tools/session-1211/reef-prof/hash.mjs <repo root> old|new [low]` for the hashes. Every first
launch leaves a profile of 95 MB under `profiles/`: clear a round's (`p-<prefix>-*`) when it
has been read. The disk filled during these rounds, and the one run it broke was thrown away.

### Step 6, ninth part: four small rows of the world's making leave the page's thread

On 12-11, on the eighth part's code (`ody-step20b`: main with the eighth part merged). Every
load here was read with the game's window focused.

**What was found.** The eighth part left "the small rows" for every launch. A repeat launch's
profile (`l50-prof-warm-20a`, read with `prof-kids.mjs`, which lists what a function calls by
its name in the minified build) puts the world's own making at 175 ms of the page's thread, and
four rows in it and beside it are arithmetic on things no launch changes:

- **The two lakes' water sheets, 31 ms.** A drawn water is one flat sheet cut to its shore: the
  cells of a grid over the water's box with a corner in the water or near it. So every corner
  asks how far the shore is, and the shore is a drawn line with a ragged edge: 25,168 corners
  for the north lake (27 ms, 25 of them in the distance function) and 5,100 for the tarn (4 ms).
- **The boulders' placing, 23 ms**, all but half a millisecond of it in one line: every place
  tried for a rock asked each of the forest's 23,745 trunks whether it stood too near.
- **The hollows' mist plate, 17 ms.** The plate that lays mist in the valleys reads 65,536
  heights off the relief's mirror and blurs them four times.
- **The rail's spiral, 9 ms of the path's 30.** The black hole's longer section solves its
  spiral's radius by trying 52 of them, and built the whole chain for each (3,000 points, two
  vectors and a unit tangent a point) to read one number, its length. (The eighth part put the
  whole section's 15 ms on this row. The profile does not: the 52 chains were 8.9 ms of it.)

(The orbs' wall texture, the fourth row the eighth part named, is another matter: see "Left".)

**What was done.** Four changes, a commit each.

- **The boulders ask a grid.** `nearPointGrid` (`world/odyssey-boulders.js`) sorts the trunks
  into square cells once; a place then asks only the cells its reach touches. The answer is the
  one that trying every trunk gives.
- **The sheets ride in the world's bake.** The boot bake's worker cuts them
  (`bakeDrawnWaterSheets`, `world/odyssey-tarn-surface.js`) on the macro plate's record, as the
  sea's lace rides on the detail plate's; they are kept in IndexedDB with the rest, and the
  world wraps the baked arrays. It takes them only when they were cut for the grids, levels and
  boxes its own code draws (`drawnWaterSheetsFit`), and cuts its own otherwise: a test, the
  synchronous bake, a world with no bake.
- **The mist plate rides in the world's bake.** The worker makes it beside the sun's fields
  (`bakeValleyMistPlate`, `world/odyssey-valley-mist.js`): that job has the heights the plate
  reads. The world takes it only when it was made on the relief the world draws, for the same
  sea level and the file's own numbers (`valleyMistPlateFits`), and bakes its own otherwise.
- **The spiral is measured without being built.** `hermiteChainLength`
  (`odyssey-path-stretch.js`) sums the chain's length on plain numbers, the same sums in the
  same order; the solver asks it 52 times and the chain is built once, for the radius it found.

A kept copy without the sheets or the mist plate is still whole (the synchronous bake makes
neither); one whose sheets are not sheets, or whose plate is not a plate, reads as a miss. The
world's stats say what it took (`prebaked.sheets`, `prebaked.mist`). The bake's worker bundle
is 802 KB where it was 799, and the kept copy is 1.4 MB larger (the plate 1 MB, the sheets
0.3 MB).

**Where the jobs run.** On lanes that are done long before the bake's last. On the whole
machine (six first launches each): the plates' lane, which cuts the sheets after the macro
plate, is done 424-474 ms after the bake begins where it was 393-435; the sun's fields take
215-250 ms with the mist plate where they took 196-205; and the forest, still the last in,
lands at 864-910 ms where it landed at 841-896.

**Measured** (`queue-b1-a32.sh l56 20b 21a 6 12`: the build before and the build with the four
changes, in turn; six first launches each, every one on a new profile, then twelve launches
each with a kept copy; the whole machine; every launch kept the focus and no console line was
flagged). Medians, with the ranges:

| ms | Before (`20b`) | With the four (`21a`) |
|---|---|---|
| A launch with a kept copy (12 each): the map active, after the click | 953 (929-978) | 894 (862-918) |
| ... the map's init | 855 (835-872) | 789 (774-807) |
| ... the world step | 152 (150-157) | 95 (93-98) |
| ... the creates (the path is in them) | 117 (114-119) | 117 (114-119) |
| ... the first compiles | 288 (274-298) | 285 (275-302) |
| ... the warm-up render | 46 | 46 |
| ... the board visible, after the click | 1,717 (1,699-1,733) | 1,652 (1,638-1,669) |
| ... the longest frame of the reveal | 30.2 (29.3-33.3) | 31.4 (30.1-34.0) |
| A first launch (6 each): the map active, after the click | 1,667 (1,628-1,705) | 1,624 (1,573-1,689) |
| ... the map's init | 1,514 (1,493-1,543) | 1,467 (1,441-1,497) |
| ... the world step | 617 (573-643) | 533 (455-614) |
| ... the first compiles | 345 (341-354) | 352 (337-390) |
| ... the bake has landed | 876 (841-896) | 868 (864-910) |

A launch with a kept copy is 0.06 s shorter, and every launch of the new build is shorter than
every launch of the old. The world step gives back 57 ms: the sheets, the boulders and the
plate, as the profile said. A first launch is 0.04 s shorter by the medians, and there the
ranges overlap (the map's init: every launch of the new build but one is shorter than every
launch of the old).

**The profile after** (`l58-prof-warm-21a`: a launch with a kept copy under the CPU profiler,
which slows a load by a fifth; against `l50-prof-warm-20a`). The world's own making is 114 ms
where it was 175. The sheets' cutters and the plate's bake are gone from the page. The
boulders' placing is 8.0 ms where it was 23.4, and 5.0 of the 8 are the grid's own sorting of
the trunks. The spiral gave less than the other three: its 52 measures are 6.2 ms where its 52
chains were 8.9, so 3 ms, and the table agrees (the creates, which the path is in, are 117 ms
in both builds). The rest of the section's 15 ms was never the solver's: the base curve's own
table, made at its first use (5 ms), and the one chain that is kept.

**Smaller machines** (`queue-b1-a33.sh l57 20b 21a 3 …`: first launches, the game confined to
some of the machine's processors and laid out as such a machine with `?odysseyBakeCores=N`, the
two builds in turn, three each; every launch kept the focus, no console line flagged). The map
active, ms:

| The game confined to | Before (`20b`) | With the four (`21a`) |
|---|---|---|
| 2 cores of two threads | 4,007, 4,031, 4,064 | 3,958, 3,965, 3,994 |
| 4 cores | 2,889, 2,994, 3,006 | 2,885, 2,888, 2,893 |
| 6 cores | 2,177, 2,211, 2,268 | 2,126, 2,147, 2,180 |
| 4 cores of two threads: 8 processors | 2,397, 2,410, 2,444 | 2,305, 2,339, 2,356 |
| 6 cores of two threads: 12 processors | 1,890, 1,922, 1,951 | 1,839, 1,841, 1,847 |

Every size is shorter, by 0.06-0.11 s on the medians. The workers have the sheets and the plate
to make now, and where the processors are few that comes out of the other jobs' time: the bake
lands 0.01 s later at two cores of two threads (2,839-2,883 ms against 2,827-2,868) and 0.02 s
later at six cores (1,409-1,437 against 1,366-1,424), and within the old build's range at the
other three. The page gets more than that back in what it no longer makes.

**The same bytes.** The boulders: `boulder-hash.mjs` places them on the real relief and the
real forest with main's code and with this tree's, on both of the forest's lanes: the 43 rocks
hash the same (`ecdbd34db84325d4`), and `odyssey-boulders.test.js` asks the grid 4,000 seeded
questions on the real forest's placements against trying every trunk. The spiral:
`section-hash.mjs` hashes the solved section's tables (positions, tangents, normals, radius,
length) and the rail's 3,409 rings with their frames: the same before and after
(`36853b831382a79b`), and `odyssey-fold-longer.test.js` holds the measure to the built chain's
own length, to the bit, on seeded chains. The sheets: `odyssey-world-tarn.test.js` holds the
baked arrays to the world's own builders, and `odyssey-world-bake-loader.test.js` builds the
world with baked sheets (it draws those very arrays), with sheets cut for another grid and with
none (it cuts its own: the same bytes). The plate: `odyssey-world-bake-handover.test.js` runs
the worker's job for real and holds its plate to the page's own bake on the same relief, texel
for texel; the world is built with a plate that fits, with one made on another relief, with
none, and with a fitting plate beside a relief it does not take.

**The look.** The rail's frames along the meadows and the climb, where the tarn, the north
lake, the hollows' mist and the boulders are in frame (`queue-b1-a40.sh`, runs `l58-shots-*`:
0.18 to 0.40 of the path on the used profile; the old build, the new build twice (the sheets
and the plate from the worker, then from the kept copy), then 0.22 and 0.30 on the WebGL2
backend and on the lowest tier, for both builds). No console line was flagged in any run.
Looked at side by side (0.26, 0.34 and 0.40 on WebGPU, 0.30 on WebGL2, 0.22 on the lowest
tier), the land stands the same: the waters' shores, every boulder, the mist in the same
hollows. Pixel by pixel the scene moves between any two captures (the mist's banks and the
clouds' shadows drift; birds, butterflies, petals): the mean difference before against after
is 0.6-5.5 levels of 255 on WebGPU, 1.5-1.7 on WebGL2 and 1.2-2.4 on the lowest tier, and
0.9-2.1 between the new build's own two captures. The 5.5 is at 0.26, where the mist lies
across the near slopes, and it is more than the new build differed from itself. So the old
build was captured twice more, with the new one between (runs `l60-shots-*`): at 0.22 to 0.30
the old build differs from itself by 1.5-1.8 levels between one pair of runs and by 3.9-8.0
between another, and from the new build taken in turn by 1.6-2.4. What moves is the scene,
not the build.

**Against the bars.** A launch with a kept copy is 0.86-0.92 s on this machine and a first
launch 1.57-1.69 s, under the proposed 1.0 s and 2.0 s. The bars are the owner's to set.

**Left.** *The orbs' wall texture is not a row of the map's making.* It is the portal gate's
warm-up (`warmPortalGate`, `src/rendering/transitions/portal-gate.js`), asked for on an idle
callback when the mode is activated. In the profiled launch it ran 259-294 ms after the click,
in a gap where the page was waiting: 35 ms, 30 of them drawing the wall's ring
(`bakeWallRing`). It was left where it is: moved to after the map it would land in the reveal,
and whether the page's warm-up still buys anything where the gate's worker draws the wall
wants a capture of the first portal, which this part did not make. *In the world's making*,
the next small row is the tarn's open water (`tarnOpenWater`, 5 ms). Then, as before: three's
building of the shaders for the first compiles (0.2 s), and for a first launch the forest's
job, the sculpt plate and the kept copy's write.

**Tried, and not taken: the kept copy read by a worker.** The read is 35 ms of the page's
thread in the profile (IndexedDB hands the arrays over on the thread that asked), so a small
worker was written to open the database, read the record and transfer its arrays to the page
(branch `perf/odyssey-load-kept-read-worker`, build `ody-step21b`; the page still reads the
small `meta` record itself). It gives nothing. A launch with a kept copy, the two builds in
turn, focused (`queue-b1-a32.sh l59 21a 21b 4 12`, then `queue-b1-a41.sh l61 l59 21a 21b 12 5
"0xF 4" "0x55 4"`; no console line flagged):

| ms, the map active | The page reads (`21a`) | A worker reads (`21b`) |
|---|---|---|
| The whole machine, first round (12 each) | 892 (878-969) | 884 (866-898) |
| The whole machine, second round (12 each) | 896 (870-926) | 905 (881-972) |
| Confined to 2 cores of two threads (5 each) | 1,222 (1,183-1,235) | 1,243 (1,169-1,251) |
| Confined to 4 cores (5 each) | 1,046 (1,022-1,102) | 1,062 (1,051-1,068) |

First launches, which have no copy to read, are the same (1,595 and 1,583 ms, four each). The
profile says why (`prof-span.mjs l58-prof-warm-21a/start.cpuprofile n.onsuccess`): the read
runs 231-262 ms after the click, where the page is waiting for the renderer's device, and the
thread is idle for 22 of the next 60 ms. Nothing on the page was waiting for those 31 ms, and a
worker costs its own start. The branch is pushed for reference and is not proposed.

**To read it again:** `bash tools/session-1211/queue-b1-a32.sh <prefix> 20b 21a 6 12`,
`queue-b1-a33.sh <prefix> 20b 21a 3 "0xF 4" "0x55 4" "0x555 6" "0xFF 8" "0xFFF 12"`
(confined), `queue-b1-a40.sh <prefix> 20b 21a` (the pictures); from `runs/`, `load-table.mjs
<run prefix>…` for the medians and ranges, `cold-summary.mjs <run prefix>` for the bake's
stages, `prof-kids.mjs <cpuprofile> <name>…` for what a function calls and `prof-span.mjs
<cpuprofile> <name>…` for when it ran and what ran round it (names as the build minified
them: find one with `prof-where.mjs`); `png-diff.ps1` and `png-diff-grid.ps1 <a> <b>` for two
captures (the second by the cells of a grid) and `side-by-side.ps1` to look at pairs. The
hashes: `node tools/session-1211/small-rows/boulder-hash.mjs <repo root>` and `section-hash.mjs <repo
root>`. Clear a round's one-shot profiles (`profiles/p-<prefix>-*`) when it has been read.

### Step 6, tenth part: chapter 1's two fixed bakes are kept across launches

On 12-12, on the ninth part's code (`ody-step21a`). Every load here was read with the game's
window focused.

**What was found.** With the world's own making down to 95 ms, the largest step of the page's
thread before the first compiles is the one before it: the "creates", 117 ms at every launch,
and three quarters of it is chapter 1, which is built before the map because the journey
begins in it. A launch's profile (`l58-prof-warm-21a`, `prof-top.mjs --from --to` over the
step) puts chapter 1's making at 106 ms, and two pieces of it are arithmetic no launch changes:

- **The shaft wall's grid, 40 ms.** The wall the climb looks up is a grid of 256 by 153
  samples of the rock, six or seven noise reads each, then its triangles and its normals.
- **The lava's noise volume, 19 ms.** The chapter's materials sample one 96-cubed volume of
  seeded noise, baked when the chapter is first built.

The rest of the chapter is smaller pieces, some of them placed by chance at every launch.

**What was done.** The page keeps the arrays it made, as the lake's noise is kept beside the
world's bake (`odyssey-lake-noise-bake.js`). `chapter-environments/shared/
earth-core-kept-arrays.js` reads one record from the world bake's database when the board
starts, and the two makers ask it before they bake: `prepareEarthCoreNoiseSteps`
(`earth-core.tsl.js`) takes the volume's texels and `buildShaftWallGeometrySteps`
(`earth-core-shaft.js`) the wall's positions, strata, normals and triangles, and each wraps
them in the texture or the geometry it would have made. A launch that had to make them hands
them over, and they are written four seconds later, when the page is idle. There is no worker
and no second implementation: what is kept is what the page's own code made.

Arrays are taken only when the same code made them for the same numbers. Each set is kept with
the URL of the chunk that made it (a production chunk's URL names its content hash, as the
world bake's key does) and with what it was made from: the volume's size, lattice and seed;
the wall's grid, where the plan stands the shaft, every stratum and every fall. A development
build keeps nothing, nor does a page that cannot keep the world's bake (under 4 GB of memory)
or one opened with `?odysseyNoBakeCache=1`. The board waits for the read's answer before it
builds chapter 1, for a quarter of a second at the most: the read is begun with the world's
bake and lands while the renderer's device is made, long before.

**Measured** (`queue-b1-a32.sh l62 21a 22a 4 12`: the build before and the build with the kept
arrays, in turn; four first launches each, every one on a new profile, then twelve launches
each on a used one; the whole machine; every launch kept the focus and no console line was
flagged). Medians, with the ranges:

| ms | Before (`21a`) | With the kept arrays (`22a`) |
|---|---|---|
| A launch after the first (12 each): the map active, after the click | 881 (870-906) | 843 (825-894) |
| ... the map's init | 792 (781-804) | 748 (741-788) |
| ... the creates | 117 (116-120) | 72 (70-73) |
| ... the world step | 95 (92-98) | 95 (92-97) |
| ... the first compiles | 294 (280-304) | 296 (284-312) |
| ... the warm-up render | 47 | 46 |
| ... the board visible, after the click | 1,654 (1,642-1,668) | 1,610 (1,604-1,650) |
| ... the longest frame of the reveal | 33.1 (31.4-36.8) | 33.5 (31.0-38.3) |
| A first launch (4 each): the map active, after the click | 1,594 (1,572-1,680) | 1,588 (1,556-1,610) |
| ... the map's init | 1,443 (1,435-1,476) | 1,443 (1,423-1,451) |
| ... the creates | 151 (142-159) | 145 (142-147) |

A launch after the first is 0.04 s shorter: the creates give back 45 ms and the map is active
38 ms sooner, with ten of the new build's twelve launches shorter than every launch of the
old. A first launch has nothing to take and is the same. The launch that follows a first one
already takes the arrays (its creates were 70 ms): the write had been made.

The build that was measured (`22a`) differs from this tree's (`22b`) by the layout of one
statement in the new module, so `22b` was read against `21a` as well (`queue-b1-a32.sh l66
21a 22b 0 8`: eight launches each, after one to settle a new profile; no console line
flagged): the map active 898 ms (862-914) before and 836 (817-866) with the kept arrays, the
creates 117 and 72.

**The profile after** (`l63-prof-warm-22a`, under the CPU profiler, which slows a load by a
fifth). Chapter 1's making is 58 ms where it was 106. The volume's bake is gone from the page,
and the wall's whole making, its material with it, is 4 ms where it was 41.

**Smaller machines** (`queue-b1-a41.sh l65 l62 21a 22a 0 5 "0xF 4" "0x55 4"`: launches after
the first, the game confined to some of the machine's processors and laid out as such a
machine, the two builds in turn, five each; every launch kept the focus, no console line
flagged). The map active, ms:

| The game confined to | Before (`21a`) | With the kept arrays (`22a`) |
|---|---|---|
| 2 cores of two threads | 1,247 (1,228-1,248) | 1,197 (1,094-1,225) |
| 4 cores | 1,036 (996-1,081) | 969 (951-1,022) |

0.05 s and 0.07 s shorter by the medians; at two cores of two threads every launch of the new
build is shorter than every launch of the old. First launches were not read confined: the
page makes the arrays there as before, and the write is made after the load.

**The same bytes.** `tests/unit/earth-core-kept-arrays.test.js` builds the wall on a page that
keeps nothing, then on one that keeps: the first build makes the arrays and hands them over,
the write is cloned as IndexedDB clones it, and the next launch reads it back. The wall taken
from the kept arrays has the fresh build's positions, strata, normals and triangles byte for
byte, the same attributes in the same order, the same index type, bounds and facing, and it
wraps the kept arrays themselves. A wall kept for a plan stood elsewhere, or by another chunk,
or damaged (a short array, another type, a number missing) is refused and built afresh. The
module's own tests hold that a development build keeps nothing, that one write carries
everything a launch made beside what was kept already, that a read or a write that fails
leaves the makers to make their own, and that a slow read does not hold the build past its
quarter of a second. `odyssey-world-bake-cache.test.js` holds the record's read and write
beside the world's copy and the lake's. The volume's texels are the baker's own array, kept
and read back as it is; nothing is computed on the way.

**The look.** Chapter 1 along the rail (`queue-b1-a42.sh`, runs `l64-shots-*`: 0.000 to 0.060
of the path on the used profile; the old build twice and the new build three times, then
0.015 and 0.045 on the WebGL2 backend and on the lowest tier). The new build's first run there
makes the arrays and keeps them (its creates were 189 ms) and the later ones take them (88 and
106 ms; on WebGL2 166 ms against the old build's 203, on the lowest tier 99 against 165). No
console line was flagged in any run. Looked at side by side (0.015 and 0.045 on WebGPU, 0.045
on WebGL2, 0.015 on the lowest tier), the wall's strata and ledges, the throat, the falls and
the rocks stand the same. Pixel by pixel nothing can be told in this chapter: the lava flows
and the embers drift, and the old build differs from itself between two runs by 3.2-10.1
levels of 255, as much as from the new one (2.7-9.9).

**What it costs.** The record is 5.5 MB on disk beside the world's 40 MB (the volume 3.5 MB,
the wall 2.0 MB: 39,168 vertices and 197,214 indices). Its read is on the page's thread, in
the renderer's wait. The write is one clone of those arrays on the page's thread, four seconds
after a launch that made them and in an idle moment, once for each build of the game. The
arrays are held for the session: the volume is the texture's own, and the wall's 2 MB stay
when chapter 1 is let go, so that it is built on them when it comes back into the window.

**Against the bars.** A launch after the first is 0.83-0.89 s on this machine, under the
proposed 1.0 s; a first launch is as it was (1.56-1.61 s in this round). The bars are the
owner's to set.

**Left.** Chapter 1's making is 58 ms in the profile, in smaller pieces that overlap: the
rocks' lumps (17 ms: every sphere's vertices moved by noise) and their weld (7 ms, by a map of
strings), the sea vent's stacks (12 ms), the lava clusters (12 ms: placed by chance at every
launch, so they cannot be kept as they are) and the six rocks beside the rail (8 ms). The
stacks and the rail's rocks are fixed and could be kept the same way, and the weld could ask
numbers. Then, as before: three's building of the shaders for the first compiles (0.2 s), the
nodes (42 ms), the path (30 ms) and the portal gate's warm-up.

**To read it again:** `bash tools/session-1211/queue-b1-a32.sh <prefix> 21a 22a 4 12` (a
profile's first launch keeps the arrays, so the launch that settles it takes them already),
`queue-b1-a41.sh <prefix> <that round's prefix> 21a 22a 0 5 "0xF 4" "0x55 4"` (confined, on
the profiles that round left), `queue-b1-a42.sh <prefix> 21a 22a` (the pictures);
`prof-top.mjs <cpuprofile> --from=<ms> --to=<ms>` for one step of the load (the profile's
clock runs about 100 ms ahead of the load's marks: `prof-span.mjs <cpuprofile> buildPath`
against the `path` mark gives the difference); `side-by-side.ps1` for the pairs; `node
tools/session-1211/small-rows/wall-size.mjs <repo root>` for the wall's arrays.

### Step 6, eleventh part: the orbs' icons are made into layers by a worker

On 12-12, on the tenth part's code (`ody-step22b`). Every load here was read with the game's
window focused.

**What was found.** The tenth part's profile shows the page's thread with almost no idle time
during the first compiles, and 23 ms of them (under the profiler) is `_backfillCoreAtlas`.
Every orb's window reads its theme's icon out of one array texture, a layer an icon, all of
256 px. The files have been decoded off the page's thread since this step's first part, but
each of the map's 60 icons was still drawn into a 2D canvas at that size and read back by the
page (9 ms in the copy itself, 14 ms in `getImageData`), and the page began each fetch and each
decode.

**The most there is to win** (`queue-b1-a43.sh l67 23x 10 expNoIconBlit=1`: `ody-step23x` is
the tenth part's tree with one more line, which leaves the icons out when the URL asks; ten
launches after the first each way, in turn, on one profile; no console line flagged). With the
icons left out the first compiles are 235 ms (227-250) where they are 294 (287-308), and the
map's init 690 ms (674-707) where it is 751 (728-781): 0.06 s, more than the page's own 23 ms,
since the icons are then not fetched, decoded or sent to the GPU either.

**The cover's own minimum.** That round also showed where a launch after the first stops
getting shorter on this machine. The loading cover is shown for at least 0.8 s
(`minOverlayDisplayMs = 800` in `OdysseyMode._showBoardView`: "the floor only guards against a
jarringly instant flash on warm re-entries"), and then fades for 0.86 s. With the icons left
out every launch waited for that minimum (the `overlay-wait` measure: 44 ms, 25-57), so the
map was active 810 ms after the click (789-835) and the board clear of the cover at 1,595 ms
(1,593-1,601), whatever the load did. The tenth part's build ends its load some 20 ms after
the minimum. From here a shorter load is seen at a launch after the first only on a machine
that loads slower than this one, or with a shorter minimum, which is the owner's call.

**What was done.** A worker makes the layers. `theme-icon-layers.js` is the work: it fetches
and decodes an icon (`decodeThemeIcon`, as the page did), draws it at the layer's size on one
`OffscreenCanvas` made for reading, reads it back, and posts the pixels by transfer, the
layers that come within 24 ms of each other in one message. `theme-icon-layers.worker.js` is
the entry, and `theme-icon-atlas-fill.js` the page's half: it starts the worker, hands it the
icons with their URLs made absolute, and passes on what lands. `LevelNodeManager.
_backfillCoreAtlas` copies each landed layer into the array and marks it for upload, once a
message.

The page's own way stays (`_coreAtlasPageBlit`, the same code as before) for whatever the
worker does not deliver: an icon it refuses (an SVG, which no bitmap is made from; a file a
worker cannot fetch; a worker with no canvas), every icon where no worker can be started, and
the rest of them if the worker fails or says nothing for eight seconds. Each icon is told of
exactly once, as pixels or as the page's to make. The worker is ended when the last icon is
told of, or when the map is let go.

**The same bytes.** Checked in the game (`ody-step24x`: this part's build with a check, on
when the URL asks, that makes every layer again by the page's own way once the worker's have
landed and compares them; runs `l68-check-1` and `-2`, a first launch and a launch after it):
60 icons, all 60 made by the worker, none left as dark glass, and no byte of any layer
differs.

**Measured** (`queue-b1-a32.sh l68 22b 24a 4 10`: the tenth part's build and this one, in
turn; four first launches each, every one on a new profile, then ten launches each on a used
one; the whole machine; every launch kept the focus and no console line was flagged). Medians,
with the ranges:

| ms | Before (`22b`) | With the worker (`24a`) |
|---|---|---|
| A launch after the first (10 each): the map's init | 759 (739-773) | 726 (710-742) |
| ... the first compiles | 293 (287-304) | 275 (266-282) |
| ... the world step | 96 (94-98) | 93 (92-95) |
| ... the creates | 72 (68-102) | 72 (70-101) |
| ... the warm-up render | 47 | 47 |
| ... the wait for the cover's minimum | 0 (0-0) | 10 (0-25) |
| ... the map active, after the click | 845 (832-926) | 812 (796-837) |
| ... the board visible, after the click | 1,621 (1,602-1,635) | 1,602 (1,595-1,604) |
| ... the longest frame of the reveal | 33.7 (31.7-38.2) | 34.6 (31.3-39.5) |
| A first launch (4 each): the map active, after the click | 1,587 (1,571-1,606) | 1,594 (1,577-1,606) |

A launch after the first has its map ready 33 ms sooner, with seven of the new build's ten
launches ahead of every launch of the old, and nine of ten by the map active. Six of the new
build's ten launches then waited for the cover's minimum: on this machine a launch after the
first has reached it. A first launch is the same: there the page waits for the world's bake,
and has the time.

**Smaller machines** (`queue-b1-a41.sh l70 l68 22b 24a 0 5 "0xF 4" "0x55 4"`, and the same again
with ten launches, `l71`: launches after the first, the game confined to some of the machine's
processors and laid out as such a machine, the two builds in turn, fifteen each in all; every
launch kept the focus, no console line flagged). The map active, ms:

| The game confined to | Before (`22b`) | With the worker (`24a`) |
|---|---|---|
| 2 cores of two threads | 1,189 (1,096-1,231) | 1,170 (1,112-1,210) |
| 4 cores | 968 (931-1,039) | 955 (890-1,014) |

0.01-0.02 s by the medians, inside the spread of either build: not shown. With few processors
the worker takes its time from the cores the page and the GPU's process are using: in the
round of ten the world step is 20 ms shorter at two cores and 7 ms at four (the page no longer
begins the fetches and decodes there), and the first compiles are 15 and 13 ms longer. The
gain is the whole machine's, where the worker has a processor to itself.

**The profile after** (`l69-prof-warm-24a`, under the CPU profiler). Neither
`_backfillCoreAtlas` nor `getImageData` is sampled in the first compiles, nor the landing of
the layers. What is left of the icons on the page's thread is their upload: the array is
sent as dark glass at its first use and then layer by layer as the icons land, and
`GPUQueue.writeTexture` is 14 ms in that window for everything sent in it.

**The look.** The orbs' close-ups, each window showing its theme's icon (`queue-b1-a44.sh l69
l68 22b 24a`, runs `l69-focus-*`: orbs 1, 2, 3, 7 and 12 on the used profile, the old build
once and the new build twice, then orbs 2 and 7 on the WebGL2 backend and on the lowest tier;
no console line flagged). Looked at side by side (orbs 2, 7 and 12 on WebGPU; 2 and 7 on
WebGL2 and on the lowest tier), every window and every card shows the same icon. Pixel by
pixel the frames differ by what moves in them: the new build differs from itself between its
two runs by 0.9-5.2 levels of 255, and from the old build by 1.0-10.3 (the largest in chapter
1, over its lava).

**What it costs.** One more worker for the length of the map's start, and 1.2 KB more in the
build. The layers' buffers are handed over, not copied, and let go once they are in the array.

**Against the bars.** A launch after the first is 0.80-0.84 s on this machine, under the
proposed 1.0 s and at the cover's minimum; a first launch is as it was (1.58-1.61 s in this
round). The bars are the owner's to set.

**Left.** The icons' files are 512 px and each is drawn down to the layer's 256: files at the
layer's size, made at build time as the AVIF twins are, would quarter the decoding, which is
what a machine with few processors pays for whichever thread does it. The array is sent to
the GPU twice, as dark glass and then as icons (a part of the 14 ms of `writeTexture` in the
first compiles): a first upload that waited for the layers would send it once. The cover's
0.8 s minimum is now what a launch after the first waits for on this machine, and is the
owner's to weigh. Then, as before: three's building of the shaders for the first compiles
(0.2 s), the rest of chapter 1's making, the nodes (32 ms), the path (23 ms) and the portal
gate's warm-up.

**To read it again:** `bash tools/session-1211/queue-b1-a43.sh <prefix> 23x 10
expNoIconBlit=1` (what the icons cost at the most; `23x` and `24x` are throwaway builds, each
made from a change that was not committed: the one line that leaves the icons out, and the
check), `queue-b1-a32.sh <prefix> 22b 24a 4 10`, `queue-b1-a41.sh <prefix> <that round's
prefix> 22b 24a 0 5 "0xF 4" "0x55 4"` (confined), `queue-b1-a44.sh <prefix> <that round's
prefix> 22b 24a` (the close-ups and a profile); `prof-top.mjs <cpuprofile> --from=<ms>
--to=<ms>` over the compiles, `prof-when.mjs <cpuprofile> _copyBufferToTexture` for the
uploads.
### Before step 7: the map's travel and its GPU time, read again with the window focused

On 12-12, at the panel's rate on High (pixel ratio 1.25), the game's window focused: the
40-second travel of the whole path with the map's passes timed by timestamp query
(`?odysseyGpuProfile=1`). Tonight's build (`ody-step24b`, the eleventh part's tree) four times
(`queue-b1-a45.sh l72 24b p-l68-24a-c1`, which also travels once without the queries; and
round `l73`), and the audit's own commit (`96002ac88`, built again as `ody-audit`) twice, in
turn with it (`l73-gpu-audit-1`, `l73-gpu-24b-1`, `l73-gpu-audit-2`, `l73-gpu-24b-2`). No
console line was flagged.

**Why.** §8's table is what step 7 starts from, and it was read on 12-09 with the bench's
window unfocused. Read focused tonight, chapters 3 and 4 came out 0.2-0.3 ms above it, which
could have been the window, the day, or something steps 1 to 6 added. The audit's build, run
in turn, says which.

GPU ms a frame, the median of each 0.04 of the path:

| Path | The audit's record (12-09, unfocused) | The audit's build today: p50 of two runs | worst p95 | Tonight's build: p50 of four runs | worst p95 |
|---:|---:|---:|---:|---:|---:|
| 0.00 | 0.52 | 0.59 | 0.72 | 0.52 | 0.66 |
| 0.04 | 0.66 | 0.92-0.95 | 1.38 | 0.66-1.02 | 1.38 |
| 0.08 | 0.88 | 0.59 | 1.11 | 0.59-0.92 | 1.44 |
| 0.12 | 1.54 | 1.67-1.70 | 3.21 | 1.54-1.57 | 3.15 |
| 0.16 | 2.16 | 2.49 | 2.62 | 2.10-2.16 | 2.62 |
| 0.20 | 2.62 | 2.92-2.98 | 3.34 | 2.82-2.88 | 3.34 |
| 0.24 | 2.79 | 3.01-3.05 | 3.47 | 2.98-3.01 | 3.41 |
| 0.28 | 2.42 | 2.75 | 2.95 | 2.62-2.69 | 2.82 |
| 0.32 | 2.23 | 2.23 | 3.01 | 2.16-2.20 | 3.08 |
| 0.36 | 1.05 | 1.08-1.11 | 1.31 | 1.05-1.08 | 1.25 |
| 0.40 | 1.05 | 1.05-1.11 | 1.44 | 1.05-1.11 | 1.25 |
| 0.44 | 1.08 | 1.11 | 1.31 | 1.08-1.11 | 1.25 |
| 0.48 | 1.34 | 1.41 | 1.64 | 1.34-1.38 | 1.57 |
| 0.52 | 1.57 | 1.57 | 1.64 | 1.51-1.57 | 1.64 |
| 0.56 | 1.47 | 1.51 | 1.64 | 1.47 | 1.64 |
| 0.60 | 1.57 | 1.61 | 2.75 | 1.54-1.57 | 2.75 |
| 0.64 | 2.95 | 2.95-3.01 | 3.60 | 2.88-3.01 | 3.47 |
| 0.68 | 2.62 | 2.75 | 3.80 | 2.62-2.72 | 3.74 |
| 0.72 | 1.53 | 1.51 | 2.10 | 1.51 | 2.16 |
| 0.76 | 1.31 | 1.31-1.34 | 1.84 | 1.34 | 1.84 |
| 0.80 | 0.85 | 0.85 | 0.98 | 0.85 | 0.98 |
| 0.84 | 0.88 | 0.72-0.75 | 1.64 | 0.69-0.82 | 1.64 |
| 0.88 | 0.98 | 1.31-1.44 | 1.70 | 1.31-1.44 | 1.77 |
| 0.92 | 0.87 | 0.85 | 1.31 | 0.85 | 1.31 |

- **Nothing was added.** The audit's build reads 2.92-3.05 ms on 0.20-0.24 of the path today
  where its record says 2.62-2.79: the difference is the day and the window, not the code. In
  turn, tonight's build is at or under the audit's build on every stretch but the first rows,
  which trade places between runs (the first seconds of a travel are not the same twice):
  0.3-0.4 ms under at 0.16, and up to 0.1 ms on 0.20-0.28 and at 0.68.
- **Step 7's starting point**, focused: over 2.5 ms on 0.20-0.28 of the path (2.62-3.01 ms)
  and on 0.64-0.68 (2.62-3.01 ms), the same two stretches as in §8. Half a millisecond, a
  sixth of the frame's cost there, is what the proposed bar asks of each.
- 0.88 reads 1.31-1.44 ms in both builds where the record says 0.98: a stretch to look at when
  the passes are split.

**The travel's frames**, in the same runs:

| | fps | Gaps > 6.3 ms | > 11.4 | > 20 | Worst, ms |
|---|---|---|---|---|---|
| The audit's build, two travels (the queries on) | 237.9, 238.0 | 54, 56 | 13, 14 | 6, 4 | 38.3, 34.6 |
| Tonight's build, three travels (the queries on) | 239.3, 239.2, 239.3 | 37, 38, 40 | 0, 2, 2 | 0, 0, 0 | 11.0, 15.8, 11.8 |
| Tonight's build, without the queries (`l72-travel`) | 239.6 | 22 | 0 | 0 | 11.3 |

The gaps over 20 ms that the audit's build still has in every travel are gone, and the travel
without the queries has 0.22 % of its frames late and none over 11.4 ms: inside the bar
proposed for the map in travel (under 0.5 % late, no gap over 20 ms). It is one travel, the
first read focused, and not yet a claim about every travel.

**Split by pass** (`l74-gpu-passes-1` and `-2`: the same travel twice more, with a copy of the
probe, `ody-feel26.mjs`, that keeps every pass's time for each second of the travel; read with
`node tools/session-1211/gpu-passes.mjs runs/l74-gpu-passes-1 runs/l74-gpu-passes-2`; no console
line flagged). GPU ms a frame:

| Path | The frame | The scene pass | The output pass | The bloom chain | Draws | Triangles |
|---:|---:|---:|---:|---:|---:|---:|
| 0.00 | 0.52 | 0.42 | 0.06 | 0.04 | 53 | 283,907 |
| 0.04 | 0.66 | 0.74 | 0.06 | 0.04 | 60 | 691,763 |
| 0.08 | 0.59 | 0.70 | 0.06 | 0.04 | 40 | 833,146 |
| 0.12 | 1.54 | 1.40 | 0.06 | 0.04 | 78 | 1,340,723 |
| 0.16 | 2.16 | 2.03 | 0.06 | 0.05 | 106 | 1,840,761 |
| 0.20 | 2.85 | 2.76 | 0.06 | 0.04 | 107 | 1,849,554 |
| 0.24 | 3.01 | 2.88 | 0.07 | 0.04 | 105 | 1,867,039 |
| 0.28 | 2.65 | 2.59 | 0.06 | 0.04 | 95 | 1,831,925 |
| 0.32 | 2.06 | 2.01 | 0.06 | 0.04 | 89 | 1,804,382 |
| 0.36 | 1.05 | 0.98 | 0.06 | 0.04 | 79 | 1,808,146 |
| 0.40 | 1.08 | 0.98 | 0.06 | 0.04 | 65 | 1,623,381 |
| 0.44 | 1.08 | 0.98 | 0.06 | 0.04 | 56 | 1,337,182 |
| 0.48 | 1.34 | 1.25 | 0.06 | 0.04 | 52 | 1,271,057 |
| 0.52 | 1.51 | 1.44 | 0.06 | 0.04 | 46 | 1,173,369 |
| 0.56 | 1.44 | 1.34 | 0.06 | 0.04 | 44 | 982,133 |
| 0.60 | 1.54 | 1.44 | 0.06 | 0.04 | 41 | 916,619 |
| 0.64 | 2.92 | 2.79 | 0.07 | 0.05 | 41 | 896,969 |
| 0.68 | 2.69 | 2.54 | 0.07 | 0.05 | 34 | 841,031 |
| 0.72 | 1.61 | 1.40 | 0.06 | 0.04 | 30 | 295,539 |
| 0.76 | 1.31 | 1.19 | 0.07 | 0.04 | 34 | 293,078 |
| 0.80 | 0.85 | 0.72 | 0.07 | 0.04 | 34 | 267,879 |
| 0.84 | 0.75 | 0.64 | 0.07 | 0.05 | 41 | 283,929 |
| 0.88 | 1.34 | 1.21 | 0.07 | 0.04 | 31 | 216,395 |
| 0.92 | 0.98 | 0.74 | 0.10 | 0.05 | 24 | 177,029 |

The scene pass is the whole of it: 2.76-2.88 ms of the frame's 2.85-3.01 in chapters 3 and 4,
and 2.54-2.79 of 2.69-2.92 at the seam of chapters 5 and 6. The output pass is 0.06-0.10 ms and
the bloom chain 0.04-0.05 ms on the whole path. (The GPU's clock ticks every 0.066 ms here,
and each pass of the bloom chain was read in fewer than one frame in ten: a pass shorter than a
tick reads zero in most frames. A short pass is priced here as its reading times the share of
frames it was read in. The frame is the median second of a stretch and a pass the mean of its
seconds, so the first rows, where the travel gathers speed, do not add up.) So the split by
pass that step 7 begins with is made, and it points inside the scene: there is nothing to win
in the post chain, and the next cut is by object, what is drawn on those two stretches and
what a frame costs with each left out, which no pass boundary shows.

**By object** (`l78-price-0.24` and `l78-price-0.65`: a third copy of the probe,
`ody-feel27.mjs`, made by `make-feel27.mjs`, with a `price` phase. The map stands at a position
of the path with the travelling camera, held there, and the frame's GPU time is read over a
second with one object of the scene left out and over the next second with it back: every
child of the scene, then every child of the world's group. An object that costs 0.1 ms or more
is read twice again and priced at the median of its three pairs. An object is left out by its
layers, since the game writes `visible` on the world and on the forest's chunks every frame.
Read with `node tools/session-1211/price-table.mjs runs/<run> --kinds=1`; no console line
flagged.) What a frame costs less without the object, ms, with the range of three readings:

| | At 0.24 of the path (chapters 3 and 4; the frame 3.1-3.2 ms) | At 0.65 (the seam of chapters 5 and 6; 3.1 ms) |
|---|---|---|
| The world of chapters 2 to 5, whole | 3.21 (3.01-3.28) | 2.42 (2.36-2.42) |
| ... the forest's near chunks | 1.18, the sum of 36 | none drawn |
| ... the forest's middle chunks | 0.52, the sum of 20 | none drawn |
| ... the forest's far chunks | 0.20, the sum of 4 | not steady: 0.46 (0.46-0.52) for one chunk here, 0.07 in most later readings (below) |
| ... the clouds (240 and 396 triangles) | 0.26 | 0.66 (0.66-0.72) |
| ... the ground (373,000 triangles) | 0.20 (0.13-0.26) | 0.65 (0.52-0.72) |
| ... the sea's water | 0.00 | 0.59 (0.59-0.65) |
| ... the sky | 0.13 (0.07-0.20) | 0.26 |
| The round Earth below the climb | not drawn | 0.39 (0.39-0.46) |
| Every other object (the orbs' path, the animals, the lakes, the boulders, the fish, the motes) | under 0.1 each | under 0.1 each |

- **Chapters 3 and 4 are the forest**: 1.9 ms of the frame's 3.1-3.2 by the sum of its chunks,
  1.2 of it the near chunks (574,000 triangles in 15 draws). The ground under it is 0.2 ms.
- **The seam is five layers that each fill the screen**: the clouds, the ground seen from
  above, the sea, the Earth and the sky, 0.3 to 0.7 ms each, 2.5 ms together. (This list first
  named a sixth, one far chunk of the forest at 0.46 ms for 13,628 triangles. That price did
  not repeat, and is withdrawn: "Pixels or triangles" below.)
- A price is not a share. What stands behind an object is drawn when it is left out, so the
  prices need not add up to the frame: at 0.24 the world's children come to 2.6 of its 3.2 ms,
  at 0.65 to a little more than its 2.4. One reading of a second moves by a tick of the GPU's
  clock (0.066 ms) at 0.24 and by up to 0.4 ms at the seam, which is why the costly objects
  were read three times. A single chunk's price (0.03 ms on average) is under that, and only
  the chunks' sum is quoted.
- The map at rest creeps along the path, 0.12 of it in two minutes: a first attempt (`l76`)
  drifted out of the stretch it was pricing, so the probe holds the camera.

**Pixels or triangles** (`l79-kinds`: a fourth copy of the probe, `ody-feel28.mjs`, made by
`make-feel28.mjs`, with a `kinds` phase. The map stands as for the price list. Every object of
one name is left out together, three hidden-and-shown pairs a kind, and the whole list is read
at three pixel ratios in the one launch: the game's own 1.25 on High, 0.884, which is half the
pixels, and 0.625, a quarter. The canvas was read before and after each list: the game did not
put the ratio back. Read with `node tools/session-1211/kinds-table.mjs runs/<run>`; no console
line flagged.) What a frame costs less without the kind, ms, the median of three pairs; the
last column splits the price at 1.25 from the first and the last ratio:

| | At 1.25 (2,117 × 1,287) | Half the pixels | A quarter | Follows the pixels / does not |
|---|---|---|---|---|
| **At 0.24 of the path: the whole frame** | 3.02-3.15 | 1.90 | 1.44 | 2.2 / 0.9 |
| The forest's near chunks (575,000 triangles) | 1.25 | 0.66 | 0.46 | 1.05 / 0.20 |
| The forest's middle chunks (479,000 triangles) | 0.66 | 0.39 | 0.33 | 0.44 / 0.22 |
| The ground (373,000 triangles) | 0.20 | 0.13 | 0.06 | 0.18 / 0.02 |
| The clouds | 0.20 | 0.13 | 0.13 | 0.1 / 0.1 |
| The sky | 0.13 | 0.07 | 0.00 | all of it / none |
| **At 0.65: the whole frame** | 3.08 | 1.77 | 1.11 | 2.6 / 0.45 |
| The clouds | 0.59 | 0.33 | 0.26 | 0.44 / 0.15 |
| The ground | 0.59 | 0.26 | 0.20 | 0.53 / 0.06 |
| The sea's water | 0.59 | 0.26 | 0.13 | all of it / none |
| The round Earth | 0.46 | 0.20 | 0.07 | all of it / none |
| The sky | 0.26 | 0.13 | 0.07 | all of it / none |

- **The map's GPU time is pixels, not triangles.** With a quarter of the pixels the frame is
  1.44 ms in chapters 3 and 4 and 1.11 ms at the seam: 2.2 and 2.6 of its 3.1 ms follow the
  pixel count. All that does not, the 1.86 million triangles of chapter 3's frame among it, is
  0.9 ms.
- **The forest pays for its leaves' pixels.** 1.05 of the near chunks' 1.25 ms and 0.44 of the
  middle chunks' 0.66 follow the pixels; the million triangles of the two together are 0.4 ms.
  A level of detail with fewer triangles would win little. Step 7's first question in chapters
  3 and 4 is how many times a pixel of the forest is shaded (its leaf cards lie over each
  other) and what one shading costs.
- **At the seam every costly layer is paid by the pixel**, so the question there is how many
  of the five a pixel needs: how much of the ground and the sea the cloud deck over them
  leaves in view, and how much of the Earth and the sky the world does.
- **The frame's GPU time is this window's.** The canvas is 2,117 × 1,287 pixels: this
  laptop's panel at High's ratio of 1.25. A larger window pays in proportion for 2.2 to 2.6
  of the frame's 3.1 ms, so a bar in ms (§11 proposes 2.5) has to name the window it is for.
- **The far forest's price at the seam is withdrawn.** Here all five far chunks together read
  -0.20 ms at 1.25 and 0.06 at the two lower ratios. A second run (`l80-kinds-far`: the far
  forest, the ground, the sea and the clouds, seven lists at 1.25 over four minutes) reads
  0.20, 0.06, 0.07, 0.07, 0.07, 0.13 and 0.46 for the far forest, while the other three hold
  to 0.59-0.66 in every list. **The frame at the seam has two levels**: 3.08-3.15 ms for most
  of those four minutes and 3.54-3.60 for a stretch of them, with the same 38 draws. A pair
  read across a change of level is off by the difference, and the far forest's two high
  readings are in the lists that began with the frame above its lower level (the first and
  the last). The far forest was read across the level's changes, and what changes the level
  is not the game: next.

**The frame's levels are the graphics card's, not the game's** (`l81-stand-0.65`: a fifth
copy of the probe, `ody-feel29.mjs`, made by `make-feel29.mjs`, with a `stand` phase. The map
stands, held, with nothing left out, and the frame's GPU time is read every second for four
minutes, with each pass, the draws and triangles, the camera and a count of what is visible.
`l82-stand`: the same for 190 seconds at 0.65 and then at 0.24, with `nvidia-smi` logging the
card's clock, power state, load, power and temperature beside it twice a second. Queues
`queue-b1-a47.sh` and `-a48.sh`, readers `stand-table.mjs` and `stand-clock.mjs`; no console
line flagged.)

- Standing at the seam for four minutes the frame read 3.02-3.28 ms in 164 of the seconds and
  3.34-3.60 in 76, in stretches of one second to seventy. The difference is in the scene pass
  (3.02 and 3.42 ms). The draws (38), the triangles and what is visible are the same at both
  levels, and the camera sways within one unit.
- With the card's log beside it, the same standing frame read 2.62 ms for twelve seconds and
  2.82 for the next twelve, and those are exactly the 24 seconds for which the card reported
  its power state P0. For the rest it reported P4, and the frame read 2.95-3.21 ms, with
  seconds of 3.28-3.60. Over those three minutes the card went from 74 to 85 °C, at 165-173 W
  and 75-94 % load, and its clock fell from 2,475 to 2,330 MHz.
- At 0.24, the card by then at 86 °C, the frame rose from 3.15 to 3.28-3.41 ms as the clock
  fell from about 2,460 to about 2,350 MHz: there the frame's time follows the clock (their
  product holds to 2 %). At the seam it does not follow the core's clock alone (the product
  moves between 6.5 and 8.2). The memory's clock was not logged, and the seam's layers are
  all paid by the pixel; `-a48.sh` logs it now.
- **So a GPU time read on this machine is the frame's work times the card's state**, and the
  card changes state by itself while the map stands at the panel's rate: the map loads it to
  85-92 %, it heats to 85 °C in two minutes and settles lower. That is what the far forest's
  0.46 ms was. It is most likely what the difference between the audit build's two tables is
  (2.6-2.8 ms on 12-09, 2.9-3.05 on 12-12), which was put down to the day. And it is why only
  pairs read one after the other can be compared. A reading meant for the bar should have
  the card's log beside it and name the state it was read in: the same frame is 2.62 ms in
  one state and 3.15 in another with nothing changed in the game, and the bar proposed in §11
  is 2.5.

**To read it again:** `bash tools/session-1211/queue-b1-a45.sh <prefix> <build> <profile>`,
then from the bench folder `node tools/ody-path2.mjs --warm=runs/<a travel> --gpu=runs/<gpu
run> --gpu2=runs/<gpu run>` (it wants a `--warm` run: any travel will do) and `node
tools/ody-digest.mjs runs/<run>` for the frames. By pass: the same travel with
`PROBE=ody-feel26.mjs` before `bash tools/queue-b1.sh <build> <profile> <run> --gpu=1 …`, then
`gpu-passes.mjs`. By object: `PROBE=ody-feel27.mjs`, `--gpu=1 --phases=start,price
--priceAt=<position>`, one position a launch (a list takes five minutes), then
`price-table.mjs`. Pixels or triangles: `bash tools/session-1211/queue-b1-a46.sh <run> <build>
<profile> 0.24,0.65` (seven minutes for the two positions; `--kinds=<names>` and
`--kindsPr=<ratios>` after them choose the kinds and the ratios, and one ratio given several
times is a course over time), then `kinds-table.mjs`. The standing frame with the card's log:
`bash tools/session-1211/queue-b1-a48.sh <run> <build> <profile> 0.65,0.24 190`, then
`stand-table.mjs runs/<run>` and `stand-clock.mjs runs/<run> runs/<run>-gpu-clock.csv`. The
audit's build: `git checkout --detach 96002ac88`, the usual build to `builds/ody-audit`, and
one launch to settle a new profile before its travels.

### Step 7, first part: a near tree's leaves read the world's air at their cards' corners

Read and built on 12-12, the window focused, High, 240 Hz, the canvas 2,117 × 1,287. Every number
here is a pair read one second after the other in one launch (the section before this one says
why nothing else can be compared).

**What the forest's time is made of** (`l84` to `l86`, all at 0.24 of the path. Build
`ody-step25x`, a throwaway: PR 482's tree with variants of the forest's near material behind
`?expForest=1`. A sixth copy of the probe, `ody-feel30.mjs`, made by `make-feel30.mjs`, has a
`swap` phase: the map stands, held; the near and the middle chunks wear a variant for a second
and the real material for the next, four pairs a variant. No console line flagged.) The frame
was 3.02-3.08 ms:

| The near and middle chunks drawn as | The frame, ms | Less than the real one, ms |
|---|---|---|
| Not drawn | 1.31 | 1.77 |
| Every shown pixel one flat colour (the photograph is still read) | 1.70 | 1.31 |
| Depth alone, no colour written | 1.70 | 1.31-1.38 |
| Every pixel of a leaf card discarded (rasterised and read, never lit) | 2.10 | 0.98 |
| Lit, without the world's air and grade | 2.56 | 0.52 |
| The crown's own terms as constants (the most they could give) | 2.95 | 0.13 |
| A depth pre-pass under every chunk (152 draws, 2.9 million triangles) | 3.08 | 0.06 **more** |
| The air read at the vertices by its two ends | 2.75 | 0.33 |

- **The forest's 1.77 ms is 1.31 ms of shading the leaf pixels that show**, and 0.4-0.46 ms of
  everything else: the million triangles, the rasterising, the photograph read, the depth.
- Of the 1.31, **the world's air and grade are 0.52 and the trees' own lighting 0.79**.
- **A depth pre-pass gives nothing** (0.06 ms more). It costs what the depth alone does
  (0.39 ms), so it spared 0.33 of the 1.31: a leaf pixel is shaded about 1.35 times, not more.
  three already sorts the chunks nearest first, by the middle of each chunk's sphere. What is
  drawn and cannot be seen is not where the forest's time is.
- The crown's own terms (the sun's way through the crown, the glow against the light) are 0.13 ms
  at the very most.

**The change.** The world's air over a colour (`applyAerial`: the haze, the valley's mist, the
mist lying low, the water over a sunk eye) is affine in the colour: every step is a mix toward
a colour of its own, or a scale. So the air over black and the air over white are the whole of
it, `air(c) = c × (air(white) - air(black)) + air(black)`. The near material reads those two
ends in the vertex stage (`forestAir` in `odyssey-forest-material.js`), and a leaf's fragment
pays a multiply and an add where it paid three fields read and six exponentials. `applyAerial`
carries a note that it must stay affine in the colour. The forest's `ctx.finish` became
`ctx.air` and `ctx.grade`.

**What it wins** (`l88-swap-near`, build `ody-step26y`: the change, with the material as it was
as a variant; four pairs a position):

| Position | The frame as it was, ms | With the change, ms | Less, ms (median; range) |
|---|---|---|---|
| 0.20 | 3.02 | 2.82 | 0.23; 0.20 to 0.26 |
| 0.24 | 3.28 | 2.88 | 0.39; 0.33 to 0.39 |
| 0.28 | 2.85 | 2.56 | 0.26; 0.26 to 0.52 |

The near chunks alone are 0.26 and 0.13 ms of it at 0.24 and 0.28, the middle chunks 0.13 and
0.13 (`l90`, `l91`). The level these pairs stand on moves with the card's state, as the section
before this one found: later launches read the same two materials at 3.3 and 3.2 ms. The
difference of a pair is what is quoted.

**The error's own picture, and what it found.** A capture of before beside one of after cannot
be compared pixel by pixel: the standing camera sways, and petals and birds cross. So the
throwaway builds carry two more variants. `diff` draws a tree's pixel as (the error, 0, 1): the
red is the largest channel of |the new air - the air at the fragment| × 20, in scene-linear
light before the grade, and the blue with no green is the mask, in the same picture. `cal`
draws a flat 0.2 the same way, which stands for an error of 0.01.
`node tools/session-1211/imgtools/diff-error.mjs <diff.png> <cal.png>` reads the two. It found
three things, none of which showed in a capture looked at whole:

- **The trunks.** In the first build every vertex of the near material read the air, and the
  picture came out black (no error) but for the trunks of the stands in the hollows, which
  were at the measure's ceiling (0.04 and over). A trunk is long between its vertices, and the
  mist in a hollow's pool thins with height faster than a straight line between two of them.
  The bark reads the whole air at its fragments as before; it costs under a tick of the GPU's
  clock (0.03-0.07 ms).
- **The far trees.** A far tree is one card as tall as the tree. With the air at its four
  corners, 39 % of the far trees' pixels at 0.24 and 25 % at 0.65 were off by over 0.01, and
  the frame was 0.00-0.03 ms shorter (`l89-swap-far`). The far material is unchanged.
- **The lowest cards of the stands in the hollows.** With the bark out of it, what is left is
  on leaf cards that stand in a pool of mist, and it is small:

| Of the trees' pixels (700,000 to 800,000 of the frame's 3.9 million) | At 0.20 | At 0.24 | At 0.28 |
|---|---|---|---|
| 99 % are within | 0.0018 | 0.0016 | 0.0031 |
| 99.9 % are within | 0.0059 | 0.0071 | 0.011 |
| The most | 0.018 | 0.021 | 0.022 |
| Off by over 0.005 | 0.16 % | 0.20 % | 0.50 % |
| Off by over 0.01 | 0.014 % | 0.04 % | 0.13 % |

  The measure's own floor is 0.001 at 99 % and 0.002 at 99.9 % (what the exact forms below
  read). By the calibration's own level, on a pixel of 0.1 an error of 0.003 is two levels of
  the display's 256 and 0.01 is six, and 0.01 is passed on a tenth of a percent of the trees'
  pixels at the most. The near chunks carry almost none of it (99.99 % within 0.004): it is on
  the middle chunks, which stand farther off, where the low mist weighs more (`l90`, `l91`).
  Old beside new at three times the size, on the stands the picture marks, shows nothing
  (`runs/l88-swap-near`, `swap-0.28-old.png` and `-real.png`).

**Two exact forms, built and not taken.** Both are kept as patches beside the tools
(`tools/session-1211/forest-air-pool-exception.diff`, `forest-air-apart.diff`, on commit
`90d94aa54`).

- *A tree that stands in a pool keeps the air of its own fragments* (the pool's depth read at
  the tree's foot; build `ody-step26z`, `l92`). The error falls to the floor, and **the frame
  is 0.06-0.13 ms longer than before the change**: nearly every tree in these views stands in
  a pool, so nearly every leaf pays the whole air again and the two readings a vertex on top.
  That is also what the vertices' two readings cost: about 0.1 ms.
- *The mist's weight alone made at the fragment* (build `ody-step26w`, `l93`). The air is as
  affine in the low mist's weight as in the colour: `air(c) = mix(calm(c), misted(c), weight)`,
  the air without that mist and the air with all of it. Both turn slowly, a card reads the two
  ends of each at its corners with what the weight is made of that turns slowly (the mist's
  plate, the layer's density along the ray, the wisps), and the fragment makes the weight of
  that with one exponential. Exact to the floor (99.9 % within 0.002), and it wins 0.00, 0.13
  and 0.07 ms where the form that was taken wins 0.23, 0.39 and 0.26: four readings of the air
  a vertex where that makes two, and the weight at every fragment.

What would make the exact form cheap is a reading of the air's slope without its colours (the
slope is made of the weights alone: `air(white) - air(black)` pays for every colour twice to
get it), so that a vertex pays for the colours once an end. That is a change to `applyAerial`
itself, which every surface of the world wears, and it was not begun here.

**The look on the three surfaces.** The world's weather runs on the wall clock (the mist in
the hollows gathers and lifts with periods of 101 and 233 s from the time of day), so two
launches minutes apart have different mist on the ground and on the trees alike, and a capture
of one build cannot be laid over a capture of another: the meadow, which this change does not
touch, differs by up to ten levels between the two builds' captures at 0.28. What captures of
two launches can say is that the forest is drawn right and stands in the world's air, and it
does (`l94`: the build before, `ody-step24b`, and the change, `ody-step26a`, at 0.20, 0.24
and 0.28 on WebGPU on High, on the WebGL2 backend on High and on the lowest tier, by
`queue-b1-a50.sh`; eighteen captures, no console line flagged, the sky and the peak equal to a
tenth of a level). What the change does to a picture is measured inside one frame, by the
error's picture, and that was taken on the other two surfaces too (`l95-swap-webgl`,
`l96-swap-minimal`; at 0.24 and at 0.28):

| | WebGPU, High | The WebGL2 backend, High | The lowest tier |
|---|---|---|---|
| The frame is shorter by, ms | 0.39 and 0.26 | 0.20 and 0.16 | 0.00 and 0.00 |
| 99 % of the trees' pixels are within | 0.0016 and 0.0031 | 0.0011 and 0.0026 | 0.0012 and 0.0018 |
| 99.9 % are within | 0.0071 and 0.011 | 0.0036 and 0.0099 | 0.0047 and 0.0040 |
| The most | 0.021 and 0.022 | 0.021 and 0.022 | 0.011 and 0.007 |

On the lowest tier the frame is 0.66 and 0.59 ms and the near trees 0.07 ms of it: there is
nothing there to win, and nothing is lost.

**Checks.** The forest's own tests, 23 with two new ones: a near tree's built shader, WGSL and
GLSL, asks for the air twice in the vertex stage and once in the fragment stage, on the bark's
side of the branch, and a far tree's asks for it in the fragment stage alone. The whole suite
(30,707 tests), the type check, the boundaries, the lint ratchet at its baseline of 409, the
boot closure on a production build, and the IP gate.

**What is left in the forest's 1.77 ms.** The trees' own lighting, 0.79 ms at every leaf pixel
that shows, of which the crown's terms are 0.13 at most; the vertices (the million triangles
were 0.4 ms before they read the air, and the two readings are about 0.1); and the third of a
shading more that a pixel pays for the cards that lie over each other.

**To read it again:** `bash tools/session-1211/queue-b1-a49.sh <run> <build, e.g. 26y>
<profile> 0.20,0.24,0.28 --swapNames=old,diff,cal --swapShots=1 --query=expForest=1` (three
minutes), then `node tools/session-1211/swap-table.mjs runs/<run>` for the pairs and
`diff-error.mjs` on the run's `swap-<position>-diff.png` and `-cal.png`. `--swapMeshes=` names
the meshes that wear the variant (`odyssey-world-forest-hero`, `-mid`, `-far`) and
`--swapObject=` the object on `window` that holds the variants. The throwaway builds are the
product's tree with one script run over it and are never committed:
`tools/session-1211/exp-forest-26y.mjs` (the old material, the error and its calibration, the
far trees at their corners), `exp-forest-26z.mjs` and `-26w.mjs` (the same over the two exact
forms' patches), and for the first table `exp-forest-25x.diff`. The pictures on the three
surfaces: `bash
tools/session-1211/queue-b1-a50.sh <prefix> <build> <profile> 0.2,0.24,0.28`.

### Step 7, second part: the Earth under the climb is not drawn over the level while its aurora is out

Read and built on 12-12, after the first part and on its build (`ody-step26a`), the same way:
the window focused, High, 240 Hz, every number a pair read one second after the other in one
launch.

**Where it was.** At the seam of chapters 5 and 6 the frame is five layers that fill the screen
("Before step 7"), and the round Earth under the climb was priced at 0.39 ms there. It is a
sphere round the eye (`odyssey-orbit-earth`, 96 by 64, drawn from the inside and blended over
the sky; shown from 0.6325 to 0.818 of the path). Its fragment builds the whole surface, the
land's octaves, the weather and the towns, for every pixel. Where the ray misses the planet it
blends the surface away, and with no disc, no rim and no aurora it discards itself. At the seam
the world's own ground hides everything under the horizon, so nearly every pixel the sphere
shades is sky.

**What it cost, and where** (`l99-swap-earth`. A seventh copy of the probe, `ody-feel31.mjs`,
made by `make-feel31.mjs`: its `swap` phase can leave the upper rows of a sphere undrawn for a
second, `rows<k>`, or draw a mesh at another order, `order<n>`, on any build, with no throwaway
build. Six pairs each, no console line flagged):

| | At 0.65 | At 0.67 |
|---|---|---|
| The frame | 3.02-3.15 ms | 2.56-3.08 ms (the card changed its state within the launch) |
| The Earth not drawn | 0.39 ms less | 0.52 (0.52 to 0.72) |
| Its rows over 5.6° of elevation not drawn | 0.29 (0.26 to 0.33) | 0.39 (0.33 to 0.46) |
| Its rows over 22.5° not drawn | 0.13 (-0.13 to 0.13) | 0.07 to 0.13 |

Three quarters of the Earth's price was the sky over 5.6°.

**Why nothing is lost.** In `earthLook` a ray that climbs (`dir.y >= 0`) is nearest the planet
at the eye itself, so the disc's `coverage` is 0; and the rim's `glow` carries
`smoothstep(0, sinDip, -dir.y)`, which is 0 at the level and over it ("the sky above belongs to
the dome"). So the alpha is 0 there, and the backdrop discards a fragment whose alpha is under
0.004 and whose aurora light is under 0.002. Over the level only the aurora's curtains ever
draw.

**The change.** While the aurora is out, the geometry's draw range leaves out the sphere's rows
that stand wholly over the level (`orbitEarthLevelStart`, and one line of `update` in
`createOrbitEarth`). The row that ends at the level is still drawn, so the cut lies 2.8° over
it, wherever the sphere's flat faces lie. The test is the shader's own (`aurora > 0.001`), so
the curtains are never cut: with the aurora lit (0.7315 to 0.782 of the path) the sphere is
drawn whole, as before. The disc in depth shares the geometry, and it discards over the level
too. The shader's `Discard` carries a note that the rows depend on it.

**The proof's own picture** (`l100-earth-proof`. Build `ody-step28x`, a throwaway made by
`tools/session-1211/exp-earth-28x.mjs`: behind `?expEarth=1` the sphere is drawn whole again,
and a variant of the backdrop's own shader draws every fragment that survives its `Discard`
flat: magenta over the level with the aurora out, yellow over the level with it lit, green at
the level and under. Counted in the captures by `imgtools/count-colour.mjs`):

| Position | 0.63 | 0.65 | 0.67 | 0.69 | 0.72 | 0.76 (the aurora lit) |
|---|---|---|---|---|---|---|
| Magenta pixels | 0 | 0 | 0 | 0 | 0 | 0 |
| Green pixels | 0 (no Earth yet) | 12,516 | 7,146 | 13,460 | 459,374 | 1,495,454 |

Green comes through the grade as (5-11, 248-254, 5-13), so magenta would have been read. No
fragment over the level survives. (The reader calls 13 pixels yellow at 0.65 and 3 at 0.67:
they lie on the green band's upper edge, green blended with the cloud behind it, and the aurora
is out there.) At the seam the Earth's own pixels are a band of 7,000 to 13,000 at the horizon,
a third of a percent of the frame: the frame paid 0.39 ms of sky for them.

**What it wins** (`l101-earth-after`, the change's own build `ody-step28a`: the Earth hidden
against the Earth drawn, six pairs, as in the first table's second row):

| The Earth's price in the frame | At 0.65 | At 0.67 | At 0.69 |
|---|---|---|---|
| Before (`l99`) | 0.39 ms | 0.52 (0.52 to 0.72) | not read |
| After | 0.07 (0.07 to 0.13) | 0.10 (0.06 to 0.13) | 0.10 (0.06 to 0.13) |

The frame is 0.3 to 0.4 ms shorter where chapter 5 gives way to chapter 6, the stretch that was
over the proposed 2.5 ms (0.64-0.70, read at 2.6-3.0). In the launch that read the build, the
frame stood at 2.69-2.82 ms at 0.65 and 2.56-2.69 at 0.67; a level is only that launch's (the
card's state), the pairs are what is quoted. The draw count is the same and the triangles are
5,856 fewer. Past the seam, where the Earth fills the lower half of the view, the gain was not
read.

**The look on the three surfaces** (`l102`: the change's build at 0.65, 0.67, 0.72 and 0.76,
the last with the aurora lit and the sphere whole, on WebGPU on High, on the WebGL2 backend on
High and on the lowest tier, by `queue-b1-a50.sh`). Twelve captures: the seam, the Earth's limb
and its rim, and the aurora's curtains are drawn right on all three, and no console line is
flagged.

**Checks.** The Earth's tests, with one new: what is left out stands wholly over the level with
room, what is drawn begins with the row that ends at the level, and the range follows the
aurora at the shader's own threshold. The whole suite (30,708 tests), the type check, the
boundaries, the lint ratchet at its baseline of 409, the boot closure on a production build,
and the IP gate.

**What is left at the seam.** The clouds (0.66 ms), the ground (0.65), the sea's water (0.59)
and the sky (0.23). The sky drawn after the solids, where the depth test would spare what they
hide, gives 0.07 ms at 0.24 of the path and 0.03 at 0.65 (`l98-swap-sky`, the probe's
`order50`): at the seam nearly all of the sky's price is on pixels that show, and other
chapters' backdrops paint over the sky without depth, so the order could not simply be turned.
The trees' own lighting, read group by group with each made a constant (`l97-swap-light`,
build `ody-step27x`, at 0.24, six pairs), has no costly term: the day's sun 0.03 ms at the
most, the tree's three colours 0.13, the painter's steps 0.00, the cap and the glow 0.07, the
leaf's own normal 0.13, the crown's terms 0.10.

**To read it again:** `bash tools/session-1211/queue-b1-a51.sh <run> <build, e.g. 26a>
<profile> 0.65,0.67 --swapMeshes=odyssey-orbit-earth --swapNames=rows30,hidden --swapPairs=6`,
then `node tools/session-1211/swap-table.mjs runs/<run>`. The proof's picture: `node
tools/session-1211/exp-earth-28x.mjs` in the work tree, build, `git checkout --` the file,
then the same queue with `--query=expEarth=1 --swapObject=__earthExp --swapNames=mag
--swapPairs=1 --swapShots=1` and `node tools/session-1211/imgtools/count-colour.mjs
runs/<run>/swap-*-mag.png`.

### Step 4's leftover, read again: what the two seconds after the cover are made of

Read on 12-10 with the 256 MiB cache at work (build `ody-step5c`, profile `p-s9`; runs `y1-*`,
`y2-*`). Nothing was changed: this is what was found, so that it is not read a third time.

**The numbers.** The cover's fade (0.87 s) is clean: 188 frames of 209, one or two gaps over
20 ms. The two seconds after it lose 471-513 ms to late frames (340-347 frames of 480 drawn, 9-11
gaps over 20 ms, the worst 33-38 ms). After that the map is clean but for two stops of 33 ms,
1.9 s and 5.2 s after it goes live.

**What the half second is** (a CPU profile, `y1-prof-start`). First, for 0.55 s right after the
cover, three's own compile turns: the compile the first part of step 4 moved off the fade (the
corridor, the breach, the One World's later groups). three builds a material's shader on the
page's thread, in turns of 8 ms, each followed by a frame (`Renderer.compileAsync`; a turn ends
at the first yield point after 8 ms, and a yield is a frame and then a timer). At 240 Hz a turn
and a frame are three refreshes: the map draws 80 frames a second while it compiles. Then the
chapters' build lane (`chapter-build-lane.js`): its budget is already a third of the frame's
interval, but a step is never cut, and single steps take 6-27 ms. Then the prewarm's compiles,
in the same 8 ms turns.

**Putting the compile back in the fade moves the same loss, and shows.** With
`?odysseyHoldRevealCompiles=0` (three launches each in turn): the fade draws 101-117 frames of
209 and has 8-9 gaps over 20 ms (371-441 ms lost) where it has 188 frames and 62-75 ms lost; the
two seconds after it lose 196-217 ms where they lose 471-513. The sum is 567-658 ms against
533-588, and the display's own trace shows gaps of 26-30 ms in the fade (`y2-nohold-trace`). The
hold stays.

**Pacing three's turns to the display was not built.** The scheduler is private to three's
module, and its pieces (one shader stage of one material) take 3-25 ms: too coarse to hide in a
frame of 4.2 ms. A turn sized to the refresh would turn 80 frames a second for 0.55 s into about
120 for 1.2 s, for the same time lost.

**The two stops of 33 ms** are GPU devices being made (`OdysseyRestingDevice`, the third and
sixth parts of step 3): the spare for the next theme, 1.9 s after the map goes live when no spare
came from the menu (the probe starts in Odyssey; a session that came through the menu usually
has one), and its refill at 5.2 s. They are the cost those parts named, on a map at rest.

**What could still be done here, none of it built:** cut the build lane's coarse steps (name the
steps over 6 ms first: the profile has them); make the first spare device under the loading
cover when none is in hand; and the choice the first part left to the owner, of holding the
cover 0.6 s longer for a map that is quiet from its first frame.

### What is left in play

Across the eight runs of step 1, outside the first orb, play is not yet clean every time:

| Orb | Theme | Late frames in play, run by run | Worst gap, ms |
|---|---|---|---|
| 8 | Koi Pond | 1, 1, **14**, 1, **11**, 1, **14**, 1 | 22-29 in the three runs with a burst, 6.6-7.2 otherwise |
| 14 | Moonlit Greenhouse | 2, 1, 1, 1, 1, 0, 2, 1 | 8-13 |
| 22 | Wolfhour | 0, 0, 0, 0, 0, 0, 0, 1 | 10.7 |
| 30 | Nimbus Veil | 1, 0, **8**, **8**, 1, 0, 0, 0 | 17-20 in the two runs with a burst |
| 41 | Astral Weave | 0, **6**, **5**, 0, 0, 0, **6**, 0 | 11-19 in the three runs with a burst |
| 52 | Voltage Storm | 0, 0, 0, 0, 1, 0, 1, 0 | 8.5 |
| 58 | Neon Dusk | 2, 0, 0, 1, 0, 0, 0, 0 | 16.1 |

Orbs with no late frame in play: 3, 4, 3, 3 and 3 of eight before; 7, 4 and 5 of eight after. The
bursts (bold) come in some runs and not in others, before and after alike, and two of the three runs
with a burst in Koi Pond have one in Astral Weave too. Traced since: they are major collections
(the two sections above), which come when the old heap has filled, not at a point of the theme.
