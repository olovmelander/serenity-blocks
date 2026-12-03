# Theme fleet against 240 fps on High: the baseline (2026-12-03)

The performance of all 63 themes, measured and recorded, with no code changed. Optimization comes
later, with these results as its foundation; the queue for it is in
[THEME_FLEET_240_HANDOVER_2026-12.md](THEME_FLEET_240_HANDOVER_2026-12.md). The October record
[THEME_FLEET_240_2026-10.md](THEME_FLEET_240_2026-10.md) is the reference for the instrument and for
what the November overhauls cost.

The target the optimization works toward: **240 fps on High on this laptop, the other tiers aligned to
it, without losing any theme's look or effects.**

This session ran on 2026-12-03 from 12:40 to about 17:40 and covered steps 0-3. Tiers (step 4), the
theme-own states (step 5, prepared and ready) and the profiles (step 6) are for the next session; the
handover says how to resume.

## 1. Outcome

Targets at High, pass or fail per theme (§5-§8):

| Target | Pass | Notes |
|---|---:|---|
| ≥ 240 fps uncapped in the worst window (average) | **63/63** | lowest: Thermal Bloom 258, Grainfields 284, Fluid Dreams 285 |
| 240 frame by frame: under 0.5 % of frames over 4.17 ms in every window (uncapped stand-in for a 240 Hz panel) | **11/63** | 22 themes at 1 % or more; worst Fluid Dreams 19.6 %, Thermal Bloom 18.0 % |
| At the panel's cadence (178 fps, lid closed): under 0.5 % late frames in every window | **61/63** | over: sunset 2.36 %, murmuration 0.56 % |
| Loads no worse than 2026-10-29 (0.75 s cold, 0.52 s warm to shown) and no switch frame over 100 ms | **26/63** | medians 0.79 s cold, 0.47 s warm; 35 over cold, 23 over warm, 0 with a frame over 100 ms |
| Tiers aligned and at 240 | not measured | §9: next session; the code audit lists what to expect |

**The worst ten at High** (worst window, uncapped, median of the quiet runs): Thermal Bloom 258 fps,
Grainfields 284, Fluid Dreams 285, Verdant Hills 307, Kaleidosonic 325, Summer 332, Sunbraid 337,
Moonlit Greenhouse 339, Sunfall 346, Spring 351. All are GPU-bound.

**What November cost** (interleaved A/B against `ed2c3ee5`, apart from the power mode): twelve themes
14-31 % slower in their worst window (Fluid Dreams 410 → 285, Luminous Tides 640 → 456, Sunbraid 437 →
337, Waves 676 → 523, Sunset 919 → 733, …), four faster (Cosmic Noir 424 → 735, Blood Moon, Crystal
Cave, Koi Pond at rest), the rest within 10 %. The power mode is worth more than that: the same October
code runs a median 1.35× faster in today's Performance mode than in October's Balanced run.

**Throttling**: once, 6-7 s of software thermal slowdown in one cell (Kaleidosonic, step 1 run 1), which
was re-measured at once; otherwise the uncapped cells sat at the 175 W power cap, as expected.

**Blocked or left out**: five cells of about 370 hung after the load and were retried (§13; cause open); tiers,
theme-own states and profiles did not fit in the session (handover §3); 240 Hz on screen cannot be
judged with the lid closed (§2; handover §4).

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
  38.5 ms, Stillwater 36.6 ms, Painted Ages 35.3 ms. Murmuration and Chiral Gold run storm 1 10-11 %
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
| 42 | chiral-gold | 820 | 830 | 0.57 % | 2.80 | run1 674, run2 820 | 22 % | pass | 835 | 0.98 |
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
| chiral-gold | 835 -> 820 | 0.98 | 835 -> 830 | 0.99 | 0.02 | fleets | ref 835 |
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
| chiral-gold | 179 | 0.00 / 0.00 / 0.35 | 6.8 / 6.8 / 21.6 |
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
| chiral-gold | 0.69 | 17 | 0 | 0.52 | 12 | 0 | warm |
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

## 9. Graphics tiers (step 4): not measured yet

The tier matrix (Minimal, Low, Medium, Ultra and Extreme against a High run from the same session, with
`tier-matrix.mjs`) did not fit in this session; it is the first run of the next one (handover §3).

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

The measured matrix will show which of these cost frame time.

## 10. Theme-own states (step 5): prepared, not measured yet

Prepared, not run (handover §3). Each theme's doc and code were read for the moods, hours, weather,
visitors and happenings the storm does not reach, and for a way to force the heaviest of them in a
running world (`tools/step5-{A,B,C}.md`, one block per theme with file:line).

- **Every theme's heaviest own state can be forced without a code change**, from `--eval-file` with the
  world's own hold methods or a clock seek (`tools/own/<theme>.js`). Parhelion alone holds its state
  from URL parameters (`parhelionHour=1.5,parhelionAir=crystal`). The `<id>Time=` URL parameters cannot
  be used: they freeze the simulation, and every storm reaction with it.
- **Not covered** (no live way in): Chiral Gold's music reaction (needs audio playing), Himalayan Peak's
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
  Bioluminescence, Chiral Gold, Cinder Drift, Crystal Cave, Black Hole's moods, Chromadelic Highway's
  sectors, Himalayan Peak, Ice Temple, Koi Pond, Lunara, Moonlit Greenhouse.
- **Ocean draws its sea state and visit schedule at random per session**; its forced cell (a blue-whale
  visit) is the reliable comparison.

## 11. Where the time goes (step 6)

The profiles of step 6 (per-pass GPU time, cost census, CPU profiles) did not fit in this session;
they are §3 of the handover. What the fleet cells already show is below. Each line is **suspected**
until a profile measures it.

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

## 13. Instrument notes

- **Cells that hang after the load.** Five cells of about 370 stopped right after a complete load
  (pipelines built, frames presented, `full` reached): the one-line `--eval-file` got no answer from the
  page in 60 s and the cell ended with `exec-timeout`. Void Ember and Fluid Dreams and Parhelion on
  `ed2c3ee5`, Shifting Sands twice on main. Nothing in the console, no long task before it, no driver
  reset in the Windows event log, no Electron process left behind. Every retry passed. Whether the page
  froze (a player would feel that) or only the eval call did is open: the probe is the first item of
  the handover §3.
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

The reports under `reports/theme-fleet-bench/2026-12-03-perf-lidclosed-*` hold each run's `meta.json`
(commit, step, windows, conditions, the raw path), `summary.json` (per theme, with the GPU temperature,
power, throttle seconds and foreign load during the cell) and `table.md`.
