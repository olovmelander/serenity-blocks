# Serenity Blocks · preflight · 28–29 December 2026

Started 2026-12-28 19:34 CET. Finish by **2026-12-29 08:00:00 +01:00**
in Europe/Stockholm (07:00 UTC), earlier if complete. This is a new
session. Earlier overnight logs and their deadlines remain historical.

## What changed for players

The most important fixes protect progress and let a player get back to
a match. In a simulated Steam session an old delete could erase a newer
file. Switching accounts could also expose the wrong queued operation
or the previous player's stats. Pending work now belongs to a specific
account and file (d3bdd21, adaa01f, 041a498). The tests used disposable
storage with the real handlers. No live Steam saves were touched.

- **Online play.** A retry no longer erases a confirmed input boundary.
  A completed request cannot freeze the same player a second time.
  In the failing eight-seat run, one interruption fell from 1,856 to
  1,072 ms, a 42% reduction in that case (5c97c37, 7f6e072). A failed draw on one
  opponent now leaves other boards updating and can recover (5df15af).
- **Rounds and modes.** Fixed timed ties and double-counted totals in
  shared local match logic (0fe4904, 243e4b4). Leaving an Odyssey duel
  can cancel an unfinished opponent load (340d953). Checkpoint replay
  state no longer hides cells in the next normal game (25b143a).
- **Touch and displays.** Scrolling the warning no longer dismisses it.
  Short landscape screens keep the Settings tabs usable. Forest covers
  the screen during rotation and the preview tiles stay inside the
  queue. Verified 24 of 24 preview cases, previously zero (8efd4c7,
  2a7634d, ec8394d, dc806e6). Desktop borderless uses the primary
  work area, including its offset (31cadfe).
- **Speed.** Bot planning used 14.3% less median CPU with 1,488 matching
  choices (67b5d1a). Rebuilding outlines for a grouped stack took 198
  instead of 577 microseconds, down 65.6% (56b56e1). All 500 sampled
  Phaser command buffers matched. These are isolated costs. The
  median time to show a remote move changed from 107.7 to 105.8 ms and varied with
  run order. No reliable overall frame-rate or lobby gain established.

## Verification and release limits

**33,630 tests passed, zero failed, three conditional skips.**
All 3,649 checks in the 233-file multiplayer group passed without
skips. The recovery kit lists results by test file.
The two tests for older Three.js bindings and the High-only shader
test on Minimal are the same conditional skips as at the start.

| Evidence | Coverage |
|---|---|
| Serialized mock multiplayer | All 20 partitions, 84 election variants, 192 mixed-version results and 410 impaired-link result views agreed. All 996 displayed deciding boards matched. |
| Virtual endurance | 500 rematches with host migration, 1,000 disconnects, 3,000 matching result views. Also 1,000 mode starts and 500 theme switches with simulated dependencies and teardown checks. |
| Deterministic gameplay | 1,646,088 placements across 52 seeds and six rates from 30 to 400 FPS in solo, Infinity and four-player local play. Matched the starting revision. |
| Production browser | Single Player, Infinity, Serenity, Local Versus, restart, phone intro and rotation. Separate development tests used independent Chromium clients and an impaired mock network. |
| Automated mode checks | Odyssey, Stillfall, Sukha Sessions, team and last-player rules, bots, menus, replay, gamepad handling and audio logic. Hardware and full campaign playthroughs remain open. |
| Release tooling | Web build, Pages artifact, local unsigned Linux package, native symbol loading, types, boundaries and both dependency audits passed. Nine development advisories reduced to zero. |

**Before a public release, in priority order**

1. Investigate the 29 active input holds over one second that remain
   in 60 simulated games. The worst was 1.84 s. Confirm the ordered
   transport and capture delays with two live Steam clients. Keep the
   safety checks that stop late input moving the wrong piece.
2. Repeat cold launches and lobby entry on native graphics. One
   software-rendered Electron run recovered from a GPU process exit.
   The worker now rejects such trials (380aabc). The menu appeared
   earlier in a small software test, while the subsequent list took
   longer. Hardware FPS remains unmeasured. Keep the same effects and settings.
3. Exercise real controllers, phone browsers and account switching.
   The store build needs the release Steam AppID and privacy contact.
   Review the remaining source lint debt, 56 errors and 2,773 warnings.
   The stricter CI ceiling passes. No rules disabled.

On the gaming PC use Node 24 LTS (24.15+), run `npm ci` in a fresh
checkout of this branch, then `node scripts/native-bench.mjs`.
See [the benchmark guide](docs/NATIVE_BENCH.md) for controlled runs,
the multiplayer command and interpretation.

**Local handoff** · `codex/serenity-preflight-2026-12-28` from
6cf8def240cc2ccb824608b3122109063509dbfd. Final game code dc806e6,
last engineering change 380aabc, suite checkpoint ec6076a. The report
commit is listed by `git log -1 --oneline` and in FINAL-GIT.txt in
the kit. The kit contains a verified incremental Git bundle, recovery
instructions and compact evidence. Main, GitHub and Pages were left
unchanged. No failed checkpoints or work in progress.

## Starting point and chronological log

The next actions below describe work at each checkpoint. The release
limits above supersede earlier interim findings.

- Clean working tree and index on codex/serenity-overnight-2026-12-27
  at 82b3f9c4, same tree as the merged main. No user edits or untracked
  files. Read AGENTS.md, architecture index and prior reports.
- Fresh local branch codex/serenity-preflight-2026-12-28 from origin/main
  6cf8def240cc2ccb824608b3122109063509dbfd. Leave the published site and
  main alone. Commit only scoped, reviewed changes here.
- Start with MULTIPLAYER_STABILITY.md and the matching QA kit. Node
  24.22.3, four CPU equivalents, Chromium software graphics. Use disposable
  profiles. Live Steam, native GPU and controller tests need hardware.
- On interruption, inspect log, branch, status and both diffs. The latest
  verified commits are in Git. Scratch work in /workspace/scratch/sb-flight-28.

## Coverage plan

1. Reproduce the long input holds, trace delivery and safe capture.
   Recheck partitions, migrations, rematches, CPU and remote latency.
2. Run long stability, placement, mode and theme lifecycle exercises.
   Check timing, seeded replays, game rules, bot decisions and cost.
3. Investigate touch startup and layouts, dependency and lint debt.
4. Prepare a repeatable native performance run and validate its reports.
5. Verify the integrated diff, suite, gates, web build and recovery copy.

Initial evidence from the merged release includes 29 long active input
holds, 33,431 passing tests, three conditional skips, 261 lint errors
and nine development dependency advisories. Next isolate the baseline
and start the endurance workloads. No fixes claimed yet.

## First checkpoints · 19:48 CET

Initial log e25a26fd. Each code commit below verified with git log and
status. Commands use the repo root, with d as the scratch directory above.
All timings are shared-host observations or explicitly simulated clocks.

- P1 startup 8efd4c76. Touch began a dismissal before the browser decided
  to scroll, generating a passive event error and letting the tap reach
  the title under reduced motion. src/ui/photosensitivity-warning.js now
  consumes the click and allows native scrolling. Two regression tests
  failed before. 161 passed across photosensitivity-warning, reduce-flashing,
  intro-begin-input-guard, startup-shell-clock and startup-first-light.
  node "$d/touch/warning.cjs" went from 0/8 to 8/8 (Chromium, DPR 2).
- P2 bots 67b5d1a3. src/core/ai/gravity-search.js now bounds future
  attacks by the sparsest column when rewards are monotone. The preview
  observer and custom weights retain the required simulations. Three new
  assertions failed before, 247 related tests now pass. Paired 1,488
  searches and 7,804 placements in 16 rooms matched. Regenerated the
  missing reference JSON on the starting revision in scratch. With CPU 2,
  Node --single-threaded, 48 boards × 3 searches per sample, 42 pairs,
  trigger settles 13,518 → 6,292 per 48 boards. Median thread CPU
  688.245 → 589.948 ms/sample (−98.297 ms, −14.28%). 36/42 pairs faster,
  overlapping ranges. See bot/bot-repro.tar.gz. This measures planning.
- Hardware preparation 70484bbf. node scripts/native-bench.mjs --plan
  lists six default trials. See docs/NATIVE_BENCH.md. 36 tests passed
  across native-bench and theme-fleet-bench*. The probe recognized
  SwiftShader in actual Single Player and correctly withheld GPU figures.
- Build 6cd1f393. Nine development audit findings → zero. Both npm audit
  and npm audit --omit=dev passed. Kept production dependencies unchanged.
  An isolated tar 8 override alone broke streaming through node-gyp 12.
  Paired tar 8.2.3 with node-gyp 13.2.0, updated minimatch and semver,
  aligned README and engines with the native tool requirements (CI Node
  24, minimum 24.15 or 22.22.2 on Node 22). Isolated npm ci --ignore-scripts,
  npm ls --all, actual header download and checksum, compilation and loading
  of a test addon via @electron/rebuild, tar and 69,286 filter comparisons
  passed. See pack-compat.cjs and native-compat.cjs. 1,043 tests passed
  across electron-*, *packag*, release-* and *steam* in tests/unit.
  npm run check:boundaries passed. Native packaging remains separate.

### Baseline and next action

