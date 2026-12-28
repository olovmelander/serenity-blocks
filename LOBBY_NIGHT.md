# Multiplayer lobby and performance audit · 27–28 December 2026

**Fixed deadline** 2026-12-28 09:00:00 +01:00 (Europe/Stockholm, 08:00 UTC).
First clock reading 2026-12-27 23:43:24 CET. Reserve 08:15–09:00 for final
verification. The new request leaves both earlier deadlines intact.

## Recovery

- Use `codex/serenity-overnight-2026-12-27` in /workspace/serenity-blocks.
  Start and GitHub checkpoint `2980240d6178c1595e27ebddf960d8b229338d67`.
  Last tested game code on entry `102d9b89dc814ce170b8f317424bb370dedf30e7`.
  Started clean. No staged, unstaged or untracked user work. Read AGENTS.md,
  OVERNIGHT_AUDIT.md, SECOND_PASS_REPORT.md and the latest journal entries.
- Check `git log -10 --oneline`, `git status --short --branch`, both diffs and
  the clock. Preserve any later changes and resume the first unfinished
  check. Never roll the deadline forward. Keep later checkpoints local.
  Inspect the staged diff and verify every commit. Check for unsaved
  progress at least every 20 minutes. Save WIP with outstanding tests.
- Scratch logs and disposable profiles under /workspace/scratch/sb-night-28.
  Previous reproduction kit in /workspace/scratch/sb-postpush-8293d8b/handoff.
  No quality reduction, weakened tests, changes to gameplay speed or releases.

## Initial coverage and plan

| Priority | Scope | State at start |
| --- | --- | --- |
| P1 | Cold and warm lobby, graphics loss, slow peers, countdown, full theme startup | Prior software failures inspected, reproduce first |
| P1 | Admission, resync, authority, disconnects, partitions, migration, rematches, board parity | Rerun required |
| P1 | Input latency, lifecycle and resource retention, repeated transitions | Unreviewed this pass |
| P2 | CPU and frame pacing, renderer scheduling, warm-up, redundant work and allocation | Unreviewed this pass |
| P1–P2 | Gameplay modes, save, settings, audio and navigation regression | Unreviewed this pass |
| Release | All Vitest files, targeted regressions, build, type, lint, dependency, packaging and integrity | Rerun required |
| Hardware | Real Steam, native GPUs and physical controllers | Unavailable on this host, retain runnable checks |

## Journal · Stockholm time

**23:44, 27 December.** Inspected branch, index, working tree, instructions
and all 11 outgoing commits. The authorized single-branch push moved GitHub
from 8293d8b to 2980240. No tags. Verified remote branch and upstream at
2980240 and local and remote main unchanged at 07adf67062f663e7f3c50d79a8511f5ea3a1430a.
Next reproduce the two-page seeded full-theme failure. Trace graphics,
handshake and admission timing separately, then test fixes against baseline.

**23:56, 27 December.** Last verified code 784c933. Initial journal
e5c7061. Task branch only. The checkout remains free of unrelated edits.

- P0 reproduced in the real session code on a simulated wire. A 17 s
  local block at 4,500 ms of countdown let GO fire before the presence
  monitor. The host awarded a duel while the peer elected a successor.
  A blocked waiting room and a second block also dropped healthy peers.
  Four tests failed initially. A polling-only fix lost a responsive seat
  after repeated stalls, confirmed in a fifth red test with one silent
  and one live peer. Keep two seconds for queued traffic if either end
  of the overdue interval was loading. On consecutive blocks require
  evidence of contact since the previous wakeup for each seat. Preserve
  normal mid-round elections, explicit departures and host timeouts.
- 784c933 changed network/session-time.js, network/host-migration.js and
  multiplayer/ffa/presence.js. Six new cases in online-session-departures,
  35/35 passed. In Bash use `shopt -s nullglob` then
  `node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{online-session*,ffa-countdown*,*host-migration*,*peer-liveness*,ffa-session*,*round-delivery*}.test.js`.
  436/436 passed in 21 files. Typecheck and ESLint without inline
  configuration passed on the changes. Previous QA archive verified and
  set up with current and 2980240 control. `QA_CPU=4 bash smoke.sh arrival3`
  passed 17 attacks, 20 partitions, 84 migrations and 17 regressions.
  First combined shell wrappers reported status 1 even on explicit exit
  zero with login errexit. Reproduced independently, repeated successfully
  as checked shell commands. No Git failures.
- P1 full graphics baseline at 2980240. Two Chromium 156 software pages,
  1280×720 DPR 1, Forest High, local mock, badwifi link 35122, seed 517564.
  Scratch `bash soak.sh full01 base/trace.mjs` from the checkout using
  absolute script paths. Host lost the peer at GO, longest reported host
  task 19,590 ms. `DEBUG=pw:browser bash soak.sh menu01 base/detail.mjs --menu`
  through startGameWithMode also lost the peer. Two WebGPU device losses,
  two observed shared WebGL losses and 90 page errors. Chromium reported
  no backing factory for its WebGPU swap buffer. The same issue reproduced
  in a minimal two-canvas test with no game. The Vulkan SwiftShader
  configuration in driver.cjs presented five frames, but vkbase01 timed
  out booting a second page. Compare separate processes before attributing
  this to a player GPU. No visual or driver defaults changed.
- Next address duplicate scene rebuilds on shared canvas restore, then
  stale join metadata and welcome packets, private lobby presence, invite
  order and leaving the browser. Reproducers in scratch theme_start and
  admission. Preserve graphics, retest the two entry paths independently
  and keep the full suite for unchanged code snapshots. The offline source
  control was copied before code edits. A sparse archive command attempting
  to fetch unavailable objects was stopped. Removed only four old scratch
  dist outputs from my previous builds to make space. No checkout cleanup.

**00:08, 28 December.** Previous log 42e8c3a. Last verified code 6c7ed98.

- P1 renderer recovery 80700c3. Shared WebGL context loss destroyed
  particle recipes, reused invalid buffers and restarted unrelated Three
  scenes. In renderer.js and base-theme.js retire handles on loss, retain
  CPU state, restore only the owning layer and honor concurrent device loss.
  Four regressions in shared-renderer-restore.test.js. Two early fixture
  errors corrected before the red/green check. In Bash run Vitest as above
  with `tests/unit/{shared-renderer-restore,base-theme*,theme-*,forest*,wolfhour*,gpu-*,webgl-*,performance-render-counter,wait-for-theme*,startup*}.test.js`.
  2,369/2,369 in 96 files. Typecheck and architecture passed. No additional
  lint findings. Scratch `node "$d/theme_start/shared.mjs"` exercised both
  orders of device and canvas loss. Real browser test from each source root
  `CPUS=4 PORT=5197 CACHEID=check bash "$d/shared.sh" tag "$d/shared.cjs"`.
  Chromium ANGLE SwiftShader, frozen Wolfhour particles and one quad,
  720×405. Baseline blank after first loss, error 1282, zero draws and two
  scene starts. Candidate one start, six particle systems and seven draws,
  identical pixels and zero GL errors across three restores. Captures inspected.
- P1 browser cleanup 6c7ed98. Cancelling by flag alone left a 16 ms P2P
  interval reading in the menu. A subsequent Steam invite saw the cached
  mode ID and skipped activation. Reuse normal exit in OnlineMultiplayerMode,
  and in steam-invite-manager check actual activation and notice outcome.
  Four initially failing cases. Used the real constructor for initial
  isRunning after the incomplete fixture returned undefined. 125/125 via
  `tests/unit/{online-networking-init,online-match-stage-sessions,steam-invite*,online-session-exit,game-mode-manager*,online-play-notice*,lobby-type}.test.js`.
  No additional lint diagnostics. Architecture passed. Scratch
  `node "$d/theme_start/revisit.mjs"` confirmed no old poll and a new
  invitation works in the simulated mode. Invite still joins before resume.
- P1 match preparation still fails. Two Chromium processes through the menu,
  Vulkan SwiftShader, independent renderers and bridged mock networking.
  At 2980240, duo01 measured a 26,202 ms task. duo02 traced 54,789 ms in
  the host's synchronous Phaser WebGL getContext. At 80700c3 duo807 blocked
  for 76,326 ms in the same call. The responsive peer correctly times out
  a silent host. No device or context loss or page errors in duo807. These
  are failure samples, not a speed comparison. Next move the board context
  creation before joining a timed lobby. Verify rematch and exit lifetimes,
  test identical High effects and recheck delayed lobby metadata and invites.
  Wire sweep early807 complete, eyes807 deciding-board checks in progress.

**00:21, 28 December.** Previous log dd4c880. Last verified code cbce541.

- Network control at 80700c3. In the QA kit `bash wire.sh early807 r807 4`,
  `node aggregate.cjs early807`, `bash eyes.sh eyes807 r807 early807 4`.
  14 seeded scenarios, 42 matches, 28 rematches, 1,493 attacks, 367 deaths,
  186 viewpoints. 996/996 deciding presentations agreed with the host's
  final grid and piece. 530 underlying actor grids differed after final
  confirmation. These were excluded from presentation by the existing
  final-board fix. 290 resync requests. Earlier long-tail recovery remains,
  longest measured freeze 1,648 ms. No claim of live Steam verification.
- P1 cbce541 in online-match-board.js and OnlineMultiplayerMode.js prepares
  one dedicated Phaser renderer before showing the lobby. Detach and sleep
  it without input listeners, retain only the game and its textures, remove
  the old scene and create a clean one per player round. Keep board size,
  sampling, effects and settings. Release on failed entry or deactivation.
  Three initial failures and a timeout/retry case in online-board-renderer.
  861/861 passed via Vitest as above with Bash
  `tests/unit/{online-*,*phaser*,*board-scene*,*frame-rate*,*presentation-clock*,steam-invite*,ffa-countdown*,game-mode-manager*,lobby-type}.test.js`.
  Typecheck, architecture and scoped ESLint comparison clean.
- Chromium 156 ANGLE SwiftShader renderer fixture, 400×800 DPR 1, 60 cap,
  CPU 4, synthetic fixed board, exit during active effects. Five animation
  frames before effects, two before dispose, four after. Software multiplayer
  also running on CPUs 0–3. Earlier shots differed only in the pulsing
  shadow. Set the shadow clock to 5,000 ms in the fixture. All 12 first/last
  PNGs then matched the control pixel for pixel. No page or GL errors.
  `bash cycle.sh 41 bench1 r807 rcbce rcbce r807 r807 rcbce` then
  `python3 summary-cycles.py bench1 r807 rcbce`. Each run used one initial
  boot then 40 measured rematches. Browser contexts unchanged, WebGL games
  41 → 1 per run. Pooled setup ms across 120 rematches per revision, not FPS.
  Mean 54.66 → 5.91 (−89.2%), median 46.05 → 2.15 (−95.3%), p95 123.5 →
  13.5 (−89.1%), p99 175 → 39.7 (−77.3%). Above 50 ms 52 → 1. Worst 190.7
  → 226.9. Control medians 23.95–65.65 vs 2.0–2.5. Substantial variance.
  Dormant game costs four nodes and 18 listeners. Both variants ended with
  25 nodes and four listeners after exit. All candidate scenes were retired.
- Still open. Direct two-process baseline direct807 lost a peer, 26,553 ms
  host task. park01 reached play on both clients but a screenshot exceeded
  45 s. The guest waited 54,140 ms creating GL before lobby entry. queuePark
  logged 16 outstanding WebGPU batches on one device, up to 90,978 ms to
  complete. Blocked WebGL calls eliminated a healthy client and the resync
  probe found no game. Two-frame queue prototype parkQ2 reduced the backlog
  but first-use shader program queries still took up to 18,507 ms. The
  report returned zero after a timeout ended the game. Next validate a
  stricter report, finish testing bounded queueing and precompile board
  shaders. Queue tests and independent experiments in progress. No desktop
  performance inference from these failures.

**00:31, 28 December.** Previous log bb4c2ff. Last verified code 9012855.

- P1 evidence quality 564ec15. The old soak returned success after both
  players saw a result caused by a timeout. Record connected seats, check
  all local identities and reject player timeout logs even after a rejoin.
  Missing game during the probe goes through the normal live resync error.
  Four red cases. All 17 passed in tests/unit/mp-soak.test.js. Scoped ESLint
  clean. `node scripts/mp-soak.mjs --report="$d/parkQ2"` and soloQ2 now
  return 1, originally 0. With a Vite server on 5197 and Chromium 156,
  `node scripts/mp-soak.mjs --base=http://127.0.0.1:5197 --chrome=/usr/bin/chromium --players=2 --seconds=30 --seed=517564 --impair="netImpair=badwifi&netSeed=35122" --probeResync --suspendTheme --out="$d/rosterok"`
  retained both seats, 32/32 keys applied in the input event, one requested
  recovery completed. Also logged a final ACK timeout during a transfer.
  Host throttled. Use only as a functional check. No performance inference.
- P1 26342a2 bounded outstanding frames per WebGPU queue. Mark completion
  after the draw without awaiting the GPU on the UI thread, share the
  budget across the same device, tolerate retirement and leave skipped
  frames and WebGL untouched. Three red cases, 22/22 targeted tests.
  6,024/6,024 via Vitest with `tests/unit/{*theme*,forest*,wolfhour*,gpu-*,webgl-*,*pipeline*,performance-render-counter,wait-for-theme*,startup*}.test.js`.
  Typecheck and architecture passed. No added lint findings. A separate
  512×256 WebGPU clear test showed occasional skips under CPU contention,
  31 in 2,700 opportunities vs none. Repeat without concurrent load before
  judging the ordinary frame pacing cost.
- P1 9012855. A hidden warm-up that drew just flat shapes and one texture
  reached play and yielded two Forest High screenshots (inspected) but a
  guest still blocked 17,559 ms and the match ended on timeout. Traced the
  actual programs for 1, 2 and 3 textures, the flat graphics and the two
  colour filter passes. Link all six in one hidden frame. Wait for postrender
  and remove the warm-up scene before the lobby. Two earlier failures, 32
  focused and 862/862 related tests, scoped ESLint clean. Chromium fixture
  glwarmcode linked six programs once over 20 boards, pixel-identical first
  and last shots vs 80700c3. No GL or page errors. First two-process
  prototype allQ2 kept both clients playing, 5,597 ms startup including
  countdown and one 319 ms peer resync. Largest measured in-play tasks
  80 and 89 ms. Frames throttled by software. GPU service emitted shared
  image diagnostics on browser shutdown. Next run the complete suite and
  repeat the two-process cases on frozen 9012855. Check menu latency,
  old protocol replies, invite timing, private lobby races and recovery.

**00:54, 28 December.** Verified 95a426c and 62bb11a. Local only.

