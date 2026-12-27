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