- bash "$d/compare.sh" before control reproduced all five release seeds,
  four profiles each, 60 games and 210 views. All 60 timing, wire and
  report JSON files identical to the last release. 538 repair requests,
  519 holds, 266.992 s active time held, 29 active holds above 1 s, worst
  1.840 s. A scratch trial balancing small transfers into fewer chunks
  reduced chunk count but increased aggregate active holds to 285.792 s
  and requests to 587. Excluded it.
- bash "$d/cadence/replay.sh" base 52 then python3 "$d/cadence/check.py" base
  on the baseline. 1,646,088 placements replayed at 30/60/120/144/240/400
  FPS. All fixed tick solo, Infinity and four-player local tapes matched
  the 60 FPS reference. A diagnostic forcing asynchronous cascades into
  local fixed ticks changed timings. The real local loop binds both flags
  together. Recheck supported paths on the integrated tree.
- P1 open. bash "$d/hour.sh" traceHour control 281229 1217. Simulated
  eight-seat Wi-Fi with variable frame rates, 3 × 20 min. 24/24 agreed,
  no remaining timers, strict error check failed twice. At 1,026,328 ms
  P2 rejected input fence 6215. The repeated PREPARE invalidated the
  first READY until the next idle update 3 ms after the snapshot arrived.
  A replacement finished 784 ms later. Add regression tests, preserve
  readiness across retries and repeat the failing run unchanged.

## Network recovery and timing · 20:00 CET

- P1 5c97c378. In src/core/multiplayer/ffa/resync-input-barrier.js a
  duplicate PREPARE now requests a resend while retaining the original
  readiness and timeout. No acceptance or idle checks removed. Three
  regressions failed before. The test for retry state now requires both
  the original timestamp and a pending resend, plus a single identical
  reply. 583 tests passed. Repeated the failing virtual hour with
  bash "$d/hour.sh" hourFixed candidate 281229 1217. P2 was held from
  1,025,256 to 1,026,328 ms, previously to 1,027,112 (−784 ms, −42.2%).
  Zero errors, no remaining timers and 24/24 agreed. Later input and
  rematch seeds diverge after that fix, so only compare the common prefix.
- P1 7f6e072d. Replaying a completed PREPARE in a newly sequenced host
  packet could freeze the peer again for a nonexistent transfer. A raw
  packet replay was already filtered. Bounded history now ignores retired
  requests in the current input epoch. Two regression tests failed before.
  ESLint and npm run typecheck passed. 585 passed after both fixes with
  node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*resync*,*join*,online-session-placement*,*migration*,*host-loss*,*succession*,*rematch*,online-session-attack-parity,*p2p-packet*,online-session-round-recovery}.test.js
- Session stress before and after used real handlers, serialized mock
  packets, fake time, simulated line goals and lightweight session clocks.
  h="$d/qa-tools/review-admission"
  node --expose-gc --import="$h/load-env.mjs" "$h/endurance.mjs" 500
  Per side, 500 four-seat rooms, repairs, rematches and host promotions,
  1,000 disconnects, 3,000 matching result views, zero lingering timers.
  After forced GC, heap at room 500 was 15.32 / 15.34 MB. Test harness
  corrections kept the seeded generator metadata off Math.random and
  allowed time for the majority check to finish after two departures.
- P2 3d970667. The generic clone of an interrupted clear accounted for
  roughly 11% of joint send/receive profile samples. snapshot-contract.js
  copies the known nested data explicitly. New isolation test failed on
  generic cloning before. 388 snapshot, blind, migration and attack tests,
  typecheck and lint passed. 541 captured seven-board frames, 71 keyframes,
  134,479 identical bytes. From qa-tools run taskset -c 2 node --expose-gc
  --single-threaded codec.mjs control candidate receive 15, then reverse
  the two trees. Warm-up 12 tapes, 12 per sample. Across 30 alternating
  pairs, median CPU/541 frames 24.286 → 21.305 ms (−12.3%, 24/30 faster).
  Receive p95 0.111 → 0.070 ms, p99 0.182 → 0.106. Median packet 0.025
  → 0.027 and median maximum gap 9.76 → 10.59 ms regressed on the shared
  host. These are isolated codec timings, excluding transport and draws.
- P2 2a7634dc. Tighter two-row Settings tabs only on short landscape
  screens. At 568 × 250 the scroll area went from 0 to 68 px. 103 tests
  passed, touch/settings.cjs 7/15 → 15/15, integrated 66/66 tab taps
  across 11 viewports after waiting for scroll inertia before closing.
- Native runner 0f753b78, aaf21b48, fbcf331c. Validate both directions
  of theme changes. A hidden Electron window returned zero callbacks on
  X11. The native runner now opens visibly on the primary display.
  Isolated Vite preview to preserve reports and cleanup on termination.
  44 tests and small launch, failure and signal fixtures passed. Actual
  Electron drove a synthetic page in Xvfb. Hardware numbers still pending.

Next check additional endurance seeds, profile and simplify the snapshot
codec with byte comparisons, and exercise UI and scene lifecycles.

## Packet handling and lifecycle · 20:10 CET

- 48cf7f81 and d105494d. Replaced parameter reassignment with local
  read/write cursors. Split src/core/network/binary-encoding.js into a
  writer with the same exports, binary-decoder.js and common wire tables
  in binary-snapshot-format.js. 99 source lint errors removed, typecheck,
  ts-ratchet (252 checked), boundaries, 388 then 499 tests passed.
  All 541 recorded frames matched byte for byte. 22 pairs comparing
  the split alone showed mixed tails and about flat median send CPU.
  No speed claim. bash "$d/compare.sh" copy copied against the prior
  checkpoint after cursor cleanup matched all 60 baseline summaries
  across 210 views. Only generated record IDs differed in natural results.
  The original 29 holds above 1 s remain on this five-seed sample.
- P2 ec8394dc. public/styles/main.css constrains only the Forest canvas
  until its renderer catches up with viewport changes. Previously 390
  of 844 px high during rotation. QA_CHROMIUM=/usr/bin/chromium node
  "$d/touch/forest.cjs" 0/8 → 8/8 at DPR 1 and 2. Reviewed real-time
  Chromium captures before, during the temporary crop and after both
  rotations with the same rule injected on the prior build. An optional
  frozen-clock capture stalled. 1,258 Forest, mobile, layout, switching
  and viewport tests passed. Recheck the integrated build.
- P2 6f2f9779. Two-seat SteamNetworking ingress wrongly delivered one
  seat for a frame when a delta had the same tick but a shorter roster.
  binary-decoder.js now requires an exact count and checks tick zero
  even for direct callers. The transport already checked the tick.
  Three new regression cases failed before. 844 tests passed, including
  malformed input, migration, rematch and continuation. Typecheck passed.
  Also fixed 22 existing ESLint formatting errors in the two test files,
  then repeated their 54 cases. Four existing line length warnings.
- bash "$d/life.sh" lifeA control. 1,000 mode transitions, 200 canceled
  selections, 1,000 pause/resumes and 500 switches across four themes.
  Real managers with test subclasses, simulated dependencies, graphics
  and time. Zero tracked timers or listeners after cleanup. Two more
  virtual hours passed on 7f6e072d (seeds 271226, 281230), 48/48 views.

Next verify that fresh delta boards can be adopted without sharing
mutable state. Finish endurance seeds and recheck all integrated paths.

## Recovery, local play and Steam · 20:24 CET

- P2 7e8f6a55. steam-networking.js now uses a shared admission path
  for both packet formats. snapshot-contract.js adopts a delta's new
  board and locked pieces only for one-time consumption. Cached boards
  and active shapes stay isolated. Tests for both protocols failed before.
  846 tests, lint and typecheck passed. In qa-tools, repeat taskset -c 2
  node --expose-gc --single-threaded codec.mjs split candidate receive 19
  twice in each order (split = ec8394dc). 541 frames, identical bytes and
  results. tally.mjs counted 583/3,290 delta boards with 9,724 cells that
  no longer needed a second copy. Across 76 pairs CPU/541 frames 15.995
  → 15.166 ms (−0.829, −5.18%, 47/76 faster), median packet 0.01892 →
  0.01726, p95 0.05180 → 0.04753, p99 0.09383 → 0.09161, max 8.509 →
  8.511 ms. Variable, first 38 pairs alone were roughly flat in CPU.
- bash "$d/qa-tools/cross-verify.sh" adopt AD1 0 against the published
  baseline. 17 recovery checks, all 20 partitions, 84 election variants,
  17 other regressions, 48 mixed-build games with 32 rematches. 192/192
  final views matched. Simulated networking, including both host versions.
- QA_CPU=1 bash "$d/series.sh" first dupes 271226 122709 281230 35122
  281231 84003 281232 192331 (one command). Four additional simulated
  hours on 7f6e072d, 96/96 views, no errors or timers. An instrumented
  rerun on 7e8f6a55 used MINUTES=20 MATCHES=3 SEED=281229 LINK=1217
  bash "$d/characterize.sh" classB adopt then python3 "$d/classify.py"
  classB. All 24 agreed, no send, decode or cleanup failures. 3,040 late
  inputs targeted a piece the host had already left. In 1,065 cases it
  was already ahead when the command was sent. Median age 384 ms. Of
  the rest of the rejections, 314 were sequence replays and 18 expired.
  Keep these checks. A late move should never move the next piece.
- P2 2c691ddb. LocalMultiplayerMode.js now skips a forced layout read
  and refreshes once per board per frame. Two regressions failed before,
  12 resizes × 4 seats went from 48 calls to 4, stale callback after
  recreation went from 1 to 0. 274 tests and architecture check passed.