- Complete regression on frozen 95a426c (code 9012855). `taskset -c 1,3,4 npm test -- --maxWorkers=3 --no-cache --reporter=verbose` passed 33,174 in
  1,718 files, including 2,560 in the 163-file multiplayer selection.
  1,235.65 s. The three conditional skips were two alternate Three versions
  in three-precompile-live-restore and Crystal Cave Minimal. No failures.
- Five two-process Chromium trials at High, this time restricted to CPU
  IDs 0,2 alongside the suite. All linked six programs per seat before
  joining, no further links. Match startup 5,243–5,802 ms including countdown.
  Only the lossy link kept both players. Bad Wi-Fi seed 35122 still lost a
  seat to a 16.6–25.2 s guest task via the menu, direct helpers, simultaneous
  entry and a diagnostic without hidden theme warm-up. Two scratch tests
  waiting on the hidden WebGPU queue failed too. One wait hit 45 s. Discarded.
  Extra trace probes on the unchanged game passed one of two. In cdp901_first1
  the guest task at +36.2 s was a Canvas2D FinalizeFrame / SharedContextRateLimiter
  GPU wait of 20,198 ms (50 ms CPU) following an opponent next queue update.
  Trace canvas submission timing next. No timeout or quality changes.
- paceB, 3 × 1,800 opportunities per build with 60 warm-up frames, the
  small 512×256 WebGPU clear microbenchmark. Mean 60.003 → 59.925 Hz
  (−0.13%), 1% / 0.1% lows 59.524 / 59.524 → 52.781 / 27.688. Both
  16.7 / 16.7 / 16.8 ms at p50/95/99 and zero frames over 50 ms.
  Five misses clustered during concurrent compilation in the first
  candidate run, zero in its next two. Repeat in isolation.
- P0 62bb11a, OnlineMultiplayerMode.js and tests/unit/lobby-type.test.js.
  A delayed public match lookup changed the next private game's ID and
  advertised its join link. A late player or spectator could already be
  playing while still seeing the waiting room. Register match listeners
  before the first reply. Keep the ID private and apply public chat rules
  until metadata belongs to the current game. Five new failures before,
  495/495 passing across 24 files after (`vitest run --maxWorkers=2 --no-cache tests/unit/{lobby-type,online-play-notice,online-match-stage-sessions,steam-invite*,online-lobby*,lobby-waiting*,ffa-countdown*,online-session*}.test.js`).
  Simulated wire cases now set up and activate on all three delayed joins
  and the control. Leaving during lookup cleanly returns to the list.
  Stale public response writes no presence keys. No live Steam.
  Scoped strict ESLint still has the same 10 errors and five warnings
  as 9012855. Address separately. Next check overlapping native joins.
- Chromium UI baselines, disposable DOM. Switching rooms carried a private
  draft into public chat in the waiting room, results and play. One chat
  reached 311 destroyed rooms. After 350 local sends the history still
  had all 350. Replaying a full 100-line history rebuilt chat 101 times.
  Next isolate each UI lifetime, cap retained entries and test a batch draw.

**01:02.** Verified 61206a4, fef90f6, e3e2fcb and a90cf3c. No branch
changes outside this audit.

- P1 fef90f6. OnlineMultiplayerMode now restores OnlineChat in one panel
  render. Chromium development fixture, disposable 400×800 DOM, 270×340
  scroll area, 100 synthetic lines, CPU 4, three warm-ups then 16 measured
  restores per run. Six interleaved runs ABBAAB on r901 and the isolated
  patch, other CPUs running two games. 101 → 1 renders. Same final 50
  lines, latest local line and moderation. Mean 176.0 → 3.4 ms (−172.6,
  −98.1%), median 175.0 → 2.4 ms, p95 274.5 → 9.8 ms. Component time.
  Two red tests then 150 passed across 11 files.
- P1 e3e2fcb. A permanent chat listener kept detached rooms alive. Each
  real session owns its room and a visible room owns its subscriptions
  and confirmation sheet. Drafts cannot cross from private to public on
  any of the three surfaces. Same-room lobby and results drafts survive.
  Four red tests then 275 passed. Chromium on the actual mode, 310 create /
  show / destroy cycles, forced GC. After the first ten and after 310,
  DOM nodes 4,695 → 71,893 before, 347 → 347 after. JS listeners 83 →
  2,183 before, 13 → 13 after. 311 → 0 callbacks to destroyed rooms.
  A delayed leave no longer closes the next room. No browser exceptions.
- P1 a90cf3c. Lobby, results, game and relay now share the existing
  100-message history limit. Activity and rendered chat bounded, plus
  the welcome. Four red tests. After `vitest run --maxWorkers=2 --no-cache tests/unit/{*chat*,online-peer*,online-match*,ui-input-lifecycle,keyboard-text-entry*,core-menu-lifecycle,online-room*,online-results,mp-*,*lobby*,*sheet*,relay-network-unreachable}.test.js`,
  279/279 across 20 files, typecheck and architecture passed. No added lint
  findings. Repeated Chromium tests, 350 sends, all sent, 350 → 100 retained,
  352 → 100 activity entries, old draft never transmitted. No page errors.
- Other devtools traces caught compositor waits of 10,974–12,264 ms even
  with no slow JS callback. Testing two separate changes to next-piece
  painting against the frozen control. Three simulated 20-minute, eight-seat
  games running on a90cf3c. Next handle delayed join handshake messages,
  native session ordering and invite start. Recheck all multiplayer cases.

## 01:18 CET · late welcomes, native entry and invite order

- P1 4a5f797. Seven red join cases. In ffa/join-handshake.js discard
  stale welcomes before mutating lobby or protocol state. An early match
  announcement cannot consume a join attempt. Keep the retry for the
  matching nonce. Focused 55/55, then 1,045/1,045 with
  `vitest run --maxWorkers=2 --no-cache tests/unit/{ffa-join*,*handshake*,*protocol*,*host-migration*,online-session-*,online-peer*,match-compatibility,steam-networking*,online-match*,lobby-type}.test.js`.
  Scoped lint clean. Replay `node --import="$d/load-env.mjs" "$d/admission/welcome.mjs"`
  recovered after loss and inverted replies. The ten-second failure
  left no protocol binding. No illegal state transitions.
- On the frozen 4a5f797 tree, `bash "$d/verify-wire.sh" r4a5 A4a5 3`
  passed 17 attack offsets, 20 partitions, 84 v2 host migration and 17
  archived regression cases. Simulated 14 link/player combinations,
  42 games including 28 rematches. 1,493 attacks, 367 deaths, 186 views.
  All 996 displayed deciding boards matched, including 530 whose internal
  grids had since changed. Remaining risk across 274 measured recoveries
  is input freeze time of 416 ms median, 912 ms p95, 1,648 ms max.
  124 of those on the worst Wi-Fi profile. Three games over one second.
  In the first 3 × 20 simulated minutes of `bash "$d/long.sh" r4a5 duration4a5 4`,
  outcomes and timing matched the earlier a90cf3c run except generated
  record IDs. 24 agreeing seat results. All 477 resyncs completed.
- P1 9ab25a8. Nine red overlapping Steam entries. Real SteamNetworking
  against simulated IPC with a single native handle wrote settings to a
  newer lobby and leaked failed entries. OnlineMultiplayerMode and
  lobby-entry serialize native operations, release partial entries and
  keep the newest request. Added ten cases in online-lobby-entry.test.js.
  An early check caught an exit latch reset too late on create failure.
  Corrected before commit. 585/585 in 29 files with
  `vitest run --maxWorkers=2 --no-cache tests/unit/{online-lobby*,*lobby*,online-room*,online-match*,online-play*,relay-network*,steam-invite*,steam-networking*,online-session-late*,main-settings-and-results-wiring}.test.js`.
  Typecheck passed. UI replay `node --import="$d/load-ui.mjs" "$d/entry-ui.mjs"`
  passed with asynchronous fake operation and matching identities.
- P1 eea3f8e. Invites could start a handshake before resuming the theme.
  GameModeManager signals readiness only to the current mode after theme
  and audio setup. OnlineMultiplayerMode/lobby-entry can cancel obsolete
  waiting requests. Four red tests then 194/194 across 17 files with
  `vitest run --maxWorkers=2 --no-cache tests/unit/{game-mode-manager*,online-lobby*,lobby-type,online-match*,online-networking-init,online-play*,online-room*,steam-invite*,*theme-resume*,main-start*,main-*-mode*,game-mode-ui*}.test.js`.
  `node "$d/theme_start/revisit.mjs"` now shows theme resume before join
  in both simulated entries. No extra lint issues or visual changes.
- Last verified code eea3f8e. No failed checkpoints. Next finish the
  3 × 60 simulated minutes, compare queue pacing in isolation and test
  opponent preview coalescing for identical visible frames. Live Steam
  and representative GPU timing remain unavailable.

## 01:29 CET · pressure on the renderer and queued invites

- The subsequent 3 × 60 simulated minutes on 4a5f797 completed with
  eight seats. Seeds 271226, 242451 and 435073. Link 122709, case 7,
  v2 rates 33,7,16,32,17,4,10,20. 472,426 inputs applied, 10,016
  rejected (8,923 stale, 1,078 progression and 15 expired), 1,438
  resyncs started and completed. 24 agreeing outcomes. Zero lingering
  freezes and timers. Longest recoveries 1,488 / 1,456 / 2,000 ms. Review
  the remaining stalls and rejections before drawing conclusions.
- P2 bc618ac. OpponentWatchManager painted queues inside packet handlers
  before the browser could present them. Defer to the next existing board
  frame. Retain the newest queue through a partial update or paint error.
  Three new red tests, then 573/573 in 29 files with
  `vitest run --maxWorkers=2 --no-cache tests/unit/{opponent-*,*opponent-watch*,*spotlight*,*spectator*,online-stage*,online-play*,online-match*,mp-*,*mini-board*,*board-display*,online-session-*}.test.js`.
  No additional lint findings. Seven opponents in Chromium, 1280×720 DPR 1,
  15 warmup frames and 4 × 60 measured. Compare preview.cjs on r901 and
  deferQ1 with `PORT=5194 CPUS=1,3 CACHEID=room bash "$d/shared.sh" pixelsA_$tree "$d/preview.cjs"`
  from each frozen tree. All 240 hashes of 21 preview canvases matched.
  Six different queues before each frame, 2,520 → 420 draws (−83.3%),
  7,525 → 1,225 layout reads. One queue per frame, 420 → 420.
- In two Chromium processes with Forest High, CPUS=0,2, timeline probe,
  alternating normal menu and direct starts, r901, CPU-backed canvas and
  deferred previews each lost a seat in one of four trials (proofA).
  No evidence the CPU hint helps. The deferred change saves redundant
  work but the software compositor can still stall. Continuing at four CPUs.
- Isolated repeated 512×256 SwiftShader WebGPU clear microbenchmark
  `bash "$d/pace.sh" 1800 paceC rcbce qcandidate qcandidate rcbce rcbce qcandidate`.
  60 warmup frames per run. 5,400 measured per arm, no skips. Before/after
  26342a2 average 59.947 → 59.991 Hz (+0.044, +0.07%, within noise).
  Median 16.7 → 16.7 ms, p95 16.7 → 16.8, p99 16.8 → 16.8, over 50 ms
  1 → 0. 1% lows 54.53 → 58.46 Hz, 0.1% 32.64 → 51.15. Outliers
  dominate the tails. Gate cost 0.006 → 0.008 ms. No game FPS inference.
- P1 14f6f25. An invite could replace a countdown, miss the end of the
  victory beat or trigger the previous host's 45-second return timer in
  the new room. Four red tests (fixed a missing mock cleanup method first).
  SteamInviteManager now waits for the current OnlineMultiplayerMode to
  release the stage. Lobby release retires the modal and timer. 67 focused,
  1,063/1,063 across 56 files with
  `vitest run --maxWorkers=1 --no-cache tests/unit/{online-match*,online-departure*,online-room*,online-results,online-session*,online-lobby*,*invite*,*event-contract*,game-mode-manager*,ffa-round*,ffa-countdown*,*lobby*,steam-networking*}.test.js`.
  The first lint comparison flagged another import below mocks. Moved all
  imports in both tests, removed the obsolete suppression, rechecked 67/67.
  Scoped lint without inline configuration went from 17 errors to 6.
  Last verified code 14f6f25. Next check delayed test-client actions, trace
  compositor backlog and run the wider rule and protocol matrix on r17.

## 01:44 CET · active-render stalls and test controls

- P2 afc31b4. The local browser controls could ready or start a replacement
  game, report an unjoined seat or keep a 90-second timer after success.
  Nine red cases, 13 new cases total in local-mp-harness. Check identity
  again after awaits, share bounded lobby lookup, stop polling on host or
  session changes. Dev console only. Strict scoped lint 8 → 0 errors.
  229/229 via `vitest run --maxWorkers=1 --no-cache tests/unit/{local-mp-harness,online-lobby*,*lobby*,mp-*,online-session-late*,online-match*,*harness*,ffa-join*,*soak*}.test.js`.
- `bash "$d/coverage-matrix.sh" r17 B17 4` on 14f6f25. 86 simulated
  matches including 50 rematches, all 410 outcomes agreed (382 players
  and 28 watcher views). 615/615 resyncs completed, no failed sends,
  decode errors or lingering timers. Includes all 996 final board views
  checked on the standard sweep. Of 125,104 ms frozen input time in the
  sweep, 40% went to the upstream link and 44% to delivery after send.
- CPUS=0,1,2,3 PROBE=timeline with stall-sweep.sh first1 direct1 pair1
  screen1. r901 passed two of four, r16 (bc618ac) one of four. All five
  failed the timeout check, including four runs reaching the end with both
  seats. Forest High, two Chromium processes, mock Wi-Fi as above. Inspected
  host and peer screenshots. Full theme, boards, previews and effects visible.
  In refr901_pair1 a peer's compositor commit took 8,646 ms (8 ms CPU).
  The monitor declared host loss 8 ms before the queued heartbeats arrived.
  A second pause lasted 8,502 ms. The screen run elected 1 ms early.
- P0 617ca84. Replayed 8,650 ms and 18,000 ms blocks after several seconds
  of timers running with no frames. Three red cases including premature
  election and a duel loss before reading pings. In session-time.js use
  the prior pulse's stalled render clock to allow queued messages through.
  In ffa/presence.js check each seat for renewed contact on repeated
  stalls. Keep ordinary elections and timeouts with timely monitoring.
  Six new tests. Typecheck and strict scoped ESLint clean, 476/476 with
  `vitest run --maxWorkers=1 --no-cache tests/unit/{online-session*,ffa-countdown*,*host-migration*,*peer-liveness*,ffa-session*,*round-delivery*,*unified*loop*,*heartbeat*,*presence*}.test.js`.
  `bash "$d/cross-verify.sh" r19 X19 4` passed 17 attack offsets, 20
  partitions, 84 migrations and 17 archived regressions. In 48 mixed-version
  matches against 2980240, both host directions and protocols, 32 rematches,
  192/192 agreed results, 312/312 completed resyncs and zero leftover timers.
