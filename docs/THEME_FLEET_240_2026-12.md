# Theme fleet against 240 fps on High: the baseline (2026-12-03 and 04)

The performance of all 63 themes, measured and recorded, with no code changed. **The optimization
that followed is finished (2026-12-09): every theme runs at 400 fps or more in its worst window on High;
§15 has its results.** It was built on these results; the queue for it is in
[THEME_FLEET_240_HANDOVER_2026-12.md](THEME_FLEET_240_HANDOVER_2026-12.md). The October record
[THEME_FLEET_240_2026-10.md](THEME_FLEET_240_2026-10.md) is the reference for the instrument and for
what the November overhauls cost.

The target the optimization works toward: **240 fps on High on this laptop, the other tiers aligned to
it, without losing any theme's look or effects.** On 2026-12-05 the owner set the bar for that work:
every theme at least 400 fps on High (twelve are under it, §5), and every theme at least as visually
stunning as today; its look may change if it stays itself (handover, the plan).

Two sessions. **Day 1** (2026-12-03, 12:40-17:40, lid closed) covered steps 0-3: the November cost, the
fleet uncapped, the fleet at the 178 fps cadence the closed lid allows, the loads. **Day 2** (2026-12-04,
08:22-15:45, lid open at the owner's request) found that with the lid open the bench presents at the
panel's 240 Hz, and ran the fleet there with repeats (§7b, §8b), the tiers (§9), the theme-own states for
30 themes (§10), the profiles (§11) and the hang probe (§13).

## 1. Outcome

Targets at High, pass or fail per theme (§5-§10):

| Target | Pass | Notes |
|---|---:|---|
| ≥ 240 fps uncapped in the worst window (average) | **63/63** | lowest: Thermal Bloom 258, Grainfields 284, Fluid Dreams 285 |
| **At 240 Hz on the panel (lid open): under 0.5 % late frames in every window** (median of three runs where near the line) | **60/63** | miss: Fluid Dreams 2.0-2.4 %, Thermal Bloom 1.05-1.4 %, Forest 0.47-0.68 % (storms); on the line: Fall 0.48, Painted Ages 0.47 (§7b) |
| 240 frame by frame uncapped: under 0.5 % of frames over 4.17 ms (day 1's stand-in for the panel) | 11/63 | far harsher than the panel itself (§7b): uncapped, the loop's own jitter lands in the tail |
| At the 178 fps cadence (lid closed, day 1): under 0.5 % late frames | 61/63 | sunset 2.36 %, murmuration 0.56 % (§7) |
| Loads no worse than 2026-10-29 (0.75 s cold, 0.52 s warm to shown) and no switch frame over 100 ms, at 240 Hz | **27/63** | medians 0.80 s cold, 0.45 s warm; 35 over cold, 19 over warm, 0 with a frame over 100 ms (§8b; day 1 at 178 fps: 26/63) |
| Tiers at 240 (worst window, uncapped) | **Minimal, Low, Medium 63/63; Ultra 57/63; Extreme 52/63** | median cost against High 0.26× / 0.33× / 0.74× / 1.32× / 1.65× (§9a) |
| Tiers in order (each below High cheaper than the one above) | **59/63** | out of order: Sakura Twilight (Medium dearer than High), Wolfhour (Ultra cheaper than High), Chromadelic Highway and Stellar Velocity (Minimal dearer than Low) |
| Theme-own states at 240 | **30/30 run** | only Sunbraid's wet weather (1.17×) and Kaleidosonic's trance at rest (1.15×) cost 10 % or more; 33 themes not run (§10) |

**The worst ten at High** (worst window, uncapped, median of the quiet runs): Thermal Bloom 258 fps,
Grainfields 284, Fluid Dreams 285, Verdant Hills 307, Kaleidosonic 325, Summer 332, Sunbraid 337,
Moonlit Greenhouse 339, Sunfall 346, Spring 351. All are GPU-bound.

**What November cost** (interleaved A/B against `ed2c3ee5`, apart from the power mode): twelve themes
14-31 % slower in their worst window (Fluid Dreams 410 → 285, Luminous Tides 640 → 456, Sunbraid 437 →
337, Waves 676 → 523, Sunset 919 → 733, …), four faster (Cosmic Noir 424 → 735, Blood Moon, Crystal
Cave, Koi Pond at rest), the rest within 10 %. The power mode is worth more than that: the same October
code runs a median 1.35× faster in today's Performance mode than in October's Balanced run.

**Where the time goes** (§11, measured unless marked): the slow scene themes spend 60-93 % of their GPU
time in one pass, the main scene pass with 4× MSAA at 1.15-1.25× (grass, barley and land inside it);
Fluid Dreams' liquid shell is 1.51 ms of its storm frame; Fall and Forest are main-thread bound in the
storm; loads wait on their shader pipelines (Rainbark's near trunks 1.1 s, Neon Quarter's shops built
twice); Winter's 1/6 s hitch and Grainfields' and Thermal Bloom's first-effect stalls are pipelines built
synchronously on first use. Synthwave Sunset's slow spell slows the whole CPU side (suspected: the CPU's
chiplets).

**Throttling**: once on day 1, 6-7 s of software thermal slowdown in one cell (Kaleidosonic, step 1 run
1), re-measured at once; none in any of day 2's 616 cells (at most 83 °C). Uncapped cells sit at the
175 W power cap, as expected.

**Blocked or left out**: the page freezes after a load in about 1 % of uncapped cells, never yet at vsync
(10 of 830 against 0 of 158; §13; suspected a vsync-off effect, not settled); 33 themes' own states not
run (§10); Balanced mode and long play not measured (handover §3).

## 2. Conditions

Checked at 12:40 and logged through the session. None failed.

| | |
|---|---|
| Power mode | Lenovo **Performance**: `nvidia-smi -q -d POWER` Current Power Limit **175 W** (Default 80, Max 175). The enforced limit stayed 175 W all session (one reading of 174.5 W). October ran in Balanced (80-95 W). |
| Power | On AC (Win32_Battery: AC, 97 %). Windows plan Balanced with the "Best performance" overlay; CPU boost Aggressive; AC minimum processor state 80 %. |
| Lid | **Closed** (Windows' lid-switch notification read "closed"). Lid action on AC: Do nothing; sleep on AC: never. |
| Displays | One: the built-in panel, 2560×1600 at 240 Hz, 150 % (1707×1067). Windows keeps it active with the lid closed. |
| GPU mode | **dGPU only** (MUX): the Radeon 610M is not present; the RTX 5080 Laptop GPU (driver 573.24) drives the panel. October was hybrid. |
| Bench window | The default, 1707×1067 at scale 1.5, off-screen, shown inactive. |
| Display cadence | A bare page with vsync on: **177.2 fps** off-screen (p50 5.6 ms), 141.2 fps on-screen. Nimbus Veil with `--vsync=1 --target-fps=240`: 177.9 / 177.3 / 178.0 fps. This is the ~178 fps Chromium cadence of the October record (§6, §14): with the lid closed, 240 on screen cannot be judged, so **240 is judged by uncapped headroom**. Re-checked around the cadence run: bare page 178.8 fps (15:30Z), 176.1 fps (16:30Z); Nimbus Veil 178.4 / 178.8 / 179.8 fps before it, 178.3 / 179.0 / 179.5 after it. |
| Software | Electron 44.9.3; three 0.187.0 on main, 0.186.1 on the October reference. |
| GPU at idle | P8, 40-42 °C, 6-14 W. |
| GPU log | `nvidia-smi` once a second all session: temperature, clocks, power, limit, utilisation and the five slowdown reasons (below, "Throttling"). |
| Foreign GPU load | Per process, once a second (PDH `GPU Engine … engtype_3D`). Another session's headless-Chrome captures ran until about 13:37 (1-3 % of the 3D engine; 64 % during one cell). From then on the machine was quiet. |

**Day 2 (2026-12-04, from 08:22): the lid open.** The owner asked for Performance mode with the lid and
the screen open. Everything else as day 1 (`conditions-day2.json` in the raw directory):

| | |
|---|---|
| Power mode | Lenovo Performance, Current Power Limit **175 W** (Default 80, Max 175). |
| Power | On AC (97 %). Windows plan Balanced, as day 1. |
| Lid | **Open, screen on.** |
| Displays, GPU | One: the built-in panel, 2560×1600 at 240 Hz, 150 %, on the RTX (driver 573.24, unchanged). The Radeon 610M is listed but inactive. |
| Display cadence | A bare page with vsync on: **240.0 fps** off-screen (p50 4.2 ms, p99 4.3 ms), 189.8 fps on-screen (missed vblanks with the window over the desktop). Nimbus Veil with `--vsync=1 --target-fps=240`: **238.3 / 239.8 / 239.9 fps** (tag `perf-lidopen-display-check-a`). **With the lid open the bench presents at the panel's 240 Hz**; the 178 fps ceiling of day 1 (and of October's §6) was the closed lid. Day 2's cadence runs judge 240 on the panel directly (§7b). |
| GPU at idle | P8, 40-43 °C, 6-17 W. |
| GPU log | `logs\nvidia-smi-1s-day2.csv`, the same fields as day 1. |
| Foreign GPU load | Desktop apps only (VS Code, Edge, WhatsApp, Copilot, the shell); no other session's captures. Recorded per cell as on day 1. |

## 3. Builds and commits

All builds are production builds with `VITE_DEV_HARNESS=1` (the bench's hook), served by `vite preview`
on private ports.

| Build | Commit | Use |
|---|---|---|
| main | `0f789ca3d` (origin/main at 12:40, unchanged at re-fetch) | steps 1-3 and 5 |
| main, unminified (`--minify false`) | `0f789ca3d` | step-6 profiles (next session) |
| October reference | `ed2c3ee5` (the build of the 2026-10-30 night run) | step 0 and the A/B |

The bench (`scripts/theme-fleet-bench.mjs`) and its page reducers are today's (`0f789ca3d`) for every arm.
Today's storm fires `emitTwist`; `ed2c3ee5` has only `emitTSpin` (the twist rename came later), so every
cell of every arm runs a one-line `--eval-file` that aliases `emitTwist` to `emitTSpin` where it is
missing. The cells record which: 63/63 `aliased-to-emitTSpin` on `ed2c3ee5`, `native` on main. No storm
window reported an error, and every storm window fired its 12 events per 4 s.

## 4. How it was measured

- **One theme per bench call**, driven by a session runner (outside the repo) that checks the machine is
  quiet before each cell: no foreign process on the GPU's 3D engine above 8 % over the last 20 s, and no
  vitest, lint, build or another bench. It records the foreign load during each cell and retries a
  failed cell once.
- **Uncapped (`--vsync=0`) for frame rate**: rest 4 s, storm 4 s, storm 4 s, no second visit, no shots
  (the October night run's windows). The A/B used `ab.sh`'s 5 s windows. Storm 1 is the first time the
  theme sees the events (first-use compiles land there); storm 2 is steady.
- **At the panel's cadence (`--vsync=1 --target-fps=240`) for late frames and loads**: the bench's
  default windows (rest 6 s, storms 8 s), a second visit, shots on. Loads are read from this run only;
  an uncapped anchor starves the incoming theme.
- **A late frame** is the bench's jank: an interval longer than 1.5× the window's median and longer than
  the frame budget. Late % = janks / frames per window.
- **Repeats (ADR-0016)**: step 1 ran twice (the first with another session's captures on the GPU, the
  second quiet, right after step 0); every theme that differs by more than 10 % between today's main
  and `ed2c3ee5` ran an interleaved A/B, two rounds, the order reversed in round 2. Medians below use
  the quiet runs only.
- **Gold Helix (`gold-helix`)**, in this record and in its reports under
  `reports/theme-fleet-bench/2026-12-*`, is the cosmic theme of the two mirror-image towers of wound gold. Its own id is a
  name the IP-string gate holds at a count that only goes down (`ip-token-ratchet.json`), so new text
  does not spell it. The game and the bench still know it by that id, and the raw outputs in
  `C:\Users\olovm\bench-runs\theme-fleet-2026-12\` keep it.

## 5. The fleet at High, uncapped (step 1)

Main `0f789ca3d`, High, uncapped. The worst window is the lowest of rest, storm 1 and storm 2. Medians
are over the quiet runs (run 2, the A/B's two B arms, Kaleidosonic's two repeats); run 1 is listed but
left out (foreign load). "Spread" is the gap between the fastest and slowest run of the theme, run 1
included.

- **240 on average: 63/63 pass**, in every quiet run. The bottom of the fleet: Thermal Bloom 258 fps,
  Grainfields 284, Fluid Dreams 285, Verdant Hills 307, Kaleidosonic 325, Summer 332, Sunbraid 337,
  Moonlit Greenhouse 339, Sunfall 346, Spring 351.
- **240 frame by frame: 11/63 pass.** An average over 240 still leaves single frames over the 4.17 ms a
  240 Hz panel allows. In their worst window, only 11 themes keep those under 0.5 % (the cadence
  target); 22 have 1 % or more, and 20 have a p99 over 4.17 ms. The worst: Fluid Dreams 19.6 % of
  frames over 4.17 ms, Thermal Bloom 18.0 %, Grainfields 14.1 %, Summer 14.0 %, Spring 4.6 %, Verdant
  Hills 4.0 %, Moonlit Greenhouse 3.2 %. This is measured uncapped (vsync off), where the tail
  includes the loop's own jitter; it is the best available stand-in for a 240 Hz panel until a lid-open
  run (handover §4).
- **The headroom is Performance mode's.** The same October code (`ed2c3ee5`) runs a median **1.35×**
  faster today than in the 2026-10-30 night run (Balanced, 80-95 W, hybrid): up to 1.45× for
  GPU-bound themes (Summer 249 → 360, Stillwater 488 → 704), about 1.0× for the CPU-bound ones
  (Wolfhour, Chromadelic Highway). In Balanced, the ten slowest themes ran 193-278 fps (October). A
  player whose laptop is not in Performance mode does not get this table.
- **First-use stalls in storm 1** (storm 1's longest frame against storm 2's, run 1): Starlight 88.9 ms
  (2 frames over 33 ms), Chromatic Impasto 71.9 ms, Grainfields 57.4 ms (2 over 33 ms), Thermal Bloom
  38.5 ms, Stillwater 36.6 ms, Painted Ages 35.3 ms. Murmuration and Gold Helix run storm 1 10-11 %
  slower than storm 2.
- **Run to run**: run 1 and run 2 agree within 10 % for 53 themes; 8 of the other 10 read higher in the
  quiet run 2. Synthwave Sunset (251 fps in run 1, 752-765 in the other three) and Ice Temple (573 in
  run 2, 752-770 in the other three) each had one run far off the rest (§13).

| # | Theme | Worst window fps (median) | Rest fps | Frames > 4.17 ms (worst window) | p99 ms (worst window) | Runs (worst window fps) | Spread | 240 avg | October worst (median) | Nov / Oct |
|---:|---|---:|---:|---:|---:|---|---:|:-:|---:|---:|
| 1 | thermal-bloom | 258 | 372 | 18.01 % | 6.40 | run1 259, run2 258 | 0 % | pass | 267 | 0.97 |
| 2 | grainfields | 284 | 307 | 14.07 % | 6.20 | run1 270, run2 284 | 5 % | pass | 274 | 1.04 |
| 3 | fluid-dreams | 285 | 694 | 19.62 % | 5.60 | run1 309, run2 323, ab1 285, ab2 282 | 14 % | pass | 410 | 0.69 |
| 4 | verdant-hills | 307 | 326 | 4.00 % | 4.80 | run1 296, run2 307 | 4 % | pass | 313 | 0.98 |
| 5 | kaleidosonic | 325 | 506 | 2.43 % | 5.40 | run1 302, run2 317, rep1 325, rep2 329 | 9 % | pass | 338 | 0.96 |
| 6 | summer | 332 | 346 | 14.02 % | 5.60 | run1 318, run2 332 | 5 % | pass | 360 | 0.92 |
| 7 | sunbraid | 337 | 366 | 1.79 % | 6.00 | run1 325, run2 336, ab1 337, ab2 338 | 4 % | pass | 437 | 0.77 |
| 8 | moonlit-greenhouse | 339 | 413 | 3.18 % | 6.90 | run1 338, run2 339 | 0 % | pass | 348 | 0.97 |
| 9 | sunfall | 349 | 376 | 1.26 % | 4.40 | run1 350, run2 343, ab1 349, ab2 354 | 3 % | pass | 378 | 0.92 |
| 10 | spring | 351 | 380 | 4.63 % | 5.30 | run1 341, run2 351 | 3 % | pass | 345 | 1.02 |
| 11 | murmuration | 380 | 461 | 1.65 % | 6.10 | run1 370, run2 380 | 3 % | pass | 391 | 0.97 |
| 12 | high-coast | 387 | 403 | 2.52 % | 6.40 | run1 376, run2 387 | 3 % | pass | 368 | 1.05 |
| 13 | neon-district | 432 | 455 | 1.66 % | 6.50 | run1 430, run2 432 | 0 % | pass | 455 | 0.95 |
| 14 | bioluminescence | 453 | 514 | 1.56 % | 6.10 | run1 423, run2 453 | 7 % | pass | 484 | 0.94 |
| 15 | luminous-tides | 456 | 708 | 0.73 % | 3.00 | run1 450, run2 460, ab1 450, ab2 456 | 2 % | pass | 640 | 0.71 |
| 16 | forest | 468 | 590 | 1.64 % | 6.60 | run1 481, run2 468 | 3 % | pass | 459 | 1.02 |
| 17 | crystal-cave | 471 | 482 | 1.40 % | 5.90 | run1 467, run2 462, ab1 471, ab2 472 | 2 % | pass | 409 | 1.15 |
| 18 | sakura-twilight | 501 | 612 | 1.35 % | 5.50 | run1 482, run2 501 | 4 % | pass | 500 | 1.00 |
| 19 | waves | 523 | 674 | 1.01 % | 3.90 | run1 500, run2 519, ab1 523, ab2 533 | 6 % | pass | 676 | 0.77 |
| 20 | rainbow-terraces | 524 | 542 | 0.24 % | 3.30 | run1 529, run2 524 | 1 % | pass | 534 | 0.98 |
| 21 | nimbus-veil | 534 | 552 | 0.82 % | 3.20 | run1 423, run2 533, ab1 534, ab2 539 | 27 % | pass | 641 | 0.83 |
| 22 | painted-ages | 538 | 638 | 1.17 % | 4.60 | run1 528, run2 530, ab1 538, ab2 538 | 2 % | pass | 587 | 0.92 |
| 23 | fall | 549 | 633 | 1.13 % | 5.10 | run1 575, run2 556, ab1 548, ab2 549 | 5 % | pass | 600 | 0.91 |
| 24 | golden-forest | 573 | 649 | 0.81 % | 3.30 | run1 525, run2 573 | 9 % | pass | 570 | 1.01 |
| 25 | nebula-flow | 573 | 835 | 0.84 % | 3.00 | run1 565, run2 583, ab1 572, ab2 573 | 3 % | pass | 684 | 0.84 |
| 26 | rainbark | 606 | 678 | 0.99 % | 3.80 | run1 564, run2 606 | 7 % | pass | 628 | 0.96 |
| 27 | pyrestorm | 607 | 763 | 0.67 % | 2.80 | run1 605, run2 607 | 0 % | pass | 670 | 0.91 |
| 28 | winter | 613 | 747 | 1.25 % | 5.90 | run1 588, run2 613 | 4 % | pass | 664 | 0.92 |
| 29 | stillwater | 626 | 775 | 0.77 % | 3.10 | run1 613, run2 628, ab1 626, ab2 618 | 3 % | pass | 690 | 0.91 |
| 30 | stellar-velocity | 628 | 786 | 0.58 % | 2.80 | run1 642, run2 653, ab1 628, ab2 622 | 5 % | pass | 742 | 0.85 |
| 31 | void-ember | 637 | 994 | 1.02 % | 4.10 | run1 611, run2 637, ab1 633, ab2 641 | 5 % | pass | 784 | 0.81 |
| 32 | galaxy | 672 | 809 | 0.76 % | 2.60 | run1 628, run2 666, ab1 672, ab2 672 | 7 % | pass | 778 | 0.86 |
| 33 | starlight | 725 | 1252 | 0.49 % | 2.60 | run1 674, run2 725 | 8 % | pass | 773 | 0.94 |
| 34 | koi-pond | 732 | 863 | 0.91 % | 3.60 | run1 702, run2 732, ab1 733, ab2 715 | 4 % | pass | 753 | 0.97 |
| 35 | sunset | 733 | 853 | 0.71 % | 3.60 | run1 706, run2 734, ab1 641, ab2 733 | 14 % | pass | 919 | 0.80 |
| 36 | cosmic-noir | 735 | 943 | 0.19 % | 2.60 | run1 719, run2 737, ab1 735, ab2 730 | 2 % | pass | 424 | 1.73 |
| 37 | ocean | 736 | 752 | 0.83 % | 3.10 | run1 686, run2 735, ab1 747, ab2 736 | 9 % | pass | 766 | 0.96 |
| 38 | supernova | 744 | 1080 | 0.52 % | 2.50 | run1 691, run2 724, ab1 744, ab2 746 | 8 % | pass | 898 | 0.83 |
| 39 | synthwave-sunset | 761 | 814 | 0.75 % | 3.60 | run1 251, run2 765, ab1 761, ab2 752 | 205 % | pass | 818 | 0.93 |
| 40 | ice-temple | 768 | 949 | 0.94 % | 3.40 | run1 752, run2 573, ab1 770, ab2 768 | 34 % | pass | 808 | 0.95 |
| 41 | halcyon-apex | 804 | 882 | 0.96 % | 3.10 | run1 778, run2 804 | 3 % | pass | 827 | 0.97 |
| 42 | gold-helix | 820 | 830 | 0.57 % | 2.80 | run1 674, run2 820 | 22 % | pass | 835 | 0.98 |
| 43 | himalayan-peak | 864 | 882 | 0.79 % | 2.80 | run1 832, run2 864 | 4 % | pass | 880 | 0.98 |
| 44 | voltage-storm | 870 | 1096 | 0.82 % | 2.70 | run1 837, run2 870 | 4 % | pass | 878 | 0.99 |
| 45 | vesper-chrysalis | 871 | 871 | 0.86 % | 2.90 | run1 881, run2 871 | 1 % | pass | 860 | 1.01 |
| 46 | geode | 878 | 1104 | 0.52 % | 2.60 | run1 858, run2 874, ab1 878, ab2 890 | 4 % | pass | 1039 | 0.84 |
| 47 | shifting-sands | 897 | 1020 | 0.47 % | 2.30 | run1 862, run2 921, ab1 897, ab2 891 | 7 % | pass | 1098 | 0.82 |
| 48 | cinder-drift | 905 | 1113 | 0.58 % | 2.70 | run1 740, run2 905 | 22 % | pass | 943 | 0.96 |
| 49 | lunara | 913 | 980 | 0.48 % | 2.60 | run1 820, run2 913 | 11 % | pass | 942 | 0.97 |
| 50 | neon-dusk | 920 | 1018 | 0.57 % | 2.50 | run1 863, run2 920 | 7 % | pass | 1020 | 0.90 |
| 51 | aurora | 941 | 995 | 0.53 % | 2.40 | run1 906, run2 941 | 4 % | pass | 1021 | 0.92 |
| 52 | serenity-warp | 1027 | 1116 | 0.63 % | 2.50 | run1 947, run2 1014, rep1 1027, rep2 1028 | 9 % | pass | 1068 | 0.96 |
| 53 | wolfhour | 1046 | 1144 | 0.39 % | 2.20 | run1 954, run2 1046 | 10 % | pass | 970 | 1.08 |
| 54 | aether-tides | 1077 | 1099 | 0.65 % | 2.40 | run1 996, run2 1077 | 8 % | pass | 1068 | 1.01 |
| 55 | solar-eclipse | 1098 | 1320 | 0.44 % | 2.20 | run1 1034, run2 1073, ab1 1099, ab2 1098 | 6 % | pass | 1207 | 0.91 |
| 56 | tornado | 1103 | 1199 | 0.54 % | 2.20 | run1 991, run2 1103 | 11 % | pass | 1169 | 0.94 |
| 57 | astral-weave | 1115 | 1147 | 0.94 % | 3.40 | run1 1159, run2 1115 | 4 % | pass | 1183 | 0.94 |
| 58 | black-hole | 1137 | 1270 | 0.55 % | 2.20 | run1 1077, run2 1084, ab1 1137, ab2 1138 | 6 % | pass | 1202 | 0.95 |
| 59 | chromatic-impasto | 1149 | 1235 | 0.48 % | 2.20 | run1 1122, run2 1149 | 2 % | pass | 1093 | 1.05 |
| 60 | parhelion | 1161 | 1268 | 0.52 % | 2.20 | run1 1149, run2 1163, ab1 1161, ab2 1156 | 1 % | pass | 1232 | 0.94 |
| 61 | chromadelic-highway | 1175 | 1175 | 0.62 % | 2.40 | run1 1170, run2 1175 | 0 % | pass | 1260 | 0.93 |
| 62 | stellar-drift | 1226 | 1240 | 0.38 % | 2.10 | run1 1221, run2 1226 | 0 % | pass | 1204 | 1.02 |
| 63 | blood-moon | 2049 | 2844 | 0.37 % | 1.30 | run1 2051, run2 2049, ab1 2037, ab2 2054 | 1 % | pass | 1549 | 1.32 |

## 6. What the November overhauls cost (step 0)

Step 0 ran October's code (`ed2c3ee5`, the 2026-10-30 night run's build) on today's machine and
conditions, right after step 1, then step 1 ran again on the quiet machine. Every theme more than 10 %
apart in that comparison, and Synthwave Sunset, ran an interleaved A/B (`ab.sh`'s settings: 5 s
windows, October's build and today's back to back per theme, two rounds, the order reversed in the
second): 27 themes, 108 cells. Both arms ran on the same machine in the same hour, so this is the
cost of the code, apart from the power mode.

**Twelve themes got clearly slower** (worst window, both A/B rounds over 10 %):

| Theme | Worst window Oct → Nov | Frame time added | Rest Oct → Nov |
|---|---:|---:|---:|
| Fluid Dreams | 410 → 285 fps (−31 %) | +1.07 ms | 824 → 694 |
| Luminous Tides | 640 → 456 (−29 %) | +0.63 ms | 849 → 708 |
| Sunbraid | 437 → 337 (−23 %) | +0.68 ms | 445 → 366 |
| Waves | 676 → 523 (−23 %) | +0.43 ms | 790 → 674 |
| Sunset | 919 → 733 (−20 %; one A/B round −30 %) | +0.28 ms | 1040 → 853 |
| Void Ember | 784 → 637 (−19 %) | +0.29 ms | 1151 → 994 |
| Shifting Sands | 1098 → 897 (−18 %) | +0.20 ms | 1140 → 1020 |
| Supernova | 898 → 744 (−17 %) | +0.23 ms | 1199 → 1080 |
| Nimbus Veil | 641 → 534 (−17 %) | +0.31 ms | 655 → 552 |
| Nebula Flow | 684 → 573 (−16 %) | +0.28 ms | 980 → 835 |
| Geode | 1039 → 878 (−16 %) | +0.18 ms | 1239 → 1104 |
| Galaxy | 778 → 672 (−14 %) | +0.20 ms | 909 → 809 |

**Stellar Velocity is open**: its A/B rounds disagree (−2 % and −16 % in the worst window; 642 and 742 fps for October's build), with rest 682-871 on October's build; read it as about −10 %, repeat before acting on it.

**Four got faster**: Cosmic Noir 424 → 735 fps (+73 %, −1.0 ms: the November lighthouse pass), Blood
Moon 1549 → 2049 (+32 %), Crystal Cave 409 → 471 (+15 %), and Koi Pond at rest (759 → 863; its worst
window is unchanged, and October's Koi Pond varied 564-761 between runs).

**Eight to ten percent slower in the worst window**: Fall 0.91, Painted Ages 0.92 and Sunfall 0.92
(A/B; Fall's and Painted Ages' rest fell 11-12 %), and, from one comparison only (inside the 10 % line,
so no A/B), Neon Dusk 0.90, Pyrestorm 0.91, Summer 0.92, Aurora 0.92, Winter 0.92. Summer and Sunfall
are among the ten slowest, so their 0.24 / 0.22 ms matter more than the larger percentages higher up
the fleet.

**What it means for 240**: no November cost took a theme under 240 on average, but Fluid Dreams fell
from the middle of the fleet into the bottom three, and it now has the largest share of frames over
4.17 ms (19.6 %). The other big costs land on themes with headroom (Luminous Tides, Waves, Sunset at
456-733 fps).

Some October runs disagreed with each other: in step 0, Parhelion, Black Hole and Solar Eclipse read
755-817 fps (the GPU half busy); in the A/B an hour later 1202-1281. Their November "gains" in the
step-0 comparison were that, not a change; the A/B puts all three within 10 %.

The full table (every theme; A/B medians where the theme was in the A/B, else run 2 against step 0):



| Theme | Oct worst -> Nov worst | Nov/Oct worst | Oct rest -> Nov rest | Nov/Oct rest | Frame ms added (worst) | Source | October runs |
|---|---:|---:|---:|---:|---:|---|---|
| fluid-dreams | 410 -> 285 | **0.69** | 824 -> 694 | 0.84 | 1.07 | A/B x2 + fleets | ref 410, ab1 412, ab2 409 |
| luminous-tides | 640 -> 456 | **0.71** | 849 -> 708 | 0.83 | 0.63 | A/B x2 + fleets | ref 629, ab1 640, ab2 642 |
| sunbraid | 437 -> 337 | **0.77** | 445 -> 366 | 0.82 | 0.68 | A/B x2 + fleets | ref 435, ab1 439, ab2 437 |
| waves | 676 -> 523 | **0.77** | 790 -> 674 | 0.85 | 0.43 | A/B x2 + fleets | ref 676, ab1 676, ab2 676 |
| sunset | 919 -> 733 | **0.80** | 1040 -> 853 | 0.82 | 0.28 | A/B x2 + fleets | ref 919, ab1 934, ab2 913 |
| void-ember | 784 -> 637 | **0.81** | 1151 -> 994 | 0.86 | 0.29 | A/B x2 + fleets | ref 784, ab1 784, ab2 786 |
| shifting-sands | 1098 -> 897 | **0.82** | 1140 -> 1020 | 0.89 | 0.20 | A/B x2 + fleets | ref 1084, ab1 1104, ab2 1098 |
| supernova | 898 -> 744 | **0.83** | 1199 -> 1080 | 0.90 | 0.23 | A/B x2 + fleets | ref 893, ab1 898, ab2 900 |
| nimbus-veil | 641 -> 534 | **0.83** | 655 -> 552 | 0.84 | 0.31 | A/B x2 + fleets | ref 638, ab1 641, ab2 650 |
| nebula-flow | 684 -> 573 | **0.84** | 980 -> 835 | 0.85 | 0.28 | A/B x2 + fleets | ref 698, ab1 684, ab2 675 |
| geode | 1039 -> 878 | **0.84** | 1239 -> 1104 | 0.89 | 0.18 | A/B x2 + fleets | ref 1039, ab1 1029, ab2 1061 |
| stellar-velocity | 742 -> 628 | **0.85** | 859 -> 786 | 0.91 | 0.24 | A/B x2 + fleets | ref 754, ab1 642, ab2 742 |
| galaxy | 778 -> 672 | **0.86** | 909 -> 809 | 0.89 | 0.20 | A/B x2 + fleets | ref 769, ab1 778, ab2 788 |
| neon-dusk | 1020 -> 920 | 0.90 | 1079 -> 1018 | 0.94 | 0.11 | fleets | ref 1020 |
| pyrestorm | 670 -> 607 | 0.91 | 801 -> 763 | 0.95 | 0.16 | fleets | ref 670 |
| stillwater | 690 -> 626 | 0.91 | 795 -> 775 | 0.97 | 0.15 | A/B x2 + fleets | ref 704, ab1 671, ab2 690 |
| solar-eclipse | 1207 -> 1098 | 0.91 | 1296 -> 1320 | 1.02 | 0.08 | A/B x2 + fleets | ref 817, ab1 1207, ab2 1212 |
| fall | 600 -> 549 | **0.91** | 714 -> 633 | 0.89 | 0.16 | A/B x2 + fleets | ref 595, ab1 600, ab2 607 |
| painted-ages | 587 -> 538 | **0.92** | 727 -> 638 | 0.88 | 0.16 | A/B x2 + fleets | ref 601, ab1 587, ab2 576 |
| summer | 360 -> 332 | 0.92 | 378 -> 346 | 0.92 | 0.24 | fleets | ref 360 |
| aurora | 1021 -> 941 | 0.92 | 1049 -> 995 | 0.95 | 0.08 | fleets | ref 1021 |
| winter | 664 -> 613 | 0.92 | 824 -> 747 | 0.91 | 0.13 | fleets | ref 664 |
| sunfall | 378 -> 349 | 0.92 | 385 -> 376 | 0.98 | 0.22 | A/B x2 + fleets | ref 386, ab1 378, ab2 378 |
| synthwave-sunset | 818 -> 761 | 0.93 | 844 -> 814 | 0.96 | 0.09 | A/B x2 + fleets | ref 825, ab1 818, ab2 816 |
| chromadelic-highway | 1260 -> 1175 | 0.93 | 1272 -> 1175 | 0.92 | 0.06 | fleets | ref 1260 |
| bioluminescence | 484 -> 453 | 0.94 | 519 -> 514 | 0.99 | 0.14 | fleets | ref 484 |
| starlight | 773 -> 725 | 0.94 | 1233 -> 1252 | 1.02 | 0.09 | fleets | ref 773 |
| astral-weave | 1183 -> 1115 | 0.94 | 1183 -> 1147 | 0.97 | 0.05 | fleets | ref 1183 |
| parhelion | 1232 -> 1161 | 0.94 | 1280 -> 1268 | 0.99 | 0.05 | A/B x2 + fleets | ref 755, ab1 1281, ab2 1232 |
| tornado | 1169 -> 1103 | 0.94 | 1249 -> 1199 | 0.96 | 0.05 | fleets | ref 1169 |
| black-hole | 1202 -> 1137 | 0.95 | 1290 -> 1270 | 0.98 | 0.05 | A/B x2 + fleets | ref 797, ab1 1214, ab2 1202 |
| neon-district | 455 -> 432 | 0.95 | 477 -> 455 | 0.95 | 0.12 | fleets | ref 455 |
| ice-temple | 808 -> 768 | 0.95 | 988 -> 949 | 0.96 | 0.06 | A/B x2 + fleets | ref 793, ab1 808, ab2 808 |
| cinder-drift | 943 -> 905 | 0.96 | 1108 -> 1113 | 1.00 | 0.04 | fleets | ref 943 |
| kaleidosonic | 338 -> 325 | 0.96 | 497 -> 506 | 1.02 | 0.12 | fleets | ref 338 |
| ocean | 766 -> 736 | **0.96** | 844 -> 752 | 0.89 | 0.05 | A/B x2 + fleets | ref 759, ab1 766, ab2 782 |
| serenity-warp | 1068 -> 1027 | 0.96 | 1099 -> 1116 | 1.02 | 0.04 | fleets | ref 1068 |
| rainbark | 628 -> 606 | 0.96 | 707 -> 678 | 0.96 | 0.06 | fleets | ref 628 |
| lunara | 942 -> 913 | 0.97 | 978 -> 980 | 1.00 | 0.03 | fleets | ref 942 |
| thermal-bloom | 267 -> 258 | 0.97 | 379 -> 372 | 0.98 | 0.12 | fleets | ref 267 |
| koi-pond | 753 -> 732 | **0.97** | 759 -> 863 | 1.14 | 0.04 | A/B x2 + fleets | ref 753, ab1 564, ab2 761 |
| halcyon-apex | 827 -> 804 | 0.97 | 930 -> 882 | 0.95 | 0.03 | fleets | ref 827 |
| murmuration | 391 -> 380 | 0.97 | 470 -> 461 | 0.98 | 0.07 | fleets | ref 391 |
| moonlit-greenhouse | 348 -> 339 | 0.97 | 418 -> 413 | 0.99 | 0.08 | fleets | ref 348 |
| verdant-hills | 313 -> 307 | 0.98 | 324 -> 326 | 1.01 | 0.06 | fleets | ref 313 |
| himalayan-peak | 880 -> 864 | 0.98 | 907 -> 882 | 0.97 | 0.02 | fleets | ref 880 |
| rainbow-terraces | 534 -> 524 | 0.98 | 560 -> 542 | 0.97 | 0.03 | fleets | ref 534 |
| gold-helix | 835 -> 820 | 0.98 | 835 -> 830 | 0.99 | 0.02 | fleets | ref 835 |
| voltage-storm | 878 -> 870 | 0.99 | 1164 -> 1096 | 0.94 | 0.01 | fleets | ref 878 |
| sakura-twilight | 500 -> 501 | 1.00 | 575 -> 612 | 1.06 | -0.00 | fleets | ref 500 |
| golden-forest | 570 -> 573 | 1.01 | 707 -> 649 | 0.92 | -0.01 | fleets | ref 570 |
| aether-tides | 1068 -> 1077 | 1.01 | 1105 -> 1099 | 0.99 | -0.01 | fleets | ref 1068 |
| vesper-chrysalis | 860 -> 871 | 1.01 | 860 -> 871 | 1.01 | -0.02 | fleets | ref 860 |
| stellar-drift | 1204 -> 1226 | 1.02 | 1204 -> 1240 | 1.03 | -0.01 | fleets | ref 1204 |
| spring | 345 -> 351 | 1.02 | 371 -> 380 | 1.02 | -0.05 | fleets | ref 345 |
| forest | 459 -> 468 | 1.02 | 604 -> 590 | 0.98 | -0.04 | fleets | ref 459 |
| grainfields | 274 -> 284 | 1.04 | 316 -> 307 | 0.97 | -0.13 | fleets | ref 274 |
| chromatic-impasto | 1093 -> 1149 | 1.05 | 1152 -> 1235 | 1.07 | -0.04 | fleets | ref 1093 |
| high-coast | 368 -> 387 | 1.05 | 368 -> 403 | 1.09 | -0.13 | fleets | ref 368 |
| wolfhour | 970 -> 1046 | 1.08 | 1087 -> 1144 | 1.05 | -0.08 | fleets | ref 970 |
| crystal-cave | 409 -> 471 | **1.15** | 423 -> 482 | 1.14 | -0.32 | A/B x2 + fleets | ref 404, ab1 417, ab2 409 |
| blood-moon | 1549 -> 2049 | **1.32** | 2191 -> 2844 | 1.30 | -0.16 | A/B x2 + fleets | ref 1553, ab1 1549, ab2 1548 |
| cosmic-noir | 424 -> 735 | **1.73** | 635 -> 943 | 1.48 | -1.00 | A/B x2 + fleets | ref 437, ab1 424, ab2 424 |

## 7. At the panel's cadence: late frames (step 2)

Main `0f789ca3d`, High, `--vsync=1 --target-fps=240`, the bench's default windows (rest 6 s, storms 8 s), a
second visit and shots (`bench-out\perf-lidclosed-high-vsync\shots\`, the reference for the November look). The panel
presents at about 178 fps with the lid closed (§2), so each frame has 5.6 ms here, not 4.17.

- **61/63 themes under 0.5 % late frames in every window**; 2 at 0.5 % or more: sunset 2.36 %, murmuration 0.56 %.
- Every theme holds the cadence on average (lowest window 159 fps).
- Throttling: no slowdown second in any cell.

| Theme | Lowest window fps | Late % rest / storm 1 / storm 2 | Longest frame ms rest / s1 / s2 |
|---|---:|---:|---:|
| sunset | 159 | 0.09 / 0.00 / 2.36 | 10.8 / 6.8 / 64.4 |
| murmuration | 178 | 0.09 / 0.56 / 0.14 | 11.1 / 22.1 / 11.1 |
| golden-forest | 176 | 0.00 / 0.00 / 0.36 | 6.9 / 7.0 / 18.2 |
| forest | 176 | 0.00 / 0.00 / 0.35 | 7.0 / 7.1 / 17.8 |
| neon-district | 177 | 0.00 / 0.00 / 0.35 | 6.8 / 6.9 / 26.6 |
| ocean | 177 | 0.00 / 0.00 / 0.35 | 6.8 / 6.9 / 23.1 |
| ice-temple | 178 | 0.00 / 0.00 / 0.35 | 7.0 / 6.8 / 21.4 |
| painted-ages | 178 | 0.00 / 0.21 / 0.35 | 6.7 / 27.4 / 21.8 |
| gold-helix | 179 | 0.00 / 0.00 / 0.35 | 6.8 / 6.8 / 21.6 |
| crystal-cave | 179 | 0.00 / 0.00 / 0.35 | 7.1 / 7.1 / 25.6 |
| fall | 176 | 0.00 / 0.28 / 0.07 | 6.7 / 68.5 / 50.3 |
| rainbark | 177 | 0.00 / 0.00 / 0.28 | 6.8 / 6.8 / 17.5 |
| summer | 177 | 0.28 / 0.00 / 0.00 | 17.5 / 6.9 / 7.5 |
| stillwater | 177 | 0.00 / 0.14 / 0.28 | 6.8 / 30.0 / 23.0 |
| vesper-chrysalis | 178 | 0.00 / 0.00 / 0.28 | 6.9 / 6.8 / 18.7 |
| thermal-bloom | 179 | 0.00 / 0.07 / 0.28 | 6.8 / 34.1 / 17.0 |
| winter | 175 | 0.10 / 0.00 / 0.28 | 164.3 / 7.0 / 11.8 |
| aurora | 179 | 0.00 / 0.07 / 0.28 | 6.9 / 22.2 / 12.1 |
| aether-tides | 179 | 0.00 / 0.28 / 0.07 | 6.8 / 21.5 / 11.6 |
| chromadelic-highway | 180 | 0.00 / 0.07 / 0.28 | 6.7 / 8.4 / 16.9 |
| sakura-twilight | 176 | 0.00 / 0.21 / 0.00 | 6.8 / 23.0 / 6.9 |
| koi-pond | 178 | 0.00 / 0.21 / 0.00 | 6.8 / 16.9 / 6.8 |
| nebula-flow | 178 | 0.00 / 0.21 / 0.00 | 6.9 / 18.3 / 6.9 |
| verdant-hills | 178 | 0.00 / 0.00 / 0.21 | 6.8 / 6.9 / 11.5 |
| cinder-drift | 179 | 0.00 / 0.00 / 0.21 | 6.9 / 6.9 / 11.2 |
| shifting-sands | 178 | 0.00 / 0.21 / 0.00 | 6.8 / 17.4 / 7.0 |
| high-coast | 179 | 0.00 / 0.00 / 0.21 | 6.9 / 6.8 / 16.3 |
| moonlit-greenhouse | 178 | 0.19 / 0.07 / 0.07 | 12.1 / 10.6 / 11.2 |
| voltage-storm | 179 | 0.19 / 0.00 / 0.00 | 11.1 / 7.0 / 6.7 |
| starlight | 176 | 0.00 / 0.14 / 0.00 | 6.8 / 83.9 / 7.8 |
| grainfields | 176 | 0.00 / 0.14 / 0.00 | 7.0 / 72.3 / 7.1 |
| chromatic-impasto | 177 | 0.09 / 0.14 / 0.00 | 11.3 / 39.4 / 6.8 |
| nimbus-veil | 179 | 0.00 / 0.00 / 0.14 | 7.0 / 6.8 / 28.2 |
| waves | 178 | 0.00 / 0.14 / 0.00 | 7.1 / 16.7 / 6.9 |
| rainbow-terraces | 178 | 0.00 / 0.00 / 0.14 | 7.1 / 7.0 / 22.5 |
| fluid-dreams | 179 | 0.00 / 0.14 / 0.00 | 6.8 / 16.4 / 7.0 |
| lunara | 179 | 0.00 / 0.14 / 0.00 | 6.8 / 21.6 / 6.8 |
| halcyon-apex | 179 | 0.00 / 0.14 / 0.00 | 6.8 / 11.1 / 7.0 |
| stellar-drift | 181 | 0.00 / 0.14 / 0.00 | 7.0 / 16.8 / 6.8 |
| astral-weave | 179 | 0.09 / 0.00 / 0.00 | 17.1 / 6.7 / 6.8 |
| stellar-velocity | 178 | 0.09 / 0.00 / 0.00 | 17.2 / 7.0 / 7.2 |
| bioluminescence | 179 | 0.09 / 0.00 / 0.00 | 11.9 / 7.0 / 6.9 |
| sunfall | 179 | 0.09 / 0.00 / 0.00 | 11.4 / 6.9 / 7.0 |
| synthwave-sunset | 180 | 0.09 / 0.00 / 0.00 | 10.6 / 7.0 / 6.8 |
| black-hole | 178 | 0.09 / 0.00 / 0.00 | 11.2 / 7.1 / 8.2 |
| neon-dusk | 180 | 0.09 / 0.00 / 0.00 | 16.9 / 6.7 / 6.9 |
| galaxy | 178 | 0.00 / 0.07 / 0.00 | 7.0 / 16.3 / 7.0 |
| kaleidosonic | 179 | 0.00 / 0.07 / 0.00 | 7.0 / 17.5 / 7.0 |
| spring | 179 | 0.00 / 0.00 / 0.07 | 7.0 / 7.6 / 22.5 |
| geode | 179 | 0.00 / 0.07 / 0.00 | 6.7 / 11.8 / 7.1 |
| tornado | 179 | 0.00 / 0.07 / 0.07 | 6.9 / 10.6 / 9.8 |
| supernova | 178 | 0.00 / 0.07 / 0.00 | 6.8 / 16.3 / 7.0 |
| parhelion | 180 | 0.00 / 0.07 / 0.00 | 6.8 / 10.8 / 6.8 |
| serenity-warp | 180 | 0.00 / 0.07 / 0.00 | 6.7 / 10.5 / 6.8 |
| blood-moon | 180 | 0.00 / 0.00 / 0.00 | 6.7 / 6.8 / 7.0 |
| cosmic-noir | 180 | 0.00 / 0.00 / 0.00 | 7.2 / 7.8 / 7.1 |
| himalayan-peak | 178 | 0.00 / 0.00 / 0.00 | 7.0 / 6.8 / 6.9 |
| luminous-tides | 179 | 0.00 / 0.00 / 0.00 | 6.9 / 6.8 / 6.8 |
| pyrestorm | 178 | 0.00 / 0.00 / 0.00 | 7.0 / 6.8 / 6.9 |
| solar-eclipse | 179 | 0.00 / 0.00 / 0.00 | 6.9 / 6.9 / 6.8 |
| sunbraid | 179 | 0.00 / 0.00 / 0.00 | 7.0 / 7.1 / 6.9 |
| void-ember | 179 | 0.00 / 0.00 / 0.00 | 6.8 / 6.8 / 7.4 |
| wolfhour | 180 | 0.00 / 0.00 / 0.00 | 6.8 / 7.0 / 7.0 |

### 7b. At 240 Hz on the panel, lid open (day 2): the section to work from

Main `0f789ca3d`, High, `--vsync=1 --target-fps=240`, the bench's default windows (rest 6 s, storms 8 s), a
second visit and shots, **lid open: the panel presents at 240 Hz** (bare page 240.0 fps, §2), so each frame
has 4.17 ms and a late frame is a missed vblank. Day 1's run of the same build with the lid closed ran at
178 fps (5.6 ms a frame); its column is beside it. Tag `perf-lidopen-high-vsync`.

- **57/63 themes under 0.5 % late frames in every window at 240 Hz** (day 1 at 178 fps: 61/63); 6 at 0.5 % or more: fluid-dreams 2.02 %, thermal-bloom 1.11 %, forest 0.63 %, fall 0.58 %, verdant-hills 0.58 %, painted-ages 0.52 %.
- **62/63 hold 235 fps or more in every window**; below: winter 234.
- Throttling: no slowdown second in any cell.

| Theme | Lowest window fps | Late % rest / storm 1 / storm 2 (240 Hz) | Worst late % at 178 fps (day 1) | Longest frame ms rest / s1 / s2 |
|---|---:|---:|---:|---:|
| fluid-dreams | 235 | 0.00 / 0.84 / 2.02 | 0.14 | 4.4 / 20.7 / 8.6 |
| thermal-bloom | 237 | 0.00 / 0.37 / 1.11 | 0.28 | 4.6 / 33.3 / 8.5 |
| forest | 237 | 0.00 / 0.63 / 0.26 | 0.35 | 5.2 / 25.0 / 8.4 |
| fall | 237 | 0.00 / 0.11 / 0.58 | 0.28 | 4.5 / 70.8 / 16.9 |
| verdant-hills | 238 | 0.00 / 0.00 / 0.58 | 0.21 | 5.0 / 4.7 / 16.7 |
| painted-ages | 238 | 0.00 / 0.16 / 0.52 | 0.35 | 5.0 / 29.1 / 16.6 |
| pyrestorm | 238 | 0.00 / 0.05 / 0.47 | 0.00 | 4.4 / 8.3 / 25.1 |
| moonlit-greenhouse | 238 | 0.00 / 0.00 / 0.47 | 0.19 | 4.6 / 4.7 / 25.1 |
| chromatic-impasto | 237 | 0.00 / 0.42 / 0.05 | 0.14 | 4.5 / 62.5 / 8.3 |
| summer | 238 | 0.42 / 0.05 / 0.21 | 0.28 | 25.0 / 8.3 / 12.5 |
| voltage-storm | 238 | 0.28 / 0.42 / 0.05 | 0.19 | 29.2 / 29.2 / 8.3 |
| bioluminescence | 238 | 0.00 / 0.42 / 0.10 | 0.09 | 4.5 / 24.9 / 8.5 |
| ocean | 238 | 0.00 / 0.42 / 0.10 | 0.35 | 5.0 / 20.8 / 8.2 |
| rainbark | 239 | 0.00 / 0.00 / 0.42 | 0.28 | 4.3 / 5.6 / 20.8 |
| synthwave-sunset | 239 | 0.00 / 0.42 / 0.26 | 0.09 | 4.6 / 16.7 / 8.5 |
| halcyon-apex | 238 | 0.00 / 0.37 / 0.16 | 0.14 | 4.4 / 37.4 / 8.5 |
| neon-district | 238 | 0.00 / 0.37 / 0.00 | 0.35 | 4.6 / 41.8 / 4.4 |
| vesper-chrysalis | 238 | 0.00 / 0.00 / 0.37 | 0.28 | 4.4 / 4.9 / 25.0 |
| gold-helix | 238 | 0.00 / 0.37 / 0.10 | 0.35 | 4.4 / 20.8 / 8.3 |
| waves | 238 | 0.00 / 0.37 / 0.05 | 0.14 | 4.5 / 20.9 / 8.4 |
| luminous-tides | 238 | 0.00 / 0.00 / 0.37 | 0.00 | 4.3 / 4.4 / 20.8 |
| sunfall | 239 | 0.00 / 0.37 / 0.10 | 0.09 | 4.8 / 20.9 / 8.4 |
| golden-forest | 238 | 0.35 / 0.10 / 0.16 | 0.36 | 20.9 / 8.3 / 8.3 |
| ice-temple | 238 | 0.00 / 0.32 / 0.21 | 0.35 | 4.4 / 16.7 / 16.7 |
| lunara | 238 | 0.00 / 0.32 / 0.21 | 0.14 | 4.6 / 25.0 / 12.5 |
| himalayan-peak | 239 | 0.07 / 0.00 / 0.31 | 0.00 | 8.4 / 4.4 / 25.0 |
| tornado | 239 | 0.00 / 0.31 / 0.00 | 0.07 | 4.3 / 20.9 / 4.3 |
| high-coast | 239 | 0.00 / 0.31 / 0.05 | 0.21 | 4.4 / 20.8 / 8.3 |
| astral-weave | 239 | 0.00 / 0.31 / 0.10 | 0.09 | 4.3 / 16.7 / 8.3 |
| geode | 239 | 0.00 / 0.31 / 0.05 | 0.07 | 4.4 / 16.6 / 8.4 |
| koi-pond | 238 | 0.28 / 0.10 / 0.10 | 0.21 | 20.9 / 8.3 / 8.4 |
| chromadelic-highway | 239 | 0.28 / 0.00 / 0.05 | 0.28 | 20.9 / 4.4 / 8.4 |
| sakura-twilight | 239 | 0.28 / 0.21 / 0.16 | 0.21 | 12.4 / 8.4 / 8.5 |
| stillwater | 237 | 0.00 / 0.26 / 0.00 | 0.28 | 4.4 / 50.2 / 4.6 |
| rainbow-terraces | 239 | 0.00 / 0.00 / 0.26 | 0.14 | 4.7 / 4.4 / 20.8 |
| nebula-flow | 239 | 0.00 / 0.26 / 0.00 | 0.21 | 4.4 / 16.7 / 4.5 |
| winter | 234 | 0.14 / 0.26 / 0.05 | 0.28 | 162.5 / 20.8 / 8.3 |
| spring | 239 | 0.00 / 0.26 / 0.05 | 0.07 | 4.5 / 12.6 / 25.0 |
| wolfhour | 238 | 0.00 / 0.21 / 0.00 | 0.00 | 4.6 / 29.2 / 4.6 |
| supernova | 239 | 0.00 / 0.00 / 0.21 | 0.07 | 4.4 / 4.7 / 20.8 |
| grainfields | 238 | 0.21 / 0.16 / 0.05 | 0.14 | 20.7 / 54.1 / 8.6 |
| murmuration | 239 | 0.07 / 0.21 / 0.21 | 0.56 | 8.3 / 16.7 / 20.9 |
| aether-tides | 239 | 0.21 / 0.10 / 0.10 | 0.28 | 16.7 / 12.6 / 12.6 |
| aurora | 239 | 0.07 / 0.21 / 0.05 | 0.28 | 8.4 / 25.3 / 8.4 |
| crystal-cave | 239 | 0.21 / 0.16 / 0.16 | 0.35 | 12.5 / 8.4 / 8.4 |
| black-hole | 239 | 0.21 / 0.05 / 0.05 | 0.09 | 12.5 / 8.5 / 8.4 |
| galaxy | 240 | 0.21 / 0.05 / 0.05 | 0.07 | 8.4 / 8.2 / 8.4 |
| stellar-drift | 240 | 0.21 / 0.05 / 0.05 | 0.14 | 8.4 / 8.5 / 8.5 |
| starlight | 235 | 0.07 / 0.16 / 0.05 | 0.14 | 16.8 / 83.4 / 12.5 |
| stellar-velocity | 238 | 0.00 / 0.05 / 0.16 | 0.09 | 5.0 / 8.3 / 42.0 |
| shifting-sands | 239 | 0.00 / 0.16 / 0.00 | 0.21 | 4.3 / 16.6 / 4.4 |
| kaleidosonic | 239 | 0.00 / 0.16 / 0.05 | 0.07 | 4.4 / 12.8 / 8.3 |
| neon-dusk | 240 | 0.14 / 0.10 / 0.16 | 0.09 | 8.3 / 16.8 / 12.4 |
| sunset | 239 | 0.14 / 0.16 / 0.10 | 2.36 | 16.7 / 12.5 / 12.6 |
| nimbus-veil | 240 | 0.14 / 0.10 / 0.00 | 0.14 | 12.5 / 8.3 / 4.4 |
| solar-eclipse | 240 | 0.14 / 0.10 / 0.05 | 0.00 | 12.4 / 12.4 / 8.3 |
| cinder-drift | 240 | 0.14 / 0.10 / 0.10 | 0.21 | 12.5 / 12.5 / 8.4 |
| parhelion | 240 | 0.14 / 0.05 / 0.10 | 0.07 | 8.3 / 8.3 / 8.4 |
| void-ember | 240 | 0.07 / 0.10 / 0.10 | 0.00 | 8.5 / 8.4 / 8.4 |
| blood-moon | 240 | 0.07 / 0.05 / 0.00 | 0.00 | 8.2 / 8.4 / 4.4 |
| serenity-warp | 240 | 0.07 / 0.05 / 0.05 | 0.07 | 8.3 / 8.4 / 8.3 |
| sunbraid | 240 | 0.00 / 0.05 / 0.05 | 0.00 | 4.8 / 8.3 / 8.3 |
| cosmic-noir | 240 | 0.00 / 0.05 / 0.00 | 0.00 | 4.4 / 8.3 / 4.5 |

**Repeats (ADR-0016).** The six themes over 0.5 %, the two at 0.47 % and Winter and Sunset (day 1's worst)
ran twice more, interleaved (`perf-lidopen-high-vsync-rep1`, `-rep2`, right after the fleet). Worst
window's late % in the three runs, and the verdict on the median:

| Theme | Run 1 / rep 1 / rep 2: worst late % | Window | Over 0.5 % | Verdict |
|---|---:|---|---:|---|
| fluid-dreams | 2.02 / 2.29 / 2.41 | storm 2 | 3/3 | **misses 240** |
| thermal-bloom | 1.11 / 1.38 / 1.05 | storm 2 | 3/3 | **misses 240** |
| forest | 0.63 / 0.47 / 0.68 | storm 1 | 2/3 | **misses 240** (median 0.63) |
| fall | 0.58 / 0.42 / 0.48 | storms | 1/3 | at the line (median 0.48) |
| painted-ages | 0.52 / 0.47 / 0.42 | storm 2 | 1/3 | at the line (median 0.47) |
| verdant-hills | 0.58 / 0.37 / 0.42 | storms | 1/3 | passes (median 0.42) |
| pyrestorm | 0.47 / 0.16 / 0.00 | storm 2 | 0/3 | passes |
| moonlit-greenhouse | 0.47 / 0.21 / 0.47 | storms | 0/3 | passes, at the line |
| winter | 0.26 / 0.26 / 0.37 | - | 0/3 | passes, but **one 163-167 ms frame at rest in every run** |
| sunset | 0.16 / 0.47 / 0.21 | - | 0/3 | passes (day 1: 2.36 % at 178 fps, not repeated) |

**At 240 Hz on the panel: 60/63 themes hold under 0.5 % late frames** on the median of their runs;
**Fluid Dreams, Thermal Bloom and Forest miss**, all three in the storms, none at rest. Fall and Painted
Ages sit on the line. The uncapped stand-in (§5, 11/63) was far harsher than the panel: uncapped, the
loop's own jitter lands in the tail, while at vsync a frame that finishes inside 4.17 ms is on time.

**Winter's rest hitch** is the same frame in every run on both days, lid open or closed, vsync or
uncapped: 163-178 ms, 0.22-0.25 s into the rest window (about 3.3 s after the load). Its long-animation-
frame entry has no script and 0 ms of blocking, and the main thread is about 1 ms busy a frame around
it: the frame waits on something outside the page's JavaScript. **Measured** (§11f): the visiting fox's
fur pipeline, built synchronously in the GPU process (109 ms of a 177 ms task) the first time the fox is
drawn. A player sees one 1/6 s hitch a few seconds after switching to Winter.

**First-use stalls at 240 Hz** (storm 1's longest frame; storm 2 clean): Starlight 83 ms, Fall 71 ms (all
three runs), Chromatic Impasto 63 ms, Grainfields 54 ms, Stillwater 50 ms, Neon Quarter 42 ms, Halcyon
Apex 37 ms, Thermal Bloom 33-38 ms, Painted Ages 25-29 ms.


## 8. Loads (step 3)

From the same run (vsync on; uncapped loads are not valid). "Shown" is the time from the switch to the
new theme's first frame on screen; "freeze" is the longest frame during the switch. Cold is the first
visit in a fresh app, warm the second. The targets: no worse than the 2026-10-29 medians (0.75 s cold,
0.52 s warm) and no switch frame over 100 ms.

- **Medians: cold 0.79 s, warm 0.47 s** (October: 0.75 / 0.52); median freeze cold 24 ms, warm 13 ms.
- **26/63 themes meet all three load targets.** Cold over 0.75 s: 35; warm over 0.52 s: 23; a switch frame over 100 ms: 0.

| Theme | Cold shown s | Cold freeze ms | Cold long task ms | Warm shown s | Warm freeze ms | Warm long task ms | Over target |
|---|---:|---:|---:|---:|---:|---:|---|
| rainbark | 2.05 | 50 | 0 | 0.55 | 22 | 0 | cold, warm |
| spring | 1.47 | 39 | 0 | 0.68 | 17 | 0 | cold, warm |
| stellar-drift | 1.36 | 32 | 0 | 0.38 | 11 | 0 | cold |
| moonlit-greenhouse | 1.31 | 22 | 0 | 0.87 | 17 | 0 | cold, warm |
| neon-district | 1.30 | 50 | 0 | 0.63 | 35 | 0 | cold, warm |
| summer | 1.24 | 51 | 0 | 0.90 | 18 | 0 | cold, warm |
| thermal-bloom | 1.24 | 28 | 0 | 0.56 | 16 | 0 | cold, warm |
| rainbow-terraces | 1.20 | 22 | 0 | 0.62 | 17 | 0 | cold, warm |
| high-coast | 1.17 | 58 | 0 | 0.68 | 11 | 0 | cold, warm |
| verdant-hills | 1.15 | 45 | 0 | 0.67 | 12 | 0 | cold, warm |
| painted-ages | 1.13 | 44 | 0 | 0.51 | 17 | 0 | cold |
| cosmic-noir | 1.12 | 22 | 0 | 0.38 | 11 | 0 | cold |
| pyrestorm | 1.10 | 34 | 0 | 0.60 | 17 | 0 | cold, warm |
| grainfields | 1.08 | 51 | 0 | 0.83 | 17 | 0 | cold, warm |
| himalayan-peak | 1.07 | 72 | 0 | 0.45 | 12 | 0 | cold |
| nebula-flow | 1.02 | 21 | 0 | 0.48 | 12 | 0 | cold |
| forest | 0.99 | 62 | 0 | 0.68 | 13 | 0 | cold, warm |
| fluid-dreams | 0.97 | 41 | 0 | 0.41 | 12 | 0 | cold |
| fall | 0.96 | 73 | 0 | 0.65 | 12 | 0 | cold, warm |
| sakura-twilight | 0.92 | 61 | 0 | 0.70 | 22 | 0 | cold, warm |
| golden-forest | 0.89 | 39 | 0 | 0.68 | 22 | 0 | cold, warm |
| luminous-tides | 0.87 | 23 | 0 | 0.41 | 17 | 0 | cold |
| koi-pond | 0.87 | 23 | 0 | 0.53 | 17 | 0 | cold, warm |
| bioluminescence | 0.86 | 18 | 0 | 0.72 | 18 | 0 | cold, warm |
| shifting-sands | 0.85 | 16 | 0 | 0.59 | 12 | 0 | cold, warm |
| vesper-chrysalis | 0.85 | 29 | 0 | 0.52 | 12 | 0 | cold, warm |
| stillwater | 0.84 | 22 | 0 | 0.59 | 16 | 0 | cold, warm |
| nimbus-veil | 0.82 | 17 | 0 | 0.38 | 11 | 0 | cold |
| winter | 0.82 | 49 | 0 | 0.53 | 44 | 0 | cold, warm |
| solar-eclipse | 0.82 | 26 | 0 | 0.38 | 11 | 0 | cold |
| ocean | 0.80 | 17 | 0 | 0.50 | 28 | 0 | cold |
| ice-temple | 0.79 | 23 | 0 | 0.43 | 12 | 0 | cold |
| serenity-warp | 0.78 | 17 | 0 | 0.38 | 11 | 0 | cold |
| crystal-cave | 0.76 | 47 | 0 | 0.44 | 12 | 0 | cold |
| sunset | 0.75 | 29 | 0 | 0.42 | 23 | 0 | cold |
| murmuration | 0.75 | 40 | 0 | 0.42 | 40 | 0 | - |
| black-hole | 0.74 | 23 | 0 | 0.38 | 17 | 0 | - |
| voltage-storm | 0.74 | 23 | 0 | 0.40 | 13 | 0 | - |
| kaleidosonic | 0.73 | 12 | 0 | 0.37 | 12 | 0 | - |
| synthwave-sunset | 0.72 | 17 | 0 | 0.50 | 12 | 0 | - |
| sunfall | 0.71 | 12 | 0 | 0.47 | 17 | 0 | - |
| sunbraid | 0.70 | 23 | 0 | 0.50 | 12 | 0 | - |
| waves | 0.70 | 46 | 0 | 0.42 | 28 | 0 | - |
| void-ember | 0.70 | 28 | 0 | 0.45 | 22 | 0 | - |
| gold-helix | 0.69 | 17 | 0 | 0.52 | 12 | 0 | warm |
| cinder-drift | 0.68 | 18 | 0 | 0.53 | 23 | 0 | warm |
| aether-tides | 0.67 | 44 | 0 | 0.45 | 12 | 0 | - |
| geode | 0.67 | 22 | 0 | 0.39 | 12 | 0 | - |
| wolfhour | 0.66 | 50 | 0 | 0.45 | 27 | 0 | - |
| starlight | 0.65 | 17 | 0 | 0.40 | 12 | 0 | - |
| neon-dusk | 0.65 | 17 | 0 | 0.45 | 17 | 0 | - |
| chromadelic-highway | 0.65 | 51 | 0 | 0.42 | 19 | 0 | - |
| blood-moon | 0.64 | 45 | 0 | 0.43 | 38 | 0 | - |
| aurora | 0.62 | 24 | 0 | 0.43 | 12 | 0 | - |
| halcyon-apex | 0.62 | 18 | 0 | 0.48 | 17 | 0 | - |
| lunara | 0.61 | 51 | 0 | 0.47 | 12 | 0 | - |
| supernova | 0.60 | 17 | 0 | 0.38 | 11 | 0 | - |
| chromatic-impasto | 0.59 | 22 | 0 | 0.40 | 12 | 0 | - |
| galaxy | 0.58 | 29 | 0 | 0.39 | 11 | 0 | - |
| stellar-velocity | 0.57 | 18 | 0 | 0.37 | 12 | 0 | - |
| tornado | 0.53 | 22 | 0 | 0.47 | 22 | 0 | - |
| astral-weave | 0.52 | 12 | 0 | 0.41 | 13 | 0 | - |
| parhelion | 0.51 | 16 | 0 | 0.38 | 11 | 0 | - |

### 8b. Loads at 240 Hz (day 2)

From the same run (vsync on, 240 Hz). "Shown" is the time from the switch to the new theme's first frame on
screen; "freeze" is the longest frame during the switch. Cold is the first visit in a fresh app, warm the
second. Targets: no worse than the 2026-10-29 medians (0.75 s cold, 0.52 s warm), no switch frame over 100 ms.

- **Medians: cold 0.80 s, warm 0.45 s** (day 1 at 178 fps: 0.79 / 0.47; October: 0.75 / 0.52); median freeze cold 25 ms, warm 13 ms.
- **27/63 themes meet all three load targets** (day 1: 26/63). Cold over 0.75 s: 35; warm over 0.52 s: 19; a switch frame over 100 ms: 0.

| Theme | Cold shown s (day 1) | Cold freeze ms | Warm shown s (day 1) | Warm freeze ms | Over target |
|---|---:|---:|---:|---:|---|
| rainbark | 1.66 (2.05) | 58 | 0.50 (0.55) | 21 | cold |
| spring | 1.43 (1.47) | 38 | 0.67 (0.68) | 13 | cold, warm |
| stellar-drift | 1.41 (1.36) | 38 | 0.38 (0.38) | 25 | cold |
| neon-district | 1.35 (1.30) | 46 | 0.62 (0.63) | 42 | cold, warm |
| moonlit-greenhouse | 1.33 (1.31) | 29 | 0.89 (0.87) | 13 | cold, warm |
| pyrestorm | 1.33 (1.10) | 25 | 0.63 (0.60) | 21 | cold, warm |
| thermal-bloom | 1.31 (1.24) | 29 | 0.55 (0.56) | 13 | cold, warm |
| summer | 1.28 (1.24) | 54 | 0.92 (0.90) | 25 | cold, warm |
| rainbow-terraces | 1.23 (1.20) | 17 | 0.58 (0.62) | 17 | cold, warm |
| high-coast | 1.16 (1.17) | 54 | 0.67 (0.68) | 13 | cold, warm |
| painted-ages | 1.15 (1.13) | 42 | 0.49 (0.51) | 13 | cold |
| verdant-hills | 1.15 (1.15) | 50 | 0.69 (0.67) | 21 | cold, warm |
| cosmic-noir | 1.14 (1.12) | 25 | 0.38 (0.38) | 13 | cold |
| grainfields | 1.12 (1.08) | 58 | 0.85 (0.83) | 17 | cold, warm |
| himalayan-peak | 1.07 (1.07) | 71 | 0.45 (0.45) | 17 | cold |
| forest | 1.01 (0.99) | 58 | 0.69 (0.68) | 17 | cold, warm |
| fluid-dreams | 1.00 (0.97) | 25 | 0.40 (0.41) | 12 | cold |
| fall | 0.95 (0.96) | 67 | 0.62 (0.65) | 17 | cold, warm |
| voltage-storm | 0.95 (0.74) | 34 | 0.38 (0.40) | 13 | cold |
| koi-pond | 0.89 (0.87) | 21 | 0.54 (0.53) | 17 | cold, warm |
| sakura-twilight | 0.89 (0.92) | 58 | 0.70 (0.70) | 25 | cold, warm |
| bioluminescence | 0.89 (0.86) | 17 | 0.74 (0.72) | 13 | cold, warm |
| golden-forest | 0.89 (0.89) | 50 | 0.66 (0.68) | 21 | cold, warm |
| nebula-flow | 0.88 (1.02) | 21 | 0.45 (0.48) | 17 | cold |
| luminous-tides | 0.87 (0.87) | 25 | 0.41 (0.41) | 13 | cold |
| stillwater | 0.86 (0.84) | 25 | 0.57 (0.59) | 13 | cold, warm |
| solar-eclipse | 0.84 (0.82) | 29 | 0.37 (0.38) | 8 | cold |
| sunfall | 0.84 (0.71) | 25 | 0.63 (0.47) | 21 | cold, warm |
| winter | 0.83 (0.82) | 42 | 0.51 (0.53) | 37 | cold |
| nimbus-veil | 0.83 (0.82) | 17 | 0.39 (0.38) | 8 | cold |
| crystal-cave | 0.82 (0.76) | 54 | 0.42 (0.44) | 17 | cold |
| ocean | 0.80 (0.80) | 17 | 0.46 (0.50) | 21 | cold |
| serenity-warp | 0.79 (0.78) | 13 | 0.38 (0.38) | 8 | cold |
| sunset | 0.77 (0.75) | 33 | 0.41 (0.42) | 29 | cold |
| ice-temple | 0.76 (0.79) | 21 | 0.40 (0.43) | 13 | cold |
| kaleidosonic | 0.75 (0.73) | 17 | 0.37 (0.37) | 13 | - |
| black-hole | 0.74 (0.74) | 29 | 0.37 (0.38) | 17 | - |
| shifting-sands | 0.74 (0.85) | 17 | 0.55 (0.59) | 13 | warm |
| murmuration | 0.73 (0.75) | 38 | 0.42 (0.42) | 38 | - |
| vesper-chrysalis | 0.73 (0.85) | 21 | 0.49 (0.52) | 17 | - |
| synthwave-sunset | 0.72 (0.72) | 25 | 0.47 (0.50) | 13 | - |
| sunbraid | 0.71 (0.70) | 21 | 0.49 (0.50) | 13 | - |
| gold-helix | 0.71 (0.69) | 29 | 0.47 (0.52) | 17 | - |
| aether-tides | 0.71 (0.67) | 46 | 0.46 (0.45) | 25 | - |
| cinder-drift | 0.71 (0.68) | 17 | 0.50 (0.53) | 13 | - |
| waves | 0.70 (0.70) | 25 | 0.40 (0.42) | 21 | - |
| void-ember | 0.68 (0.70) | 17 | 0.43 (0.45) | 25 | - |
| neon-dusk | 0.68 (0.65) | 21 | 0.43 (0.45) | 13 | - |
| wolfhour | 0.65 (0.66) | 59 | 0.44 (0.45) | 25 | - |
| starlight | 0.65 (0.65) | 17 | 0.38 (0.40) | 12 | - |
| aurora | 0.64 (0.62) | 21 | 0.41 (0.43) | 8 | - |
| geode | 0.64 (0.67) | 21 | 0.38 (0.39) | 8 | - |
| halcyon-apex | 0.63 (0.62) | 17 | 0.47 (0.48) | 13 | - |
| blood-moon | 0.63 (0.64) | 46 | 0.43 (0.43) | 38 | - |
| chromadelic-highway | 0.63 (0.65) | 50 | 0.41 (0.42) | 17 | - |
| lunara | 0.62 (0.61) | 54 | 0.48 (0.47) | 13 | - |
| stellar-velocity | 0.58 (0.57) | 13 | 0.38 (0.37) | 13 | - |
| chromatic-impasto | 0.57 (0.59) | 25 | 0.38 (0.40) | 13 | - |
| supernova | 0.57 (0.60) | 13 | 0.37 (0.38) | 12 | - |
| galaxy | 0.56 (0.58) | 25 | 0.37 (0.39) | 17 | - |
| tornado | 0.53 (0.53) | 17 | 0.43 (0.47) | 13 | - |
| parhelion | 0.52 (0.51) | 17 | 0.38 (0.38) | 13 | - |
| astral-weave | 0.47 (0.52) | 17 | 0.40 (0.41) | 13 | - |

## 9. Graphics tiers (step 4)

### 9a. The matrix (day 2, measured)

Uncapped (`--vsync=0`), the October night windows (rest 4 s, storms 4 s, no second visit), every tier of a
theme back to back with High first, so each theme's tiers are compared within minutes (ADR-0016). Day 2,
tags `perf-lidopen-tier-<Tier>`. "Cost" is the worst window's frame time against the same theme's High.

- **Median cost against High**: Minimal 0.26×, Low 0.33×, Medium 0.74×, High 1.00×, Ultra 1.32×, Extreme 1.65×.
- **Themes at 240 fps or more in their worst window**: Minimal 63/63, Low 63/63, Medium 63/63, High 63/63, Ultra 57/63, Extreme 52/63.
- **Under 240**: High: none; Ultra: thermal-bloom 141, fluid-dreams 179, grainfields 200, moonlit-greenhouse 221, sunbraid 238, kaleidosonic 239; Extreme: thermal-bloom 94, fluid-dreams 132, moonlit-greenhouse 162, grainfields 166, verdant-hills 184, kaleidosonic 185, spring 191, sunbraid 195, stellar-velocity 205, summer 205, high-coast 212.
- **Tiers in order** (each tier at least 5 % cheaper than the one above, or within it): 59/63; out of order: chromadelic-highway (Minimal costs more than Low); sakura-twilight (Medium costs more than High); stellar-velocity (Minimal costs more than Low); wolfhour (High costs more than Ultra).
- Medium saving under 10 %: aether-tides, astral-weave, aurora, bioluminescence, gold-helix, chromadelic-highway, chromatic-impasto, golden-forest, halcyon-apex, lunara, ocean, parhelion, stellar-drift, synthwave-sunset, tornado, vesper-chrysalis, wolfhour. Extreme within 5 % of Ultra: wolfhour.
- Throttling: no slowdown second in any tier cell.

**The code audit against the numbers** (record §9, read on day 1):

- forest family and Aurora/Crystal Cave (4× canvas at Minimal and Low, 1× + FXAA at Medium): aurora Min 0.28 / Low 0.28 / Med 0.97 / Ult 1.24 / Ext 2.38; crystal-cave Min 0.18 / Low 0.24 / Med 0.64 / Ult 1.17 / Ext 1.48; golden-forest Min 0.45 / Low 0.48 / Med 1.02 / Ult 1.21 / Ext 1.52; fall Min 0.37 / Low 0.49 / Med 0.81 / Ult 1.19 / Ext 1.35; forest Min 0.32 / Low 0.38 / Med 0.80 / Ult 1.18 / Ext 1.43; summer Min 0.51 / Low 0.53 / Med 0.74 / Ult 1.27 / Ext 1.65; sakura-twilight Min 0.39 / Low 0.40 / Med 1.08 / Ult 1.08 / Ext 1.33; verdant-hills Min 0.24 / Low 0.35 / Med 0.56 / Ult 1.25 / Ext 1.70.
- Wolfhour (no antialiasing at Medium): wolfhour Min 0.38 / Low 0.40 / Med 0.96 / Ult 0.92 / Ext 0.96.
- own dynamic resolution (Neon Dusk, Nimbus Veil, Synthwave Sunset): neon-dusk Min 0.27 / Low 0.30 / Med 0.86 / Ult 1.07 / Ext 1.62; nimbus-veil Min 0.19 / Low 0.32 / Med 0.62 / Ult 1.18 / Ext 1.44; synthwave-sunset Min 0.27 / Low 0.40 / Med 0.96 / Ult 1.02 / Ext 1.11.
- MSAA only at Ultra and Extreme (Thermal Bloom): thermal-bloom Min 0.21 / Low 0.34 / Med 0.62 / Ult 1.83 / Ext 2.74.
- inherit 4× on every tier (Parhelion, Murmuration): parhelion Min 0.32 / Low 0.68 / Med 0.94 / Ult 1.18 / Ext 1.32; murmuration Min 0.17 / Low 0.35 / Med 0.80 / Ult 1.25 / Ext 1.59.

| Theme | High fps | Minimal | Low | Medium | Ultra | Extreme | Out of step |
|---|---:|---:|---:|---:|---:|---:|---|
| thermal-bloom | 258 | 1223 (0.21×) | 763 (0.34×) | 414 (0.62×) | 141 (1.83×) | 94 (2.74×) | - |
| fluid-dreams | 320 | 1618 (0.20×) | 795 (0.40×) | 443 (0.72×) | 179 (1.78×) | 132 (2.42×) | - |
| moonlit-greenhouse | 342 | 1839 (0.19×) | 1448 (0.24×) | 717 (0.48×) | 221 (1.55×) | 162 (2.11×) | - |
| grainfields | 280 | 1054 (0.27×) | 900 (0.31×) | 553 (0.51×) | 200 (1.40×) | 166 (1.69×) | - |
| verdant-hills | 312 | 1277 (0.24×) | 887 (0.35×) | 560 (0.56×) | 250 (1.25×) | 184 (1.70×) | - |
| kaleidosonic | 326 | 1971 (0.17×) | 982 (0.33×) | 482 (0.68×) | 239 (1.37×) | 185 (1.76×) | - |
| spring | 347 | 1222 (0.28×) | 1129 (0.31×) | 608 (0.57×) | 251 (1.38×) | 191 (1.81×) | - |
| sunbraid | 340 | 1506 (0.23×) | 979 (0.35×) | 519 (0.65×) | 238 (1.43×) | 195 (1.75×) | - |
| stellar-velocity | 653 | 2151 (0.30×) | 3613 (0.18×) | 1204 (0.54×) | 345 (1.89×) | 205 (3.19×) | Minimal costs more than Low |
| summer | 338 | 660 (0.51×) | 641 (0.53×) | 458 (0.74×) | 265 (1.27×) | 205 (1.65×) | - |
| high-coast | 396 | 2330 (0.17×) | 1715 (0.23×) | 823 (0.48×) | 275 (1.44×) | 212 (1.87×) | - |
| sunfall | 346 | 1270 (0.27×) | 901 (0.38×) | 514 (0.67×) | 285 (1.22×) | 242 (1.43×) | - |
| murmuration | 387 | 2233 (0.17×) | 1092 (0.35×) | 484 (0.80×) | 309 (1.25×) | 244 (1.59×) | - |
| neon-district | 439 | 2594 (0.17×) | 2441 (0.18×) | 808 (0.54×) | 310 (1.42×) | 248 (1.77×) | - |
| bioluminescence | 457 | 2894 (0.16×) | 1726 (0.26×) | 507 (0.90×) | 337 (1.35×) | 273 (1.68×) | Medium saves <10 % |
| luminous-tides | 465 | 2168 (0.21×) | 1431 (0.32×) | 722 (0.64×) | 340 (1.37×) | 274 (1.70×) | - |
| rainbow-terraces | 519 | 1553 (0.33×) | 877 (0.59×) | 741 (0.70×) | 370 (1.40×) | 290 (1.79×) | - |
| galaxy | 659 | 3666 (0.18×) | 2528 (0.26×) | 1022 (0.64×) | 430 (1.53×) | 294 (2.24×) | - |
| painted-ages | 528 | 2461 (0.21×) | 1532 (0.34×) | 814 (0.65×) | 392 (1.34×) | 312 (1.69×) | - |
| waves | 515 | 2957 (0.17×) | 2062 (0.25×) | 901 (0.57×) | 396 (1.30×) | 313 (1.65×) | - |
| crystal-cave | 476 | 2672 (0.18×) | 1969 (0.24×) | 741 (0.64×) | 408 (1.17×) | 322 (1.48×) | - |
| winter | 596 | 2481 (0.24×) | 2114 (0.28×) | 993 (0.60×) | 428 (1.39×) | 330 (1.80×) | - |
| forest | 473 | 1495 (0.32×) | 1239 (0.38×) | 589 (0.80×) | 401 (1.18×) | 332 (1.43×) | - |
| starlight | 657 | 3119 (0.21×) | 3065 (0.21×) | 1184 (0.56×) | 458 (1.44×) | 335 (1.96×) | - |
| void-ember | 636 | 3070 (0.21×) | 2099 (0.30×) | 1070 (0.59×) | 427 (1.49×) | 335 (1.90×) | - |
| nebula-flow | 593 | 2096 (0.28×) | 1466 (0.40×) | 802 (0.74×) | 423 (1.40×) | 339 (1.75×) | - |
| stillwater | 625 | 2261 (0.28×) | 1937 (0.32×) | 814 (0.77×) | 469 (1.33×) | 349 (1.79×) | - |
| pyrestorm | 609 | 2821 (0.22×) | 1926 (0.32×) | 1004 (0.61×) | 459 (1.33×) | 352 (1.73×) | - |
| rainbark | 608 | 2829 (0.21×) | 1783 (0.34×) | 810 (0.75×) | 449 (1.36×) | 368 (1.65×) | - |
| nimbus-veil | 535 | 2776 (0.19×) | 1692 (0.32×) | 858 (0.62×) | 452 (1.18×) | 372 (1.44×) | - |
| golden-forest | 573 | 1282 (0.45×) | 1184 (0.48×) | 565 (1.02×) | 472 (1.21×) | 377 (1.52×) | Medium saves <10 % |
| supernova | 740 | 3416 (0.22×) | 2180 (0.34×) | 1137 (0.65×) | 457 (1.62×) | 377 (1.96×) | - |
| voltage-storm | 881 | 3590 (0.25×) | 3340 (0.26×) | 1205 (0.73×) | 580 (1.52×) | 380 (2.32×) | - |
| sakura-twilight | 507 | 1315 (0.39×) | 1259 (0.40×) | 470 (1.08×) | 472 (1.08×) | 381 (1.33×) | Medium costs more than High |
| aurora | 955 | 3401 (0.28×) | 3383 (0.28×) | 985 (0.97×) | 770 (1.24×) | 401 (2.38×) | Medium saves <10 % |
| ocean | 756 | 1332 (0.57×) | 1333 (0.57×) | 749 (1.01×) | 548 (1.38×) | 410 (1.84×) | Medium saves <10 % |
| fall | 560 | 1509 (0.37×) | 1152 (0.49×) | 691 (0.81×) | 470 (1.19×) | 414 (1.35×) | - |
| ice-temple | 775 | 3308 (0.23×) | 2422 (0.32×) | 1034 (0.75×) | 543 (1.43×) | 422 (1.84×) | - |
| cosmic-noir | 731 | 2761 (0.26×) | 1745 (0.42×) | 1085 (0.67×) | 529 (1.38×) | 424 (1.72×) | - |
| himalayan-peak | 874 | 3362 (0.26×) | 2726 (0.32×) | 1247 (0.70×) | 556 (1.57×) | 446 (1.96×) | - |
| sunset | 743 | 3558 (0.21×) | 2752 (0.27×) | 1023 (0.73×) | 568 (1.31×) | 461 (1.61×) | - |
| koi-pond | 729 | 3062 (0.24×) | 2311 (0.32×) | 913 (0.80×) | 580 (1.26×) | 466 (1.56×) | - |
| geode | 879 | 3172 (0.28×) | 2533 (0.35×) | 1260 (0.70×) | 668 (1.32×) | 532 (1.65×) | - |
| cinder-drift | 886 | 3619 (0.24×) | 2668 (0.33×) | 1237 (0.72×) | 664 (1.34×) | 542 (1.64×) | - |
| lunara | 916 | 3668 (0.25×) | 3419 (0.27×) | 965 (0.95×) | 696 (1.32×) | 552 (1.66×) | Medium saves <10 % |
| shifting-sands | 912 | 3862 (0.24×) | 2833 (0.32×) | 1362 (0.67×) | 758 (1.20×) | 569 (1.60×) | - |
| neon-dusk | 926 | 3384 (0.27×) | 3055 (0.30×) | 1076 (0.86×) | 869 (1.07×) | 571 (1.62×) | - |
| serenity-warp | 1021 | 3757 (0.27×) | 3419 (0.30×) | 1199 (0.85×) | 759 (1.35×) | 613 (1.67×) | - |
| vesper-chrysalis | 891 | 2702 (0.33×) | 2517 (0.35×) | 882 (1.01×) | 767 (1.16×) | 622 (1.43×) | Medium saves <10 % |
| halcyon-apex | 811 | 2601 (0.31×) | 2570 (0.32×) | 858 (0.94×) | 749 (1.08×) | 624 (1.30×) | Medium saves <10 % |
| synthwave-sunset | 760 | 2860 (0.27×) | 1896 (0.40×) | 792 (0.96×) | 746 (1.02×) | 682 (1.11×) | Medium saves <10 % |
| gold-helix | 823 | 3499 (0.24×) | 3224 (0.26×) | 880 (0.93×) | 784 (1.05×) | 686 (1.20×) | Medium saves <10 % |
| tornado | 1109 | 3178 (0.35×) | 3133 (0.35×) | 1132 (0.98×) | 863 (1.29×) | 692 (1.60×) | Medium saves <10 % |
| solar-eclipse | 1091 | 3657 (0.30×) | 2824 (0.39×) | 1328 (0.82×) | 833 (1.31×) | 712 (1.53×) | - |
| aether-tides | 1120 | 3619 (0.31×) | 3254 (0.34×) | 1130 (0.99×) | 931 (1.20×) | 744 (1.50×) | Medium saves <10 % |
| black-hole | 1097 | 2802 (0.39×) | 1300 (0.84×) | 1286 (0.85×) | 902 (1.22×) | 785 (1.40×) | - |
| stellar-drift | 1217 | 4129 (0.29×) | 3552 (0.34×) | 1307 (0.93×) | 992 (1.23×) | 846 (1.44×) | Medium saves <10 % |
| chromatic-impasto | 1152 | 3485 (0.33×) | 3573 (0.32×) | 1217 (0.95×) | 1059 (1.09×) | 867 (1.33×) | Medium saves <10 % |
| chromadelic-highway | 1155 | 2660 (0.43×) | 2867 (0.40×) | 1195 (0.97×) | 1020 (1.13×) | 871 (1.33×) | Minimal costs more than Low; Medium saves <10 % |
| parhelion | 1169 | 3656 (0.32×) | 1725 (0.68×) | 1250 (0.94×) | 993 (1.18×) | 884 (1.32×) | Medium saves <10 % |
| astral-weave | 1169 | 4202 (0.28×) | 3626 (0.32×) | 1198 (0.98×) | 1121 (1.04×) | 934 (1.25×) | Medium saves <10 % |
| wolfhour | 998 | 2621 (0.38×) | 2484 (0.40×) | 1041 (0.96×) | 1079 (0.92×) | 1043 (0.96×) | High costs more than Ultra; Medium saves <10 %; Extreme ≈ Ultra |
| blood-moon | 2046 | 3870 (0.53×) | 3304 (0.62×) | 2430 (0.84×) | 1754 (1.17×) | 1420 (1.44×) | - |

**What it says:**

- **Minimal, Low and Medium hold 240 in every theme** with a wide margin (a median 0.27×, 0.33× and 0.74×
  of High's frame time). The lower tiers are not where the 240 target is at risk.
- **Ultra and Extreme cost a median 1.32× and 1.65× of High**, and that is where the slow themes fall
  under 240 (list above). **Thermal Bloom is the outlier**: 1.83× at Ultra and 2.74× at Extreme, because
  its MSAA starts at Ultra (the audit below); Aurora's Extreme is 2.38×.
- **Out of order** (a tier dearer than the one above it): Sakura Twilight's Medium costs more than its High
  (1.08×); Wolfhour's Ultra is cheaper than its High and its Medium, High, Ultra and Extreme are all within
  8 % of each other; Chromadelic Highway's and Stellar Velocity's Minimal cost more than their Low.
- **Medium saves under 10 % in 17 themes** (list above): for them Medium is High with less to see, not a
  cheaper tier. Golden Forest (1.02×), Aurora (0.97×), Wolfhour (0.96×) and Synthwave Sunset (0.96×) save
  nothing at all.
- **Synthwave Sunset's tiers barely differ from Medium up** (0.96×, 1.00×, 1.02×, 1.11×), as its own dynamic
  resolution would make them; Neon Dusk's and Nimbus Veil's spread normally.
- **No tier cell throttled.** Two cells hung (Verdant Hills at High, Shifting Sands at Ultra, twice each,
  §13); both themes' six tiers ran again back to back at the end of the day (tag unchanged), so their
  rows compare like every other.

**The code audit against the numbers** (§9b, read on day 1):

- The forest family's and Aurora's / Crystal Cave's **4× canvas at Minimal and Low does not make those
  tiers dearer than Medium** (0.18-0.53× against Medium's 0.64-1.08×): the lower pixel ratio outweighs the
  samples. It stays a look inconsistency (antialiasing that gets worse going up a tier), not a cost one.
- **Wolfhour's Medium** (no antialiasing) costs 0.96× of High: it loses the antialiasing and saves nothing.
- **Thermal Bloom's MSAA from Ultra** is measured: 1.83× / 2.74×.
- **Parhelion and Murmuration** (4× on every tier): Parhelion's Low is 0.68× against its Minimal's 0.32×.
- The 22 themes whose MSAA ignores the antialiasing toggle cannot show in this matrix: it ran with
  antialiasing on, the default.

### 9b. The code audit (day 1, read only)

The October record's tier consistency issues (handover 2026-10-27 §4 item 5) were checked against
today's code by reading it (nothing measured):

- **MSAA that ignores the antialiasing toggle: still applies, now 22 themes.** All 21 October themes
  still get 4× MSAA from High up whatever the toggle says (their post is built without a `samples`
  argument and falls back to the look table's `msaa`); Thermal Bloom joins them at Ultra and Extreme.
  In Moonlit Greenhouse and Stillwater only the FXAA follows the toggle. FXAA also ignores the toggle in
  Crystal Cave, the forest family (Fall, Forest, Golden Forest, Summer, Sakura Twilight, Verdant Hills),
  Waves, Fluid Dreams, Koi Pond, Sunset, Rainbark, Rainbow Terraces and Thermal Bloom.
- **Antialiasing that gets worse going up a tier: changed.**
  - Golden Forest, Aurora and Crystal Cave now have FXAA at Medium, but the method still drops from a
    4× canvas at Low and Minimal to FXAA at Medium; Fall, Forest, Summer, Sakura Twilight and Verdant
    Hills do the same. **Seven themes draw 4 samples at Minimal and Low against 1 at Medium.**
  - **Wolfhour has no antialiasing at Medium** against a 4× canvas at Low and Minimal
    (`wolfhour-theme.js:2635`, `wolfhour-grade.js:51`). It was already so in October but not listed.
  - Moonlit Greenhouse still stacks 4× MSAA and FXAA. Crystal Cave never gets MSAA at High or above.
  - **No antialiasing on any tier: 12 themes** (Galaxy, Aether Tides, Supernova, Astral Weave, Stellar
    Velocity, Cosmic Noir, Black Hole, Chromatic Impasto, Kaleidosonic, Nebula Flow, Solar Eclipse,
    Starlight). Painted Ages is fixed.
  - Parhelion and Murmuration still inherit 4× on every tier. Chromadelic Highway is fixed (4× from
    High up, follows the toggle). Thermal Bloom gets MSAA only at Ultra and Extreme.
  - A 4× canvas under a post chain, where it changes no pixel: Crystal Cave, Wolfhour, Murmuration,
    Parhelion.
  - **The game's Anti-aliasing switch reached only 26 themes** (found 2026-12-05): 22 took their scene
    pass's MSAA from the tier alone, so the switch did nothing in them, and the forest family, Crystal
    Cave, Waves and the FXAA-only themes (Fluid Dreams, Koi Pond, Sunset) kept their FXAA with it off.
    Fixed on branch `fix/settings-aa-toggle`, merged 2026-12-05 in PR #412 (handover, the plan): all
    63 themes follow it now (off: no MSAA and no FXAA), and the 12 themes above with no antialiasing gain FXAA from Medium up with it on
    (owner, 2026-12-05). Same-moment shots showed three's FXAA dimming and spreading one-pixel stars,
    so ten of the twelve take edge-only FXAA (`shared/edge-fxaa.js`: no subpixel blend); Kaleidosonic
    and Astral Weave keep three's own for their thin lit lines. A live probe of all 63 (each setting
    moved through the real Settings controls) then found Stillwater and Moonlit Greenhouse still at 4×
    with the switch off, and Wolfhour deaf to render quality and to the switch after a quality
    rebuild; all three fixed on the branch. The FXAA's price (High, uncapped, rest windows, on
    against off, two interleaved rounds on the branch's build, no foreign GPU load; **Balanced
    mode, 95 W GPU limit, lid closed**, so its fps are not comparable with §5's): 0.05 to 0.2 ms a
    frame, Kaleidosonic 0.2 to 0.3 ms (309-336 fps on, 340-360 off); none of the twelve crosses 400
    because of it, even at 95 W (`C:\Users\olovm\bench-runs\settings-aa\fxaa-cost-table.md`, cells
    `bench-out\fxaa-ab-{ON,OFF}-r{1,2}`).
  - **The other Display and Visual settings** (audited 2026-12-05, same branch): Graphics quality
    reached Chromadelic Highway, Neon Dusk, Nimbus Veil and Synthwave Sunset only at their next load,
    and Piece lock ripple not at all; Anti-aliasing applied only when a world reloaded, in every
    theme. All fixed, and held for all 63 themes by `tests/unit/theme-settings-contract.test.js`.
- **Dynamic resolution that never acts: still applies.** Neon Dusk, Nimbus Veil and Synthwave Sunset now
  judge frames against the player's target, but keep a 16.6 ms floor (`expectedFrameMs`,
  `neon-dusk-theme.js:537-540` and the same lines in the other two) and step down only above about
  21.6 ms, so they never act at a 240 target.
- **Tier tables read without `normalizeQuality`: still applies** (latent; the settings store the
  canonical case): Neon Dusk (`:118-121`), Nimbus Veil (`:127-130`), Synthwave Sunset (`:149-152`),
  Murmuration (`swarm-tiers.js:102-104`, `fluid-particles.js:91-96`).
- **High's pixel-ratio cap** is 1.15 in 42 themes, 1.2 in Koi Pond and Waves, 1.25 in 17 (11 by their
  own table, 6 by the policy), 1.25 × 0.98 in Chromadelic Highway and 1.0 × its own dynamic resolution
  in Black Hole. **Ultra and Extreme** have identical post rows in 19 themes (about 13 in October);
  every theme still differs there by the policy's pixel-ratio cap (1.35 against 1.5).

§9a above holds these against the measured matrix.

## 10. Theme-own states (step 5)

### 10a. Forced against plain (day 2, measured)

Each theme ran a plain cell and, right after it, a cell forced into its heaviest own state from
`--eval-file` (`tools\own\<theme>.js`, the state named below), uncapped, rest 4 s and two 4 s storms (tags
`perf-lidopen-own-plain`, `-forced`, `-forced2` for Neon Quarter's fog). Themes with their own dynamic resolution ran both
cells at a fixed scale. "Cost" is the plain cell's fps over the forced cell's (above 1 = the state is dearer).

- **2 of 31 forced states cost 10 % or more** at rest or in the worst window: sunbraid 1.17× worst / 1.16× rest, kaleidosonic 0.99× worst / 1.15× rest.
- **Under 240 fps in a forced state**: none.
- Forcing failed or a cell erred: none.

| Theme | Forced state | Plain worst / rest fps | Forced worst / rest fps | Cost worst / rest |
|---|---|---:|---:|---:|
| sunbraid | wet weather, the mirror plain (doc: 2.29-2.47 vs 1.93 ms) | 340 / 369 | 289 / 316 | 1.17× / 1.16× |
| fluid-dreams | bloom air + bubble train | 321 / 692 | 302 / 685 | 1.06× / 1.01× |
| summer | sun shower (doc: 2.0-2.3 vs 1.85-2.15 ms) | 340 / 355 | 332 / 346 | 1.02× / 1.02× |
| fall | great fall air + geese (doc: 1.04 vs 0.88 ms) | 559 / 621 | 549 / 595 | 1.02× / 1.04× |
| thermal-bloom | far-column eruptions | 257 / 370 | 253 / 379 | 1.02× / 0.98× |
| cosmic-noir | squall act (doc: p95 4.37 vs 1.24 ms) | 731 / 933 | 719 / 872 | 1.02× / 1.07× |
| nimbus-veil | night + mackerel sky + albatross (doc: 0.94-1.05 vs 0.83-0.90 ms) | 533 / 557 | 525 / 536 | 1.02× / 1.04× |
| bioluminescence | visiting jellies | 461 / 498 | 455 / 518 | 1.01× / 0.96× |
| moonlit-greenhouse | harvest-moon night | 344 / 415 | 341 / 417 | 1.01× / 0.99× |
| sunfall | cave cloud weather | 350 / 377 | 347 / 378 | 1.01× / 1.00× |
| forest | rising mist air | 481 / 572 | 478 / 575 | 1.01× / 1.00× |
| spring | light night under building heaps (doc: 2.3-2.4 vs 2.1 ms) | 351 / 380 | 349 / 383 | 1.01× / 0.99× |
| luminous-tides | sea-mist night | 465 / 709 | 462 / 701 | 1.00× / 1.01× |
| parhelion | starlit night + crystal air (shafts) by URL | 1156 / 1276 | 1155 / 1257 | 1.00× / 1.02× |
| supernova | stormy star + eruption | 734 / 1066 | 734 / 1050 | 1.00× / 1.02× |
| galaxy | awake air + meteor shower | 663 / 818 | 663 / 808 | 1.00× / 1.01× |
| murmuration | five-star shower | 382 / 457 | 384 / 468 | 1.00× / 0.98× |
| neon-district | downpour + sheet lightning | 434 / 459 | 436 / 458 | 1.00× / 1.00× |
| sunset | midnight + towers sky | 738 / 854 | 743 / 850 | 0.99× / 1.00× |
| kaleidosonic | chain-8 trance (rest window only) | 322 / 476 | 324 / 414 | 0.99× / 1.15× |
| painted-ages | sunset hour (doc: about 2x the morning) | 526 / 635 | 531 / 635 | 0.99× / 1.00× |
| rainbark | dusk mood + mistbank + Crown Light | 608 / 676 | 613 / 692 | 0.99× / 0.98× |
| geode | blaze air | 876 / 1115 | 884 / 1112 | 0.99× / 1.00× |
| void-ember | wanderer comet (born 2-28 s after the seek) | 636 / 1005 | 643 / 1032 | 0.99× / 0.97× |
| grainfields | harvest-moon night (storm break, the dearest, is the rest window) | 280 / 309 | 285 / 322 | 0.98× / 0.96× |
| neon-district (2) | fog (wide halos) | 434 / 459 | 445 / 467 | 0.98× / 0.98× |
| waves | moon hour + heavy sea | 518 / 661 | 533 / 678 | 0.97× / 0.98× |
| high-coast | dawn mist (golden hour, the dearest measured, is the rest window) | 388 / 408 | 400 / 421 | 0.97× / 0.97× |
| synthwave-sunset | night under mackerel (doc: 0.57 vs 0.50 ms) | 766 / 815 | 800 / 819 | 0.96× / 1.00× |
| verdant-hills | afterglow weather (stars, fireflies); storm light is reached by the storm | 307 / 325 | 323 / 326 | 0.95× / 0.99× |
| shifting-sands | front weather (doc: 0.62 vs 0.55 ms) | 815 / 867 | 884 / 970 | 0.92× / 0.89× |

**What it says:** the storm already reaches what costs. **Only Sunbraid's wet weather (the mirror plain)
costs more in every window** (1.17×: 340 → 289 fps worst, 369 → 316 at rest), as its doc measured, and
**Kaleidosonic's chain-8 trance at rest** (1.15×, 476 → 414; its storm windows were already in a trance
of their own). Cosmic Noir's squall, whose doc measured p95 4.37 against 1.24 ms at 30 fps, costs 2-7 %
here: the squall's cost is far under the frame at this machine's uncapped rate. **No forced state takes a
theme under 240 fps.** "Forced" means the world's hold call ran without an error; the cells ran without
shots, so that the state was on screen is the code's word, not a picture's.

**Not run (time, owner 2026-12-04):** 33 themes, mostly those whose heaviest own state is a colour or
uniform change (list below); their pairs are written (`plans\perf-lidopen-own-full-127.json`, about 45
minutes). The 30 run were the docs-measured heavier states first, then the slowest at High, plus Forest and
Verdant Hills.

### 10b. How the states were chosen (day 1)

Each theme's doc and code were read for the moods, hours, weather,
visitors and happenings the storm does not reach, and for a way to force the heaviest of them in a
running world (`tools/step5-{A,B,C}.md`, one block per theme with file:line).

- **Every theme's heaviest own state can be forced without a code change**, from `--eval-file` with the
  world's own hold methods or a clock seek (`tools/own/<theme>.js`). Parhelion alone holds its state
  from URL parameters (`parhelionHour=1.5,parhelionAir=crystal`). The `<id>Time=` URL parameters cannot
  be used: they freeze the simulation, and every storm reaction with it.
- **Not covered** (no live way in): Gold Helix's music reaction (needs audio playing), Himalayan Peak's
  eagle close pass (random route, frozen capture only), Murmuration's falcon during play (hot play
  blocks it).
- **Already in the storm**: Verdant Hills, Void Ember and Wolfhour's dearest states; Starlight's comet
  (the perfect clear), Stellar Drift's comets (level-ups), Stellar Velocity's region jumps (four-line
  clears). Grainfields' storm break and High Coast's golden hour are their opening states, so the rest
  window already measures them.
- **Doc-measured heavier states** (RTX, 1080p, 30 fps cap, so small): Cosmic Noir's squall (p95 4.37
  against 1.24 ms), Sunbraid's wet mirror (+0.4-0.5 ms), Spring's light night under heaps (+0.2-0.3 ms),
  Painted Ages' sunset (about 2× the morning), Fall's great fall air (1.04 against 0.88 ms), Summer's sun
  shower, Nimbus Veil's night under mackerel, Shifting Sands' front weather, Synthwave Sunset's night
  under mackerel, Kaleidosonic's chain-8 trance. For the rest the heaviest state is a reading of the
  code, not a measurement.
- **Colour or uniform changes only**, unlikely to cost more than the storm: Aether Tides, Astral Weave,
  Bioluminescence, Gold Helix, Cinder Drift, Crystal Cave, Black Hole's moods, Chromadelic Highway's
  sectors, Himalayan Peak, Ice Temple, Koi Pond, Lunara, Moonlit Greenhouse.
- **Ocean draws its sea state and visit schedule at random per session**; its forced cell (a blue-whale
  visit) is the reliable comparison.

## 11. Where the time goes (step 6)

Day 2 ran the profiles (66 cells, tags `perf-lidopen-s6-*`; the full output is `tools\step6-digest.md` in
the raw directory): for the themes that miss a target or stand closest to it, the GPU time per render
pass (`pass-profile.js`, the theme capped at 60 fps, so the GPU clocks lower and the milliseconds read
higher than uncapped: compare shares, not absolutes), what hiding each part of the scene saves
(`cost-census.js`, uncapped; the savings overlap, they do not add up), both again during the storm, CPU
profiles of storm 1 and of the first switch on the unminified build, and GPU traces of storm 1.

### 11a. The scene kind: one pass is most of the frame (measured)

In every scene-kind theme the **main scene pass, drawn with 4× MSAA at 1.15-1.25× the window's pixel
size, is 60-93 % of the GPU time**. The census names what in it costs most:

| Theme | GPU ms/frame (60 fps cap) | Scene pass | Its target | Dearest parts (ms saved when hidden, uncapped) |
|---|---:|---:|---|---|
| Grainfields | 3.06 | 2.23 | 1964×1227, 4× | the two nearest barley patches 0.74 (ears 0.41, stems 0.34), larch tufts 0.31 (2 × 7.4k instances); half-resolution light in the air 0.32 and clouds 0.32 |
| Sunfall | 2.93 | 2.13 | 1964×1227, 4× | six instanced jungle sets 0.12-0.24 each (about 1.1 together); a full-size quad pass 0.62 |
| Sunbraid | 2.68 | 2.10 | 1964×1227, 4× | the land mesh 1.29; light in the air 0.39 |
| Verdant Hills | 2.64 | 1.92 | 2135×1333, 4× | near grass 0.90 (18k instances), far grass 0.30 (40k); cumulus 0.47 at half size |
| Spring | 2.55 | 2.37 | 1964×1227, 4× | the meadow 0.49, the river 0.41, the forest 0.28 |
| Thermal Bloom | 2.54 | 1.81 | 1964×1227, 1× | the basin 0.71, the steam 0.49; a half-size quad pass 0.38 |
| High Coast | 2.49 | 1.55 | 1964×1227, 4× | the sea 0.35, the old pine 0.19; **the final canvas pass 0.84** (a copy elsewhere costs 0.05-0.10) |
| Summer | 2.44 | 1.88 | 2135×1333, 4× | the meadow 1.12 (far grass 22k 0.18, near grass 10k 0.16), the woods 0.29, the sky 0.26 |

So the first levers are the scene pass's size and samples, and the grass, barley and land shaders inside
it. Changing the pixel ratio or MSAA changes pixels; the owner decided on 2026-12-05 that a theme's
look may change if it stays itself and at least as stunning (handover, the plan).

### 11b. The effect kind: what the storm adds (measured)

| Theme | GPU ms/frame, storm (rest) | Where it goes |
|---|---:|---|
| Fluid Dreams | 3.57 | the scene pass 3.28 (1×); **the liquid shell mesh alone is 1.51 of the 2.32 ms uncapped frame** |
| Thermal Bloom | 3.84 (2.54) | the scene pass +0.75 ms; a half-size quad pass 0.38 → 0.92 ms |
| Kaleidosonic | 3.12 | the scene pass 2.68; its one object (the kaleidoscope) 1.66 ms |
| Moonlit Greenhouse | 2.71 | the scene pass 1.34; **one half-size quad pass 1.04 ms** |
| Verdant Hills | 3.02 (2.64) | near grass 0.83, far grass 0.58 |
| Painted Ages | 1.72 | the land 0.77; sky, halos, pennants, cumulus, vultures 0.21-0.27 each |
| Fall | 1.22 | **not GPU-bound**: uncapped frame 1.73 ms, 1.49 ms with the whole scene hidden |
| Forest | 1.38 | **not GPU-bound**: uncapped frame 1.93 ms, 1.65 ms with the whole scene hidden |

**Fall's storm is CPU work** (measured): 40 % of the main thread's time in storm 1 is the theme's own code
(`step` 191 ms/s, `write` 85 ms/s, `fallTerrainHeight` 61 ms/s, unminified build). Forest is the same family
and the same shape (**suspected**, no CPU profile). Their late frames at 240 Hz (§7b) are therefore main-
thread frames, not GPU frames.

### 11c. First-use stalls (storm 1 CPU profiles)

- **Grainfields (measured: CPU texture uploads).** 54 + 37 ms frames 1.5 s into storm 1; `writeTexture`
  357 ms/s and `writeBuffer` 181 ms/s of the main thread (36 % and 18 %), with the theme's `paint` above
  them: a texture painted on the CPU and uploaded as the effects start.
- **Starlight** (71 + 89 ms), **Chromatic Impasto** (71 ms), **Thermal Bloom** (56 ms), **Painted Ages**
  (37 ms): the long frames are long animation frames whose time is in the frame's rendering (85-92 ms
  render, 35-41 ms of it blocking in Starlight), and `submit` leads the profile. **Suspected**: a
  pipeline or resource built on the effect's first use; the storm-1 GPU traces (§11f) say which.
- **Fall, Halcyon Apex, Neon Quarter, Stillwater** had no frame over 25 ms in their profiled run but 37-71
  ms frames in the 240 Hz runs (Fall in all three): they come and go between runs.
- Every profile also holds one 190-280 ms long animation frame with no script and no blocking at the
  profiler's start: the profiler's own pause, not the theme.

### 11d. Loads wait on shader pipelines (measured)

A first switch becomes `running` a median **15 ms after its last pipeline compiles**; across the 63 themes
of the 240 Hz run the two correlate at 0.84. Every load pipeline is compiled asynchronously, and the
main thread is **idle 44-67 % of a slow switch** (load CPU profiles); the theme's own code is 1-14 % of it
(Spring's terrain `ledgeAt` 14 %, Summer 10 %, Moonlit Greenhouse 7 %, Pyrestorm's `plainHeight` and
`vnoise` 7 %). The slowest switches and what holds them:

| Theme | Running ms | Pipelines | Last one ends ms | The longest |
|---|---:|---:|---:|---|
| Rainbark | 1409-1542 | 27 | 1395-1525 | near trunks 1063-1113 ms, sky 835, far trunks 788 |
| Spring | 1177-1438 | 43 | 1163-1421 | river 207; **its first pipeline starts only at 919 ms** (terrain built first) |
| Stellar Drift | 1142-1156 | 20 | 1127-1141 | space 464, starting at 677 ms |
| Neon Quarter | 1094-1147 | 63 | 1071-1128 | **the shops pipeline compiled twice** (652 + 570 ms) |
| Moonlit Greenhouse | 1077-1188 | 49 | 1062-1168 | water 352, leaves 241 + 241 |
| Thermal Bloom | 1036-1056 | 30 | 1017-1041 | basin 508-564 |
| Summer | 1029-1184 | 68 | 1001-1124 | the most pipelines of any theme |

So the levers are one long pipeline (Rainbark's trunks, Thermal Bloom's basin), a duplicate (Neon Quarter's
shops), the number of pipelines (Summer 68, Neon Quarter 63) and CPU work before the first compile
(Spring). Each of these is a load change, not a look change.

### 11e. Synthwave Sunset's slow spell, and run-to-run dips (measured: CPU-wide; cause suspected)

Synthwave ran eight times, interleaved, with and without its dynamic resolution: **one slow run of
eight** (DRS on: 551 / 520 / 502 fps against 768-844), none of the four with `synthwaveNoDRS=1` (too few to
clear DRS). In the slow run the pixel ratio (1.25), the canvas (2135×1333) and the draw calls (103-107)
were the same, the GPU was 45 % busy against 65-71 %, and the theme's CPU time per frame was 3.5 ms
against 2.2. **Per frame, every part of the main thread's work was 1.5-2× slower** (`writeBuffer` 0.52
against 0.28 ms, three 0.46 against 0.27, the theme's own code 0.06 against 0.04): not one function
that went wrong. The CPU is a **Ryzen 9 9955HX3D** (16 cores in two chiplets, one with 3D V-Cache).
**Suspected**: the renderer's thread placed on the other chiplet, or held at a lower clock, for a whole
run. The ~20 % dips of Shifting Sands in the hang probe (806-835 against 1000 fps, §13) and Ice Temple's
day-1 run (573 against 752-770) look like the same effect. For the optimization session: an A/B of a
CPU-bound theme uncapped needs three or more interleaved rounds.

### 11f. First-use builds in the GPU traces (measured)

Storm-1 GPU traces (`--trace-gpu=1`, unminified build, uncapped; `tools\trace-scan.mjs` lists the GPU
process's and the renderer's long tasks and what ran inside them) for the nine themes with first-use stalls,
and one of Winter for its rest hitch:

- **Winter's rest hitch is the visiting fox's fur pipeline, built synchronously.** About 3 s after the load
  (6.4 s into the trace) one GPU-process task of **177 ms**: `APICreateRenderPipeline`
  `renderPipeline_WinterFoxVisitorFur` 109 ms (its DXC compile 40 ms), while the renderer waits the whole
  177 ms in `DawnClientSerializer::Flush`. The fox's fur is first drawn then, and its pipeline is not
  among the load's asynchronous ones.
- **Grainfields' storm-1 stall**: `renderPipeline_GrainfieldsDevil` (the dust devil) 51 ms and
  `renderPipeline_GrainfieldsGateRays` 30 ms, built synchronously at the start of storm 1 (renderer waits
  59 + 34 ms), on top of the CPU texture uploads of §11c.
- **Thermal Bloom's**: `renderPipeline_ThermalBloomAura` 35 ms at its first use (renderer waits 38 ms).
- **Starlight, Chromatic Impasto, Fall, Halcyon Apex, Neon Quarter, Painted Ages, Stillwater**: no long
  GPU-process task in storm 1 of the traced run (their stalls come and go, §11c). **Suspected** the same
  kind; a trace of a run that stalls would show it.
- **In every trace**, at 3.1-4.6 s, two 21-35 ms tasks of the same shape (a 584-664-byte flush the renderer
  waits on): the bench's own steps around the settle, not the themes.
- **The loads** show the shader modules compiled on the GPU process's main thread (20-50 ms each:
  Neon Quarter's shops 31 ms, Thermal Bloom's basin 31 ms, Stillwater's water 21 ms), which is where the
  load-time freezes of §8 come from.

So the first-use stalls measured so far are **pipelines that are not warmed during the load**: the fix
kind is warming them (or building them asynchronously before first use), which changes no pixel.

### 11g. From the fleet cells (day 1)

**The slow themes are GPU-bound.** In their worst window the 12 slowest keep the GPU 94-97 % busy at the
175 W cap, with 15-137 draw calls a frame (Kaleidosonic 15, Fluid Dreams 17, Sunbraid 30, Summer 137).
Their time goes into GPU work per pixel (shaders, fill, post passes), not into draw-call count or
JavaScript. Partial exceptions further up: Sakura Twilight (GPU 74 %), Forest (88 %), Neon Quarter
(89 %), Nimbus Veil (88 %) also spend time on the CPU.

**Two kinds of slow theme** (medians of the quiet runs; "storm adds" is the worst storm's frame time
minus rest's):

| Theme | Rest fps | Worst storm fps | Storm adds | Where to look first |
|---|---:|---:|---:|---|
| Fluid Dreams | 694 | 285 | +2.07 ms | the storm's effects |
| Thermal Bloom | 372 | 258 | +1.18 ms | the scene and the effects |
| Kaleidosonic | 506 | 317 | +1.17 ms | the effects |
| Luminous Tides | 708 | 456 | +0.78 ms | the effects |
| Starlight | 1252 | 725 | +0.58 ms | the effects (and storm-1 stalls) |
| Void Ember | 994 | 637 | +0.56 ms | the effects |
| Nebula Flow | 835 | 573 | +0.55 ms | the effects |
| Moonlit Greenhouse | 413 | 339 | +0.53 ms | the scene, then the effects |
| Grainfields | 307 | 284 | +0.26 ms | the scene |
| Verdant Hills | 326 | 307 | +0.19 ms | the scene (the grass, October §15) |
| Summer | 346 | 332 | +0.12 ms | the scene |
| Sunbraid | 366 | 337 | +0.24 ms | the scene (its November valley) |
| Spring | 380 | 351 | +0.22 ms | the scene |
| Sunfall | 376 | 349 | +0.21 ms | the scene |

For the scene kind, `pass-profile.js` (GPU per pass at 60 fps) and `cost-census.js` (what hiding each
part saves) are the tools; for the effect kind, the session's `pass-profile-storm.js` and
`cost-census-storm.js`.

**Where November's cost sits** (A/B, rest against worst storm): rest fell as much as the storm in
Sunbraid (−18 % / −23 %), Sunset (−18 / −20), Luminous Tides (−17 / −29), Nimbus Veil (−16 / −17),
Waves (−15 / −23) and Nebula Flow (−15 / −16), so their November passes added scene cost; in Fluid
Dreams (−16 / −31), Supernova (−10 / −17), Void Ember (−14 / −19) and Shifting Sands (−11 / −18) the
storm fell about twice as far as rest, so the added cost is mostly in the effects.

**First-use stalls** (storm 1's longest frame, storm 2 clean): Starlight 89 ms, Chromatic Impasto
72 ms, Grainfields 57 ms, Thermal Bloom 39 ms, Stillwater 37 ms, Painted Ages 35 ms. Suspected: an
effect's pipeline built on its first event. `--profile=1` (CPU in storm 1) on the unminified build and
`--trace-gpu=1` show which.

**Synthwave Sunset's slow run** (251 fps, one run of four): the main thread 2-3 ms busy per frame
against about 1 ms, GPU 20-30 %. Suspected: its own dynamic resolution re-choosing its scale every
0.5 s, or a CPU-heavy own state. `--profile=1` repeated until a slow run is caught, with and without
`synthwaveNoDRS=1`.

## 12. Throttling and disturbances

- **Power, not heat, is the ceiling of an uncapped cell.** A GPU-bound theme runs the RTX at its 175 W
  limit: the software power-cap reason is active most seconds, the clock sits at 2.3-2.5 GHz and the
  GPU reaches 80-87 °C (`temperature.gpu.tlimit` 0-5 °C from its limit). That is the normal state of an
  uncapped run, not throttling; it is recorded per cell (`summary.json`: `session.gpu`).
- **One run throttled: Kaleidosonic in step 1, run 1** (13:10:57 and 13:11:04-09): seven seconds of
  software thermal slowdown, the GPU 2 °C past its limit for one second. Re-measured at once,
  interleaved with Serenity Warp: worst window 325 and 329 fps against 302 in the throttled cell, no
  slowdown second. Serenity Warp rose by the same 8 %, so most of the gap was the foreign load of that
  run, not the throttle. No other cell of any run had a slowdown second (step 0, run 2, the A/B
  and the cadence run).
- **Foreign GPU load in step 1, run 1.** Another session's headless-Chrome captures ran on the GPU until
  about 13:37 (1-3 % of the 3D engine in most cells, 64 % during Luminous Tides). Run 1 is kept as
  recorded but left out of the medians; run 2 repeated it on a quiet machine right after step 0.
- **No condition failed**: the power limit stayed 175 W, the machine stayed on AC with the lid closed.
- **Day 2 (lid open): no slowdown second in any of the 616 cells** (the 240 Hz fleet and repeats, the
  profiles, the tiers, the own states, the probe); the GPU peaked at 83 °C, and no foreign process held 1 %
  or more of the 3D engine during any cell.

## 13. Instrument notes

- **Cells that hang after the load.** Five cells of about 370 stopped right after a complete load
  (pipelines built, frames presented, `full` reached): the one-line `--eval-file` got no answer from the
  page in 60 s and the cell ended with `exec-timeout`. Void Ember and Fluid Dreams and Parhelion on
  `ed2c3ee5`, Shifting Sands twice on main. Nothing in the console, no long task before it, no driver
  reset in the Windows event log, no Electron process left behind. Every retry passed. Whether the page
  froze (a player would feel that) or only the eval call did is open: the probe is the first item of
  the handover §3.
- **The hang probe (day 2, `perf-lidopen-ss-hang-*`, 12 Shifting Sands cells on main, retries off):**
  three arms interleaved four times: the twist shim as `--eval-file`, a trivial `--eval-file` (`1`), and
  **no `--eval-file` at all**. **One cell hung, in the no-eval arm** (round 3): the load completed (marks
  through `full`, 0.89 s to shown), then the rest window's script, which ends on a plain 4 s
  `setTimeout`, did not answer in its 34 s, and the cell ended with `exec-timeout` after the load phase
  only. The console held only the usual start-up warnings. So the hang is **not caused by the eval
  snippet**: right after a load the page stops answering the bench's `executeJavaScript` for 30 s or
  more, whatever the bench sends. Shifting Sands hung in 3 of its 18 probe and step-1 attempts over the
  two days (day 1: 2 of 6, day 2: 1 of 12). A watchdog inside the page (a `requestAnimationFrame` and
  `setTimeout` heartbeat written to `localStorage`, read by the worker after a timeout) or a CDP
  `Runtime.evaluate` on its own session when `executeJavaScript` times out would show more; both are
  bench changes (`scripts/`), not game changes.
- **So far the hangs come only with vsync off.** Every hang was in an uncapped cell
  (`disable-gpu-vsync` + `disable-frame-rate-limit`, the bench's frame-rate mode): **0 of 158 attempts at
  vsync, 10 of 830 uncapped** (1.2 %) over the two days. At that rate 158 vsync attempts would expect
  about 1.9 hangs, and none would still happen about 15 % of the time: **suggestive, not proof**. The 10:
  Void Ember, Fluid Dreams and Parhelion (day 1), Shifting Sands 5× (twice on day 1, once in the probe,
  twice at Ultra in the tier run), Verdant Hills at High twice (tier run). The shipping game never sets
  either switch (only the benches and dev scripts do), so a player always runs with vsync.
- **During a hang the page stops drawing (measured).** In every hung attempt the GPU ran at 99-100 %
  through the start and the load, then fell to **0-0.2 % for the whole wait** (50 s of the once-a-second
  log; clocks at idle), where a healthy uncapped cell keeps it busy to the end of its storms. With
  timers unanswered as well (the probe's rest window ends on a `setTimeout`), the renderer is stuck, not
  just the bench's call: **a real freeze of the page, in the vsync-off mode only**. A retry right after
  a hang hung again twice (Verdant Hills at High, Shifting Sands at Ultra), so the state that brings it
  on can last minutes. **Suspected**: a stall in Chromium's presentation path with vsync and the frame
  limit off (for example a canvas texture that never comes back), which no player configuration
  reaches. What would settle it: about 100 loads of Shifting Sands and Verdant Hills **at vsync** (no
  hang there clears the player path), and, for the cause, a CPU sample of the renderer and a GPU trace
  taken during a hang.
- **The freeze check at vsync (2026-12-08, `opt-freeze-vsync-01..50`): 200 loads, none froze.** Fifty
  fresh apps each for Shifting Sands and Verdant Hills on main `59bd3d4da`, High, `--vsync=1
  --target-fps=240`, retries off; every cell loads its theme twice (first and second visit) and plays
  a rest window and two storms. **0 errors and 0 load time-outs in 100 cells.** Shifting Sands: shown
  after a median 806 ms on the first visit (longest 944) and 558 ms on the second (651), longest gap
  between two frames in play 25 ms, 0.10 % late frames of 59 787. Verdant Hills: 1261 ms (1565) and
  710 ms (907), longest gap 14 ms, 0.25 % late of 59 728. With the 158 earlier attempts that is **0
  freezes in 258 cells at vsync against 10 in 830 uncapped**, and these two themes had 7 of those 10.
  At the fleet's uncapped rate 258 cells would expect about 3.1 freezes, and none would happen about
  1 time in 23; at these two themes' own uncapped rate it is far less likely still. The player path
  (always vsync) is clear as far as a bench can show; the cause of the vsync-off freeze stays open
  and matters only to the benches. The run shared the GPU with this session's playground probes for
  much of its 84 minutes, which makes its late-frame figures an upper bound.
- **Run-to-run spread is wider than October's for a few themes.** On `ed2c3ee5`, Parhelion, Black Hole
  and Solar Eclipse read 755-871 fps at rest in step 0 with the GPU half busy, and 1296-1323 fps in the
  A/B an hour later. On main, Ice Temple read 614 fps at rest in run 2 against 890-993 in the other runs,
  and Synthwave Sunset 333 in run 1 against 814 (§5). The medians and the A/B absorb this; a single
  run of these themes is not a baseline.
- **Synthwave Sunset's slow run** had the same pixel ratio and canvas as its fast ones, the GPU 20-30 %
  busy and the main thread 2-3 ms busy per frame (about 1 ms in the fast runs): something on the CPU,
  not the GPU. The theme runs its own dynamic resolution (0.7-1.0, re-chosen every 0.5 s) unless
  `synthwaveNoDRS=1`; that, or a heavy own state, is the suspect (§11).
- **The storm reaches levels 2 and 3 only.** `STORM_FN` restarts its level at 2 in every window, so a
  4 s window emits one level-up and an 8 s window two. Themes keyed to the absolute level never see
  their later levels in the storm; step 5 forces those states instead.
- **`<id>Time=` URL parameters freeze a theme** (a seek with delta 0, capture mode): every storm reaction
  stops. Step 5 holds states from `--eval-file` with the worlds' own hold methods instead; those holds do
  not survive the second visit, so step-5 cells run without one.
- **Dynamic resolution is on by default** in Neon Dusk and Nimbus Veil (`noDRS=1`), Synthwave Sunset
  (`synthwaveNoDRS=1`) and Black Hole (`blackHoleNoDrs=1`). Steps 1-3 measure them as a player gets
  them; step 5 measures both cells of their pairs at a fixed scale.
- **Ocean draws its sea state and visits at random per session**, so its cells vary run to run.

## 14. Where the raw data is

Outside the repo, in `C:\Users\olovm\bench-runs\theme-fleet-2026-12\`:

- `bench-out\<tag>\cells\<theme>.json`: every cell (frame times per window, load marks, long tasks,
  GPU utilisation, console); `bench-out\<tag>\shots\` the vsync run's shots; `bench-out\driver-<plan>.jsonl`
  one line per cell with its foreign GPU load, wait and retries.
- `logs\nvidia-smi-1s.csv` (GPU once a second, all session), `logs\gpu-proc.jsonl` (3D-engine use per
  process), `logs\display-checks.jsonl` (bare-page cadence probes), `logs\drive-*.log`, `logs\build-*.log`.
- `builds\main-0f789ca3d`, `builds\main-0f789ca3d-unmin`, `builds\ref-ed2c3ee5`: the served builds.
- `plans\*.json`: every run's cell list; `tools\`: the runner, plan maker, analysis and step-5 eval files
  (`tools\own\<theme>.js`), the step-5 research notes (`tools\step5-{A,B,C}.md`) and the tier code audit
  (`tools\tier-consistency-audit.md`).

Day 2 added: `conditions-day2.json`; `logs\nvidia-smi-1s-day2.csv`, `logs\trace-scan\` (the GPU-trace digests),
`logs\chain-day2.log`; the tags `perf-lidopen-*` (the 240 Hz fleet and repeats, `-tier-<Tier>`,
`-own-plain/-forced/-forced2`, `-ss-hang-*`, and step 6's `-s6-passes`, `-s6-census`, `-s6-passes-storm`,
`-s6-census-storm`, `-s6-cpuprof` with `<theme>.storm1.cpuprofile`, `-s6-tracegpu` with
`<theme>.gpu.trace.json` at about 800 MB each, `-s6-loadprof` with `<theme>.load1.cpuprofile`,
`-s6-synth-*`); and in `tools\`: `cad240.mjs`, `tiers-report.mjs`, `own-report.mjs`, `step6-report.mjs`
(writes `step6-digest.md`), `mkplan-step6.mjs`, `trace-scan.mjs`, `rep240.mjs`, `day2-checks.mjs`.

The reports under `reports/theme-fleet-bench/2026-12-03-perf-lidclosed-*` and `2026-12-04-perf-lidopen-*` hold each run's `meta.json`
(commit, step, windows, conditions, the raw path), `summary.json` (per theme, with the GPU temperature,
power, throttle seconds and foreign load during the cell) and `table.md`.

## 15. The optimization pass (2026-12-08 and 09): every theme at 400 fps or more on High

**The pass is finished.** The twelve themes that stood under 400 fps (§5) are at the bar and on main
(`96002ac88`), and a closing run of the whole fleet found no theme under 400 in its worst window
(§15b). Each of the twelve has its own record in [theme-fleet-400/](theme-fleet-400/): its before and
after, what changed, and every change of its look. §1 to §14 are the baseline as it was measured on
2026-12-03 and 04, and are left as they were.

Measured as the baseline was: the record's machine in Performance mode, on AC, lid open (the panel at
240 Hz), GPU power limit 175 W, the game at 1707 × 1067 (display scale 1.5), High, uncapped.

### 15a. The twelve themes

Worst window, fps. "Before" and "after" are the theme's interleaved A/B against main as it stood that
day (two or three rounds), so "before" is not always §5's figure. "Closing run" is the single round of
§15b.

| Theme | Baseline (§5) | Before | After | Closing run | What a player sees of it | PR |
|---|---:|---:|---:|---:|---|---:|
| Thermal Bloom | 258 | 235-239 | 431-440 | 444 | High only: the steam marched at 0.42 of the frame's size, not 0.50, and the frame at 1.10 times the window's pixels, not 1.15; judged the same at full size | 430 |
| Fluid Dreams | 285 | 273-295 | 451-474 | 472 | the liquid's surface found more exactly: the crater and the funnel are drawn as a fine-stepped reference draws them | 431 |
| Verdant Hills | 307 | 284-292 | 427-435 | 435 | nothing | 432 |
| Summer | 332 | 306-314 | 415-418 | 439 | nothing | 433 |
| Sunbraid | 337 | 311-314 | 628-631 | 648 | nothing (wet weather 269-270 → 559-560) | 434 |
| Moonlit Greenhouse | 339 | 311-312 | 461-468 | 496 | nothing at a fixed moment | 435 |
| Sunfall | 349 | 320-325 | 437-449 | 464 | the canopy's far crowns from fewer triangles; the same at two and three times their size | 436 |
| Murmuration | 380 | 352-354 | 433-440 | 471 | nothing | 437 |
| High Coast | 387 | 351-370 | 501-525 | 529 | the haze of the sun's shafts a little smoother (mean 0.2 of 255) | 438 |
| Grainfields | 284 | 272-275 | 409-416 | 414 | the far shelterbelts from a third of the needles, each three times as wide; the same at the game's size | 439 |
| Spring | 351 | 335-342 | 404-409 | 412 | nothing (mean 0.07-0.17 of 255) | 440 |
| Kaleidosonic | 325 | 306-311 | 478-493 | 486 | nothing at 240 frames a second or slower; faster than that, see below | 441 |

Every one of the twelve holds 240 Hz with under 0.5 % late frames in each window, and its tiers are
still in order; each record has the figures. The gains reach the other tiers too: Medium to Extreme
gain about as much as High in every theme, Minimal and Low only where they have what changed.

**Kaleidosonic's gain is of another kind, and its figure should be quoted with that said.** Its frame
is one march of the temple at every pixel, with nothing to pace, hold or move. When frames come faster
than a 240 Hz panel shows them (a mean frame time under 3.62 ms, 276 fps) each frame marches half of
the picture's 2 × 2 blocks and keeps the other half from the frame before. At 240 frames a second or
slower every frame is whole, as before; a still moment is the same pixel for pixel; a moving one lies
between two whole frames about 2 ms apart. So 478-493 fps is the rate of frames that are each half
new, not of whole marches. [Its record](theme-fleet-400/kaleidosonic.md) has the pairs and an
eight-times zoom.

**What did the work**, most used first: soft full-screen passes (the bloom's twelve passes, light
shafts, a march in the air) drawn at their own pace, at most 120 times a second and at once when the
lens moves (`src/themes/shared/paced-passes.js`: Verdant Hills, Summer, Sunbraid, Moonlit Greenhouse,
Murmuration, High Coast, Grainfields, Spring, Kaleidosonic); a cheap test before an expensive loop
(Sunbraid, Grainfields); a costly part moved into a map of its own (Murmuration's sky, High Coast's
shafts, Spring's spray); level of detail by size on screen (Sunfall's crowns, Grainfields' far
needles); instances nearest the lens first (Summer); a more exact march in fewer steps (Fluid Dreams).
The handover [THEME_FLEET_400_HANDOVER_2026-12-09.md](THEME_FLEET_400_HANDOVER_2026-12-09.md) lists them in
the order to try them, with what was measured and dropped, and how to set the bench up again.

### 15b. The closing fleet run (2026-12-09)

All 63 themes on High, uncapped, one round (`opt-fleet-final-r1`), on a build of main with all twelve
changes (`builds\ks-w2`: Kaleidosonic's branch `975aa5fac`, whose merge is main `96002ac88`). 63 cells,
no errors, no throttling.

- **400 in the worst window: 63/63.** The lowest: Neon District 410, Spring 412, Grainfields 414,
  Bioluminescence 427, Verdant Hills 435, Luminous Tides 437, Summer 439.
- **The 51 themes the pass did not touch read a median 4 % under their baseline figure** (0.96; from
  0.85 to 1.04, Black Hole aside). Part of that is one round against a median of quiet runs. The rest
  is main's own change between the two: on 2026-12-05 the Anti-aliasing switch reached every theme
  (`65f2b03c1`, `ebfcf9ff3`), which put an FXAA pass in the frames of the twelve shader-drawn themes;
  Galaxy, Supernova, Cosmic Noir and Solar Eclipse are those at 0.85-0.89.
- **Black Hole's cell (682) was a slow spell on the CPU side, not the theme**: the GPU was 49-58 %
  busy at 123-134 W and the page's render call took 1.9 ms, where a repeat the same day reads 76-87 %,
  160-171 W and 0.9 ms (as in §13's Synthwave Sunset cell). That repeat is an interleaved A/B of the
  baseline's build against today's main, two rounds (`opt-bh-base-ab`): the baseline's build 1090-1092
  fps in the worst window, today's main 1034-1038. The table prints the cell as it was measured.

| # | Theme | Rest fps | Storm 1 | Storm 2 | Worst window | Baseline worst (§5) | Against the baseline |
|---:|---|---:|---:|---:|---:|---:|---:|
| 1 | neon-district | 446 | 436 | 410 | **410** | 432 | 0.95 |
| 2 | spring | 428 | 423 | 412 | **412** | 351 | 1.17 |
| 3 | grainfields | 436 | 415 | 414 | **414** | 284 | 1.46 |
| 4 | bioluminescence | 496 | 461 | 427 | **427** | 453 | 0.94 |
| 5 | verdant-hills | 505 | 482 | 435 | **435** | 307 | 1.42 |
| 6 | luminous-tides | 683 | 579 | 437 | **437** | 456 | 0.96 |
| 7 | summer | 472 | 453 | 439 | **439** | 332 | 1.32 |
| 8 | thermal-bloom | 659 | 520 | 444 | **444** | 258 | 1.72 |
| 9 | crystal-cave | 471 | 470 | 458 | **458** | 471 | 0.97 |
| 10 | sunfall | 523 | 491 | 464 | **464** | 349 | 1.33 |
| 11 | murmuration | 749 | 471 | 559 | **471** | 380 | 1.24 |
| 12 | fluid-dreams | 918 | 589 | 472 | **472** | 285 | 1.66 |
| 13 | sakura-twilight | 589 | 540 | 477 | **477** | 501 | 0.95 |
| 14 | kaleidosonic | 805 | 563 | 486 | **486** | 325 | 1.50 |
| 15 | forest | 581 | 531 | 487 | **487** | 468 | 1.04 |
| 16 | moonlit-greenhouse | 648 | 563 | 496 | **496** | 339 | 1.46 |
| 17 | waves | 661 | 551 | 498 | **498** | 523 | 0.95 |
| 18 | rainbow-terraces | 515 | 515 | 499 | **499** | 524 | 0.95 |
| 19 | nimbus-veil | 533 | 525 | 507 | **507** | 534 | 0.95 |
| 20 | painted-ages | 627 | 522 | 514 | **514** | 538 | 0.96 |
| 21 | nebula-flow | 769 | 654 | 524 | **524** | 573 | 0.91 |
| 22 | high-coast | 566 | 539 | 529 | **529** | 387 | 1.37 |
| 23 | fall | 604 | 550 | 556 | **550** | 549 | 1.00 |
| 24 | golden-forest | 618 | 580 | 556 | **556** | 573 | 0.97 |
| 25 | stellar-velocity | 717 | 639 | 577 | **577** | 628 | 0.92 |
| 26 | winter | 715 | 649 | 577 | **577** | 613 | 0.94 |
| 27 | pyrestorm | 751 | 642 | 580 | **580** | 607 | 0.96 |
| 28 | rainbark | 650 | 618 | 583 | **583** | 606 | 0.96 |
| 29 | galaxy | 719 | 647 | 591 | **591** | 672 | 0.88 |
| 30 | stillwater | 746 | 667 | 605 | **605** | 626 | 0.97 |
| 31 | void-ember | 978 | 756 | 620 | **620** | 637 | 0.97 |
| 32 | sunbraid | 748 | 691 | 648 | **648** | 337 | 1.92 |
| 33 | cosmic-noir | 845 | 777 | 654 | **654** | 735 | 0.89 |
| 34 | starlight | 1055 | 788 | 655 | **655** | 725 | 0.90 |
| 35 | supernova | 941 | 830 | 657 | **657** | 744 | 0.88 |
| 36 | black-hole | 716 | 685 | 682 | **682** | 1137 | 0.60 |
| 37 | koi-pond | 821 | 728 | 704 | **704** | 732 | 0.96 |
| 38 | synthwave-sunset | 802 | 759 | 712 | **712** | 761 | 0.93 |
| 39 | ocean | 728 | 748 | 713 | **713** | 736 | 0.97 |
| 40 | sunset | 818 | 783 | 735 | **735** | 733 | 1.00 |
| 41 | ice-temple | 906 | 840 | 748 | **748** | 768 | 0.97 |
| 42 | gold-helix | 789 | 803 | 786 | **786** | 820 | 0.96 |
| 43 | halcyon-apex | 892 | 838 | 797 | **797** | 804 | 0.99 |
| 44 | voltage-storm | 1066 | 912 | 831 | **831** | 870 | 0.95 |
| 45 | vesper-chrysalis | 835 | 840 | 862 | **835** | 871 | 0.96 |
| 46 | geode | 1053 | 958 | 849 | **849** | 878 | 0.97 |
| 47 | shifting-sands | 960 | 953 | 857 | **857** | 897 | 0.96 |
| 48 | himalayan-peak | 884 | 879 | 868 | **868** | 864 | 1.00 |
| 49 | cinder-drift | 1040 | 898 | 871 | **871** | 905 | 0.96 |
| 50 | lunara | 920 | 906 | 888 | **888** | 913 | 0.97 |
| 51 | neon-dusk | 963 | 944 | 904 | **904** | 920 | 0.98 |
| 52 | aurora | 943 | 932 | 911 | **911** | 941 | 0.97 |
| 53 | solar-eclipse | 1131 | 1078 | 929 | **929** | 1098 | 0.85 |
| 54 | wolfhour | 1062 | 1042 | 977 | **977** | 1046 | 0.93 |
| 55 | serenity-warp | 1053 | 1027 | 977 | **977** | 1027 | 0.95 |
| 56 | aether-tides | 1019 | 983 | 987 | **983** | 1077 | 0.91 |
| 57 | astral-weave | 1069 | 1047 | 1030 | **1030** | 1115 | 0.92 |
| 58 | tornado | 1145 | 1075 | 1055 | **1055** | 1103 | 0.96 |
| 59 | chromatic-impasto | 1106 | 1073 | 1060 | **1060** | 1149 | 0.92 |
| 60 | chromadelic-highway | 1087 | 1109 | 1119 | **1087** | 1175 | 0.92 |
| 61 | parhelion | 1191 | 1171 | 1136 | **1136** | 1161 | 0.98 |
| 62 | stellar-drift | 1191 | 1183 | 1172 | **1172** | 1226 | 0.96 |
| 63 | blood-moon | 2784 | 2180 | 1988 | **1988** | 2049 | 0.97 |

"Against the baseline" is this run's worst window over §5's median. `gold-helix` is the name §4
gives one theme.

### 15c. Open, found on the way

None of these is from a change the pass made.

- **Kaleidosonic at Low can freeze as it takes over.** In the bench, uncapped, the page froze (frames
  and timers both) at the moment the theme before it was retired and Kaleidosonic ran alone: in 2 of
  14 Low cells on main's own build before the theme's change, 5 of 29 with it, never at another tier.
  The renderer does not crash and the console stays empty. Cause not found; whether a player can meet
  it is not known. Its record has the runs. It may be §13's freeze after a load, met more often here.
- **A 240 Hz cell that reads about 32 fps from start to end** was seen once (Kaleidosonic, main), cause
  unknown; its repeat ran at 240.
- **Neon District is now the lowest theme at 410**, with Spring and Grainfields within 4 fps of it: a
  round that reads 3 % low would put any of them under the bar. The pass did not touch Neon District
  (432 at the baseline).

### 15d. Where the pass's data is

`C:\Users\olovm\bench-runs\theme-fleet-2026-12\`: `opt\<theme>\` (each theme's patches, captures and
probe output), `bench-out\opt-*` (every cell), `plans\opt-*.json`, `logs\drive-opt-*.log`,
`logs\nvidia-smi-1s-day3.csv` and `-day4.csv`, the builds under `builds\` (`main-59bd3d4da`,
`main-dac229cac`, `main-61e78d6cf`, `main-f96c5c8fc` and each theme's own), and the before and after
shots beside the fleet's in `bench-out\perf-lidopen-high-vsync\shots\`
(`<theme>.{rest,storm}.opt-{before,after}.jpg`).