- P2 0fe4904b. MultiPlayerState.checkWinCondition incorrectly gave timed
  ties to player one or the last team. The main local mode already handled
  draws. Two of four timed tests failed before. 1,379 passed. 243e4b4c
  unified piece/clear totals and human/bot tilt. A synthetic inherited
  count leaked into results before. 1,380 local, bot, team, Phaser and
  mode tests passed. No source lint errors in the affected files.
- P1 4c7a8584. A late Steam check announced a disconnect after a fresh
  connected status and left timeouts pending. Three regressions failed
  before. Timers now retired on completion or cancellation. 925 passed.
- P0 d3bdd218 and adaa01ff. In the low-level SteamService queue a
  previous session's raw delete erased a newer file at startup. Keep
  unowned operations out of replay and preserve the first legacy archive.
  A same-session retry could also erase or resurrect a superseded file.
  A newer operation retires the retry for that file only, including
  pending IPC results. Four new tests failed before. Added coverage for
  waiting behind an unrelated upload. 926 then 1,000 tests passed with
  node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*steam*,*offline*,*record-pub*,*connection*,*lobby*,*achievement*,*leaderboard*,*high-score*,*save-game*}.test.js
  Tests used the real preload and handler code with simulated storage.
  No live data. The normal synchronizer already owns a separate ledger.

Next verify Steam startup and shutdown ownership, then retest remaining
performance and quality issues. No failed Git checkpoints.

## Session ownership · 20:37 CET

- P1 60b7550a. SteamService startup could overlap, retire a successful
  connection on late poll failure, or keep a listener after shutdown.
  Bounded hung startup reads, coalesced 2 reads to 1, and invalidated
  old callbacks. Six new tests failed before. 1,030 tests passed after.
- P0 041a4986. A stale completion replaced a second account's line
  count of 7 with 9,999. A pending delete could reach that other account.
  Key the SteamService cache by app and account, check ownership during
  retries and after reads. Leave unowned old cache data alone. Three
  regressions failed before. Added a profile switch mid-flush. 1,034
  passed after, 0 ESLint errors and 5 warnings in steam-service.js.
- P1 8c6b30a3. steam-cloud-sync and record-publisher now detach the old
  record manager. No callbacks, old writes or stats after replacement.
  Both tests failed before. 1,036 passed after.
- P1 4148432c. A retired sync kept downloading files or authorizing
  recovery after a late restore, listing or damaged index read. Stop
  serial visits on disposal. Three failed before. 1,039 passed after,
  21 lifetime tests rechecked, 7 source ESLint errors cleared. Use
  node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*steam*,*offline*,*record-pub*,*connection*,*lobby*,*achievement*,*leaderboard*,*high-score*,*save-game*,*main-menu*,*desktop-startup*,*online-*gate*}.test.js
  Tests use disposable state and simulated Steam responses.
- QA_CPU=1 bash "$d/series.sh" extra adopt 281233 27 281234 67911.
  Another two virtual hours on 7e8f6a55 passed, 48/48 final views.
  Cumulative eight successful simulated hours over seven starting seeds,
  192/192 final views. This includes the instrumented rerun.
- P1 still open. In the 1,840 ms active hold starting at 288392 ms,
  P3's READY waited 835 ms behind an earlier input batch in the ordered
  channel. The host received it after 848 ms, then needed another
  604 ms for both clears to settle. Three chunks sent at 289844 ms
  waited behind an older full snapshot. Completion at 290232 ms.
  Retain the safe input barrier and the complete board.

Next measure garbage queue cost and verify burst and blind behavior.
Network matrix netA running against 7e8f6a55. No missed commits.

## Gameplay, timing and displays · 20:48 CET

- P2 71b43849. GarbageQueue in garbage-queue.js with the original
  garbage.js export. The queue scanned all prior entries for each
  incoming row, including uncapped duels. Two new regressions failed
  before. Four scans → one for a capped burst, 256 → zero for an
  uncapped one. No cached count across attacks. 1,148 passed with
  node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*garbage*,*blind*,*attack*,*versus*,*queue*,*host-loss*,*rematch*,*migration*,online-session*,*resync*,*sidecar*}.test.js
  and all 20,000 randomized batches (seed 281228) matched 6cf8def2.
  taskset -c 2 node --single-threaded "$d/queue.mjs", CPU microseconds
  per batch, 6 warm-up then 20 paired runs, alternating order.

| Cap | Already waiting | New rows | Median before → after | Change | Faster pairs |
| --- | ---: | ---: | ---: | ---: | ---: |
| 20 | 0 | 4 | 3.879 → 3.831 | −1.2%, noisy | 13 |
| 20 | 18 | 8 | 3.905 → 3.616 | −7.4% | 19 |
| 20 | 20 | 20 | 1.854 → 0.534 | −71.2% | 19 |
| none | 0 | 20 | 33.917 → 32.857 | −3.1% | 16 |
| none | 0 | 256 | 327.97 → 281.08 | −14.3% | 19 |
| none | 0 | 2,048 | 5,131 → 2,050 | −60.0% | 20 |

- P2 793d8029. game.js drew during hit-stop inside the simulation
  measurement. Paused seeks and pausing inside draw also left incomplete
  samples. Three cases failed before. 1,548 passed, plus typecheck and
  source lint (one long line). Use node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*gameplay*,*frame*,*demo*,*hit-stop*,*input*,*lock*,*timing*,*fixed-tick*,*gravity*,*rotat*,*replay*,*performance*}.test.js
  From the 793d8029 checkout, QA_CPU=2 bash "$d/cadence/replay.sh" core 52
  then python3 "$d/cadence/check.py" base core. Exact agreement across
  all six cadences and the old build, 349,416 solo, 355,728 Infinity,
  940,944 four-player local placements. Fixed simulation clocks.
- P2 d99065dd. ModifierStack applied a duplicate speed-up twice, changing
  a 900 ms drop to 400 instead of 600 ms. Derive active IDs once per
  query from valid modifiers. MechanicsMixer now uses standard rules
  for unrecognized names. Three cases failed before, 365 passed with
  node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/odyssey-{*mechanic*,*modifier*,*speed*,*gravity*,*level*,*progress*,*session*,*objective*,*charm*,*gameplay*,*rubble*,*hybrid*,*bot*,*tide*}.test.js
  node "$d/levels.mjs" compared all 60 shipped levels in both orders
  including board, speed, modifiers and rules. All matched 6cf8def2.
  Only custom or malformed level data showed this defect.
- P2 4f4205a5. Three regressions in main.js and display-manager.js.
  Stale screen lookups could resize the game and hide a newer FPS
  overlay. Rapid setting changes sent overlapping requests. Electron
  refusals appeared successful. Coalesce identical requests, serialize
  changes, ignore superseded reads and allow retries. 294 passed.
- P2 31cadfe7. Electron and the Windows checks now share display-geometry.
  node "$d/geometry.mjs" ran the real IPC handlers with a simulated
  two-screen setup. 1366×768 at (0,0) → primary 1850×1048 at (70,32).
  Syntax checks and 296 tests passed with node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*display*,*settings*,*desktop-*,*fps*,*fullscreen*,*preload*,*window*,*native-bench*,*render-scale*,*frame-rate*,*main-menu*,*visibility*}.test.js

### Network confirmation

- In qa-tools, bash coverage-matrix.sh adopt netA 0 then node frame-check.cjs
  netA and node cancellations.cjs netA. On 7e8f6a55 all 410 final views
  matched over 86 matches including 50 rematches and 28 watcher views.
  578/578 repairs, 238,129 applied inputs, 54,249 drops, 17,370 duplicate
  packets, 52,224 reordered, zero send or decode failures. 19 timers
  on teardown, zero after drain. 996 displayed deciding boards matched.
  Same 554 later internal differences and 224 + 81 prediction warnings
  as MULTIPLAYER_STABILITY.md. Across 4,119 aligned samples, 21 predicted
  ahead, 14 defeated differences and 4 counters matching the current
  host instead of an older snapshot. No other physical mismatches.
- On 793d8029 (qfixed), QA_CPU=1 bash "$d/compare.sh" queue qfixed.
  All 60 timing, wire and report files identical to the release across
  60 games. Of 538 requests, 356 first differed on board occupancy and
  182 on score or lines. Only two requests coincided with a live board
  agreeing on those fields. Preserve exact recovery. Also ran
  bash "$d/qa-tools/cross-verify.sh" qfixed QFX 0. All 17, 20, 84 and 17
  checks passed. Another 192/192 mixed-build views over 48 matches.
  Reused seeds. These checks are overlapping samples.

Next measure browser drop-to-draw latency on the 31cadfe7 snapshot
(appA) and the original control. Recheck menu and render lifecycle.
No failed commits. See Git for newest saved work.

## App lifecycle and browser responsiveness · 21:07 CET

After 6b193b7. Focused Vitest runs below use node_modules/.bin/vitest
run --maxWorkers=2 --no-cache followed by the listed files.

- P2 1c2c0b3. main.js and desktop-performance-report.js now retire
  first-input listeners and scheduled reports on shutdown and catch
  rejected work. Four failed before, 435 passed after.
  tests/unit/{*desktop*,*application-cleanup*,*late-app*,*page-teardown*,*startup*,*browser-idle*,*boot*,*performance*,*first-interaction*,*initial-theme*,*display*}.test.js