- Last verified code 617ca84. Running two controlled browser experiments.
  Compare one vs two queued theme frames before changing GPU policy.
  Reproduce delayed traffic during a real Chromium thread stall with two
  player pages, then check the candidate in full graphics. Next explore
  the high-latency input stalls and profile the simulation and controls.

## 02:05 CET · admission, renderer backlog and failure detection

- P0 617ca84 browser verification. In the QA kit run
  `CPUS=4 SPECS="8650-80" bash test-hold.sh firstHold r18 r19`, then
  `CPUS=4 SPECS="18000-80 8650-0 18000-0 8650-80" bash test-hold.sh confirmHold r19 r18`.
  Chromium 156 headless, disposable two-player pages, 800×480, 517564.
  After 3.64 s of stalled frames, block a main thread for 8.65 or 18 s.
  Delay incoming mock traffic by 0 or 80 ms. afc31b4 failed five of
  five including false duel endings. 617ca84 passed five of five with
  spectator, movement, display checks, results and rematch. No page errors.
  Theme suspended in this isolated experiment. Full effects tested separately.
- P2 c92a871. Added `--menu` to scripts/mp-soak.mjs to measure each
  online mode transition through the overlay, lobby creation/join and
  match startup separately. Require a running loop on both players and
  fail missing per-client measurements or decoding errors. Three red
  tests. 100/100 via Vitest `tests/unit/{mp-*,local-mp-harness,online-match-stage-sessions,online-lobby*,*event-contract*}.test.js`,
  20/20 focused after formatting. Scoped ESLint clean. Two-page CLI
  `CPUS=4 PORT=5194 CACHEID=cli MAXTIME=320 bash "$d/soak.sh" cliMenuSmoke scripts/mp-soak.mjs --menu --suspendTheme --seconds=10 --extra=noThemeWarm=1`
  passed under load. 11,190 / 9,425 ms to menu, 1,650 ms to lobby,
  6,153 ms through GO, zero decode failures. Replay filter active.
- Renderer probe trialQ. ABBA, two separate Chromium processes per trial
  at 1280×720 DPR 1, Forest High, software Vulkan, badwifi 35122, game
  seed 517564. In sequence, simultaneous menu selection and direct joins.
  Per process 16 inputs, 30 s observation with a forced recovery.
  `CPUS=0,1,2,3 PROBE=timeline bash lobbycompare.sh trialQ r18 r18q1 r18q1 r18`
  then `python3 summary-browser.py trialQ`. At afc31b4, one false guest
  timeout (7,426 ms task) in six. Scratch limit of one submitted theme
  frame passed 6/6. Median per-page longest fence 19,729 → 11,855 ms,
  longest synchronous entry call 4,502 → 1,676 ms, frames observed 6 → 12.
  Worst intervals still 10.83 → 11.03 s. Software saturation on four CPU
  IDs alongside CPU 4 diagnostics, too few frames for conventional FPS
  comparisons. No permanent one-frame limit selected.
- Diagnosis on 617ca84. `bash diagnose-full.sh r19 origins19 4` passed
  42 simulated games with 28 rematches, all 186 result views agreed.
  274 measured exact recovery holds, 416 / 912 / 1,648 ms median / p95 /
  maximum. 134 of 325 request attempts first differed by appended rows
  on the host. History bounds checked, attack 50, deaths 64 and kills
  10 are below the 512 limit. Next check for cooldowns on unsent
  requests and profile delayed garbage. Running an adaptive WebGPU
  comparison (trialA) and eight link seeds for the recovery baseline.
  Last verified code c92a871. No unsaved changes at checkpoint.

## 02:26 CET · respawn cooldown and a second compositor stall

- P1 c414b73 in ffa/peer-board-agreement.js. A finished board sent no
  recovery but consumed the three-second cooldown. Respawn then ignored
  a real divergence. Stop comparing eliminated and waiting boards. Keep
  previous placements when admission fails, require three new differences
  and retain the full cooldown on success. Three red cases with the real
  request guard and a mocked transport. Added waiting and previous-piece
  checks. Vitest with `tests/unit/{ffa-desync*,ffa-peer-board*,*resync*,*respawn*,*late-garbage*,*garbage-recovery*,*local-sim*,*prediction*,*consume*,*peer-local*,*placement*,*mismatch*}.test.js`
  passed 326/326, then 24/24 focused after the two additional cases.
  Fixed the import layout in the desync fixture, scoped ESLint clean.
  `bash diagnose-full.sh r21 origins21 4` repeated the 42 matches.
  Unsent requests from dead boards 34 → 0. Both builds had 291 live
  requests, 290 sidecar captures, 274 measured holds totalling 125,104 ms
  and 186/186 agreeing results. No general reduction in recovery time.
- Larger 617ca84 baseline from the QA directory. `bash linkwire.sh earlier19 "$d/r19" 4`,
  `BRIEF=1 node pairs.cjs earlier19`. Eight link seeds, 144 games of
  two simulated minutes, 720/720 results agreed. 491,356 inputs applied,
  5,648 stale placements rejected. 220,800 drops, 52,489 duplicates,
  180,575 reorders. 1,657 of 1,664 recoveries completed, seven cancelled
  with sync_stopped. Zero retry exhaustion, codec/send failures or timers
  left. 1,598 measured holds. Median / p95 / p99 / maximum ms
  496 / 1,072 / 1,376 / 2,016. 710 ms active hold per peer-minute.
- ABBA trialA, same four CPU settings, link, structure and script as
  trialQ. Compare r19 and r19a (scratch adaptive queue). Median per-page
  longest sampled GPU queue wait 20,379 → 10,097 ms. Maximum 22,543 →
  24,317 ms. Median slowest sync call 3,349 → 1,400 ms. Menu transition
  18,824 → 16,458 ms. Frames in the sample 6 → 14. Longest in-play
  task 9,220 → 6,374 ms. However, 6/6 vs 5/6 successful games. In
  trialA_3_r19a_pair1 the guest started an election 22 ms before queued
  heartbeats arrived. The renderer had briefly caught up before blocking.
- P0 483c279. Reproduced that failure on c414b73 with the ordinary
  queue. Stalled frames for 4.44 s, resumed for 1.35 s, blocked both
  main threads for 6,374 or 18,000 ms and delayed traffic 80 ms.
  Both guest elections fired incorrectly and 18 s also ended the duel.
  session-time.js now remembers the recent stall across up to two
  seconds of catch-up, only if the next check itself runs late. Regular
  departure deadlines and consecutive-stall rules unchanged. Two red
  tests. Same Vitest group as 617ca84 passed 479/479 including prompt
  elections after normal rendering resumes. Scoped ESLint clean. Run
  `CPUS=4 RESUME_MS=1350 SPECS="6374-80 18000-80" bash test-hold.sh catchingUp r21 r22`.
  Both fixed Chromium runs had no elections or deaths, preserved host
  and generation, completed rematches with a watcher and zero page errors.
  Watcher instrumentation prints stack traces intentionally.
- Last verified code 483c279. Next isolate ordinary pacing, combine
  candidate queue with recent-stall recognition, rerun browser,
  partitions and host migration. Investigate remaining recovery costs.

## 02:57 CET · WebGPU pacing, theme recovery and early GO

- Network gate on 483c279. `bash "$d/cross-verify.sh" r22 X22 4`
  passed 17 attacks, all 20 partitions, all 84 migrations, 17 archived
  regressions and 48 mixed-version games with 32 rematches. Both host
  directions, both protocols. 192/192 outcomes and 312/312 recoveries.
- P1 7c29697. In rendering/theme-submission.js keep two unfinished theme
  draws in ordinary use. When an observed queue completion takes at least
  250 ms, let that queue finish before another draw. Restore overlap after
  80 ms or less. Rejected completions release their slot. No resolution,
  effects, shader, target rate or gameplay changes. Two red cases, 8/8
  focused then 6,027/6,027 in the 183-file theme group used for 26342a2.
  Typecheck, architecture and scoped ESLint passed.
- Lightweight WebGPU pacing before implementation, same 512×256 setup
  as paceC. `bash pace.sh 1800 paceD r19 r19a r19a r19 r19 r19a`.
  5,399 draws in 5,400 opportunities on each. Average 59.969 → 59.991 Hz,
  +0.022 or +0.04%, within variation. Median / p95 / p99 / max both
  16.7 / 16.7 / 16.8 / 33.3 ms. No frames over 50 ms. 1% / 0.1% lows
  56.44 / 39.92 → 58.46 / 51.15 Hz, sensitive to isolated misses.
  Mean gate time both about 0.010 ms. No hardware FPS claim.
- `bash coverage-matrix.sh r23 M23 4`. 86 simulated games, 50 rematches,
  410/410 results including 28 spectator views, 623/623 recoveries. No
  remaining timers or send/decoder errors. 996 deciding presentations,
  same 530 underlying actor-grid differences after confirmation. Diagnostics
  on a detached 7c29697 copy traced 291 requests over 42 games. Of 113
  initial row additions with unchanged scores, 51 were already a lock
  behind, 25 were guarded by board state and 19 lacked an exact predicted
  pose. Keep exact recovery where the pose or row evidence is ambiguous.
- Production changes in a development browser. Same ABBA comparison as
  trialA with `CPUS=0,1,2,3 PROBE=timeline bash lobbycompare.sh trialC r22 r23 r23 r22`.
  4/6 → 6/6 successful games. Median page maxima for queue completion
  19,666 → 10,957 ms (−44.3%), sync call 2,600 → 1,317 ms (−49.3%).
  Median menu 19,289 → 16,386 ms (−15.1%). Per-page median frames 9 → 12.
  Median worst gap 9,325 → 9,416 ms, no improvement. One control died
  before measurements and the trials remain sensitive to software load.
  Both revisions sometimes tried to rebuild Forest after joining.
- P1 f5723b1. In trialC_1_r22_direct1 a healthy hidden theme was adopted,
  then reactivated 1.1 s later after a skipped draw. The new device timed
  out and the fallback blocked in getContext for 10,839 ms and shader
  query for 13,076 ms. The host removed that player. ThemeManager now
  distinguishes deliberate skips via BaseTheme. Give the first callback
  batch time to finish. Retire only the current check, restore the original
  receiver and methods, leave replacement lifecycles alone and still
  recover a dead loop. Four red tests then 1,285/1,285 passed with
  `tests/unit/{theme-render-verification,theme-manager*,theme-prewarm*,theme-lifecycle*,theme-start*,theme-resume*,theme-switch*,theme-build*,*frame-pacer*,base-theme*,forest*,shared-renderer-restore,theme-suspend*,theme-pause*,wait-for-theme*,startup*}.test.js`.
  Typecheck, architecture passed. Same 14 errors and three warnings on
  scoped ESLint without inline configuration as the prior files.
- Chromium Forest High lobby at 960×540. From r23 and r24 run
  `PORT=5194 CPUS=4 REPEATS=3 CACHEID=watch MAXTIME=240 bash "$d/shared.sh" "watchA$tree" "$d/liveness.cjs"`.
  Delayed actual queue promises and counted attempts to reactivate the
  theme without destroying the device. False restarts 3/3 → 0/3.
  Each draw resumed on release, no page errors. Inspected both captures.
- P0 7bfac44. A 7,527 ms compositing block in trialC_1_r22_first1
  began less than two seconds after GO. session-time.js now recognizes
  a complete missed render pulse before that block. One red test, plus
  a prompt election test on timely frames. Same departure group as
  483c279 passed 481/481. Scoped ESLint clean. Chromium reproduction
  `CPUS=0,2 FRAME_HOLD_MS=1650 SPECS="7527-80" bash test-hold.sh firstPulse r24 r25`.
  Earlier guest began a false election. Now both players stayed in,
  with spectator and rematch. No page errors.
- Last verified code 7bfac44. Running full Vitest all25 and X25 mixed
  wire checks. Keep code frozen during all25. Next address the clipped
  lobby list, misaligned columns and off-screen keyboard focus after
  room reorder. Browser prototypes under scratch, no source changes yet.
  No checkpoint failures.

### 03:14 CET · Longer regression runs and lobby display

- On 7bfac44, `bash "$d/cross-verify.sh" r25 X25 0,2` passed 17 attack
  cases, all 20 partitions, all 84 migrations and 17 archived regressions.
  Mixed build wire runs in both host directions agreed on 192/192 views
  over 48 matches and 32 rematches. `cd "$d/qa"` then
  `bash linkwire.sh later25 "$d/r25" 0` and
  `BRIEF=1 node pairs.cjs earlier19 later25` gave 720/720 results
  with 220,393 drops, 52,492 duplicates and 180,289 reorders. 1,670/1,677
  completed recoveries. No exhausted retries, send/decoder errors or leaked
  timers. Median / p95 / p99 / max holds 480 / 1,072 / 1,376 / 2,016 ms,
  compared with 496 / 1,072 / 1,376 / 2,016 ms previously. Simulated peers.
- `QA_CPU=2 taskset -c 2 bash "$d/verify-games.sh" r25 QA25` passed
  512 input cycles, keyboard and simulated pad stalls (108 each per mode),
  20,000 Stillfall HUD cycles and storage fault tests. The extended save
  run covered 100,000 steps, 300,470 edits and 60,125 injected faults.
  50,209 expected warnings. Negative controls with fixed cascade disabled
  can diverge on spawn. `taskset -c 2 bash "$d/clock-sweep.sh" r25 replay25`
  then replayed production timing for eight seeds at levels 1, 9, 40 and
  100 over 1,200 simulated seconds at 30, 60, 144, 240, 400 Hz and bursts.
  All 576 runs agreed within each configuration. Reference locks were
  181,131 solo, 87,995 local four player and 182,520 Infinity.
- `bash "$d/full.sh" all25` on 7bfac44 ran all 1,722 files. 33,258 passed,
  three skipped, one failure. The original source test expected a direct
  leaveLobby call after 9ab25a8 factored out the release. 088d363 checks
  both call sites and runs two rounds of real poll lifecycle with simulated
  preload IPC. Reversing the order in a disposable copy failed both tests.
  958/958 passed including all Steam files using
  `tests/unit/{steam-*,online-lobby*,online-networking*,online-board*,online-match-stage*,lobby-*,*poll-lifecycle*,online-play-notice,mp-*,match-compatibility}.test.js`. Strict scoped ESLint clean.
  Expanded the next multiplayer tally to include every steam-* test.
