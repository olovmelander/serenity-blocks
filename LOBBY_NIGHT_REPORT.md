# Serenity Blocks · Multiplayer lobby and performance

27 December 2026 23:43:24 to 28 December 2026 09:00:00 CET, Europe/Stockholm.
The [journal](LOBBY_NIGHT.md) records the first observation, commands, failed
experiments, intermediate commits and recovery procedure. The earlier
[full game audit](OVERNIGHT_AUDIT.md) and [second pass](SECOND_PASS_REPORT.md)
retain their original scope and deadlines.

**Verdict.** The simulated result and roster checks passed.
Online entry is safer under graphics load. Severe stalls remain reproducible
on the software GPU. Native hardware and live Steam sign-off are outstanding.
No art, effects, quality settings or simulation speed were reduced.
The [verification record](LOBBY_NIGHT.md) includes the complete suite runs,
isolated reruns and time limits. Timing failures under load remain visible.

## Git and recovery

The 11 requested commits moved only
[the GitHub task branch](https://github.com/olovmelander/serenity-blocks/tree/codex/serenity-overnight-2026-12-27)
from `8293d8b` to `2980240d6178c1595e27ebddf960d8b229338d67`. That full
SHA is this follow-up's clean starting point. Main stayed at
`07adf67062f663e7f3c50d79a8511f5ea3a1430a`. Later commits are local.
Last game behavior change `4379a97637acafd4b5859d6b8b6c92be25f519b8`.
`63ff76e` tightened the ESLint limit. Final source and gate checks ran
on `e41901b565fbd76ba1247a8d500e2291c4cdd474`. This shortened two
comments and tightened the architecture limits. Both esbuild transforms
were identical. `7a73b2a76e23d4eba6857262fc6d98c235a136bb` changes only
the Ice Temple test. To recover, inspect the current
branch and both diffs before touching the checkout. The handoff includes
a relative Git bundle, exact final SHA, checksums and extra QA tools.

```bash
git status --short --branch
git log -8 --oneline
git diff --cached
git diff
git diff --stat 2980240 HEAD
```

## Findings and changes

Commit IDs group related fixes. Use `git show --stat <id>` for the files
and regression tests in a given fix. See the journal for reproduction steps.

| Priority | Cause and player impact | Fix, evidence and local commits |
| --- | --- | --- |
| P0 | A stalled countdown could award a duel to the host while the other player elected a new host. Queued heartbeats sometimes arrived just before the overdue monitor. | Account for delayed rendering and fresh contact per seat in session-time.js, presence.js and host-migration.js. Retain normal silence and departure limits. online-session-departures includes 17 s blocks and repeated stalls. `784c933` `617ca84` `483c279` `7bfac44` `6d08f7f` `812eb27` |
| P0 | A late public lobby response could advertise a private room or miss an early countdown. | Register listeners before replies, scope metadata, announcements and Steam transitions to the current session. OnlineMultiplayerMode.js, lobby-entry.js, join-handshake.js. lobby-type and session tests. `62bb11a` `4a5f797` `9ab25a8` |
| P1 | WebGPU work backed up ahead of synchronous WebGL calls. A failure trace spent 54.789 s in Phaser context creation. Hidden warm themes sometimes rebuilt themselves. | Limit outstanding submissions, drain long backlogs, recognize skipped draws and keep the readiness timeout through the next frame. theme-submission.js, theme-manager.js, base-theme.js and async-render-pipelines.js. theme-render-verification and real hidden tabs. `26342a2` `7c29697` `f5723b1` `28ac6ff` `bb8322e` |
| P1 | Match entry and every rematch built a new renderer. First use could still stall for shaders. | Warm six programs before admission, sleep one renderer between rounds, recreate scenes, retire on exit. Defer unused compression queries in Phaser 4.2.1. online-match-board.js, game-boot.js, online-board-renderer and phaser-game-boot. `cbce541` `9012855` `dace11e` |
| P1 | Fast startup chose Forest before the saved theme resolved. Steam search, invitations and audio could serialize unrelated work. | Resolve the chosen world, overlap listing and fade-in, queue invites during countdown and victory, stop polling on exit. main.js, GameModeManager.js, steam-invite-manager.js and lobby-browser.js. 26/26 correct theme entries, delayed search and invite tests. `c2026dd` `f0de188` `276cab8` `eea3f8e` `14f6f25` `6c7ed98` |
| P1 | A dead board consumed the recovery cooldown without sending. An opponent preview could show the next lock ahead of the visible board. A failed canvas could stop all tiles. | Reserve cooldown on accepted requests. Use one sample for preview, piece and grid. Retry missing contexts and retain held seats. peer-board-agreement.js, OnlineMultiplayerMode.js and opponent-watch-manager.js. Peer agreement, render frame and HUD tests. `c414b73` `0eaddfa` `e099410` `f8d1799` `d048907` |
| P1 | Returning hosts saw stale actions. Long names, chat or a previous result could cover controls or take focus. | Refresh roles, scope focus and portrait callbacks, keep waiting-room and result actions reachable. lobby-waiting-room.js, match-results-modal.js and keystone-multiplayer.css. 68 layout and role checks, including reduced motion. `9dd271f` `bff9954` `6364e02` `004e245` `cd9f822` |
| P1–P2 | Chat, copies and avatars outlived their rooms. Duplicate IPC lost cache updates. | Bound history, restore it once, isolate drafts, confirm successful clipboard writes and coalesce portraits. online-chat.js, chat-history.js, steam-service.js. 138,412 simulated portrait replies with storage and IPC failures. `fef90f6` `e3e2fcb` `a90cf3c` `2035203` `0577cb8` |
| P1–P2 | Context restore left invalid resources or restarted unrelated layers. Empty draws and repeated uploads competed with the board. | Isolate context recovery, park empty passes, release shaders and upload only changed attributes. renderer.js and Phaser frame-rate-policy.js. shared-renderer-restore and forced loss tests. `80700c3` `d477c5a` `822722d` `c0cd09c` `c854549` `9bb614f` `0bd45d6` |
| P2–P3 | Preview copies, repeated garbage colour work, redundant hidden-cell scans and stale empty queues. | Reuse unchanged slots and visible lists, compare queue content, preserve the blind snapshot contract. 100,000 seeded comparisons. `bc618ac` `11fa922` `8abd3cc` `621510f` `bc78807` `a3ffb2e` `4379a97` |
| P2 | An ended or incomplete match could look like a successful soak. | Require a live match, full roster and measured menu entry in scripts/mp-soak.mjs. Bind QA controls to the active session. `564ec15` `c92a871` `afc31b4` |
| P2 | Vitest tried deep comparisons on negated geometry identity checks and an existing test timed out after 31.46 seconds under load. | Use Object.is to compare identity directly in ice-temple-architecture-session.test.js. Keep all byte checks, verify five fresh arrays and retain the same 30 s limit. 128 focused tests passed. The affected check took 497 ms. `7a73b2a` |

## Measurements

Linux x86-64 on AMD EPYC 9V45, four CPU equivalents across IDs 0–4,
16 GiB limit. Node 24.22.3, Chromium 156 and software Vulkan/SwiftShader.
Measurements are scoped to each experiment. No physical GPU timing or
desktop 400 FPS claim. The journal includes both noisy and slower runs.

- **Theme entry.** With a synthetic 30 s Steam search, the mean time to
  usable Create dropped from 50.74 to 18.48 s (−63.6%, two cold runs per
  arm). On track changes audio wait fell from 4,639 to 2,591 ms (−44.1%).
  Median usable lobby moved from 11,485 to 9,942 ms (−13.4%, overlapping
  ranges). Local silent PCM, High at 960×540, no change to fade duration.
  Four cold Neon District trials per arm with deferred format discovery
  still showed a slower median total entry of 15,172 vs 12,709 ms.
- **Full theme.** Two independent Chromium processes with a local relay,
  Forest High at 1280×720 DPR 1, match seed 517564 and bad Wi-Fi seed
  35122. Serial, direct and simultaneous entries, 30 s of play. Trials
  F, G and H each completed 12/12 matches with 384/384 applied inputs.
  Trial H at bb8322e had a median/p95 usable list time of 16.78/23.61 s.
  Median peak entry task 2.76 s. Worst live task 9.55 s, frame gap
  12.32 s and queue wait 26.94 s. Trial G was faster on several metrics.
  On the last simultaneous two-client run during the full suite, both
  stayed connected, 32/32 inputs applied and resync took 474 ms. Median
  listing time 29.42 s, longest frame gap 21.40 s, maximum queue wait
  29.27 s. Only four sampled frames at the median. These numbers reflect
  severe contention. Avoid inferring precise native GPU costs.
- **Graphics.** Six particle systems, 720×405, 360 frames, same 2,160
  draws. Buffer uploads 4,336 → 2,186 (−49.6%), all 13 image digests
  equal. An independent pass recovered 17/17 context losses. Hidden-tab
  readiness previously remained pending beyond 3,850 ms on a 3 s budget.
  Now 3,002–3,004 ms hidden, 1–3 ms visible in the controlled test.
- **Boards.** Seven opponents, 600 simulated frames, 28 packet drops and
  10 duplicates. Inconsistent preview observations fell from 917 of
  4,200 to zero. A separate local test found three stale pieces on empty
  rematch entry, now zero. Across 2,401 updates, opponent list allocations dropped
  from 2,401 to 6 and preview copies from 2,541 to 42. All 80 active images
  matched. The seven-opponent preview check saved 0.465 µs per group
  in an isolated Node test. This is a small fraction of a frame.
- **Rematch setup.** A separate Phaser board, 400×800 DPR 1, 60 cap,
  one CPU, three runs per build in ABBAAB order. Each run created 41
  fresh scenes and exited during effects. Median preparation plus first
  creation **rose** from 210.9 to 267.6 ms. Warming the candidate before
  admission took 93.4 ms at the median. In 120 subsequent setups per
  build, 41 Phaser games per run became one and all 12 captured images
  matched. No GL errors, active rematch loops after exit or residual
  canvases. Post-cleanup counts were 25 nodes and four listeners in both.

| Rematch creation | 2980240 | 4379a97 | Difference |
| --- | ---: | ---: | ---: |
| Mean | 29.45 ms | 6.80 ms | −22.65 ms (−76.9%) |
| Median | 21.95 ms | 2.75 ms | −19.20 ms (−87.5%) |
| p95 | 58.8 ms | 9.2 ms | −49.6 ms (−84.4%) |
| p99 | 246.8 ms | 113.5 ms | −133.3 ms (−54.0%) |
| Over 50 ms | 8 | 2 | −6 (−75%) |

**Input and pacing.** Production builds 2980240 and bff9954. Four runs
each, ABBA then BAAB, 12 s warm-up, 48 s measured, seed 20261227.
High, 640×360 window, 400×800 board, 60 FPS cap. The test suspends
the background on both builds to isolate the board. Seeded timing
jitter of ±59 ms distributes keys across frames. Both recorded 648/648
trusted inputs with the expected move or lock at the first post-render.
Event-to-post-render median/p95/p99/max in ms was 9.0/15.5/20.8/31.4
and 8.6/15.5/20.2/37.3. Physical display latency remains unmeasured.

| Median across runs | 2980240 | bff9954 |
| --- | ---: | ---: |
| Average FPS | 59.940 | 59.961 |
| 1% / 0.1% low FPS | 39.48 / 23.10 | 39.92 / 24.98 |
| Median / p95 / p99 frame ms | 16.7 / 17.35 / 19.50 | 16.7 / 17.20 / 18.95 |
| Frames over 33 / 50 / 100 ms | 3.5 / 1 / 0 | 5.5 / 0 / 0 |
| Browser task time | 5,068 ms | 4,518 ms |
| Draw calls per frame | 1.132 | 1.134 |
| Heap change / browser PSS | +1.08 / 580 MiB | +4.21 / 579.5 MiB |

Only the browser task time had disjoint ranges (4,886–5,358 and
4,317–4,874 ms, median change −551 ms or −10.86%). FPS, memory and
key timing results overlap. For all deltas see pairedstrict63.log.

## Online and release evidence

- **Browser rematches.** Two players plus a spectator in one Chromium
  process. 800×480, mock transport, background suspended, bad Wi-Fi
  seed 35122, first game 517564. 42 rounds, 41 forced finishes followed
  by host rematch. With opposite hour-long clock steps and restorations,
  all 84 standings refreshes completed (median 374 ms, max 1,167 ms).
  All 86 drops matched their cell pattern on the opposing board and
  spectator canvas. 415 packets dropped, 32 duplicated, 237 reordered.
  All 98 rejections were stale nonces or delayed or duplicated sequences.
  No page errors. From round 2 to 42 browser PSS went from 1,510 to
  1,330 MiB (peak 1,591). Post-GC heaps changed by +1.41, +0.88 and
  −0.23 MiB. No listener growth. Spectator DOM varied by 43 nodes,
  repeatedly returning to baseline.
- **Board latency.** From keydown to the remote canvas draw, host to
  peer median/p95 784/1,469 ms, peer to host 769/1,104 ms. Once the
  grid reached the HUD, draws took 3.3/6.4 ms at the median. In eight
  clean rounds the peer command reached the host in 3.1 ms, yet the
  first changed host snapshot took 620.3 ms from the key. Frame gaps
  near one second appeared even with a responsive timer. See latency63.txt
  and latency-local63.txt. These timestamps end at draw submission.
- **Compatibility.** Mixed 2980240 and candidate clients, both host
  directions and encodings. 48 simulated games including 32 rematches,
  192/192 results agreed. The blind restore optimization matched all
  100,000 seeded comparisons. The source pin was updated in 621510f.
  Rule fixtures and compatibility version 19 remain unchanged.
  Electron 44.9.3 under Xvfb with synthetic IPC delivered all 3,072
  accelerated and 256 real-time samples per encoding through preload.
- **Limits of replay.** One strict cross-version comparison failed.
  21/22 cases matched. At seed 1630 on Wi-Fi 1001, P2 recovered
  1,840 ms sooner after respawning thanks to c414b73. Subsequent
  bot inputs changed and one winner differed across builds. Within
  each run every client agreed. In 3,871 same-tick observations,
  active queue fields agreed, 573 unused fields compared zero to absent.
  There were also 20 owner samples one piece apart, two eliminated
  row discrepancies and four remote death-count differences. Keep
  these on the live-play risk list even when the result is unanimous.
- **Network suite on e41901b.** 17 attack offsets, 20 partition cases
  including the original seven, 84 host migrations and 17 archived cases
  passed. The larger matrix played 86 matches with 50 rematches and
  237,496 applied inputs. All 410 result views (28 spectator) agreed.
  623 of 623 resyncs completed under 56,902 drops, 18,411 duplicates
  and 53,798 reorders. No exhausted retries, illegal inputs, failed sends,
  decode errors or timers left after drain. All 996 deciding views were
  correct. 530 underlying actor grids had moved by confirmation. The
  separate 42-game sweep included 274 recovery holds, p50/p95/max
  416/912/1,648 ms. Three games had holds of at least one second.
- **Production screens.** Online Versus stayed unavailable without
  Steam, even with test flags and a stored QA preference. Keyboard play
  worked with gamepad permission denied and allowed. Fullscreen, cursor
  sleep, map resizing and 52 high-DPI sizes passed. Single Player and
  Infinity each passed 18 active-theme HUD sizes on three CPUs. Both
  had failed 45 s screenshot timeouts on one CPU after a Forest WebGPU
  initialization timeout and fallback. The game used its existing
  settings. These geometry probes select Minimal at 0.5 scale in both
  runs. The separate multiplayer theme checks use High at full scale.
  The slow music manifest retry was still pending at the one-core check.
  Its log showed 63 tracks about 120 ms later. The same probe on three
  CPUs passed. Offline recovery and absent or denied audio devices passed
  on the first attempt. The probes used silent audio.
- **Mode changes.** In production, the keyboard loop visited Single
  Player, Infinity, Serenity, Local Versus and Single Player, including
  pause, resume, guide controls, hard drops and returns to menu. No
  browser exceptions. The hit-stop resume check passed separately.
- **Stress.** 512 input cycles, simulated pad and keyboard stalls, 20,000
  Stillfall HUD cycles. 100,000 save steps with 300,470 edits and 60,125
  injected storage faults across two to 20 owners. No failed save checks.
  The final 576 production timing replays matched the earlier sweep,
  including tape and run hashes, across 30, 60, 144, 240, 400 Hz and
  bursts. Eight seeds, four levels, 1,200 simulated
  seconds each. Reference locks 181,131 solo, 87,995 four-player local,
  182,520 Infinity. This measures simulation parity, independent of FPS.
- **Automated coverage.** The full Vitest suite exercises core rules,
  simulation, teams, bots, Infinity Last Man Standing, multiplayer,
  effects, settings, saves, input, menus, Odyssey and other modes.
  See the test file list in the kit for scope. Unit tests
  of chapter logic do not establish end-to-end campaign or GPU coverage.
- **Release.** Production Vite build 1 m 16 s, 2,475 modules and 1,215
  files (589 MiB). Boot, artifact and IP gates passed. Static entry
  3 chunks / 12 KB and main 4 / 1,394 KB. Vite still warns about mixed
  imports and chunks over 1,700 kB. Type checking, 250-file type coverage,
  architecture, module boundaries (2,674 modules, 10,167 links), theme
  lifecycle, palette and dev release checks passed. The budget gate
  passed its logic and structure checks. Its idle comparison skipped
  because no steady-state baseline is committed.
- **Known failures.** The strict store check needs an AppID and privacy
  contact. The source lint limit passed at 266, down from 286. Plain
  ESLint still reports 266 errors and 2,784 warnings. No rules disabled.
  The production dependency audit was clean. The full audit has eight
  moderate findings and one high in the build tree. No signed package,
  hardware GPU timing, live Steam or physical controller verification.

## Regression status

The final four-worker run finished at 08:54:57 CET in 1,177.13 s.
**33,358 passed, one failed, three skipped** in 1,727 files. All 3,111
multiplayer cases in 196 files and all 689 cases in the 38 changed files
passed. The pushed baseline passed 33,145 with the same skips in 1,715
files. All previous files remain, with 214 more cases in total.

The three-worker run had timed out on Ice Temple. After `7a73b2a` that
test took 424 ms in the full rerun. Under concurrent stress the Rainbark
canopy guard took 262.25 ms against its 250 ms limit. The suite exited
with status 1. All 33 Rainbark cases passed in three isolated runs with
the same threshold. Recorded test times were 104, 157 and 126 ms for the
affected case. A separate joint rerun passed all 35 cases, with Rainbark
at 87 ms and Ice Temple at 246 ms. See the [journal](LOBBY_NIGHT.md)
for the commands and repeated measurements. The three pre-existing
skips cover two Three r186 fallback checks and the Crystal Cave
Minimal composite. No tests were removed or newly skipped.

## Reproduce and recover

From the checkout use Node 24, project dependencies and a disposable
profile. The recovery kit README contains the exact CPU, render, profile,
network and comparison commands, including the failing comparisons.
The journal lists earlier fixtures and build IDs. Inspect existing work
first and check out the local task branch only in a clean worktree.

```bash
npm test -- --maxWorkers=3 --no-cache --reporter=verbose
taskset -c 0,1,3,4 npm test -- --maxWorkers=4 --no-cache --reporter=verbose
taskset -c 2 node_modules/.bin/vitest run --maxWorkers=1 --no-cache --reporter=verbose tests/unit/rainbark-bake.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run audit:theme-lifecycle
npm run check:boundaries
npm run lint:ci
npm run perf:budgets:gate
npm run check:release-gates
npm run build
npm run check:pages-artifact
npm run check:ip-strings
npm audit --omit=dev --audit-level=high
```

For the known failures, run each separately.

```bash
npm run lint
npm audit --audit-level=high
SERENITY_RELEASE=1 npm run check:release-gates
```

On a physical GPU with Playwright available, run `npm run dev` and use
a second terminal. Repeat cold and warm runs with the same profile.
Match GPU driver, power state, cap, window and resolution. Repeat with
`--players=8` and inspect the raw input, frame and network records.

```bash
node scripts/mp-soak.mjs --menu --players=2 --seconds=30 --seed=517564 --probeResync --impair="netImpair=badwifi&netSeed=35122" --out=artifacts/mp-soak/room
node scripts/mp-soak.mjs --report=artifacts/mp-soak/room
```

## Remaining priorities

1. **Store blocker.** Supply the actual Steam AppID and privacy contact.
   Verify a signed package and repeat the strict release check.
2. **P1.** Follow [two-machine Steam validation](docs/TWO_MACHINE_STEAM_VALIDATION.md).
   Track input, host processing, snapshot, delivery and display times with
   independent clocks. Include disconnects during clears, result retries,
   held seats and repeated rematches. Inspect transient board differences.
3. **P1.** Trace Forest and Neon District on native WebGPU and WebGL.
   Separate compilation, GPU queues, blocking WebGL calls, missed animation
   frames and the 500 ms fallback in startStateSyncLoop. Repeat context
   loss, resize and fullscreen transitions. Preserve all effects.
4. **P2.** Run `npm run dev:electron` with physical controllers and test
   reconnects, simultaneous controls, focus, remapping and audio recovery.
   Run `npm run validate:odyssey:webgpu` and `npm run perf:odyssey:nightly`
   on target hardware. Capture steady-state baselines. Review build-tool
   advisories and reduce the remaining source lint backlog.