- P1 f216b2b. main.js and demo-browser.js prevent replay operations
  from stealing focus or refreshing the wrong menu after a reopen. No
  imports after shutdown. Export cleanup survives a failed click.
  Four failed before, 297 passed plus 22 rechecked.
  tests/unit/{*replay*,*demo*,*menu-storage*,*main-settings*,*sheet*,*application-cleanup*,*main-menu*,*storage*}.test.js
- P2 7ab6461. modals.js detaches replaced controls and cancels outstanding
  settings scroll work. Two failed before, 638 passed.
  tests/unit/{*modal*,*sheet*,*settings*,*lifecycle*,*desktop-*,*roving*,*focus*,*keyboard-menu*}.test.js
- P1 def68e5. main.js disposes menu and controller handlers, including
  stale actions after cleanup. Four calls instead of two in reproduction.
  Removed the disconnected input queue, kept the active gameplay queue.
  One failed before, 1,276 passed.
  tests/unit/{*main-*,*display*,*settings*,*keyboard*,*input*,*gamepad*,*pause*,*mode-selection*,*replay*,*local-multiplayer*,*menu*,*modal*,*event-bus*}.test.js
- P2 6e607c3. main.js prevents delayed graphics probes from replacing
  newer results or writing after shutdown. Two failed before, 591 passed
  with the first group plus tests/unit/{*main-mode*,*release*,*gpu-*}.test.js
- P2 ff4cbb0. The losing timer or listener outlived the intro. main.js
  and startup-pipeline-controller.js retire both paths and scheduled boot
  work. Added five checks, 1,087 passed. ESLint for main.js improved from
  24 errors to zero with 26 warnings remaining.
  tests/unit/{*desktop*,*application-cleanup*,*late-app*,*page-teardown*,*startup*,*browser-idle*,*boot*,*performance*,*first-interaction*,*initial-theme*,*display*}.test.js tests/unit/{*main-*,*initial-theme*,*intro*,*warp*,*warm*,*late-app*,*defer*,*menu*,*startup*,*opening*,*theme-lifecycle*}.test.js
- P2 d8c026c. src/themes/base-theme.js traversed shared resources once per
  mesh, released inherited slots and abandoned the rest on one exception.
  Three failures reproduced with real Three objects. 2,678 passed and two
  conditional skips with tests/unit/{base-theme*,theme-*,*theme-lifecycle*,*gpu-*loss*,*context-loss*,*renderer-resilience*,*three-*,*forest*}.test.js
  then 136 passed on the final iteration with one worker and
  tests/unit/{base-theme*,theme-lifecycle*,theme-switch-rapid,theme-submission,theme-manager*,*context-loss*,*gpu-*loss*}.test.js
  No shader or rendering settings changed. With taskset -c 4 node
  --single-threaded "$d/teardown.mjs" (six warm-up, 20 alternating pairs),
  median CPU µs/group fell from 49.49 to 2.99 for 64 shared meshes
  (−94.0%) and 196.39 to 8.42 for 256 (−95.7%). Deduplication costs
  0.44 → 0.64 µs for one mesh and 52.03 → 72.47 µs (+39.3%) for
  64 unique meshes. This measures disposal only.
- P1 coverage d8128d1. The refactor in 71b43849 triggered the compatibility
  digest test. Added the extracted queue to the protected versus modules
  and re-pinned their combined digest per ADR 0026. Kept compatibility
  19 given identical randomized queue outcomes, network captures, replays
  and mixed-build results above. No changes to wire or rules. One failure
  before, 675 passed plus lint clean on test and queue, one worker.
  tests/unit/{*match-compat*,golden-rule-fixtures*,*versus*,*garbage*,*attack*,*migration*,*rematch*,*partition*,*join-handshake*,online-lobby-kind*}.test.js

### Browser timing

Chromium 156.0.8078.79 on SwiftShader, Vite, 800×480 DPR 1, two CPUs,
three independent contexts in one browser. Mock link seed 35122, match
seed 517564 incremented each round. Theme suspended for board attribution.
The first trial could not create the Chromium profile due to a long
socket path. Shortened TMPDIR. Four launches per side, eight games per
launch (28 rematches), alternating ABBA and BAAB. Other CPU work ran
on separate cores at times. One stale watcher ping correctly rejected
on the control. No browser errors. All 144 remote samples per side
matched the expected board at the draw call, none over 500 ms.

| Drop to remote canvas call, ms | 6cf8def2 | 31cadfe7 | Change |
| --- | ---: | ---: | ---: |
| Median | 96.4 | 101.8 | +5.6% |
| p95 | 190.7 | 201.4 | +5.6% |
| p99 | 251.5 | 239.4 | −4.8% |
| Max | 320.7 | 266.2 | −17.0% |

Median 89.8 → 106.3 ms then 98.2 → 101.4 on reversal. Mean receipt
to grid 46.0 → 49.8 ms. Possible regression, sensitive to scheduling.
From qa-tools run CPUS=0,1 bash crossover.sh order and again with
REVERSE=1 and label inverse, using appA as candidate. Then python3
ab-stat.py order2,order3,inverse1,inverse4 order1,order4,inverse2,inverse3.
Next verify input offsets on both protocols, repeat the full-theme
comparison and investigate repaint cost. No failed Git checkpoints.

## Opponent and theme recovery · 21:18 CET

After 64d23ae. Local mock link only. No live Steam or native GPU claim.

- P1 5df15af. A failing canvas in opponent-watch-manager.js stopped
  drawing every subsequent tile and the spectator view. It could also
  leave the previous signature on a cleared board or save half a glow
  layer. Finish all boards, retry the failed ones even after a reversed
  move, and continue surfacing errors. Four failures before, 332 passed.
- P2 c5ddc13. The same renderer allocated a matrix per board, neighbor objects
  and two lists per connected region. Reuse two typed buffers per
  watcher. 333 tests passed plus a clean 15-test recheck with
  node_modules/.bin/vitest run --maxWorkers=1 --no-cache
  tests/unit/{*opponent*,*watch*,*spotlight*,*spectat*,*online-*board*,*online-*render*,*online-*match*,*online-*rematch*,*garbage*color*,*blind*,*context-loss*,*ffa-*render*,*canvas-*}.test.js
  and opponent-watch-layers.test.js. Lint clean on both files.
  taskset -c 4 node --single-threaded "$d/boards.mjs". All 1,000
  random layouts (seed 281228), styles and positions matched the
  control. Real grouping and draw code with stub canvas calls. Median
  CPU µs per dirty board over 20 alternating pairs after six warm-ups.
  Repetitions per batch in the script. Control/control deltas within 6%.

| 10×20 visible board | 6cf8def2 → c5ddc13 | Change | Faster pairs |
| --- | ---: | ---: | ---: |
| Empty | 2.86 → 0.77 | −73.2% | 20 |
| Two rows | 8.77 → 6.53 | −25.5% | 20 |
| Ordinary stack | 69.04 → 62.27 | −9.8% | 18 |
| Garbage | 59.39 → 47.71 | −19.7% | 19 |
| Full | 66.95 → 55.48 | −17.1% | 19 |

- P2 6d3e415. Cancelling entry could leave the old loading surface
  covering a new world and an obsolete listener, timer or animation
  frame. Pass the mode selection signal from main.js to theme-manager.js
  and boot-warp-startup.js. Retire the cancelled cover immediately.
  The selected mode keeps its full content and render waits per ADR 0020.
  Five failures before. 687 passed with two workers and
  tests/unit/{main-mode-selection,theme-render-verification,wait-for-theme-content-loaded}.test.js tests/unit/{theme-*manager*,theme-prewarm*,*warmup*,*boot-warp*,*intro*,*loading*,main-*,game-mode-manager*,*online-*renderer*,*online-*lobby*,*startup*,*theme-lifecycle*,*theme-switch*}.test.js
  then 58 passed on the three direct files after fixing a lint ordering
  error. Typecheck passed. Zero errors, 29 warnings on touched files.

### Latency follow-up

With d8128d1, PHASES=320 QA_CPU=4 bash phase-build.sh exact and
python3 verify-build-phases.py exact 320 in qa-tools. Seed 517564.
At 1 ms input offsets on three frame schedules, both drop owners,
both protocols, all 3,840 paired inputs matched 6cf8def2 to the
millisecond. First three builds, deliveries and interpolated boards
identical. Median lock 1 ms, build 19, received 20.5, interpolated
63. This covers the simulation with a clean link, before canvas work.

Two separate Chromium processes. Forest High, 1280×720 DPR 1,
SwiftShader, serial entry through the menu, 30 seconds in play, badwifi
35122, seed 517564. In qa-tools for trees control / appB / appB /
control (appB = d8c026c), labels hotA, hotB, hotBR, hotAR, run with
CPUS=0,1,2,3 PROBE=timeline exported. bash preheat.sh TREE high
then bash stall-sweep.sh TREE LABEL first1. python3 compact-high.py
hot{A,B,BR,AR}_first1. Four sessions completed, 128/128 key checks,
no unhandled errors. Receivers rejected 177/160/185/183 replayed full
snapshots respectively. Resync probes held 439/791/338/700 ms.