- P2 28e6691. Fixed empty results hidden below a sticky heading and fixed
  independent widths for each row in keystone-multiplayer.css. From r25
  and r27 run `PORT=5194 CPUS=4 CACHEID=watch bash "$d/shared.sh" sheetNAME "$d/lobby-size.cjs"`
  with a fresh name per run. Real CSS and component, mock listings in
  Chromium. 22/48 failures → 0 across 16 sizes and text scales, three
  states. At 960×540 help text moved from 105 px below the clip to 62 px
  inside. Worst column offset 126 → 1 px. Screenshots reviewed. One red
  guard then 1,143/1,143 passed in `tests/unit/{keystone*,*lobby*,*sheet*,*online*,*menu*,*gamepad*}.test.js`.
  Same four errors and 52 warnings in the existing guard file with
  inline lint configuration ignored.
- Last verified code 28e6691. Next fix off-screen focus after reordering
  (16/16 reproduced after layout fix) and contradictory availability.
  trialD is running against the frozen pre-layout r25. Full rerun pending.
  All local checkpoints verified.

### 03:28 CET · Independent room search and focus recovery

- P2 30dbe9b. LobbyBrowser scrolled to the first row while focus followed
  a Watch action down to y=2,324. Allow the browser to reveal it. Focus
  Refresh when the old action is unavailable so Enter cannot join another
  room. One red test, then 98/98 with `tests/unit/{*lobby*,*match-compatibility*,*gamepad*menu*,*menu*input*,*menu*focus*,*modal*focus*}.test.js`.
  From r27 and current with new labels,
  `PORT=5194 CPUS=4 CACHEID=watch bash "$d/shared.sh" focusNAME "$d/lobby-focus.cjs"`.
  Move the first room to last and back. Invisible focused buttons
  16/16 → 0/16. All three positions checked at every size.
- P2 f12bf88. Open with no seats could still read Open. Full with stale
  counts offered Join. Normalize member limits and advertised phase before
  choosing the badge and action. Preserve Drop in and Watch, keep Finished.
  Three red cases, 113/113 in `tests/unit/{*lobby*,match-compatibility,online-*drop*,*join*progress*,*spectat*,*steam*match*}.test.js`.
  Same six existing lint errors in the online-lobby-kind test fixture.
- P2 0d3ebc7. Refresh failure marked the ID invalid, replaced unrelated
  join messages, survived successful requests and appeared in a reopened
  list. Separate refresh alert with generation and visibility checks.
  Two red cases, then 190/190 with `tests/unit/{*lobby*,core-menu*,local-mp-harness,keystone-ui-guards,online-play*,*gamepad*menu*,*steam*match*}.test.js`. Scoped ESLint
  6 → 0 errors on the changed test and browser. With the above Chromium
  wrapper, `lobby-errors.cjs` injected a list outage for 16 sizes and
  three states. 48/48 → 0/48 failures. Screenshots reviewed. Repeated all
  size, error and focus checks successfully.
- P1 f0de188. The mode awaited the public list on activation. A slow
  search thus blocked the theme, Create, ID entry and invites beneath
  the cover. Start the search alongside normal theme startup. Label the
  pending list, retain the first-response poll cadence and discard
  replies after exit. Default callers can still await the results.
  Two red regressions after adding the standard Phaser doubles, then
  984/984 passed with `tests/unit/{core-menu*,*lobby*,*invite*,*game-mode-manager*,*online*,*intro-overlay*,*startup-activation*,local-mp-harness,ffa-countdown*,*theme-resume*,keystone-ui-guards}.test.js`. No new lint issues.
- From r30 (0d3ebc7) and r31 (f0de188), fresh labels,
  `PORT=5194 CPUS=4 CACHEID=watch COLD=1 FIRST_MS=30000 REPEATS=2 MAXTIME=420 bash "$d/shared.sh" listColdNAME "$d/slow-listing.cjs"`.
  Dev Chromium, 960×540, DPR 1, Forest High, software Vulkan with trialD
  on CPUs 0–3. Only the first search was held 30 seconds. Both controls
  started theme resume after the reply. Candidate started 9 and 3 ms
  after the request and exposed Create before the reply. Selection to
  usable browser 50,280 / 51,194 → 23,070 / 13,894 ms (mean −32,255 ms,
  −63.6%). Listed within 26 and 12 ms after release. No page errors.
  Synthetic delay, two cold entries per revision, substantial variance.
- Last verified code f0de188. Normal prewarm comparison warm31 and
  full-graphics two-process trialD running. Next complete suite all31
  with broad Steam and lobby coverage, eight-player profile and repeat
  browser rounds. Fixed cutoff remains 09:00 CET. No failed checkpoints.

### 03:48 CET · Full pass, graphics stress and board restoration

- `bash "$d/full.sh" all31` at 883a933 (code f0de188) ran every Vitest
  file. 1,722/1,722 files, 33,271 passed, three existing conditional
  skips, none failed, 901.52 s. All 3,070 tests in 193 multiplayer,
  Steam, lobby and menu files passed. `bash coverage-matrix.sh r31 M31 2`
  passed 17 attack offsets, 20 partitions, 84 migrations, 17 archived
  regressions. 86 matches, 50 rematches, 410/410 views agreed including
  28 spectator views. 623/623 recoveries. 56,902 drops, 18,411 duplicates,
  53,798 reorders, no stuck timers or codec/send errors. The same 530
  underlying grid differences at 996 deciding presentations as M23.
- Two-process trialD on 7bfac44, same profile and probe as trialQ.
  `CPUS=0,1,2,3 PROBE=timeline CASES="first1 direct1 pair1" bash lobbycompare.sh trialD r25 r25 r25 r25`
  then `python3 summary-browser.py trialD`. All 12 matches kept both
  players, 384/384 local commands applied, no rejected soak or false
  theme restart. Median start through countdown 5,190 ms. Median menu
  15,490 ms, maximum 23,088. Per-page worst GPU queue wait median
  11,018 ms, maximum 25,079. Median worst frame gap 9,983 ms,
  maximum 13,616. Worst forced recovery 8,071 ms. Chromium shared-image
  shutdown diagnostics persist. Renderer saturation remains a risk.
- Normal prewarm variant of listCold. `CPUS=4 COLD=0 FIRST_MS=30000 bash slow-block.sh warm31 r30 r31 r31 r30`.
  Both controls blocked on the listing, both candidates exposed Create
  while finding rooms. Usable at 44,466 / 49,860 → 14,553 / 12,357 ms
  (mean −33,708 ms, −71.5%). The new rows appeared in the DOM within 30 and 18 ms.
  No page errors. Both groups shared the machine with other tests.
- `bash profile-ffa.sh hot31 r31 0` used V8 sampling at 1.5 ms, eight
  independent simulated boards and the v2 Wi-Fi profile for three
  20-minute matches (271226 / 782188 / 194302, link 122709). All 24
  results agreed, 158,983 inputs applied, 447/447 recoveries completed.
  5,602 of 140,537 samples included restoreBlindSnapshot even in standard
  play. The largest single cost was firstTimerInRange in the test clock (50,474 samples).
- P2 8abd3cc. `bash record-binary.sh capture31 r31 0` sampled the actual
  hydration boundary over 16 games and 88 agreed outcomes. Of 844,795
  seat updates, 789,006 (93.4%) had no hidden cells. Skip mapping,
  expanding each shape twice and writing back empty times in blind.js.
  Always clear stale grid and piece times, update clocks and invalidate
  the renderer. A new regression measured two unnecessary shape reads → 0.
  Typecheck, strict scoped lint and 907/907 tests passed with
  `src/core/__tests__/{blind*,*garbage*,*board*}.test.js tests/unit/{*blind*,*garbage*,*attack*,*binary*,*snapshot*,*resync*,*migration*,*result*board*,*board*restore*,*interrupted*,*retained*,*versus*}.test.js`.
- Same code as 8abd3cc verified with `RECODE=1 node hydrate.mjs r32 capture31 verify`.
  Matched 540 frames, 2,552 seats, 1,366 seeded with stale data, 540
  partial restores. `node blind-random.mjs r32 100000 SEED` with 271226
  and 281226 matched 200,000 additional generated boards including
  missing grids. Timings on identical scratch code (altBlind31 = r32
  for blind.js). `CPUS=0 REPS=144 BLOCK=512 TASK=restore bash bench-wire.sh protoBlind31 capture31 r31 r32 r32 r31 r32 r31 r31 r32`.
  `python3 bench-wire-summary.py protoBlind31`. Four runs each. Node
  single-threaded, warm up 3,072 calls per case, 144 batches of 512.
  CPU µs per full set of players in the visibility step, eight-seat
  Wi-Fi 54.88 → 12.46 (−77.3%), standard mix 43.38 → 11.50 (−73.5%),
  Blind variants 14.49 → 11.91 (−17.8%, ranges overlap), Hot Potato
  12.15 → 3.44 (−71.7%). Eight-seat batch wall µs per call median /
  p95 / p99 49.16 / 105.98 / 180.63 → 10.11 / 36.34 / 54.10.
  These measure one operation in isolation under load, no FPS inference.
- Last verified code 8abd3cc. Recording a 48-round browser run and
  profiling the updated eight-seat replay. Separate scratch shortcuts
  for empty garbage lists and one-cell shape copies gave mixed results.
  No changes to hydration landed. Next verify actual decode cost,
  rematch retention and another graphics path. All checkpoints local.

### 04:02 CET · Repeated round retention, decode and graphics waits

- P2 28ac6ff. A retired pipeline session left quiet-frame waits blocked
  on a parked rAF for up to 5 or 9 seconds. Timeouts also stranded rAF
  callbacks. async-render-pipelines.js now finishes concurrent waits on
  end and cancels outstanding timers and frames. Two new failing tests
  then passed. 61 pipeline and 324 related tests passed, typecheck clean.
  No new scoped lint findings. Active session budgets and six quiet
  frames are unchanged. Run node "$d/hidden-settle.mjs" r32 10000 and
  repeat with r33. On the next task after retirement 0 → 20,000
  completed waits, 20,000 → 0 pending frames and timers each.
- 8abd3cc extended check. bash "$d/profile-ffa.sh" hot32 r32 4 and
  compare checks.out with hot31. Same event counts for 158,983 inputs,
  447/447 recoveries and 24/24 agreed over three 20-minute simulations.
  Samples containing restoreBlindSnapshot fell 5,602/140,537 → 1,487/117,814
  (3.99% → 1.26%). RECODE=1 CPUS=4 REPS=120 BLOCK=256 TASK=both bash
  "$d/bench-wire.sh" realBlind32 capture31 r31 r32 r32 r31 r32 r31 r31 r32
  then python3 "$d/bench-wire-summary.py" realBlind32. Codec round trip
  before timing hydrate + restore, same seeds, 3,072 warm-up and 30,720
  timed snapshots per trial. CPU µs/snapshot across four trials per side
  for eight on Wi-Fi 150.73 → 106.51 (−29.3%), standard mix 107.98 →
  86.54 (−19.9%), Blind variants 31.19 → 30.42 (−2.5%, overlapping
  ranges), Hot Potato 35.31 → 25.56 (−27.6%). Eight-seat batch wall
  median / p95 / p99 µs per snapshot 139.22 / 241.93 / 397.53 →
  94.35 / 169.66 / 365.28.
- CPUS=0,1,2,3 bash "$d/station-block.sh" r32 rounds32 48
  'netImpair=badwifi&netSeed=35122'. Three pages in one Chromium
  context, 800×480 DPR 1, mock transport and themes suspended for
  network isolation. 556 s, 47 host rematches, 98/98 mirrored grid
  and paint checks (median 0.66 s including polling, max 1.6 s), no
  errors. 4,346 sends, 449 drops, 41 duplicates, 285 reorders, 176
  reliable retries and 135 validation rejections. After forced GC
  PSS 1,510 → 1,341 MiB, peak 1,570. Host / guest / spectator JS
  heaps 48.70 / 47.71 / 46.81 → 49.94 / 48.56 / 46.71 MiB, nodes
  9,109 / 9,188 / 9,191 → 9,109 / 9,143 / 9,234 and listeners
  constant at 721 / 707 / 713. No sustained growth seen in this run.
- Last verified code 28ac6ff. In progress, full-quality lobby timings.
  Fresh profiles correctly selected Forest for unowned themes. Exclude
  those failed assertions from non-Forest results and seed disposable
  owned-theme profiles for the next sweep. Then investigate opponent HUD.

### 04:12 CET · Opponent status and the first click

- P2 f8d1799. The host, peer and spectator drew held seats without
  the reliable roster's disconnect bit. Board samples omitted presence
  or outlived reconnects. OnlineMultiplayerMode.js now reads the seat
  on each path and overwrites reused slots. In keystone-multiplayer.css
  a single Offline card takes precedence over Out / Next round while
  the seat is held. Four new failures then 700/700 passing with
  Vitest --maxWorkers=1 --no-cache tests/unit/{online-mp-*,online-session-*,opponent-watch*,*spectator*,online-match*,online-game-type*,out-card*,*keystone*}.test.js.
  From r33 then r34, PORT=5193 CPUS=4 CACHEID=card bash "$d/shared.sh"
  cardsNAME "$d/offline-cards.cjs". Real Chromium DOM with four tiles
  reproduced two overlapping titles twice, then showed one per tile.
  Verified screenshots of disconnect and return. Transport unchanged.
- P2 d048907. Auto-watch treated a partial stats packet as a complete
  living roster. It could miss a later respawn, keeping an eliminated
  board in view. opponent-watch-manager.js checks the merged seat flags,
  removing a Map, sort and strings per update. Two new red tests then
  250/250 passed, including mutation and manual selection, via
  Vitest tests/unit/{opponent-*,*spectator*,online-mp*,online-game-type*,online-match*,online-death*,online-spectate*,*roster*,*respawn*}.test.js. Same scoped lint debt in both fixes.
  CPUS=4 RUNS=240 BLOCK=4096 bash "$d/watch-block.sh"
  {r34,r35,r35,r34,r35,r34,r34,r35}:{7,1} > "$d/watch35.log"
  then python3 "$d/watch-results.py" "$d/watch35.log". Node 24, 32,768
  warm-up, 983,040 updateFromState calls per process, no DOM drawing.
  Four trials per build, Chromium on other cores. Seven opponents mean
  CPU 2.099 → 1.039 µs/call (−50.5%), batch wall median/p95/p99
  1.824/5.502/7.916 → 0.933/2.029/5.541 µs per call, GC events
  1,832 → 392. One opponent 0.362 → 0.135 µs CPU (−62.7%), 588 →
  122 collections. Small absolute cost, isolated from frame rendering.