- Median list time over four clients per build rose 14.59 → 15.71 s
  (+7.6%). Host start to play 41.60 → 45.80 s (+10.1%). Peak gaps
  9.93 → 13.65 s. Worst queue wait 16.03 → 18.28 s. Only 8–22 frames
  sampled per client. This remains a serious software-rendering limit.
  Both protocols' packet timing checks above use a separate harness.
  The real browser blocks on WebGL context creation, first shader
  draws and the software GPU queue. Other jobs shared the CPU budget
  during some runs. Keep the renderer warm before timed admission and
  repeat independently. Never infer desktop FPS from these timings.

### Board cost

- P2 f2d737d. base-board-scene.js reused resolved visible colors in a
  single array relative to the camera. One six-cell case needed 15 color
  lookups before, now six. 1,364 tests passed in two workers with
  tests/unit/{*phaser*,*board*scene*,*board-look*,*game-mode*,*infinity*,*stillfall*,*blind*,*local-multiplayer*,*online-*board*,*controller-view*,*canva*,*multiplayer-board*}.test.js
  and all 500 randomized command buffers matched across camera bands
  and fractional scales. taskset -c 4 node --single-threaded
  "$d/phaser-grid.mjs". Seed 76423. Actual Phaser Graphics commands,
  scene stand-in, no GPU. Repeated with lint fixes. CPU µs per dirty
  redraw, six warm-ups then 20 alternating pairs. A same-code comparison
  varied up to 8.2%. Treat checkerboard gains as noise.

| Fixture | First comparison | Second comparison | Second change |
| --- | ---: | ---: | ---: |
| Two rows | 92.78 → 43.20 | 105.35 → 48.15 | −54.3% |
| Garbage | 109.58 → 61.86 | 103.00 → 65.13 | −36.8% |
| Full one color | 277.92 → 211.73 | 377.41 → 235.30 | −37.7% |
| Stacked groups | 798.79 → 605.33 | 980.56 → 838.50 | −14.5% |
| Checkerboard | 1203.74 → 1087.31 | 1333.40 → 1276.95 | −4.2% |

- P2 cd29683. Gloss used a global Phaser reference instead of the
  injected runtime. Zero blend commands instead of ADD then NORMAL
  without a global script. Regression reproduced then 360 passed with
  tests/unit/{*phaser*,*board*scene*,*board-look*,*landing-shadow*,*online-*board*,*canvas*,*opponent*,*tetromino*,*piece*style*,*piece*color*,*render-pipeline*,*fused*}.test.js
  and two workers. Also clarified contour conditionals in both board
  draw paths. Source lint 15 errors → zero, three warnings. The existing
  phaser-retained-presentation test has 48 separate lint issues outside
  the new tests and outside the source gate.

Next compare retained memory at 48 rounds and verify board screenshots.
No failed Git checkpoints.

## Rematches and board presentation · 21:36 CET

6aca67a saved the earlier results. Verified each following commit and
status. Vitest as before, two workers except chat and panel with one.

- P2 56b56e1 in base-board-scene.js. Reuse outlines when the visible
  cell values, dimensions and world rows still match. One new failure
  before, 767 passed after with tests/unit/{*phaser*,*board*scene*,*board-look*,*landing-shadow*,*online-*board*,*canvas*,*opponent*,*tetromino*,*piece*style*,*piece*color*,*render-pipeline*,*fused*}.test.js tests/unit/{*infinity*,*blind*,*local-multiplayer*,*render-frame*,*retained*,*board-*draw*,*stillfall*render*,*stillfall*scene*}.test.js.
  Typecheck clean. 7e44f76 uses the installed emitter in the Phaser
  fixture, clearing its 48 inherited test lint errors and one warning.
  Two passes of 71 in tests/unit/phaser-*.test.js.
- bash rim.sh control, seed 76423. Actual Phaser Graphics commands
  in an isolated scene, 500 command buffers match. Six warmups and
  20 alternating pairs of 80 frames per case with locks, clears, blind
  and garbage. Median µs/frame from release to 56b56e1 below. Against
  cd29683 alone the two noisiest cases, random reshuffle and garbage,
  measured 8.7% and 7% slower. No display FPS inference.

| Stack | Release | Updated | Change | Faster pairs |
|---|---:|---:|---:|---:|
| Groups | 577.15 | 198.33 | −65.6% | 19/20 |
| Tiles | 651.58 | 346.68 | −46.8% | 20/20 |
| Full | 410.58 | 150.34 | −63.4% | 13/20 |
| Mixed | 566.23 | 140.95 | −75.1% | 18/20 |
| Reshuffle | 748.10 | 642.80 | −14.1% | 18/20 |
| Garbage | 168.74 | 94.20 | −44.2% | 16/20 |

- CPUS=4 bash qa-tools/cycle.sh 41 cyd control pD pD control control pD
  then python3 qa-tools/summary-cycles.py cyd control pD. pD = 56b56e1.
  Chromium 156 ANGLE SwiftShader 400×800 DPR1 Phaser 60 cap, shadow
  fixed at 5 s, line flash, combo and ripple. Five frames before effects,
  two before disposal and four after. 246 boards, 240 restarts, no errors,
  first/last screenshots identical across all six runs (12 raw pixel
  digests starting 340c0038b5e9, also inspected visually). One renderer,
  25 DOM nodes, four listeners after each run. Heap ~10.2 MiB.
  Mean/median/p95/p99/max ms and count above 50 ms went from
  4.57/3.35/11.70/14.9/15.7/0 to 5.08/3.2/10.3/36.8/88.5/1.
  Busy machine, worse tail despite median −4.5%. Repeat in isolation.
- P1 77aa34c ingame-chat.js. Movement keys triggered layout probes and
  setup registered multiple handlers. Two failures → 437 passes
  (tests/unit/{*chat*,*keyboard*,*lobby*,*focus*,*rematch*,*online-*input*,*session-teardown*,*input-controller*,*sheet-input*,*gamepad*}.test.js). 1,000 probes → zero, three handlers → one.
- P2 d61e02a multiplayer/board-panel.js. Second 16 ms cap dropped updates
  on Odyssey rivals and local fallback panels. At 30/60/120/144/240/400
  supplied FPS, delivered 30/60/60/48/60/57 → all supplied ticks. No
  change to online or main local boards. Five failures → 560 passes
  (tests/unit/{multiplayer-board-panel,*phaser*,*board*scene*,*local-multiplayer*,*odyssey*board*,*odyssey*opponent*,*battle*,*fps*,*shared-effects*,*frame-rate*,*local-board*,*presentation-clock*,*odyssey-versus*}.test.js).
- P0 340d953 OdysseyMode, odyssey-board-presentation and OdysseyHUD.
  Map exit could wait indefinitely for the rival board observer. Abort
  before awaiting, release on boot timeout (10 seconds), avoid starting
  a duel with no opponent, allow retry. Four failures → 71 focused and
  698 related passes (tests/unit/{*odyssey*mode*,*journey*flow*,*odyssey*duel*,*odyssey*board*,*odyssey*hud*,*odyssey*level*,*journey*entry*,*odyssey*round*,*odyssey*menu*,*odyssey*transition*,*loading*,*multiplayer-board-panel*,*phaser*}.test.js). Scoped lint and typecheck clean.

48 rounds per build in Chromium with the theme suspended for attribution,
800×480 DPR1. Two cores with other jobs elsewhere. Host, peer and watcher
in separate browser contexts. Release → cd29683. Clean mock network,
seed 35122, match seeds 517564 onwards. With CPUS=0,1 STATION_DIAG=1
TRANSFER=1, use qa-tools/preheat.sh <arm> station, station-block.sh
<arm> <tag> 48 netSeed=35122 and board-latency.py <tag> 48, then
ab-stat.py heapA heapB. Both builds delivered 196/196 expected remote
draws after 98 inputs, 47 rematches, one stale ping per build rejected.
Median/p95/p99/max ms 102.8/257.5/508.8/838.6 → 109.1/255.7/407.2/422.2
(+6.1/−0.7/−20/−49.6%). Three delays >500 ms → zero. Peak browser
PSS 1581 → 1576 MiB. From round 2 to 48 after GC, total nodes steady
at 27,446. Released build heap 143.15 → 145.61 MiB and listeners
2145 → 2144. Updated 143.43 → 145.94 and 2147 → 2148, range at most
one listener per page. No evidence of per-rematch listener accumulation.

Next repeat both browser comparisons without competing workloads, then
exercise exceptional shutdown paths. No failed Git checkpoints.

## Isolated comparisons and round resets · 21:49 CET

d47550a tracked previous board work. Timing rerun with no concurrent
heavy tests, network seed 35122 as above. CPUS=0,1 ROUNDS=8 with
qa-tools/crossover.sh clean then REVERSE=1 with cleanrev, pE = 340d953.
Use qa-tools/ab-stat.py clean2,clean3,cleanrev1,cleanrev4
clean1,clean4,cleanrev2,cleanrev3. Vite snapshots use the same installed
dependencies and public directory including the phone CSS for both
arms. Control is the release JS. These tests isolate code changes.

- 32 games and 28 rematches per arm. 144/144 correct remote draws
  per side. One obsolete watcher ping dropped on control, zero
  unhandled errors. Peak browser PSS 1558 → 1576 MiB. Both medians
  shifted with order. First half 114.6 → 103.8 ms, reverse half
  105.7 → 110.5 ms. Combined median/p95/p99/max in ms
  107.7/224.7/326.2/349.8 → 105.8/216.5/263.4/275.1
  (−1.8/−3.6/−19.3/−21.4%). Neither build exceeded 500 ms.
  No reliable typical speedup. Only two tail samples per arm at p99.
  Of 108 snapshot displays per side, mean time from lock to build
  45.6 → 46.7 ms, delivery 4.4 → 4.3, arrival to grid 56.9 → 54.2,
  grid to draw 4.3 → 4.9. The 36 peer inputs drawn at the host
  averaged 157.4 → 147.5 ms. Local mocks and JS draw completion.
- P1 6e4fdde. One throwing effect, emitter, HUD label, tween or layer
  could skip remaining shutdown steps on solo and opponent boards.
  Retire individual owners in base-board-scene, board-scene and
  multiplayer/board-panel, including the garbage callback and blind
  layer. Four failures then 876 passes with one worker and
  tests/unit/{multiplayer-board-panel,*phaser*,*board*scene*,*local-multiplayer*,*odyssey*board*,*odyssey*opponent*,*battle*,*fps*,*shared-effects*,*frame-rate*,*local-board*,*presentation-clock*,*odyssey-versus*}.test.js tests/unit/{*blind*,*phaser*retained*,*odyssey*duel*,*odyssey*mode*,*effect-lifecycle*,*single-player*mode*,*board-juice*,*overlay*,*render-frame*}.test.js. Typecheck passed, scoped lint zero errors.
- P2 15c9831. The 280 ms blind veil could carry into the next grid.
  Move clearBoard to the base scene so the Odyssey rival has it too.
  Force a redraw, clear all four layers and discard in-flight shades
  on a replaced grid. Three failed, plus one with a disposed layer.
  All 632 passed using two workers and tests/unit/{*phaser*,*blind*,*board*scene*,*shared-effects*,*well-style*,*odyssey*board*,*odyssey*opponent*,*multiplayer-board-panel*,*odyssey*duel*,*odyssey*round*,*board-juice*,*local-multiplayer*}.test.js. Scoped
  lint zero errors. Verified both commits. Next measure isolated
  redraw cycles and test on-demand WebGL setup in the main app.
  Six new deferred-start tests failed before implementation.

- Same 41-scene Chromium cycle as cyd with cyiso and pF = 15c9831.
  No other heavy tests. 246 boards, 12/12 identical screenshots
  (no changed pixels), no errors. Same node, listener and context
  counts, all six runs ended at 10.14–10.18 MiB heap. Mean, median,
  p95, p99 and max restart time (ms) and count above 50 ms
  4.69/2.65/9.6/59.1/72.5/2 → 3.62/2.3/8.4/16.3/31.9/0.
  Median −0.35 ms (−13.2%), p95 −1.2 ms (−12.5%). The slow outlier
  switched sides compared with the first run. Tail change inconclusive.
  The first implementation of deferred GPU reporting also exposed
  a post-boot diagnostic exception. Retesting with failures isolated.

## Startup, foreground stress and replay ownership · 22:03 CET

7ffc5a2 tracked the last isolated trials. Following checkpoints verified
in Git. Vitest glob commands as above, two workers unless noted.

- P2 ae5da4b. Startup created a shared WebGL surface and linked two
  programs even for the menu. src/main.js and src/rendering/renderer.js
  defer acquisition and can report the active board GPU independently.
  Seven regressions reproduced including a thrown diagnostic, 476 passed
  (tests/unit/{*shared-renderer*,*gpu*,*phaser-game*,*context*,*canvas*,*theme-manager*,*background*,*startup*,*main*,*gpu-monitor*,*power*prefer*,*scene-lifecycle*,*display*}.test.js). Typecheck passed.
  **Superseded in part by fa36fa2 below. Do not ship ae5da4b alone.**
- P1 25b143a. The demo-state.js seek path assigned extra checkpoint
  fields to pooled pieces. A valid snapshot with blindTicks=120 hid
  all four cells of the next live O, and nested checkpoint metadata
  could be mutated. A checkpoint still referencing the actual current
  piece restored J as null after reset. Clone before reset, keep
  restored data out of the pool. Repro node replay-transition.mjs 1
  then node replay-transition.mjs 10000 (from project root). All
  10,000 transitions clear after the fix, zero changed checkpoints,
  hidden cells or retained active pieces. Scoped lint clean. 613 passed
  (tests/unit/{*replay*,*demo*,*checkpoint*,*seek*,*piece*,*blind*,*spawn*,*single-player*,*session-rng*,*active-board*,*fixed-tick*,*randomizer*,*match-compat*}.test.js).
- P2 546eaac. The shared renderer dropped its resize listener while
  retaining a scheduled resize. Timer count 1 → 0. One failed then
  44 passed (tests/unit/{*shared-renderer*,*gpu-resilience*,*context-loss*,*resize*,*startup-error*,*throttle*,*active-theme*}.test.js, one worker).
- P2 182b9ff. Split TexturedQuad and ParticleSystem into dedicated
  background modules. Remove three unused typed arrays (13 bytes per
  firefly) and per-transition duration arrays. No shader or RNG change.
  Checked staged diff by reconstructing the file and diffing against
  HEAD, including all moved lines. Cleared all four renderer lint errors.
  Typecheck passed, 1,478 passed using the ae5da4b group plus
  tests/unit/{*particle*,*asset*,*graphics*,*glow*,*webgl*,*wolfhour*,*firefl*}.test.js
  then 44 passed as for 546eaac after braces only.
- Browser GPU recovery. Use qa-tools/shared.sh and layer-cycle.cjs
  per kit README. Chromium SwiftShader 640×360 DPR 1, High, seed 281229.
  Compared release, ae5da4b and 182b9ff. Separate test of the shared
  surface. One context allocated overall. Identical pixel hashes,
  nontransparent counts and draws at nine points including five real
  WEBGL_lose_context losses/restores per build, 40 cycles per build
  and a textured overlay. Zero GL errors. Six particle layers,
  counts 120+100+80+40+50+60. No full theme performance inference.

### Earlier initialization experiment, then correction

Repeated the High two-browser test as above, without other heavy jobs.
Labels isoB, isoA, isoAR, isoBR (B = ae5da4b, A = 6cf8def release).
Run compact-high.py and lobby-times.py isoA,isoAR isoB,isoBR in
qa-tools. Both builds completed all 64/64 synchronous key checks. No
unhandled exceptions. Median of four clients per build unless specified.

| Measure (ms) | Release | ae5da4b |
|---|---:|---:|
| Game's menu-ready log with intro skipped | 4469 | 3555.5 |
| getContext calls over 100 ms per client | 4 | 3 |
| Total time in these calls | 3508 | 3586.5 |
| Online request to list | 13430 | 14258 |
| Host request to playing, two each | 38551 | 41747 |
| Host prepare to playing, two each | 5390.5 | 5452.5 |
| Peak queue delay, worst observed | 13448 | 14940 |
| Peak frame gap, worst observed | 9482.9 | 9299.6 |
| Forced resync input hold, two each | 618.5 | 321.8 |

A Phaser context in the final run blocked for 5,659 ms. Only 12–21
frames per client. Menu-ready −20.4% but list +6.2% and host to play
+8.3%. These noisy trials do not establish an end-to-end speedup.

- P1 correction fa36fa2. Followed up on worldSwitch46 in LOBBY_NIGHT.md.
  First trial directly showed a long main-thread task shifted into a
  Forest → Wolfhour switch in the online list. 2,335 ms versus 288 ms
  with early allocation at 15c9831, both rendered all six layers.
  Using pG for ae5da4b, pF for 15c9831, from the checkout run
  CPUS=0,1,2,3 W=800 H=480 THEME=forest SHOT=1 COLD=1 DELAY=0
  bash qa-tools/switch-app.sh context1 pG pF. Four switches per launch.
  The app now prepares before the initial world, on quick mode entry
  or before an invite reaches the board warmup. Same shared surface
  reused for later switches. Four failed then 54 focused and 944 passed
  (tests/unit/{*shared-renderer*,*gpu*,*phaser-game*,*context*,*canvas*,*theme-manager*,*background*,*startup*,*main*,*gpu-monitor*,*power*prefer*,*scene-lifecycle*,*display*}.test.js tests/unit/{*online-board*,*online-network*,*steam-invite*,*lobby*,*startup*,*warm*,*initial-theme*,*intro*,*game-mode-manager*,*theme-resume*,*phaser-core*}.test.js). Scoped lint zero errors and typecheck clean.
  Repeat with context2 pF pH pH pF (pH = fa36fa2) underway.

Next confirm measured switch times and whether staging helps at the
actual menu. Check the final foreground lobby build, then finish the
remaining CPU, lifecycle and quality checks. No failed Git checkpoints.

## Display ownership and graphics recheck · 22:13 CET

Continued from 981947f. All commits locally verified on the same branch.
Focused commands use node_modules/.bin/vitest run --maxWorkers=1 --no-cache
followed by the lists below. Browser probes use immutable candidate snapshots.

- P2 95e16c4. src/ui/next-queue-ui.js, src/rendering/draw.js and
  app teardown. An old ResizeObserver scheduled work after reinitialization.
  Release detached slots, subscriptions and both style owners after
  retiring gameplay. A surviving canvas has no stale piece to restore.
  Six failures before, 21 passed after, tests/unit/{next-preview-presentation,application-cleanup}.test.js