- P1 c2026dd. Fast online entry with a skipped intro could start loading
  default Forest before the deferred task selected the owned theme.
  Sometimes Forest remained visible and other times both worlds loaded.
  main.js now resolves the first choice under the cover, joins a pending
  switch and respects newer choices, parked worlds and Windows safe mode.
  Timers, shader paths and visual settings unchanged. Five new failures
  then 550/550 passed with Vitest tests/unit/{main-*,game-mode-manager*,*startup*,*theme-manager*,*theme-resume*,*theme-switch*,*prewarm*,*theme-warm*,*lobby*,*menu*,*intro-overlay*,*loading-surface*,*level-journey*,*hub-entry*,*steam-invite*}.test.js.
  Scoped lint unchanged. Architecture fitness and npm run typecheck
  passed. Last verified code c2026dd. Next finish the 26 paired starts
  and check entry costs, including the cold module import and first frame.

### 04:26 CET · Owned-world verification, results and graphics recovery

- c2026dd verified. From the game root run CPUS=0,1,2,3 bash
  "$d/theme-owned-block.sh" owned36 r36 forest:0:0:1 forest:1:0:1 forest:0:8000:1 wolfhour:1:0:1 wolfhour:0:8000:1 crystal-cave:0:7000:1 crystal-cave:1:0:1 neon-district:1:0:1 neon-district:0:7000:1 ocean:0:0:1 ocean:1:0:1 sunset:1:0:1 sunset:0:7000:1
  followed on the same command line by the reverse order, omitting
  screenshots on all but the last reverse trial. Repeat on r33 with
  label owned33. python3 "$d/theme-pair.py" owned33 owned36.
  Chromium dev, High, WebGPU SwiftShader, 960×540 DPR 1, fresh owned
  profiles, skipped intro and mock lobby, normal / noThemeWarm with
  immediate or 7–8 s delayed entry, two orders. Other CPU work varied.
  All 12 immediate non-Forest starts loaded the wrong module first and
  5 remained in Forest (Wolfhour once, Sunset and Neon District twice).
  Now 0 extra loads, 26/26 correct worlds, Create visible, no errors
  or expired settlement budgets. Inspected Wolfhour and Neon District.
  All immediate median usable lobby 9,110 → 7,996 ms (−12.2%), maximum
  14,781 → 12,370 ms. Delayed median 6,481.5 → 6,603 ms (+1.9%).
  Only 2 of 7 comparable successful nondefault fast pairs improved,
  mean 7,626 → 7,576 ms. No consistent speedup. Menu visibility
  behind the cover regressed 2,625 → 3,325 ms for immediate entry.
  Profile serialization, shader warm-up and inactive work next.
- bash "$d/coverage-matrix.sh" r36 M36 4. All 17 attacks, 20
  partitions, 84 migrations and 17 regressions passed. 86 simulated
  matches including 50 rematches, 410/410 agreed results, 623/623
  completed resyncs, 237,496 inputs applied, 2,825 attacks, 558
  deaths. 56,902 drops, 18,411 duplicates, 53,798 reorders, no
  decoder or send failures or surviving timers. 996/996 deciding
  presentations agreed. The same 530 underlying actor grid differences
  remain after confirmation and are hidden by the authoritative boards.
- P2 d477c5a. The Phaser 4.2.1 framebuffer wrapper deleted objects from
  a lost context in the restored context. Browser trace localized four
  invalid deletes per loss. main.js and frame-rate-policy.js now attach
  the recovery hook once per game and forget only invalid handles on
  loss. The real Phaser wrapper test failed then passed. 243/243 via
  Vitest tests/unit/{*phaser*,*board-render*,online-mp*,*frame-rate*,main-*,*texture*,*context-loss*,*context-restor*,*webgl*,*game-mode-manager*,*board-scene*,*odyssey-opponent*,*local-board*}.test.js. Scoped lint clean of new
  findings after using Node's event emitter in the test. Architecture
  fitness and typecheck passed. From r36 then r37 run
  REPEATS=7 FREQ=2 PORT=5197 CACHEID=cyclecode CPUS=4 bash "$d/shared.sh"
  glNAME "$d/gl-lifecycle.cjs". 28 → 0 INVALID_OPERATION warnings.
  Extended r37 with REPEATS=101 FREQ=1 passed 202/202 restorations
  (101 active, 101 parked), one WebGL game, 101 scenes. Listeners
  back to baseline, no remaining canvas. Four 400×800 board images
  pixel-identical before/after, first/last, compared with compare.cjs.
  Last verified code d477c5a. Next shifted-clock rematches and profile
  the primary renderer during online play. No live Steam or native GPU.

**04:49, 28 December.** Previous log f3b10c7. Last verified code 6d08f7f.

- P2 822722d. Online had a hidden primary Phaser canvas still clearing
  WebGL and drawing its scenes at each presentation. main.js supplies
  the active Online predicate to frame-rate-policy.js. Use Phaser's
  original headless update for just that canvas. Keep the primary scene
  clock, the Three background and the dedicated online game. One red
  phaser-core-presentation test, then 612 tests, scoped lint comparison,
  typecheck and boundaries passed.
- Real High Wolfhour 960×540, software rendering, CPUs 0–3. From each
  snapshot run CPUS=0,1,2,3 PORT=5194 CACHEID=watch EXIT=1 PRIOR=1
  MEASURE=32 W=960 H=540 THEME=wolfhour COLD=1 SHOT=1 bash "$d/shared.sh"
  NAME "$d/driver.cjs". Candidate, parent, parent, candidate. Across
  two 32-frame samples per side after four warm frames, hidden GL clears
  and scene draws both 64 → 0, background steps 64 → 64. Time for 32
  frames 4931/6028 → 5847/5463 ms, too noisy for an FPS claim. Inspected
  screenshots. Four runs entered from single player, returned to 20/20
  menu draws, resumed actual board draws and locked four cells with a
  hard drop on either side. No page or GL errors.
- bash "$d/cross-verify.sh" r38 X38 4 passed 17 attacks, 20 partitions,
  84 migrations, 17 archived regressions and 48 mixed-version matches
  against 2980240, both host directions. 32 rematches, 192/192 views.
  CPUS=0,1,2,3 CLOCK_STATS=1 CLOCK_JUMP_MS=3600000 TRANSFER=1 bash
  "$d/station-block.sh" r37 shift37 24 'netImpair=badwifi&netSeed=35122'.
  Three local pages, 800×480 with heavy theme suspended to isolate the
  network. 23 rematches, 50/50 grid and paint checks, median observation
  0.79 s, max 1.73 s including polling. 2305 sends, 255 drops, 30
  duplicates, 147 reordered, 88 reliable retries. Zero errors, browser
  PSS 1450 → 1349 MiB, peak 1530.
- P1 6d08f7f. Full-theme simultaneous start trialE_1_r38_pair1 saw
  9251 ms blocked, a brief resumption, then 11070 ms blocked. Election
  started 19 ms before queued heartbeats arrived. The first draw can
  erase evidence of the preceding stall before overdue checks. Keep
  per-seat catch-up eligibility across an interrupted recovery, only
  for peers heard from since the last wake. Ordinary deadlines unchanged.
  session-time.js and online-session-departures.test.js. Both 11070
  and 18000 ms cases failed before, 484 related tests passed after,
  including a silent host. Scoped ESLint clean. CPUS=4 RESUME_MS=1250
  SPECS=11070-80 bash "$d/test-double.sh" wake39 r38 preview39. Both
  browser trials passed through a spectator rematch. With real timers
  this forced delay did not reliably reproduce the ordering.
- In progress, broader M39 network sweep and trialE independent pairs.
  Next validate deferring Phaser texture format discovery on demand
  across startup, real renderers, context recovery and all board modes.

**05:00, 28 December.** Previous log 0809bff. Last verified code 812eb27.

- P1 dace11e. Phaser 4.2.1 eagerly requested every texture compression
  extension at each renderer boot. The boards use ordinary textures and
  graphics. game-boot.js defers this table until first read in the primary,
  Online, Local and Odyssey opponent renderers. Only the exact installed
  Phaser version and our synchronous boot are eligible. Restore the
  method in finally, preserve other games, frozen or different libraries
  and deferred boots. No shader, asset, quality, resolution or timing
  changes. Three red phaser-game-boot tests, then 1,138/1,138 related
  Vitest tests, typecheck and boundaries passed. Scoped lint stayed at
  25 errors and 26 warnings with inline config off. New files clean.
- From each of r39, preview40 (= r40 source), preview40, r39 run CPUS=4
  PORT=5197 CACHEID=cyclecode REPEATS=4 bash "$d/shared.sh" NAME
  "$d/extbench.cjs". 20 real 400×800 renderer boots including warmups.
  Synchronous discovery 17 → 0 calls before ready, all 17 exercised
  on first request, same per-format table, no repeat queries or new
  listeners, no GL errors. CPUS=3 REPEATS=51 FREQ=1 PORT=5197
  CACHEID=cyclecode bash "$d/shared.sh" glsoak40 "$d/gl-lifecycle.cjs"
  in r40. 102/102 active and parked context losses recovered using
  one renderer. First and final restored boards and glsoak37-0.png
  identical across 320,000 pixels (compare.cjs, RGBA 340c0038b5e9).
- Eight cold High Wolfhour 960×540 DPR1 starts (r38 and experiment39
  prototype, CPUs 4, interleaved ABBA BAAB, other trials running 0–3).
  Median visible menu 23094 → 20510 ms, request to usable list 21474 →
  17182 ms (−20%), activate 8167 → 4906 ms, largest gap 7648 → 4701 ms.
  Repeat with CPUS=0,1,2 W=960 H=540 THEME=neon-district COLD=1 bash
  "$d/ext-app.sh" world40 r39 r40 r40 r39 r40 r39 r39 r40, then
  python3 "$d/ext-app-summary.py" world40 SHORT. All eight passed.
  Median menu 10730 → 8883, activation 3450 → 2922, largest JS task
  2128 → 1468, startup and online format discovery 962/740 → 0/0 ms.
  Total Online request 12709 → 15172 ms (+19.4%), largest gap 3508 →
  4058. Four samples per side, mixed background work, large variation.
  One pipeline wait on each side hit its budget. Investigate separately.
- P1 812eb27. The reverse order also matters. A heartbeat or ping
  delivered just BEFORE the first late monitor was excluded on a
  second long stall. session-time.js counts one preceding normal
  interval (500 ms host-migration.js or 1000 ms ffa-p2p-game-state.js).
  This does not change ordinary timeouts or allow pre-stall silence.
  Two failing online-session-departures tests, then 523 passed including
  both shorter and longer first gaps for a genuinely silent host.
  Typecheck passed, scoped lint unchanged (0 errors, 12 warnings).
  bash "$d/cross-verify.sh" r41 X41 3 passed all 17 attack, 20 partition,
  84 migration and 17 archived cases. 48 mixed-version matches with
  2980240, both host directions, 32 rematches and 192/192 views agreed.
- trialE on r38 passed 11/12, 384 input events applied, one election
  above. Running matching trialF on r41 and finishing M39. Next test
  verifying completed GPU work during a slow Online reveal, while
  retaining the full wait when work is deferred, missing or in flight.

**05:16, 28 December.** Previous log baf657a. Last verified code c854549.

- bash "$d/coverage-matrix.sh" r39 M39 4 passed 86 simulated matches,
  50 rematches, 410/410 results (28 spectator views), 623/623 resyncs.
  237496 inputs applied, 2825 attacks, 558 deaths. 56902 drops, 18411
  duplicates, 53798 reordered and 15220 reliable replays. No failed
  sends or decodes. 16 timers at cleanup, zero after drain.
- P2 11fa922. opponent-watch-manager.js allocated a concatenated key
  per pending row in every watched and spotlight meter, and coercion
  could leave a stale color when a non-string replaced a valid color.
  Compare ordered string values, drop removed rows and recompute
  height and classes only on total changes. One red test plus equal-count
  queue replacement in opponent-watch-hud-performance. 299 passed,
  no new scoped lint findings. No change to the queue or segment rules.
- Node CPU 4 under contention. CPUS=4 RUNS=180 BLOCK=4096 bash
  "$d/metertest.sh" r41:12 r43:12 r43:12 r41:12 r43:12 r41:12 r41:12
  r43:12. Repeat for 0 and 24 lines. Four meters, 32768 warmup updates,
  737280 measured per trial. At 12 lines median CPU per group of four
  2.544 → 0.469 µs (−81.6%), aggregate GC events 9070 → 0. Wall median,
  p95, p99 per update over batches 5.37/12.46/43.70 → 0.52/3.47/7.17 µs.
  At 0 and 24 rows CPU 0.112 → 0.049 and 3.532 → 0.701 µs. Four initial
  paints each run. Microbenchmark of the update code, no DOM paint cost.
- P2 c0cd09c. The shared canvas parked its own loop, but BackgroundScene
  still cleared and rebound it on every Phaser update. renderer.js now
  returns while empty, clears on removing the final particle system and
  resumes on the next layer or particles. Three red tests then 130 passed.
- P2 c854549. Four per-shader status queries serialized compilation and
  GL shaders and programs were left for GC. Check both linked programs,
  retain diagnostics on failure, release intermediate and failed handles,
  clean up current programs and forget invalid names on loss. Two red
  tests then 149 passed. Both commits extend shared-renderer-restore.
  Scoped lint unchanged at four errors and two warnings.
- Reproduce in r43, r44, r45 with PORT=5197 CACHEID=cyclecode CPUS=4
  REPEATS=12 bash "$d/shared.sh" NAME "$d/link45.cjs". 120 empty external
  ticks, one independent context recovery and twelve with six Wolfhour
  systems and an overlay, seed 414114. Clears 120 → 0 and program binds
  240 → 0 in the empty ticks. Over 14 initializations, compile queries
  56 → 0, link checks 28 → 28, shader releases 0 → 56. Zero GL errors.
  All three builds rendered 91 draws. Identical pixels across restores
  and versions (720×405, raw RGBA digest starts ccebbc411d3c).
- Running trialF. An isolated prototype for a faster loaded-theme
  reveal passed 73 pipeline tests. Four contended single-core Neon
  District trials all hit the existing wait budget. No benefit yet,
  keep it outside the game until verified in a controlled comparison.
  Next finish full-theme checks and rerun the complete suite.

**05:43, 28 December.** Previous log 3a2e923. Code c854549, tests 621510f.

- b54e1f8 raised checked modules from 247 to 250, including chat history,
  lobby entry and theme submission. Typecheck and check:boundaries passed
  (2674 modules and 10167 dependencies). npm run lint:ci passed at 277
  errors and 2793 warnings versus the original 286 and 2796. Palette
  and development release checks passed. SERENITY_RELEASE=1 still
  requires the real Steam AppID and privacy contact supplied by owners.
- taskset -c 4 npm run build at b54e1f8 passed in 96 s (2475 modules,
  1215 files, 589 MiB). Boot 3 chunks / 12 KB and 4 / 1393 KB. Large
  chunks warned. check:pages-artifact and check:ip-strings passed.
  BUILT=1 CPUS=3,4 W=800 H=480 Q=Minimal THEME=forest SCALE=0.5 TO=900
  SHOTS=1 bash "$d/qa/game-headless/run.sh" "$PWD" modes prodModes45 5180.
  Single, Infinity, Serenity, Local vs skilled bot, Single. Keyboard
  arrows, two drops (4 then 8 cells), 900 ms pause, resume, guide and
  menu passed in 101 s. Peak 970 MiB. No errors. Inspected three captures.
- Full suite all45 at b54e1f8, npm test -- --maxWorkers=3 --no-cache
  --reporter=verbose. 33308 passed, 3 skipped, 1 failed in 1072 s.
  Only the source pin detected the 8abd3cc blind restore refactor.
  Rechecked with node "$d/blind-random.mjs" r45 100000 281228 against
  the prior code. All equal, including 23657 with nonempty cell lists,
  12384 without a grid. bash "$d/cross-verify.sh" r45 X45 3 passed
  17 attack, 20 partition, 84 migration and 17 archived regressions,
  48 mixed matches with 2980240, both host directions, 32 rematches,
  192/192 playing views agreed. 621510f updates the source digest per
  match-compatibility.test.js. Compatibility 19, formats, fixtures,
  assertions and rules unchanged. 947/947 in 67 files passed, scoped
  lint clean. Next repeat all after additional targeted work.
- CPUS=0,1,2,3 PROBE=timeline CASES="first1 direct1 pair1" bash
  "$d/lobbycompare.sh" trialF r41 r41 r41 r41 versus trialE on r38.
  Two independent software Chromium clients, High Forest 1280×720 DPR 1,
  local relay, bad WiFi seed 35122, match 517564, 30 s. 11/12 → 12/12
  healthy matches, one false election → zero. Both applied all 384 inputs.
  Per-client median/p95 ms from menu to listing 16557/22655 → 16503/25604.
  Median peak entry task 3814 → 3060 (−19.8%). Live peak task p95
  11070 → 819 but max 11710. Recovery 417/767 → 436/678. Median/max
  longest queue wait 11420/26826 → 14018/21731. Longest frame gap
  9725/11300 → 10975/14799. Median 12 measured frames each. Significant
  remaining GPU stalls and variability. Repeating on r47 with M47.
- Discarded two experiments, no game changes. In world42c, cold High
  Neon District 960×540 and four cores, 8/8 loaded all 61 pipelines.
  Requiring a completed post-compile draw for an earlier reveal still
  took six quiet frames in every trial (median list 11420 → 12045 ms).
  In canvas46 a deferred WebGL context removed one startup allocation,
  median cold High Forest menu 13668 → 12334 ms but list 15190 →
  17834 ms and total 29999 → 29940 ms (four each under suite load).
  The isolated version passed 16 tests and 66 WebGL losses with
  identical pixels and no GL errors. However in worldSwitch46 the
  first 800×480 Forest → Wolfhour switch while online incurred a
  15169 ms main-thread task versus 373 ms with eager initialization.
  Kept eager context creation to avoid moving stalls into a live lobby.

**05:58, 28 December.** Previous log f2abc09. Last verified code cd9f822.
No failed checkpoints. The following cases use the local Chromium software
renderer and mock network, independent of production hardware.

- P2 9bb614f. In renderer.js even a particle-only frame bound both programs
  and repeatedly looked up both quad attributes. Bind populated passes,
  cache attributes on their program, share across systems. Two red tests,
  708 passed across 49 files. CPUS=4 PORT=5197 CACHEID=cyclecode REPEATS=16
  bash "$d/shared.sh" NAME "$d/layers48.cjs" from r47 then r48. Seed
  414114 at 720×405. Over 120 frames with six Wolfhour systems, binds
  240 → 120 and lookups 258 → 3. Add a texture and lookup count 240 → 2.
  Same 720 and 840 draws. All 17 forced losses recovered with no GL
  errors, identical pixels (particle hash starts 98fb1ce621cc).
- P2 0bd45d6. Alpha uploads for fixed-opacity particles and position
  copies between physics steps were redundant. Use the same dirty
  tracking as for size, refresh on respawn or restore and cover all
  four dynamic opacity behaviors. One red test, then 713 passed.
  Both extend shared-renderer-restore.test.js, scoped lint unchanged.
  Same command using moving49.cjs and REPEATS=360 in r48 and r49,
  full physics then interval 2, explicit respawn, wrapped wisp and
  restored context. 4336 → 2186 buffer uploads (−49.6%), all 2160
  draws in each. 13/13 distinct frame digests identical across builds.
- P1 9dd271f. The cached room still advertised Ready and the old host
  until the delayed refresh, and a second Start reached the game even
  after the room closed. lobby-waiting-room.js refreshes roles before
  revealing controls, defers initial avatar work until after greeting,
  rejects late or wrong-role clicks and avoids identical DOM writes.
  Two failing lobby-waiting-room-spectator tests then 748 passed.
  In r49 and r50 use CPUS=4 PORT=5194 CACHEID=watch bash "$d/shared.sh"
  NAME "$d/room50.cjs". The first synchronous sample after role change
  now matches the refreshed one. Late Start and Ready calls both 1 → 0.
  Unchanged refreshes (240) made 720 → 0 mutations. No lint increases.
- P2 cd9f822. The previous mp-sheet.js focus callback took selection
  from chat and focused Leave on a reopened surface. Ignore that stale
  restoration. Focus the eligible primary action after the greeting,
  before fallback on the next frame, only on the active waiting room.
  Three new red multiplayer-layer-focus regressions, then 117 passed.
  Same command with focus51.cjs in r50 and r51. Verified Start after
  host transfer, Ready on rejoin, chat while typing, dialog above chat
  and no hidden focus. Inspected both 1280×720 keyboard captures.
- bash "$d/coverage-matrix.sh" r47 M47 4 passed 17 attacks, 20
  partitions, 84 migrations, 17 archived regressions and the network
  matrix. 86 matches, 50 rematches, 382 playing and 28 watching views
  all agreed. 237496 inputs, 2825 attacks, 558 deaths. 623/623 resyncs,
  56902 drops, 18411 duplicates, 53798 reordered, 15220 reliable replays.
  Zero send / decode failures, stranded timers or exhausted retries.
  Next collect trialG, build at cd9f822 and rerun full regressions.

**06:14, 28 December.** Previous log da9c7cb. Last code cd9f822.
Tree clean during full run all51, 28174 passes so far, no failures yet.

- TrialG, same command as trialF with r47 repeated four times. Both
  passed 12/12 with all 384 inputs, no false timeouts. Median/p95 ms
  from menu request to usable list 16503/25604 → 15080/21335, slowest
  entry task per client 3060/5497 → 2708/3910. Recovery 436/678 → 405/771.
  GPU queue wait 14018/18901 → 11269/16887 but maximum 22713. Median
  samples 12 → 14, worst frame gaps 10975/13383 → 9258/10383. One
  8106 ms task in trialG_1_r47_first1 included an 8100 ms Chromium
  compositor commit with only 8 ms thread CPU. Large variance still
  prevents direct hardware estimates. The 12 trials use independent
  Chromium processes bridged by a simulated wire. No native Steam.
- taskset -c 4 npm run build on cd9f822 passed in 122 s, 2475 modules,
  1215 files. 589 MiB. Boot 3 chunks / 12 KB plus 4 / 1394 KB.
  Bundle size warnings. Both artifact and shipped string gates passed.
  CPUS=4 bash "$d/desktop-check.sh" r51 51. Electron 44.9.3 with Xvfb
  and a disposable profile. Via preload with synthetic IPC both v1 and
  v2 exactly matched 3072 snapshots advanced by 40 ms per tick plus
  256 on real timers. No decode, validation, drop or send errors, no
  packets remaining. Desktop D-Bus service warnings on this host.
- CPUS=3,4 bash "$d/extended-browser.sh" QA51 ledger edges hud denied-pad
  ok-pad cursor-sleep display slow missing denied offline. All 11
  production scenarios passed. 800×480 initial, Minimal Forest, scale
  0.5. Ledger across 18 sizes plus 52 edge cases at DPR 2, Infinity
  HUD/minimap, fullscreen, keyboard with gamepad permission denied and
  allowed, cursor sleep and wake. Inspected 320×568, 568×320 and
  800×480 captures. Peak 944 MiB. The two injected song list problems
  logged 1 and 2 expected errors, both recovered on the second request.
  Missing and denied AudioContext remained playable. No listening test.
- Current work isolated in scratch to protect the full run. Confirmed
  duplicate avatar IPC and lost simultaneous writes. Six red tests plus
  disconnect coverage, seven green on revised52. Also reproduced the
  641×360 Start button hidden behind chat, inaccessible invites and
  a clipped roster. One red layout guard. Prototype revised53 passed
  68 Chromium checks with Steam-shaped test IDs. Next integrate after
  all51, rerun checks, then pair production builds. A 48-match local
  three-page run with alternating backward clock corrections is running.

**06:23, 28 December.** Previous log dff9be6. Last verified code bff9954.

- CPUS=0,1,2 WORKERS=3 bash "$d/full.sh" all51 on cd9f822. 1725 files,
  33321 passed, 3 skipped, 1018.51 s. All 3085 in 194 multiplayer files
  passed. Separately, shift51b stopped in game 21 of 48 under concurrent
  load on CPUs 3,4. The host had no standings refresh within 5 s after
  a backward wall-clock adjustment. Its independent RAF heartbeat also
  stopped after one frame, peer after zero. Pings continued. Comparing
  with shift51c on 0,1,2,3. Keep the 5 s check and seed 35122.
- P2 0577cb8. Every seat requested a portrait twice. Replies overwrote
  each other and storage hits evaded memory eviction. One queue for all
  card and explicit batch calls in steam-service.js, merge at reply,
  bound memory and reuse storage reads in a synchronous burst.
  Removed duplicate work in lobby-waiting-room.js. Six red tests, all
  seven new tests now green. 1025 passed in 59 related files, typecheck
  passed. Scoped lint 10 → 9 errors, 29 warnings unchanged.
  node "$d/avatar-soak.mjs" r52 20261228 10000 on identical revised52
  source. 138412 replies checked, 725 exceptions, 3291 empty, 762
  storage reads denied and 1706 failed writes, all injected. Peak four
  concurrent calls, none left, cache sizes within 50 and 100.
- CPUS=4 bash "$d/portrait-block.sh" cards52 r51 revised52 revised52 r51
  revised52 r51 r51 revised52. Detached Chromium component, eight seats,
  90 stored 4 KiB entries, mocked 7–10 ms IPC, concurrent suite. Four
  runs each. Empty avatars, 56 samples each, median/p95 synchronous
  redraw 8.65/63.4 → 1.25/8.9 ms (−85.5% median). Reads 24 → 1, IPC
  16 → 8. Eight overlapping redraws, 20 samples, 82.3/191.2 → 7.7/22.7
  ms (−90.6%), peak calls 96 → 4. On first success all eight displayed,
  persisted 2 → 8. Warm median 0.75 → 1.25 ms, p95 6.2 → 11.1 ms,
  possible regression on only eight samples. The native integration
  currently returns null. No native Steam timings.
- P1 bff9954. Chat covered Start, a shared HUD height cap hid invitations
  and scrolling was suppressed on focus. In 42 host/peer checks against
  r52, 16 clipped primary actions, three missed center clicks and four
  edge failures. Scoped waiting-room grid, roster and overflow fixes in
  keystone-multiplayer.css and reveal focused actions. One red layout
  guard, 199 related tests passed. Scoped lint unchanged. Run profiles53.cjs
  via shared.sh with SIZES in the kit, then repeat with PRESERVE=1.
  68 cases per run across 34 viewports and text sizes, both passed with
  zero missed controls or badge overlaps. Inspected 641×360 and 320×568
  with 20 px text. Next diagnose the heartbeat loss, compare production
  timing and test clipboard failures and long results tables.

**06:32, 28 December.** Previous log f5c8d86. Last verified code 6364e02.

- CPUS=0,1,2,3 CLOCK_STATS=1 CLOCK_JUMP_MS=-3600000 TRANSFER=1 bash
  "$d/station-block.sh" r51 shift51c 48 'netImpair=badwifi&netSeed=35122'.
  Two Chromium pages and watcher, theme paused for isolation. All 48
  rounds and 98 board/grid/paint checks passed, median observed 880 ms.
  The two refresh deltas in round 21 were 568/393 ms. 96 samples
  median/p95/max 358/848/1249 ms. 496 drops, 44 duplicates, 269
  reorders, 199 reliable resends, 128 rejects accounted for by old pings
  or duplicate/delayed pings, pongs and snapshots. No page errors.
  Retained listeners 722/708/714 and frame counts unchanged. Post-GC
  heap changes +1.55/+1.05/−0.11 MiB, peak browser PSS 1570 MiB.
  This does not resolve the isolated five-second gap on two busy CPUs.
- P2 2035203. Missing clipboard showed a checkmark, permission errors
  were silent and stale IDs could still be copied. Reset confirmation on
  hide, new click, ID or privacy change, allow manual selection and
  report the outcome to assistive technology. Six red tests, seven
  green, 1104 passed in 63 related files. Typecheck passed, scoped lint
  0 errors, 22 → 21 warnings. copy54.cjs via shared.sh on 320/641/1280/
  1920 widths with a stub only. All four failed before, passed after.
  All 68 preserved-scroll profile checks still passed.
- P1 6364e02. A pending focus callback on a destroyed results panel
  threw on null.contains. A late winner portrait could replace the new
  one, a failed image removed the initial, and a one-hour correction
  made a 30 s reminder show 3627 s. MatchResultsModal now checks the
  active layer, drops old timers, keeps the current initial until its
  image loads and measures elapsed time on the monotonic clock. Six red
  tests. Corrected the test DOM double for HTML escaping, then 932 tests
  passed in 60 files. Typecheck passed. Scoped lint clean of errors
  with nine existing warnings. resultLife55.cjs before four violations
  and a page exception, after zero of either.
- Build at bff9954 passed in 113 s, 2475 modules and 1215 files. Same
  chunk warning. Boot, artifact and shipped string gates passed. Paired
  production timings in progress on those assets. Next fix results
  layout and retained focus. results56.cjs on 6364e02 found 39/68
  primary actions clipped and 34/68 stale focus targets after role
  changes. All controls were reachable by scripted scrollIntoView.

**06:49, 28 December.** Previous log 5941449. Last verified code 276cab8.