- P2 5a8436e. draw.js and main.js. Replacing a panel with unchanged
  score left it blank. A burst of three writes queued three callbacks.
  Clear the previous panel, remembered grid and frame, and pulse each
  changed stat once next frame. Three failed then 38 passed, as above
  plus tests/unit/{hud-stat-pulse-batching,speed-readouts}.test.js
- P2 837f460. Fractional vertical position 10.75 crashed the DOM lock
  fallback indexing the contact row. Match the board grid flooring,
  preserve all nine staggered vertices and the bottom glow. No evidence
  of this happening on the Phaser path. Removed a redundant unconditional
  branch and four lint errors. One failed then 40 passed, adding
  tests/unit/dom-lock-ripple.test.js to the group for 5a8436e.
- P2 9c00349. Duplicate theme reads in opponent-watch-manager and
  next-queue-ui dropped from two to one per owner per change. Also
  unwind a partially subscribed TetrominoStyleManager on failure. Only
  cache fully initialized owners in the Phaser base scene and draw.js.
  Four failed then 161 passed. Scoped ESLint zero errors.
  tests/unit/{tetromino-style-lifecycle,*opponent-watch*,*phaser-board*,*phaser-scene*,*preview*,board-look,parhelion-tetrominos,*lifecycle*board*,*board*lifecycle*,local-versus-seat-next-queue}.test.js

Shared context comparison context2 as described for fa36fa2 above.
All 16 transitions completed. Controls remained in view in the checked
screenshots. First switch main-thread task 306 / 308 ms on 15c9831,
427 / 226 on fa36fa2. Experience still poor in software graphics, first
frame gaps 2668 / 3024 versus 3034 / 3282 ms and total switch times
10772 / 11648 versus 14870 / 6900 ms. No consistent time gain. Preparing
the context prevented a second 2.3-second allocation in these trials.

Next run the integrated simulations against 9c00349 and verify the
foreground sweeps. The 20-minute Git checks remain in effect.

## Integrated stress and failure recovery · 22:24 CET

- 7c22d31 recorded code through 9c00349. From that checkout used the kit
  README commands, with final replacing core for the replay output folder.
  All 52 seeds agreed across all six frame rates and with the base commit.
  349,416 solo, 355,728 Infinity and 940,944 local placements. lifeB
  repeated the 1,000 mode and 500 theme trials with no retained timers,
  listeners or cached worlds. 500 endurance rooms, 500 repairs and 500
  rematches with host promotion, 1,000 disconnects, 3,000 agreed views.
  Heap after GC at the end 15.40 MB. Same test doubles as earlier.
- lastHour, eight simulated Wi-Fi seats. 281229 then 522072 then 573842.
  All 24 views agreed, 158,623 applied inputs, 3,372 rejected inputs,
  zero timers after drain. Across latest on five link seeds still 538
  requests, 519 holds, 266.992 s active holds, 29 above one second,
  p95 1,024 ms and max 1,840 ms. No gain for this particular workload.
  X4 passed 17 recovery checks, 20 partitions, 84 election variants,
  17 other regressions, all 192 mixed-build views. Network simulations
  continued during isolated WebGL failure work. No changes to the code
  they exercise. Steamworks.js transport only exposes a single channel.
- P1 946f4c1. Failed canvas uploads in background-textured-quad.js leaked
  the new texture and could abandon restore or the current draw. Keep the
  previous image through a failed resize, redraw healthy layers and retry
  with the right dimensions. Three failed, 76 passed.
- P1 bc287e7. renderer.js and background-particle-system.js. A shader
  failure during restore left null program uniforms for the next draw,
  and 19 stale handles at shutdown. Release partial allocations, clear
  old handles while lost, retry from the existing loop with 250 ms to
  5 s backoff. Four failed then 80 passed. 49c6dec followed up when a
  layer added during loss encountered a null texture. Keep the source
  until restore. One failed then 81 passed. All three groups used
  node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{*shared-renderer*,*gpu-resilience*,*context-loss*,*renderer-resilience*,*gl-restore*,*background*,*startup-error*,*theme-resume*,*performance-render*,*texture*}.test.js
  and scoped ESLint. Chromium shared.sh as above, realRestoreLayers with
  layer-cycle.cjs and faultRestoreLayers with layer-failure.cjs on the
  bc287e7 tree. Five actual WebGL losses in each. The latter injected a
  null vertex buffer, upload exception, shader status failure, null
  particle buffer and null texture coordinate buffer on successive
  restores. Both matched all nine release pixel hashes and draw counts
  with zero GL errors, including 40 further scene changes.
- P2 ed2dbe9. Preflight found the Odyssey abort fix was four lines above
  the 4,133-line ceiling. Consolidate the duplicate entry/return timing
  calculations and heavy theme sets in odyssey-transition-budget.js.
  A standalone test needed the existing board-juice mock, so grouped the
  eight cases with the level session tests. All passed before and after.
  node "$d/timings.mjs" matched 9,720 decisions against 6cf8def. Fitness
  passes, OdysseyMode 4,054 lines by the check. 155 passed, zero scoped
  source lint errors, one worker with tests/unit/{odyssey-level-session-lifecycle,odyssey-portal*,journey-*-transition,odyssey-world-return*,odyssey-journey-pacing,*opponent-presentation*,odyssey-*-entry*,*odyssey-duel*}.test.js

Foreground test sequence control, fa36fa2, fa36fa2, control (finalA, finalB,
finalBR, finalAR). Median menu log 4,692.5 → 2,797.5 ms, menu to list
13,769.5 → 15,034.5 ms, host menu to playing 40,205 → 45,330 ms.
Worst per-page queue median 10,935 → 9,948.5 ms. 64/64 immediate input
checks per build. Small sample, some one-worker unit tests on a different
CPU during this run. Next isolate context timing on identical source and
recheck release readiness. No failed Git checkpoints.

## Production checks and integrated network results · 22:40 CET

- Previous log a1ebf9b. M4 completed against the same network sources
  as X4. From qa-tools run bash coverage-matrix.sh candidate M4 3,
  node frame-check.cjs M4 and node cancellations.cjs M4. Same results as
  netA including the prediction warnings, 554 internal differences and
  996 matching deciding boards. Across 4,119 aligned samples the only
  differences were the same 21 predictions, 14 defeated states and four
  counters matching newer host data. All 410 views agreed on results
  across 86 matches. 28 spectator views, 50 rematches, 578/578 repairs,
  238,129 applied inputs and 2,873 routed attacks. Simulated 54,249 drops,
  17,370 duplicates and 52,224 reorderings. No failed sends or decodes,
  illegal inputs or exhausted transfers. 19 timers drained to zero.
  Nothing unaccounted for in the cancellation check, 42 rounds and
  186 views. This runs the actual protocol over simulated links.
- Isolated startup test on ed2dbe9. CPUS=0,1,2,3 PROBE=timeline and
  qa-tools/preheat.sh <arm> high then stall-sweep.sh <arm> <tag> first1.
  pK forces the original eager background context in the constructor.
  pL uses the shipping deferred path. Order pL stageA, pK earlyA,
  pK earlyB, pL stageB. python3 elapsed.py earlyA,earlyB stageA,stageB.
  Two independent Chromium clients per trial, High Forest on both,
  seed 517564 with netImpair=badwifi and netSeed=35122. Four client
  observations and two hosts per arm, no competing tests. All 64/64
  immediate inputs per arm passed. No unhandled errors.
- Median menu ready 5,166 → 3,135.5 ms (−2,030.5 ms, −39.3%).
  Choice to list 13,597.5 → 14,840 ms (+1,242.5 ms, +9.1%).
  Median of per-client worst queue delays 13,346.5 → 11,102 ms
  (−16.8%), longest frame gaps 8,733 → 8,383 ms (−4.0%).
  Host menu to playing 40,322 → 41,200 ms (+2.2%), individual pairs
  40,776 / 39,868 vs 33,810 / 48,590. Approximate host boot through
  play 54,187 → 52,691.5 ms (−2.8%) includes launching a second
  browser and serial lobby navigation. Keep the earlier menu with
  fa36fa2 protecting the first world switch. The remaining timings
  are noisy. Lobby stalls still need real-device attribution.
- 66297e8 tightens architecture ceilings for main (5,097 → 5,077),
  Odyssey (4,133 → 4,054), Local (2,184 → 2,151), core randomness
  and clock uses (141 → 138) and DOM globals (292 → 289).
  e6bcddf records the stricter ESLint ceiling after fixing 205 of
  261 errors (78.5%). npm run lint:ci now reports 56 errors,
  2,773 warnings (was 2,782), zero fatal. No new suppressions.
- Build at 66297e8 with unchanged production sources through e6bcddf.
  CPUS=0,1,2,3 bash "$d/qa-tools/build-check.sh" runs npm run build
  and verifies the Pages artifact including the tracked standalone
  review page at playtests/opponent-movement.html. Vite 7.3.8, 1 min,
  boot closure 3 chunks / 12 KB, main 4 / 1,402 KB. Existing large
  chunk and mixed import warnings remain. IP, Pages and release gates,
  npm ls --all and node scripts/native-bench.mjs --plan passed. Both
  npm audit and npm audit --omit=dev found zero advisories. TypeScript
  pragma count 252 at ceiling. npm run perf:budgets:gate passed against
  the historical reference, using Git-verified HEAD files in a scratch
  tree for the sparse checkout. Skipped both absent GPU memory metrics.
  This checks the recorded baseline only.