- Production board timing at bff9954 against the pre-push production
  assets, same game source as 2980240. From the checkout export
  W=640 H=360 Q=High SCALE=1 WARM=12 MEASURE=48 TO=190 CPUS=0,1,2,3,4.
  Run bash "$d/qa/game-headless/repeat-pairs.sh" timing53 "$d/oldprod" "$PWD".
  Repeat with REVERSE=1 and reverse53. Run compare.py timing53 reverse53
  from its browser directory. Eight fresh Chromium 156 runs, seed
  20261227, board 400×800, High, cap 60, background suspended to isolate
  the board, SwiftShader Vulkan. No GPU timer extension. Four medians per
  arm compared. Average FPS 59.930 → 59.941 (+0.02%), 1% lows 38.789 →
  40.887 (+5.41%), 0.1% lows 21.217 → 22.945 (+8.14%). Median/p95/p99
  frame ms 16.7/17.55/19.15 → 16.7/17.15/19.10. Over 33.34 ms 5 → 3,
  over 50 ms 1 → 0. No >100 ms gaps or long tasks. Main task CPU time
  3848 → 3318 ms (−13.8%), JS p95 0.85 → 0.50 ms (−41.2%), draws/frame
  1.118 → 1.117. Heap delta +3.39 → +2.21 MiB. Menu and active medians
  2363/8062 → 2487/8191 ms. Only 1% lows, p95 frame time and p95 JS
  had non-overlapping measured ranges. No physical GPU extrapolation.
- Key event to changed-state postrender median/p95 5.25/29.2 →
  14.45/31.25 ms. All 144 events reached the first postrender after the
  event. In three candidate runs events arrived ~2–3 ms after a frame
  versus 11–12 ms in three controls. Existing offsets are all multiples
  of 1/60 s. Follow up with repeat-keys.sh and phase-summary.py.
- P1 004e245. Fixed the results grid, long-name battle log, action focus
  across host changes and stale scroll offsets. Even a 1 ms transition
  on all properties under reduced motion moved the focused action by 228
  px at 640×480 with larger text. Keep normal motion, avoid this transition
  in reduced mode. Two red tests. Existing optical-scale guard caught a
  literal radius, replaced with the matching token. 252/252 green, same
  scoped lint, typecheck clean. resultscroll56.cjs and motion56.cjs with
  PRESERVE=1, 68/68 each, no missed actions, role focus or scroll issues.
  Inspected captures including 641×360, 960×540 and 1280×360.
- P2 276cab8. Both online music sync calls waited for the full fade even
  after playback started. Reuse playback readiness while the current
  track still fades in. Waiting for the actual start, other modes and
  both fade durations are unchanged. ready57.cjs substituted silent PCM
  for media in the local browser only, simulated volume 0.6. Exploratory
  Ocean/Wolfhour/Crystal Cave waits 4651/4653/4632 → 2593/2625/2674 ms.
  Same-track Forest 0 → 0. One new red online test, a single-player
  control, 1431 passed in 98 related files, typecheck passed and scoped
  lint unchanged. Three try57 launches could not bind port 5196 during
  resultH56, fourth passed. Repeating all four arms in switch57 against
  004e245. The wrapper reports individual failures even on exit 0.
- M55 on 6364e02 passed 17 attack, 20 partition, 84 host migration and
  17 archived regressions. Network matrix still running. Next finish
  audio pairs, rerun the full suite with the two-CPU heartbeat diagnostic,
  then repeat paired input and full-theme two-client trials.

**06:56, 28 December.** Previous log 7e3552a. Last verified code e099410.

- M55 passed all 86 simulated matches, 50 rematches and 410/410 result
  checks (28 spectators). Same totals as M39, including 623/623 resyncs,
  56902 drops, 18411 duplicates and 53798 reordered. No failed sends or
  decodes, exhausted retries, illegal inputs or timers after drain.
- switch57, CPUS=0,1,3,4 bash "$d/ready-block.sh" switch57 with
  r56/revised57 (identical to r57) in these orders. Ocean ABBA cold,
  Wolfhour BAAB 7 s prewarm, Crystal Cave ABBA cold, Forest BAAB immediate.
  All 16 succeeded including the formerly blocked cases. All used real
  browser playback of local silent PCM, High 960×540, 0.6 volume. With
  track changes, six per arm, audio wait median/p95 4639/4670 →
  2591/2625 ms (−2048 ms, −44.1%). Fade-ins 2051/2053 ms in both.
  Usable lobby 11485/14211 → 9942/13266 ms (median −1543 ms, −13.4%),
  overlapping ranges. Ocean 13039 → 12819, Wolfhour 9079 → 7123,
  Crystal Cave 12010 → 9942 ms. Same-track Forest 7455 → 7018 ms,
  audio wait 0 → 0.5 ms. Only two trials per arm per theme. The wait
  reduction is clear, the size of the end-to-end benefit varies.
- P1 e099410. Injected null from HTMLCanvasElement.getContext during
  opponent field initialization. A failed next-piece canvas threw and
  aborted creation of the other six boards. A grid-only failure left
  seven blank even after restoration. OpponentWatchManager skips failed
  slots and retries on recovery, with a one-second fallback on the
  existing loop. Three red tests, including the fallback while other
  HUD elements are missing. 1110/1110 across 70 files. Scoped lint
  20 → 19 errors, warnings unchanged, typecheck passed. missing58.cjs
  via shared.sh on 276cab8 and e099410. No-failure, preview, grid or
  both, all now have seven painted boards and 21 previews each, no errors.
  preview.cjs, same 240 frames and exact pixels across 21 canvases.
- Next freeze code for all58 and shift58, repeat the strict backwards
  correction scenario on CPUs 3,4 with an independent timer and RAF
  observer. Continue production timing, cross-version and full-theme
  checks before the final 08:15 window.

**07:14, 28 December.** Previous log 898276d. Last verified code bc78807.

- all58 on e099410 (journal 898276d). CPUS=0,1,2 bash "$d/full.sh" all58.
  1727/1727 files, 33349 passes and the same three skips in 952.28 s.
  Multiplayer selection 3106/3106 in 196 files. No edits to game or
  tests during the run. The two-CPU backwards clock replay used
  CPUS=3,4 STATION_DIAG=1 CLOCK_STATS=1 CLOCK_JUMP_MS=-3600000 TRANSFER=1
  bash "$d/station-block.sh" r58 shift58 48 'netImpair=badwifi&netSeed=35122'.
  48/48 games and 98/98 board comparisons, median observation 940 ms.
  96 standings updates median/p95/max 532/1920/2960 ms. Round 21 took
  273/276 ms under the original 5 s limit. 439 drops, 36 duplicates,
  253 reordered, 200 reliable retries. All 75 rejections classified.
  No page errors. Listener counts steady at 722/708/714, post-GC heaps
  48.44 → 50.00 / 47.66 → 49.79 / 46.79 → 46.57 MiB. Peak PSS 1538 MiB.
  heartbeat-stats.py shift58 recorded simultaneous rAF gaps up to
  2623/3306/3310 ms in game 5 with 100 ms timer ticks still running.
  The compositor can miss frames independently of the game loop.
  shift51b's earlier timeout remains a risk under heavy software load.
- P2 bc78807. Each update copied and joined the three visible pieces
  regardless of changes. Compare the three values and length first.
  New red test observed 61 unnecessary copies, now zero. 1111/1111
  related tests in 70 files. Fixed a shadowing name in the new test,
  scoped lint unchanged, typecheck clean. preview.cjs, zero differences
  across 240 frames and 21 canvases. Run CPUS=4 bash "$d/next-block.sh"
  next59 r58 revised59 revised59 r58 revised59 r58 r58 revised59.
  Node 24, seven opponents, stubbed paint, 16384 frames warm then
  327680 measured in blocks of 2048. Changes every 60 frames. Median
  CPU per group of seven 0.572 → 0.107 µs (−0.465 µs, −81.3%).
  Wall median/p95/p99 0.509/0.897/6.821 → 0.080/0.134/1.096 µs.
  Same 40145 paints per trial including warmup. GC observations across
  four trials 596 → 4, with fixed content 596 → 0, every frame changing
  596 → 316. Microbenchmark concurrent with all58. Tiny absolute gain.
- Next validate production input with varied phase, investigate a possible
  unbounded wait for a frame after THEME_CHANGED and rerun full-theme
  client pairs and mixed-version multiplayer. A browser probe using two
  tabs did not actually hide a page under Playwright focus emulation.

**07:28, 28 December.** Previous log 0bc0f74. Last verified code bb8322e.

- P1 bb8322e. THEME_CHANGED cancelled the readiness deadline and left
  entry waiting indefinitely for a frame in a hidden window. Keep one
  deadline for both steps, unsubscribe on notification or expiry and
  cancel the pending draw on expiry. Active themes still return at once.
  No graphics or timeout settings changed. One red regression, 1457
  passes in 82 files. Also covered the fallback without a frame API,
  87/87 focused passes. Typecheck passed, scoped lint 7 → 6 errors.
  Reproduce with CPUS=3 PORT=5197 BUDGET_MS=3000 xvfb-run -a -n 176
  -s '-screen 0 1280x720x24 -nolisten tcp' bash "$d/shared.sh" NAME
  "$d/parked-theme.cjs" from each revision. Chromium 156, Xvfb, real
  foreground and background tabs, game readiness method and event bus
  with a synthetic notification, default focus emulation off. At 350
  and 3000 ms budgets all six background runs on bc78807 remained
  pending at 1200 or 3850 ms and resolved true only on return. Now
  false in 351–363 or 3002–3004 ms with zero frames. All six foreground
  controls per build resolved true in 1–3 ms with a frame. First harness
  used an invalid Playwright context, then three had no hidden tab.
  Only runs asserting the native visibility changes count.
- X59. bash "$d/cross-verify.sh" r59 X59 4 on bc78807. All 17 attack,
  20 partition, 84 migration and 17 archived regressions passed, plus
  192/192 matching live views over 48 mixed-version simulations against
  2980240, 32 rematches with both host directions.
- Production inputs. Repeat timing53 conditions and build with
  repeat-keys.sh timingkeys59 / reversekeys59, plus matched.py with
  both prefixes. Four per arm, 162 trusted events per run. Seeded jitter
  ±59 ms. The same two left presses per run (indices 144 and 148)
  were associated with a later movement or spawn in both builds.
  Exclude those false matches from latency. All 640/648 valid matches
  per build landed on the first frame. Event phase median 7.6 → 8.7 ms,
  delay median/p95 9.35/15.4 → 8.10/15.4 ms. FPS 59.930 → 59.951,
  p99 19.05 → 19.55 ms, overlapping ranges. Next distribute hard drops
  to both sides, require the exact displacement on the same piece
  before the next key, retain all 162 inputs and the same timing.
- trialH and M60 running on frozen bb8322e. Three new red cases on a
  copy. Opponent previews show a later lock than the visible grid and
  piece during playback. Next fix and verify peer and spectator paths.

**07:47, 28 December.** Previous log 2419593. Last verified code 4379a97.
All later commits local, task branch only.

- P1 0eaddfa. A raw metadata update or a freshly built roster could
  advance the opponent previews one lock ahead of the delayed board.
  OnlineMultiplayerMode now takes the grid, active piece, blind mask and
  queue together from the sampled frame. Preserve live queues on host
  promotion. Three red cases in online-mp-render-frame-sync.test.js,
  including the spectator, then 1124/1124 in 72 files, typecheck clean.
  From bb8322e then 0eaddfa run CPUS=4 PORT=5197 bash "$d/shared.sh"
  NAME "$d/preview-lock.cjs". Real Canvas2D, synthetic arrivals and
  simulation clock, seed 517564 at 1280×720. Seven opponents, 600 frames,
  28 drops, 10 duplicates. Compared the three keys passed to each canvas
  with the displayed lock. Mismatches 917/4200 → 0/4200. No page errors.
- P2 a3ffb2e. The empty initial queue matched the empty reset string, so
  an empty first bag left the previous round visible. Also copied five
  preview keys and sliced the opponent list every frame. In the same
  mode reset on stream changes, compare visible slots and reuse the list
  while its size is unchanged. Two red cases, 1136/1136 in 70 files
  and typecheck clean. Same browser command with frame-slots.cjs from
  0eaddfa then a3ffb2e. Stale pieces 3 → 0. Across 2401 updates list
  allocations 2401 → 6, preview slices 2541 → 42, all 80 in-round
  canvas samples identical. Synthetic empty queue on reset.
- P3 4379a97. Simplified the initial tile setup and made combo colours,
  scoreboard fallback and garbage segment arithmetic explicit. Scoped
  ESLint without inline configuration on OnlineMultiplayerMode and
  opponent-watch-manager went from 8 errors and 8 warnings to zero each.
  362/362 focused passes, typecheck passed. All changed JS versus 2980240
  with the same strict settings, 150 → 111 errors and 174 → 162 warnings
  including test fixtures. No added violations. Reran preview-lock,
  frame-slots and missing58 on 4379a97. All green.
- trialH on bb8322e. Repeat trialG with r60 four times, same two-client
  High Forest conditions, CPU 4 running concurrent QA. 12/12 passed, 384
  inputs applied, no false departure. Median/p95 ms usable list 16782/23608,
  slowest entry task per client 2764/4668, live task 0/1020 (max 9549),
  longest queue 12984/22943 (max 26944), worst gap 9733/12100 (max 12316),
  resync 408/1194. Median 12 sampled frames. Substantial software stalls
  remain. Real Steam and hardware GPU tests still outstanding.
- Next compare 22 running-state cases back to 2980240, collect M60 and
  check the reduced lint limit, then complete strict paired inputs.
  Keep game source frozen for final verification.

**07:52, 28 December.** Previous log 647fb7f. Last game code 4379a97.
63ff76e records the lower ESLint ceiling. No rules disabled.

- Typecheck, type ratchet (250), boundaries (2674 modules), all 64
  palettes and development release gates passed. node scripts/lint-ratchet-check.mjs
  --update lowered 286 → 266, npm run lint:ci now passes at 266.
  npm run lint still fails with 266 errors and 2784 warnings. The
  production flag SERENITY_RELEASE=1 npm run check:release-gates still
  needs a Steam AppID and privacy contact. These remain release blockers.
- Tested the portable tools on a clean copy. M60 coverage-matrix.sh on
  bb8322e passed 17 attack offsets, 20 partitions, 84 migrations, 17
  archived cases, 86 games including 50 rematches, 410/410 result views
  (28 watching) and 623/623 resyncs. 56902 drops, 18411 duplicates,
  53798 reordered, zero send or decoder failures, no exhausted retries
  or timers after drain. 996/996 deciding presentations, 530 underlying
  grids differed. The final presentation protects the visible result.
- bash "$d/live-matrix.sh" control BaseMatched 0 then r63 FinalMatched 1
  on 2980240 and 4379a97. The 16 standard and 6 raw matrix tests passed
  in each. python3 live-diff.py qa/{BaseMatched,FinalMatched}/soak
  correctly exits 1 on an exact cross-build comparison. 21 of 22 cases
  have matching actions and samples. In these 42 matches only the
  session record IDs differ in the result. The remaining case changed
  one of two winners across runs, with agreement inside each game.