- Linux Electron 44.9.3 x64. Excluded the Pages-only review HTML for
  packaging, restored after. ELECTRON_ZIPS=/workspace/scratch/desktop33
  bash "$d/handoff/package-linux.sh" /dev/shm/sbflight28/desktop1.
  Checked pinned archive digest, local unsigned unpacked build with
  Steam disabled, 1,254 files passed afterPack checks. npm run steam:qa
  -- verify-native resolved 44 client and 11 relay symbols, addon loaded.
  bash "$d/handoff/desktop.sh" /dev/shm/sbflight28/desktop1/package/linux-unpacked/serenity-blocks "$d/desk1"
  ran on Xvfb with a fresh profile. At 1,279×799 moved left, rotated,
  hard dropped and verified four cells, paused, closed. 154 s including
  intro and capture. No page or console errors. Inspected both images.
- bash "$d/smoke.sh" modesFinal modes on the built site at
  /serenity-blocks/, Chromium 156, High, 800×480 with intro skipped.
  Single → Infinity → Serenity → local versus → Single passed in
  125.2 s, final board eight cells in two drops. Zero errors. Software
  graphics times measure the test run only.
- CHECK_CPUS=3 bash "$d/qa-tools/verify-source.sh" gates and repeat
  with CHECK_CPUS=4 and tag recheck. Both 5/5, typecheck, import
  boundaries (2,680 modules), architecture, theme lifecycle and lint
  ratchet passed. The outer command runner reported 1 for an explicit
  shell exit even when the traced script returned zero. Reproduced
  with just echo followed by exit 0. Independently verified all ten
  statuses were zero and both result files identical.
- bash "$d/smoke.sh" phoneFinal tap. Chromium emulated touch DPR 2.
  Tapped through warning and intro at 390×844, opened Single with
  Forest at 844×390. No passive errors or page / response failures.
  bash "$d/smoke.sh" rotateFinal cover. DPR 1 reduced motion. All
  13 resize samples covered the viewport, including eight before
  backing size caught up. No errors. Inspected all seven captures.
- The rotating landscape image showed one more issue. The first
  preview tile exceeded its bar. In the unchanged release stylesheet
  QA_CHROMIUM=/usr/bin/chromium node "$d/touch/queue.cjs" reproduced
  24/24 wrong initial sizes, including reduced motion. Up to 13.36 px
  outside the bar on each edge. Next fix the shared 200 ms size
  transitions in the solo layout, rerun browser and build checks,
  then the complete suite. No failed Git checkpoints.

## Rotation follow-up and recovered graphics failures · 22:55 CET

- Previous log a6b47b0. P3 16597c5. The two board layout test files
  directly import PostCSS but relied on Vite to install it. Declared
  the already locked 8.5.31 as a dev dependency. Matched npm's offline
  lock generation. npm ls --all and both audits clean. Scoped ESLint
  found zero errors and three inherited long lines in odyssey-board-layout.
- P2 dc806e6. public/styles/keystone-solo.css. Let the next-piece tiles
  change size immediately with their bar. Keep transform, opacity,
  shadow and border transitions. tests/unit/board-fill-layout.test.js
  failed before. 474 passed in 25 files with node_modules/.bin/vitest
  run --maxWorkers=1 --no-cache tests/unit/{board-fill-layout,board-walls,odyssey-board-layout,keystone-ui-guards,next-preview-presentation,local-versus-seat-next-queue,*resize*,*viewport*,*layout*,*mobile*}.test.js.
  QA_CHROMIUM=/usr/bin/chromium node "$d/touch/queue.cjs" 0/24 → 24/24.
  Checked three portrait/landscape pairs, two motion preferences,
  DPR 1 and 2. Maximum immediate overflow 13.36 → 0 CSS pixels per
  edge. All 24 settled layouts identical.
- Reran build-check.sh (56.44 s, same boot closure and warnings),
  release, IP, Pages, historical perf budgets, TS coverage and all
  five verify-source.sh gates (exact) on dc806e6. Passed with
  unchanged ceilings. bash "$d/smoke.sh" rotateFresh cover kept
  13/13 samples full-sized, no errors. Visually inspected the four
  new captures. Preview bar correct on both turns. Rebuilt Linux
  archive using the earlier procedure, 1,254 files, native checks passed.
- P1 open, Electron graphics under CPU load. Desktop run desk2 on
  dc806e6, Xvfb 1,280×800 SwiftShader concurrent with one source check.
  During intro, main-debug.jsonl recorded child-process-gone for GPU,
  abnormal-exit 512 at 22:47:34. One minidump with gpu_watchdog_thread.cc
  and ANGLE SwiftShader. Chromium restarted the process. Menu, input,
  four filled cells, pause and exit passed in 138 s with zero renderer
  or console errors. Marking this run failed for process stability.
  No uploaded diagnostics, profiles or crash dumps. Prior full run
  desk1 had no dumps or child failures. Kit desktop-health.cjs
  independently detects both outcomes and is now part of desktop.sh.
- P2 380aabc. The benchmark worker listened only for renderer death.
  Record abnormal GPU exit from before Electron readiness through the
  last measurement. Reject even an otherwise valid trial. Both
  startup and play regressions failed before. Clean exit and utility
  process controls passed. node_modules/.bin/vitest run --maxWorkers=1
  --no-cache tests/unit/{theme-fleet*,native-bench*,*bench-worker*,*perf-harness*}.test.js passed 46/46. ESLint clean on the
  new test. Direct worker lint outside the src gate had identical
  13 errors and nine warnings before and after (development dependency,
  formatting and destructuring). The default Electron binary fetch
  was unavailable. With ELECTRON_OVERRIDE_DIST_PATH pointing at the
  cached pinned runtime, Xvfb and node "$d/handoff/lab/run.mjs" --electron
  passed a synthetic page in the real worker. Two switches, 286 callbacks
  each in three windows. These are harness checks only.
- Compared fresh packaged application starts. Control from 4,198 Git
  objects at 6cf8def, same installed Vite and Electron toolchain,
  successful Linux packaging. Candidate dc806e6. Under concurrent
  taskset -c 4 npm run lint:ci (current tree for both), menu and
  preload reached at 53.557 and 42.121 s. No process losses, no dumps.
  Variable software timings, no speedup claimed. Next check pinned
  CPU sets, full suite and the recovery copy.
- 22:58. Follow-up from the kit using desktop-pair.sh. Three pinned
  cores, control then candidate 71.679 / 36.998 s to menu. The earlier
  lint check still used CPU 4 outside this set in the first run and
  part of the second. Four pinned cores, no competing tests, candidate
  then control 40.931 / 36.178 s. Fresh profiles every time. The
  candidate also moved, rotated, dropped, paused and exited in the
  latter pair. Checked its menu and game captures. No process failure
  in these four trials. In total one GPU failure across five task
  branch launches and none across three control launches. Too few to
  infer a rate or attribute the fault to a code change. Keep the
  watchdog enabled. Repeat on native hardware. Store readiness also
  needs the release Steam AppID and privacy contact flagged by the
  release script. No placeholder identity or address added.
- No changes to shipped game files since dc806e6. Last verified code
  commit 380aabc. All local Git checkpoints succeeded. Next run
  CPUS=0,1,2,3 WORKERS=4 bash "$d/qa-tools/full.sh" all with the
  tree clean, inspect named skips and multiplayer coverage, then
  verify the branch and recovery bundle.

## Final checks · 2026-12-28 23:12 CET

- The full run from ec6076a finished at 23:12:16 CET, before the
  08:00 limit. No file changes during the run. Vitest 4.1.12 with
  Node 24.22.3 on Linux AMD EPYC 9V45, four CPU equivalents. Used
  taskset -c 0,1,2,3 npm test -- --maxWorkers=4 --no-cache --reporter=verbose
  as above. 829.97 s. All 1,743 files passed. 33,630 passed (+199
  vs 33,431 at 6cf8def), zero failures. Three skips confirmed in
  three-precompile-live-restore.test.js (two r186-only checks)
  and crystal-cave-shaders.test.js (High-only composite on Minimal).
  No changes to those files.
- python3 "$d/qa-tools/verify-results.py" "$d/qa-tools/all" verified
  3,649 passed in all 233 selected multiplayer files, no skips. Matched
  the file summary to all tracked Vitest paths. The review kit includes
  evidence/checks/test-files.tsv, test-details.txt and full-suite.txt.
  The source lint ratchet only scans src. The worker's separate inherited
  lint output is recorded above.
- Reviewed the cumulative diff from 6cf8def. No added lint disables or
  skipped tests. The barrier test now requires the original READY time
  and a pending resend, plus a single flush. No shipped game changes
  since the final Vite build at dc806e6. Confirmed no further network
  changes since the integrated simulations. No visual quality changes.
- Verified restoration of all 667 new Git objects through ec6076a
  in an isolated bare repository. Checked the kit paths and setup,
  saved the comparison evidence and removed the temporary desktop
  packages and profiles. The final bundle includes this report too.
  From the extracted zip follow README.md with a complete checkout
  containing 6cf8def. Use FINAL-GIT.txt to compare the restored tip.
  Chronological log paths reference the original scratch run. The
  bot archive is expanded under bot/ in the kit.
- Next priority is to confirm GPU stability and delays in real Steam
  matches before considering a release. No push or deployment requested
  for this new session. All changes on the local task branch.