- Isolated via cooldown-case.sh r19 BeforeCooldown 0 and r21 AfterCooldown
  1, same seed 1630, link 1001, simulated Wi-Fi, 3 players and 1 viewer.
  Only peer-board-agreement.js changed between 617ca84 and c414b73.
  explain-cooldown.py qa/{BaseMatched,FinalMatched,BeforeCooldown,AfterCooldown}/soak
  confirmed actions, events and checks match their respective builds.
  A dead P2 attempted an unsent recovery at 56156 ms, respawned at
  56348, completed resync at 60988 → 59148 ms (1840 ms earlier).
  The subsequent independent bots diverged at 66976 ms during P1's
  recovery. All resyncs finished, 30 → 38. Do not equate these inputs
  or claim that all impaired play is faster.
- FinalMatched and M60 match exactly. In 3871 same-tick observations
  573 raw queue differences were zero vs absent in unused fields only
  (line ticks, blind/full_blind hole masks). All compared active fields
  matched. 24 stream samples were finished. Still observed 20 owner
  samples one piece apart (including two over-state differences), two
  eliminated row mismatches and four remote death-count differences.
  Retain these as risks distinct from victory agreement. The current
  run preserves the raw comparison failures. Next finish the strict
  paired input test and rematch renderer comparison, then final checks.

**08:05, 28 December.** Previous log cb40c4b. Last verified game
code 4379a97. The working tree was clean. Continue final checks with
the game source frozen.

- Strict production input comparison. 2980240 and bff9954, the same
  local builds as the earlier key test. Use
  W=640 H=360 Q=High SCALE=1 WARM=12 MEASURE=48 TO=190 CPUS=0,1,2,3,4
  with bash "$d/qa/game-headless/repeat-strict.sh" timingstrict63
  "$d/oldprod" "$PWD" then REVERSE=1 with tag reversestrict63.
  Run compare.py in qa/game-headless/browser and matched.py in the kit
  with both tags. Seed 20261227, 60 cap, background suspended in both,
  400×800 board, four runs per arm in ABBA, BAAB order. Spread trusted events
  across frames with ±59 ms seeded offsets. Require a lock or exact
  move of the original piece. 648/648 per build on the first rendered
  frame. Aggregate median/p95/p99/worst ms 9.0/15.5/20.8/31.4 →
  8.6/15.5/20.2/37.3. Median browser task time 5068.28 → 4517.74 ms
  (−550.54 ms, −10.86%). Ranges separate for this measure only.
  Average FPS 59.940 → 59.961. No claim for active backgrounds.
- CPUS=4 bash "$d/board-pairs.sh" 41 rematch63 control r63 r63 control
  control r63 and python3 "$d/summary-cycles.py" rematch63 control r63.
  Compare 2980240 with 4379a97, Chromium SwiftShader 400×800, one core.
  120 rematches per build. Pooled setup median 21.95 → 2.75 ms (−87.5%),
  p95 58.8 → 9.2 (−84.4%), p99 246.8 → 113.5, max 278.4 → 225.8,
  over 50 ms 8 → 2. Median warm-up 0 → 93.4 ms, initial creation
  210.9 → 174.2, combined 210.9 → 267.6. Work moves earlier. Each
  run created 41 clean scenes. Phaser games 41 → 1 per run. All 12
  screenshots byte-identical in RGBA, zero GL errors, 25 nodes and
  four JS listeners after exit on both arms.
- Portable cross-verify.sh candidate X63 4 passed 17 attack offsets,
  20 partitions, 84 migrations, 17 archived regressions, 48 mixed
  games with 2980240, 32 rematches, 192/192 result views. CPUS=4 bash
  "$d/desktop-check.sh" r63 63 passed 3072 accelerated and 256 real-time
  snapshots per encoding with zero losses. Electron 44.9.3 under Xvfb,
  synthetic IPC. System D-Bus unavailable. No live Steam coverage.
- Verified a relative bundle through cb40c4b in an isolated bare repo
  with just the base tree, base commit and old changed blobs. All 95
  local commits recovered. Binary diffs identical. Repeat at handoff.
  Next collect 42 bad Wi-Fi rounds with clock jump and transfers, then
  repeat the full suite, production build and extended verification.

**08:14, 28 December.** Previous log 9234431. All 73 changed game,
script and test files byte-identical with the 4379a97 test tree. Last
game commit still 4379a97. The working tree was clean.

- Replayed parked-theme, missing58, preview-lock, frame-slots and
  moving49 via the portable harness, all passed. Four High 960×540
  launches with screenshots and silent PCM. CPUS=4 SHOT=1 bash
  "$d/ready-block.sh" loaded63 candidate:forest:0:0:0 candidate:ocean:0:1:0
  candidate:wolfhour:0:0:7000 candidate:crystal-cave:0:1:0, then
  ready-stats.py loaded63 4. Correct themes, Create and focus visible,
  no error or fade assertions failed. Time to usable list on one CPU
  under concurrent load 16.14, 20.39, 12.53, 20.27 seconds respectively.
  The new production offline-versus probe passed on the bff9954 build.
- CPUS=0,1,2,3 STATION_DIAG=1 CLOCK_STATS=1 CLOCK_JUMP_MS=-3600000
  TRANSFER=1 bash "$d/station-block.sh" r63 shift63 42
  'netImpair=badwifi&netSeed=35122'. Two players and a spectator,
  mock browser transport, suspended background, 41 forced results and
  rematches. The transfer flag traces board updates. Host elections are
  a separate simulation. Python heartbeat-stats.py shift63 and
  board-latency.py shift63 42. Every lock matched the expected occupancy
  at both visible remote canvas draws (172/172). Median host → peer
  and peer → host 784/769 ms, p95 1469/1104 ms. Median final grid to
  draw 3.3/6.4 ms. Monotonic coordinates across pages on the same host.
  84 standings refreshes after ±1 hour wall-clock steps or restorations,
  median 374 ms, max 1167. Zero browser errors. All 98 rejections
  accounted for by old nonces or duplicate/late packets, 13 nonce warnings.
- Peak browser PSS 1591 MiB. After forced collections, round 2 → 42
  PSS 1510 → 1330 MiB. Heaps 48.63 → 50.03, 47.69 → 48.56,
  46.84 → 46.61 MiB. Stable document, frame and listener counts on
  all seats, stable player DOM. Spectator varied 9192–9235 nodes with
  repeated returns to baseline. No extrapolation beyond these samples.
- Same station command without CLOCK_STATS or CLOCK_JUMP_MS, 8 rounds
  each, local63 'netSeed=35122' then impaired63 with badwifi. Matched
  36/36 remote occupancy samples per arm. Host and peer drops to opposing
  canvas median 299/676 → 326/861 ms. Clean peer command median 3.1 ms,
  input to first changed host snapshot 620.3 ms. Concurrent RAF gaps up
  to 999 ms with live timers. Small sample and overlapping ranges.
  Profile the gap before host publication on native hardware. Review
  maybeBroadcastPostPhysics and the 500 ms fallback before adjusting
  the protocol. Retain normal simulation rules.
- Next run all project tests and production build. Repeat multiplayer
  matrix, production UI, full theme and final diff review. Commit the
  report and verify recovery from the final local bundle.

**08:17, 28 December.** Previous log 33693aa. Last source and
configuration commit e41901b. Last change to game behavior 4379a97.

- Final review caught an architecture gate failure, P2. The startup and
  online mode files each exceeded their allowed size by one line. The
  first 33693aa build passed including artifact and IP checks. I stopped
  that Vitest run after 80 s to rerun on one consistent revision. It is
  excluded from the results. The original limits stayed in place for the recheck.
- Shortened two comments. Confirmed identical executable lines and
  identical esbuild transforms before and after. Ran
  `node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{architecture-dom-reads,main-mode-selection,online-mp-render-frame-sync,online-match-stage-sessions,online-board-renderer,theme-render-verification}.test.js`,
  93/93. Reran node scripts/architecture-fitness-check.mjs, --update
  then without flags. All passing, unchanged 5097 line ceiling for
  main.js, lower 2731 for OnlineMultiplayerMode.js and 141 for core
  nondeterminism. No rule overrides. No dependency changes.
- npm audit --omit=dev --audit-level=high found zero issues.
  npm audit --audit-level=high returned 1 for the development tree,
  8 moderate and 1 high (tar). Keep packaging dependencies under review.
  The performance gate checked its own behavior and budget format.
  No committed idle measurement, so the baseline comparison skipped.
- Resumed full verification from e41901b at 08:16:21 CET. Commit
  whitespace clean, inspected the diff from 2980240 and reconfirmed
  changed test guards. The source digest follows the match compatibility
  file's update rule after equivalent blind restore behavior was proven.

**08:46, 28 December.** Code e41901b and latest test commit 7a73b2a.
Only the Ice Temple test changed after the build. No project rule,
timeout, production asset or build setting changed.

- The e41901b Vitest run allVerified finished with 33,358 passed, three
  existing skips and one failure. All 3,111 tests in the 196 multiplayer
  files passed. The unmodified ice-temple-architecture-session test
  exceeded its 30 s limit at 31.463 s. Vitest 4.1.12 traverses large
  arrays even on a successful negated identity check to suggest a deep
  matcher. The same test took 14.6–21.9 s in prior passes. Commit 7a73b2a
  compares Object.is results directly and checks reference independence
  for all five attributes. Still compares every byte. Focused
  `node_modules/.bin/vitest run --maxWorkers=2 --no-cache --reporter=verbose tests/unit/ice-temple*.test.js`
  128/128, same case 497 ms, ESLint --no-inline-config clean.
- Clean full rerun complete65 from 7a73b2a, CPUS=0,1,3,4 WORKERS=4
  bash "$d/full.sh" complete65. In progress. Under load the Rainbark
  canopy timing check hit 262.25 ms against 250. It had passed in
  allVerified at 106 ms. Three consecutive isolated runs with
  `taskset -c 2 node_modules/.bin/vitest run --maxWorkers=1 --no-cache --reporter=verbose tests/unit/rainbark-bake.test.js`
  passed 33/33 each. Guard test 104, 157 and 126 ms. Retain the timing
  failure. No game or test edits for Rainbark.
- M64 on e41901b. bash "$d/coverage-matrix.sh" candidate M64 0.
  All 17 attacks, 20 partitions, 84 migrations, 17 archived regressions,
  86 games including 50 rematches, 410/410 results (28 watching),
  996 deciding boards and 623/623 resyncs passed. 237496 applied inputs,
  56902 drops, 18411 duplicates, 53798 reordered. Zero decode or send
  failures, exhausted retries, illegal inputs or timers left after drain.
  All totals identical to M60. live-diff.py between FinalMatched and
  matrixM64 showed identical samples and raw discrepancies. No claim
  of perfect intermediate state or complete Steam validation.
- Production build, boot, Pages artifact and IP gates passed. Vite
  76 s, 2475 modules, 1215 files. Same paths and index hash as 33693aa.
  Typecheck, type coverage 250, lint:ci at 266, dependency boundaries,
  lifecycle, architecture, development release and 64 palettes passed.
  Same strict store blockers. Warnings for large chunks and mixed imports.
- CPUS=2 bash "$d/extended-browser.sh" QA64 offline-versus ledger edges
  hud denied-pad ok-pad cursor-sleep display slow missing denied offline.
  Offline gating, 52 high-DPI sizes, keyboard under both pad policies,
  cursor, display and three audio faults passed. One-CPU Forest WebGPU
  initialization timed out. On WebGL2 the two active-theme resize tests
  timed out at page.screenshot (45 s), after seven and one sizes. Slow
  songs manifest retry completed about 120 ms after the check. Preserve
  these stress failures. Rerunning on three CPUs passed both 18-size
  checks (ledger, hud), Single → Infinity → Serenity → Local → Single,
  post-pause input, hit stop and slow audio. Same settings and assertions.
  Reproduce geometry and
  modes with BUILT=1 SHOTS=1 W=800 H=480 Q=Minimal THEME=forest
  SCALE=0.5 TO=420 CPUS=1,3,4 bash "$d/qa/game-headless/run.sh" "$PWD"
  ledger ledgerR64 5188, repeat with hud, modes and hitstop. For slow use
  CPUS=0,2,3 bash "$d/extended-browser.sh" R64 slow.
- Next finish the running full suite, final High lobby trial and clock
  sweep. Compare all results with the pushed build and report any
  failures. Keep further commits limited to the two audit documents.

**08:56, 28 December.** Final checks after journal 21eaf52 and report
572d173. Production source e41901b, last test change 7a73b2a. Only
the two audit documents changed since that test commit. Candidate
checksums matched. No incomplete code or failed Git checkpoints.

- complete65 finished 08:54:57 after 1177.13 s. Exit 1, 33358 passed,
  three skipped and one failure across 1727 files. The unchanged
  Rainbark canopy guard measured 262.25 ms against 250. Ice Temple
  now 424 ms. All prior files retained, 214 more cases and the same
  skips. All 3111 multiplayer cases in 196 files, all 689 in changed
  files and all 99 in new files passed. These sets overlap.
- CPUS=0,1,2,3 PROBE=timeline CASES=pair1 bash "$d/lobbycompare.sh"
  finalTheme verified64. Two independent processes with Forest High,
  1280×720 DPR 1, match seed 517564 and bad Wi-Fi seed 35122 while
  the full suite and replays ran. 32/32 inputs, resync 474 ms, no
  false departure. Median usable list 29.42 s, longest frame gap
  21.40 s and queue wait 29.27 s. Only four sampled frames at the
  median. Severe software-renderer stalls remain a priority.
- QA_CPU=4 nice -n 5 taskset -c 4 bash "$d/verify-games.sh" candidate
  games64. All 512 input cycles, 20000 Stillfall HUD cycles and
  100000 save steps with 300470 edits and 60125 faults passed.
  nice -n 5 taskset -c 4 bash "$d/clock-sweep.sh" candidate clock-games64
  moved to CPU 2 after case nine. All 576 simulation replays matched
  replay25 including tape and run hashes. 451646 reference locks.
- Ran `taskset -c 2 node_modules/.bin/vitest run --maxWorkers=1 --no-cache --reporter=verbose tests/unit/{ice-temple-architecture-session,rainbark-bake}.test.js`
  once and ten more times. 35/35 passed in every run, Rainbark
  69–89 ms and Ice Temple 206–286 ms. No threshold or skip changes.
- Verified remote task 2980240 and main 07adf67. Bundle rehearsal
  restored all 101 local commits through 572d173 in a separate bare
  repository with an identical binary diff. See FINAL-GIT.txt in the
  recovery kit for the closing commit. Keep these changes local.
  Next validate native GPU stalls, transient boards and live Steam
  with two machines. Store release still needs AppID and privacy contact.
