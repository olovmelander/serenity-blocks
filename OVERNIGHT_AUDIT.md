# Serenity Blocks overnight audit

**Fixed deadline** 2026-12-27 10:00:00 +01:00 (Europe/Stockholm, CET, 09:00 UTC).
Reserve 09:15–10:00 local for verification and handoff. First clock reading
2026-12-26 23:21:13 UTC (00:21:13 local). Never roll this window forward.

## New mission for the night of 27–28 December 2026

**Fixed end for the new request** 2026-12-28 09:00:00 +01:00
(Europe/Stockholm, CET, 08:00 UTC). First reading 2026-12-27 23:43:24 CET.
Keep the earlier windows intact. Resume from [the new journal](LOBBY_NIGHT.md)
and Git history. Final verification begins by 08:15 CET.

## Multiplayer ESLint follow-up

**27 December 2026, after the fixed deadline.** Started clean on
`codex/serenity-overnight-2026-12-27` at `1e9bbea41c134423f7f57175da49cc34d1b2400a`.
The last verified code commit is `1939a1ca4dfdb7c12c806c2e2d0bc631219274e5`.

The 13 JavaScript files from the winner fix reproduced eight errors and 18
warnings. Those files plus the expanded countdown test now have zero errors
and 13 existing line-length warnings. The result is identical with inline
configuration disallowed. The source-only scan fell from 311 errors to 304
and from 2,807 warnings to 2,802. The eighth error was in a test helper.
A partial copy initially showed 317 errors because six imports were missing.
The CI error ceiling is now 304, down from 409. No rule was relaxed.

- `ffa-p2p-game-state.js` now builds the diagnostic message from fields
  and shares the countdown animation restart. The lifecycle test checks
  that every countdown step clears the animation before reading layout.
- `frag-tracker.js` now handles unknown goals explicitly and scopes the
  time calculation to its case. The source digest changed per ADR-0026.
  Match compatibility stays at 19. `host-migration.js` now resolves the
  migration epoch in a local variable.
- Both paths in `tests/unit/helpers/session-wire.js` advance fake timers
  and drain packets before the next tick. Sharing that sequence removed
  an existing lint suppression in recovery.

**Checks.** Node 24.22.3 and Vitest 4.1.12 on Linux. The full suite
passed 32,552 tests in 1,698 files in 1,410.60 seconds. A separate verbose
run confirmed the same three conditional skips in the Crystal Cave and
Three.js precompile tests.
The separate multiplayer selection passed 2,203 tests in 159 files.
Before-and-after comparisons agreed on 1,512 goal cases, 48 diagnostic
configurations, migration epochs, layout order and simulated packet timing.

The 20 simulated partition outcomes and both match summaries matched the
previous run exactly. All 17 archived regressions and 84 protocol-v2
migration cases passed. All 410 result views agreed across
86 matches including 50 rematches. The only cross-run difference in match
data was the generated record ID. The same 26 local grid and 17 input
acknowledgment differences at stop remain. Live Steam testing remains outstanding.

```bash
node_modules/.bin/eslint --no-inline-config --report-unused-disable-directives \
  $(git diff --name-only 3bc87fd 1e9bbea -- '*.js') tests/unit/ffa-countdown-lifecycle.test.js
npm run lint:ci
npm test -- --maxWorkers=2
```

Use the multiplayer commands in the next section, replacing `--maxWorkers=2`
with `--maxWorkers=1 --no-cache` for the 159-file run. For protocol v2,
copy `epoch.test.js` from the prior
winner archive into the linked QA kit's `soak` directory and run
`V2=1 QA_CPU=4 bash run.sh epoch.test.js` there.

`npm run build` passed with a large-chunk warning. Boot closure, artifact,
type, architecture, lifecycle and import checks passed. The post-build
`npm run check:ip-strings` caught one historical name in this log. Rewording
that entry in `d4fe28c` restored the check with the same allowlist. Release checks
still warn about the missing Steam AppID and privacy contact. Performance
budget validation skipped its comparison because no idle baselines are tracked.

## Winner desynchronization follow-up

**27 December 2026, after the fixed deadline.** A separate request reopened the
disputed-winner issue on the same local branch, `codex/serenity-overnight-2026-12-27`.
The tree was clean at `3bc87fd3020411c8ab6259d00c34a0a1e51d7fdd`.
The earlier handoff and its measurements remain below for comparison.

**P0 verified in simulation.** The original QA script reproduced the archived
outcomes exactly on the starting revision. With seed 1630, H0 awarded itself a win
while P1 and P2 recorded P1 in seven of twenty cases. The failures were outbound
loss at 1,000, 3,200, 4,900, 6,800, 7,500 and 7,900 ms and two-way loss at 1,000 ms.
After the changes, all 20 recorded P1 on both connected players. H0 retired
without an award in every case. The in-repo tests compare the complete result,
including standings, final boards and record ID.

- `6ca0a24` fixed a race between scoring and silence detection. Pings could still
  arrive when the host could no longer send. At the winning tick, `frag-tracker.js`
  freezes the result. `ffa/result-confirmation.js` checks current authority and then
  delivery to at least half the other present players, rounded up. Fewer replies
  would leave enough peers to elect another host. Spectators cannot confirm.
  A second check covers a cut with authority replies already in flight.
- `08ebad7` fixed an additional four-player split during delivery. One follower
  displayed H0's result while the other two elected P2 and recorded P2.
  `ffa-round-policy.js` holds the outcome until the host confirms delivery.
  If that notice is lost, the regular receipt repairs it. During host loss,
  `host-migration.js` lets an elected holder carry the original outcome forward.
  The ballot carries an identifier. Results come from the authenticated host.
- `d8505f7` expanded coverage to 27 delivery splits and 18 lost confirmations
  across three to eight seats. All 84 tests in `online-session-lost-majority`
  passed, including a separate run with protocol v2 and migration epochs enabled.
  Tests in `online-session-round-delivery` reject stale and unauthorized releases.
  The eight-player timed recovery test preserved the exact 60,000 ms winning tick
  with 65 ms delay each way through a rematch.

**Verification.** Last runtime change `08ebad750e77641cee8b22505254c83e71815c76`.
Last tested checkpoint `d8505f7596f2fd0b764dafe797433faee263fcfc`.
Linux, Node 24.22.3, Vitest 4.1.12. The selected suite passed 2,203 tests in 159
files. Type checking, dependency boundaries and architecture checks passed.
The build, boot closure and artifact checks passed with Vite chunk warnings.
ESLint reported eight existing errors and 18 warnings in the touched files,
with no new diagnostics.

```bash
node_modules/.bin/vitest run --maxWorkers=2 tests/unit/{online-*,ffa*,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes,*peer-liveness*,*round*,*versus*,*multiplayer*,network*,host-migration*,*result-*}.test.js
npm run typecheck
npm run check:boundaries
node scripts/architecture-fitness-check.mjs
npm run build && npm run check:pages-artifact
```

From the extracted `Serenity-Blocks-QA-2026-12-27.zip`, run sequentially after
linking the checkout. The partition script pauses the board loop and injects
goals on a simulated clock. The longer runs use independent game loops and
serialized mock networking with seeded latency, loss, reordering and duplication.

```bash
bash link-game.sh /workspace/serenity-blocks
QA_CPU=2 bash soak/partition.sh game
cd soak
QA_CPU=2 bash red.sh
QA_CPU=2 bash run.sh matrix.test.js
QA_CPU=1 V2=1 CASES=0,2,3,10,11,15 OUT=raw bash run.sh matrix.test.js
QA_CPU=4 bash run.sh natural.test.js
node end-summary.cjs winner
node summarize.mjs
```

All 17 archived regressions passed. The three match runs gave 410/410 matching
result views across 86 matches, including 50 rematches and 28 spectator views.
All 86 results included boards. All 4,079 comparable board checks agreed
after excluding 36 one-piece prediction leads and 12 eliminated boards.
In the timed games, 26 local grids differed from the host at stop and 17
input acknowledgments differed. These are separate from the confirmed results.
There were no failed rematches, exhausted recovery retries, decoder or send
failures, or timers left after the 20-second cleanup check.

**Release limits.** Update all online clients together to match compatibility
**19**. In rooms with at least three present players a normal finish takes two
round trips to confirm locally, then a short notice to peers. No extra messages
are required during normal play. An isolated side may exit without an award.
These fixtures do not cover every possible sequence of partitions or departures.
Verify loss during confirmation, host exit and immediate rematch on live Steam
before competitive release. The other release risks below remain open.
Use `git log -1 --oneline` for the latest local report commit.

## Original overnight handoff

**Ready for local review. Hold the store release.** The final test target is
`2040aa635af4e920e100ce29343003c5e7087f8b`. Later commits update this report only.
The task branch and starting SHA are in [Recovery](#recovery). All changes are local.
Use `git log -1 --oneline` for the latest report checkpoint and `git rev-parse HEAD`
for its full ID. No remaining work in progress or failed Git checkpoints.

Players should now see moving opponent boards, consistent garbage rows and colours,
host-controlled rematches and the host's final boards. Repeated Local sessions no
longer exhaust the tested WebGL contexts. New solo recordings preserve falls, buffered
moves and the exact last deal. Progress and remaps survive more interrupted reads and
writes. The small-screen spectator view keeps the well, score and controls in bounds.
**Update all online players together.** Match compatibility changed from 1 to 17,
binary body 8 to 13. The optional final-board field works across the two tested
compatibility-17 revisions. Old recordings cannot recover timing they never stored.

### What passed

- The frozen suite passed **32,481 tests in 1,698 files**, up from 31,683 in 1,674.
  Three conditional skips on both builds. The independent packaging installation
  passed all 2,105 tests in the 115 changed test files. Type, architecture, lifecycle, boot,
  packaged web and local preflight checks passed. Linux x64 Electron 44.9.3 unpacked
  successfully. The native check found 44 client and 11 relay symbols. Steam account
  transitions ran against real browser storage with simulated service responses.
- The main simulated network campaign yielded **530/530 agreeing result views across
  117 matches**, including 67 rematches. Of 4,136 owner comparisons, 30 predictions
  were a piece ahead and 10 grids belonged to eliminated players. All 4,096
  comparable samples matched.
  An extra three 20-minute, eight-seat games gave 24/24 agreements. Across both
  campaigns all cleanup timers drained. No recovery exhausted its retries in the
  main run. Twenty browser games with simulated poor Wi-Fi passed in
  three-page sessions with 17 host rematches. No live Steam traffic was tested.
- All 696 playback checks on 98 new recordings and 1,520 seeks matched. The fixed
  cascade control matched in 52/52 cross-cadence comparisons. Infinity reached 1,000 rows
  nine times per build. The browser checks covered mode switching, pause, full screen,
  minimaps, DPR changes and 54 online layouts. The [coverage table](#coverage-and-fixes)
  distinguishes automated checks, playthroughs and inspection, with file and commit
  references. The [journal](#journal-stockholm-time) records individual failures,
  commands and fixes. Use the 09:15 onward entries for the final code.

### Remaining risks in priority order

1. **P0, disputed winners.** In a separate simulated partition test,
   conflicting wins fell from **20/20 to 7/20**. The original host can publish a
   goal before it detects loss. Six failures involved outgoing loss only, up to
   7.9 s in this fixture. One involved two-way loss at 1 s. These targeted cases
   do not estimate the failure rate in normal games. A longer split can
   intentionally end without an award. Before competitive release, require an agreed
   round and authority record before publishing a win, then test loss of that
   confirmation. More than four consecutive missing clear reports or a host loss
   before a matching snapshot remain best effort. Under severe simulated loss one
   eight-seat resync paused input for 1,968 ms. Predictions still differed on 68
   final grids in the main campaign before the confirmed result replaced them.
2. **P0, release prerequisites.** `SERENITY_RELEASE=1 npm run check:release-gates`
   fails without the game's real AppID and privacy contact. Follow sections 5 and 6 of
   `docs/STEAM_ONLINE_RELEASE_PLAN_2026-11.md` with two Steam accounts. Test relay
   interruption during a clear, host exit, reconnect, rematch, Cloud quota and
   switching accounts on one device. No live backend, Windows, Deck or signing
   proof here. The simulated 100,000-run record fits the 64 MiB test budget,
   while 200,000 and 300,000 exceed it. Plan retention before reaching the limit.
3. **P1, simultaneous local storage failures.** In 12/120 acknowledgment probes,
   losing both the profile and receipt with no newer edit allowed an older setting
   to return. Reconcile the remote generation before republishing unconfirmed
   settings. Do not infer safety from the separate passing 8,000-step, five-device
   history test or the 3,840 remapping cases.
4. **P1, pre-existing timing sensitivity.** Both builds diverge at lock 24 for
   level 40, seed 8088 with live 30 vs 60 Hz updates. All 52 asynchronous clear
   comparisons differed. Preserve scoring rules while testing ordered simulation
   events across clear boundaries. On a severely stalled renderer an input after
   resume can still fall inside the deliberate 30 ms impact pause.
5. **P2, platform and tooling.** Recheck active High effects, GPU timing,
   multi-hour memory, audio and physical controllers on hardware. No committed
   Odyssey idle baseline for the live performance gate. Large chunks, 311 inherited
   lint errors and 2,808 warnings remain. `50e3fd3` removed two critical development
   advisories. Production audit was clean. Build tools still had one high and
   eight moderate findings. Upgrade the packaging chain for patched tar support.

### Performance evidence

Two A B B A comparisons using `scripts/bench-board-frames.mjs` on CPU 2, Node
24.22.3, Linux VM, AMD EPYC 9V45, four CPUs of quota. High 1920×1080 layout,
seed 0x5EED23, 30 Hz motion, 5 s warm-up, 12 s observation, simulated time.
Medians of 12 runs per build per case after dropping repeat zero in each process.
Values below are **microseconds per board update**. CPU is thread time and
p50/p95/p99 are elapsed times. The probe records drawing commands. It excludes
gameplay, packet generation, compositor, actual drawing and GPU work.

| Scenario and scheduled Hz | CPU before → after | Change | p50 before → after | p95 before → after | p99 before → after |
|---|---:|---:|---:|---:|---:|
| Solo 60 | 5.6 → 5.6 | 0 | 1.6 → 1.5 | 3.8 → 2.45 | 110.05 → 83.7 |
| Local four 60 | 22.2 → 16.7 | −5.5 (−24.8%) | 7.35 → 7 | 103.15 → 93.9 | 139 → 107.5 |
| Online four, effects 60 | 236.1 → 83.15 | −152.95 (−64.8%) | 266.8 → 91.05 | 512.25 → 166.5 | 724.2 → 204.05 |
| Online eight, play 60 | 408.3 → 152.1 | −256.2 (−62.7%) | 435.75 → 156.95 | 879.95 → 306.1 | 1,085.85 → 364.75 |
| Online eight, effects 60 | 541.65 → 193.4 | −348.25 (−64.3%) | 534.95 → 187.25 | 1,033.6 → 349.85 | 1,726.45 → 455.9 |
| Online eight, effects 400 | 176.65 → 78 | −98.65 (−55.8%) | 101 → 50.15 | 601.85 → 213.6 | 998.4 → 329.35 |

Solo and Local ranges overlap. Eight-player 60 Hz effects CPU ranges were
489–756 → 183–265 µs. Same 1,176 paints, hash calls halved. At 400 Hz
correct painting of squares raises paints 1,212 → 1,296. These are scheduled
updates. **400 FPS on High remains unverified.** The 2.5 ms budget must cover
the entire frame.

**Browser pacing was effectively unchanged at the cap.** Production builds in
Chromium 156 on Xvfb and SwiftShader, 640×360 DPR 1, Phaser WebGL 400×800, High,
Forest suspended to isolate the foreground, muted audio, 60 FPS cap. Same seed
20261227, scripted left/right and drops. Eight seconds warm-up then 48 seconds
measured, A B B A followed by B A A B. Median of four runs per build. FPS lows
are reciprocals of the mean of the slowest 1% or 0.1% of postrender intervals.

| Metric | Starting build | Final game | Change |
|---|---:|---:|---:|
| Mean FPS | 59.889 | 59.909 | +0.020 (+0.03%) |
| 1% low FPS | 36.04 | 37.80 | +1.76 (+4.9%) |
| 0.1% low FPS | 21.49 | 22.26 | +0.77 (+3.6%) |
| Frame p50 / p95 / p99, ms | 16.70 / 17.75 / 19.85 | 16.70 / 17.95 / 19.70 | 0 / +0.20 / −0.15 |
| Frame p99.9, ms | 40.15 | 41.55 | +1.40 (+3.5%) |
| Key to changed postrender p50 / p95, ms | 8.20 / 30.95 | 8.75 / 31.70 | +0.55 / +0.75 |
| Phaser prestep to postrender p95, ms | 0.95 | 1.30 | +0.35 (+36.8%) |
| Menu / game entry, ms | 3,132 / 8,194.5 | 2,844 / 8,139 | −288 / −55.5 |

All 144 trusted presses produced a board response. The ranges overlap, including
Phaser p95 (0.8–1.4 versus 1.2–1.3 ms). Recheck that increase on hardware.
Across four runs per side, intervals over 33.34 / 50 / 100 ms totalled
26 / 3 / 0 → 21 / 3 / 0. Draws per postrender stayed at 1.12. Median browser
process group PSS change −16.5 → −13 MiB, heap +3.19 → +0.13 MiB. Short samples
include garbage collection and cannot establish long-session growth. No GPU
timer query or input-to-photon measurement. With the full High Forest theme the
software renderer stalled badly. Those runs do not represent a desktop GPU.

With in-memory I/O, median recovery of a synthetic 30,000-run Unicode Cloud
record fell from 89.30 to 39.05 ms (−56.3%), verified write 280.40 to 150.85 ms
(−46.2%). The envelopes matched byte-for-byte. A synthetic eight-seat full
snapshot at ten filled rows fell from 1,445 to 1,117 bytes (−22.7%). At 24 rows
it grew to 1,901 bytes (+31.6%). Movement stayed at 65 bytes. Dense boards and
retransmits still need live bandwidth checks.

### Reproduction and hardware follow-up

Run on disposable profiles with a clean installation. The precise overnight
commands and settings appear below. `npm run lint:ci` compares against the
repository allowance. The separate QA kit includes scripts, small observations
and screenshots. Run `python3 review.py` inside it to recalculate the comparisons.
The two failing probes are separate from the passing project suite. After the
kit's `link-game.sh` step run `bash soak/partition.sh game` and `bash storage/run.sh`
separately. Use `bash soak/partition.sh baseline` for the original winner comparison.

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm test -- --maxWorkers=2
npm run typecheck
npm run check:boundaries
npm run lint:ci
npm run build
npm run check:pages-artifact
npm run check:release-gates
npm run steam:qa -- size 100000
node --single-threaded scripts/bench-board-frames.mjs
```

For GPU measurements install Electron normally on a representative desktop.
Use a fresh output directory and two terminals. Repeat on each build with the
same monitor, power profile and driver, then run with vsync on. Use separate tags.

```bash
VITE_DEV_HARNESS=1 npx --no-install vite build --outDir ../perf
npx --no-install vite preview --outDir ../perf --host 127.0.0.1 --port 4317 --strictPort
# Second terminal in the game checkout
npm run perf:themes:bench -- --base-url=http://127.0.0.1:4317 --themes=forest --quality=High --width=1920 --height=1080 --scale=1 --target-fps=400 --vsync=0 --tag=overnight
```

Repeat Local → Solo → Infinity ten times with two pads. Hold left, unplug
one pad, change focus, reconnect, remap and pause. Check for a stuck move,
a menu action leaking to play, a swapped seat, a silent track or a blank well.
Repeat a high-DPI resize and fullscreen toggle during a clear. Test background
switching, context recovery and audio on actual output devices.

## Recovery

- Work in /workspace/serenity-blocks on local branch `codex/serenity-overnight-2026-12-27`.
- Start and initial code baseline `07adf67062f663e7f3c50d79a8511f5ea3a1430a` (main, #575).
  No checkout initially. Cloned olovmelander/serenity-blocks from the connected repository,
  depth 30, sparse checkout. No prior log on main, no staged, unstaged or untracked work
  after checkout. Read AGENTS.md and CLAUDE.md. Only the primary agent commits.
- On resume check local time, `git branch --show-current`, `git log -8 --oneline`,
  `git status --short`, `git diff --cached` and `git diff`. History identifies the latest
  checkpoint. Reconcile this log before continuing. After deadline report state only.
- Inspect staged diff and check whitespace before every local commit. Verify with
  `git log -1 --oneline` and `git status --short`. Check unsaved work at least every
  20 minutes and before handoffs or long runs. Commit tested fixes immediately, or
  checkpoint WIP with outstanding checks. Keep traces in /workspace/scratch. No pushes.
- The handoff bundle is incremental. In a different local copy containing the
  starting commit, with the task branch name free, verify and restore it with
  the following commands. This leaves the current branch untouched. The
  separate `Serenity-Blocks-QA-2026-12-27.zip` contains a README. Use it
  outside the game checkout. Paths to scratch worktrees in older journal
  entries are historical. Recreate them at the noted revisions if needed.

```bash
git bundle verify /path/to/Serenity-Blocks-2026-12-27.bundle
git fetch /path/to/Serenity-Blocks-2026-12-27.bundle refs/heads/codex/serenity-overnight-2026-12-27:refs/heads/codex/serenity-overnight-2026-12-27
git log -1 --oneline codex/serenity-overnight-2026-12-27
git diff --check 07adf67..codex/serenity-overnight-2026-12-27
```

## Coverage and fixes

The Vite client runs in browsers and Electron. `src/main.js` connects input, menus, audio and
the lazy `GameModeManager`. Mode objects own their sessions. Boards share the game, physics
and cascade code. Phaser draws the well, Canvas draws opponents and maps, DOM/CSS draws
the HUD, and the theme manager owns the Three.js/WebGPU, WebGL and canvas effects.
Online uses the host simulation plus peer prediction, interpolation and reliable recovery.
The Steam adapter also has a local transport. ADR 0012 and 0013 document the timing and
wire changes. No scoring constants, quality presets or target speeds were tuned.

The table groups related changes. Paths are relative to `src/core` unless marked.
Test names are under `tests/unit` and omit `.test.js`. The journal retains individual
reproductions, seeds, commands, rejected attempts and narrower limitations.

| Priority and scope | Root cause and change | Verification and representative commits |
|---|---|---|
| P0 online FFA, Survivor, lobby | Old counters, late clears and in-flight updates crossed round boundaries. Reset once, retire obsolete work and settle simultaneous eliminations before publishing in `multiplayer/ffa-p2p-game-state.js`, `multiplayer/ffa-round-policy.js` and `physics.js`. | Fixed, verified in serialized sessions. A fresh match could immediately re-award the old win or inherit 1,375 points. `online-session-match-lifecycle`, `online-session-round-recovery`. `6ca78b8 e04421a c3cab61 d33e523 76ef1d9`. |
| P0 online garbage | The same score concealed 22 occupied cells against 4. Recovered garbage could fail validation. Compare rows and blind turns, carry per-row ownership and apply cancellation, late attacks and settle credit once. `garbage.js`, `network/binary-encoding.js`, `multiplayer/ffa/`. | Fixed, verified with controlled delay, duplication and loss. `ffa-garbage-recovery`, `online-session-attack-parity`. Seed 517564 converged in six frames. `8a646d4 1065424 cce172f bc3440e 9d942fa 6c86460 84f4f0a`. |
| P0 migration, Hot Potato and reconnect | A successor lacked bag, group, pending clear, Hot Potato turn and receipt state. Carry these through `network/*continuation.js`, check liveness in `host-migration.js`, fence elections, resume the seat and retry missed starts and results. | Fixed in tested cases, partition risk remains. `online-session-succession`, `online-session-lost-majority`, `online-session-relaunch` and delivery tests. `22284fe 3119619 4406600 5fb83d3 a115f22 1d8756a 297057d 1066b60 b91ab6d f39687c`. |
| P0 save safety | Unreadable or newer data looked empty, partial writes could acknowledge the wrong version. Preserve originals, back up before migration, replace New Journey atomically and reconcile only confirmed edits. `odyssey/OdysseyStateManager.js`, `steam/steam-cloud-sync.js`, `src/ui/settings.js`. | Fixed in disposable local and simulated Cloud tests with an outstanding double-write failure. `odyssey-save-migration`, `steam-cloud-record-schemas`, `steam-cloud-settings-coalescing`. `484211f bc036dd b352aea f99e744 34a8ca2 bd51b7e 37405c9`. |
| P0 hangs and startup | Corrupt repeat settings, impossible drops and stalled media could block input or mode entry. Validate timing and bound loops, protect sound selection and release pending track changes. `das.js`, `game.js`, `src/audio/`. | Fixed and verified by `das-engine`, `sound-set-selection`, demo and music checks. Repeats at 1e−20 ms exceeded a million before interruption. `7ae4148 4988c9a 0cb74ab 13dbcb3`. |
| P0/P1 repeated sessions | Phaser texture camera lists and secondary listeners retained old WebGL boards. Release camera ownership, share focus events and return retired pieces. `src/rendering/phaser/`, `active-piece.js`. | Verified by `phaser-texture-lifetime`, `piece-retirement` and Chromium. After eight Local starts the next solo canvas now draws. In 100 solo, Infinity, four-seat Local and duel cycles excess pool references fell from 100, 100, 400 and 200 to zero. `d4215d7 fbad766 b729d15 ba18f2a`. |
| P0/P1 multiplayer input | Late drops could lock the next piece. Expired early commands could leave the peer permanently ahead. Match input to the intended deal and recover after expiry in `multiplayer/ffa-input-batching.js` and `multiplayer/ffa/`. | Verified with `online-session-placement` including a 576 → 16 ms lag change. `600d35c 3440751 698bc14 a4bb718 1fa7b50`. |
| P1 opponent, spectator and rematch | A square canceled its own repaint hash, repeated rounds lost counters and a guest vote sufficed in a duel. Mix cells in order, renew counters, require host consent and draw confirmed final boards. `src/ui/opponent-watch-manager.js`, `game-modes/OnlineMultiplayerMode.js`, `multiplayer/ffa/result-boards.js`. | Verified with `online-session-final-boards`, `ffa-phase-a-lobby` and browser clients. Seed 1630 missed 38/43/42 frames on three O locks, now zero. Simulated wrong final occupancy 155/932 → 0. `194acb4 f0d5e54 9128353 f164d09 399835c 76c18b4`. |
| P1 solo, timing and replays | Frame bins lost the order of moves, falls, lock bonuses, paused input and final deals. Record precise transitions, validate optional checkpoints, seek in simulation time. `demo/`, `game.js`. | Verified with `demo-motion`, `demo-replay-clock`, seeded JSON round trips. New 1× short scores 2/350 → 350/350. `14407b4 290433c 5cd6312 11c56ea cd90b0f 92d9391 cc27596 4514ca3 2040aa6`. |
| P1 Local FFA, teams, Infinity, Last Man Standing and bots | Concurrent knockouts, unfinished roof clears and bot kicks could produce false wins. Settle opposing locks, keep legal escapes, align search and freeze bot reaction during pause. `game-modes/LocalMultiplayerMode.js`, `infinity-grid.js`, `ai/gravity-search.js`. | Verified by `local-ffa-respawn`, `local-multiplayer-infinity`, `infinity-roof-clears`, `infinity-bot-roof`. Nine deep runs per build, 1,997 locks each up to 1,000 rows. `901c155 df08d66 12bcb37 2fd67bb 6bee032 f27c743`. |
| P0/P1 Odyssey (Journey), Stillfall, Serenity | Missing reads and stale migrations could remove clears, puzzle solves and breath history. Keep pending progress, resolve duel KOs together and settle the final cascade before exit. `odyssey/`, `progression/stillfall-storage.js`, `src/ui/effects/`. | Verified using storage faults, `odyssey-state-manager`, `odyssey-bot-match`, `breath-practice-recovery` and mode checks. Individual Odyssey chapters were not all played. `24c79bc 1cc2d6a a0767e4 eaf1397 9a19766 5c4130b 0d7b0c1 c948fc2`. |
| P1/P2 controls, accessibility and sound | Pre-press stalls counted as DAS, chat and remaps held keys, music gain applied twice. Track the original action, release on focus loss, preserve flash and motion choices, set gain before intro. `src/ui/`, `src/audio/sound-manager.js`, `src/main.js`. | Exercised with browser keyboard, injected pads, remap, `reduce-flashing` and muted audio graph tests. 20% volume measured 0.0405 → 0.2018 relative to unity. `b73d589 e2c31ea 523c2e3 5ac6eaf 43293ff d28d883 391041f`. |
| P2/P3 rendering and presentation | Parked scenes still drew, opponent canvases repeated layout and grid work, compact fields clipped. Suspend inactive scenes, bound shape caches and fit the entire station. `src/themes/base-theme.js`, `src/rendering/`, `src/ui/online-versus-layout.js`, `public/styles/keystone-online.css`. | Verified with context retirement, frame counts, `online-versus-layout`, resize and visual checks. Height overruns 8,660/75,968 → 0. `65a8446 afa25ae e066ccb 4ec6901 1ed3596 1b257d3 8582be4 8d32aca cfc833a`. |

## Coverage at start

| Area | State | Checks planned |
| --- | --- | --- |
| Repository and governance | Inspected | Review CI, plans and benchmarks |
| Online, FFA, teams and Steam | Unreviewed | Authority, sync, joins, garbage, rounds, loss and exits |
| Simulation and solo | Unreviewed | Seeded inputs, locks, cascades, scores, progression and restarts |
| Local, bots, Infinity and Last Man Standing | Unreviewed | Timing, parity, wins, long boards and minimaps |
| Serenity, Journey and Odyssey | Unreviewed | Transitions, progression and cleanup |
| Rendering and effects | Unreviewed | Frame delivery, themes, resources, resizing and recovery |
| Input, UI, accessibility, saves and audio | Unreviewed | Focus, remaps, menus, transitions and error paths |
| Stability and packaging | Unreviewed | Reinitialization, memory, Electron, build and release checks |

## Journal (Stockholm time)

**00:24** Initial checkpoint. No code changes or tests yet. Linux x86_64 VM, AMD EPYC
9V45, four CPU quota, 16 GiB limit, Node 24.22.3, npm 11.19.1, Chromium installed.
No /dev/dri device. Next restore runtime assets, install locked dependencies, launch
baseline tests and trace the online round lifecycle. Track pre-existing failures separately.

**00:26** Verified initial log `904aeb3`. Installed 548 locked dependencies with
`npm ci --ignore-scripts --no-audit --no-fund` per desktop CI. Runtime assets still
checking out. Initial network subset had 1,211 passes and one setup failure
(`online-play-notice` could not read public/styles/keystone-multiplayer.css during checkout).
Repeat with all assets before classifying a baseline defect.

- **P1, rematch authority, fixed and verified in simulation.** The host UI already gates
  its button, but an admitted peer vote reached ceil(2/2) in a duel. The delayed restart
  could also fire after a lobby return, new match or host change. Five failures reproduced
  in `ffa-phase-a-lobby` using real packet dispatch and fake timers. The final two-client
  test in `online-session-match-lifecycle` also failed against detached baseline
  `07adf67` (generation 1 became 3 after one peer vote). In
  `ffa-p2p-game-state.js` require host consent, isolate displayed status from votes and
  recheck ownership at dispatch. In `ffa/session-teardown.js` exclude inter-round pauses.
  `npm test -- --maxWorkers=3 tests/unit/ffa- tests/unit/online-peer-hardening tests/unit/online-results tests/unit/steam-networking tests/unit/online-session-match-lifecycle`
  passed 939 tests across 70 files. Live Steam remains unverified.
- Staging initially blocked by the active sparse checkout's index lock. Retry after it
  releases. Isolated detached baseline at /workspace/scratch/baseline for comparison.
  Next protect Odyssey saves, fix board divergence and fresh lobby starts, then bound
  input repeats with malformed intervals.

**00:30** Verified `194acb4` after the checkout released the Git index. No commit
failed. Full baseline running in the detached worktree with runtime assets restored
(`npm test -- --maxWorkers=3`, /workspace/scratch/suite-base.log).

**P0, Odyssey save loss, fixed and verified.** A transient storage read error or a
quota failure copying a damaged save left autosave free to overwrite the only original.
Both reproduced on a disposable Map store. OdysseyStateManager now blocks saves until a
successful load or deliberate reset when no backup could be made. The save notice says
when saving is paused. Verified intact three-star data after retry, normal first saves,
existing future-version protection and backed-up saves. Three red tests then 149 passes
in 13 files via `npm test -- --maxWorkers=3 tests/unit/odyssey-save tests/unit/odyssey-entry-hold-budget tests/unit/odyssey-v4-migration tests/unit/odyssey-new-journey tests/unit/steam-cloud-`.
Next checkpoint the input safeguard, then tackle repeated multiplayer rounds.

**00:31** Verified `484211f`. **P0, input hang, fixed and verified.**
A saved repeat interval of 1e-20 ms made subtracting it from 16 ms a no-op. A test
interrupted the baseline after 1,000,000 callbacks. In `src/ui/settings.js` validate
loaded and updated timings while preserving instant repeat and in-range values between
slider steps. In `src/core/das.js` cap catch-up at 256 per advance plus the initial
threshold action and discard a nonfinite remainder. At 5 ms, 16 ms still produces three
drops. At 1e-20 the setting now defaults to 50 ms and produces zero. Five regression
failures became passes. `npm test -- --maxWorkers=3 tests/unit/das-engine tests/unit/settings- tests/unit/player-input-state tests/unit/gamepad-fixed tests/unit/keyboard- tests/unit/steam-cloud-settings`
passed 139 tests in 12 files. Next isolate match starts and compare boards at equal locks.

**00:33** Verified `7ae4148`. **P0, stale lobby match, fixed and verified.**
A one-frag FFA winner returned to the waiting room and won again on the first update
without moving. Rematch also advanced the generation twice. Both failures reproduced with
two serialized mock clients. `ffa-p2p-game-state.js` now resets competition state, credits,
input and trackers for all fresh starts and advances once before resetting boards.
In-progress joins and Survivor round carry remain separate. The previous stubbed reset
test now observes a real host, including generation inside reset and the exact call counts.
`npm test -- --maxWorkers=3 tests/unit/ffa- tests/unit/online- tests/unit/steam-networking tests/unit/snapshot- tests/unit/network-`
passed 1,219 tests in 104 files including online-play-notice with styles present.
Next verify late clears and same-piece garbage. Scratch reproduction index in
`/workspace/scratch/queue.md` covers additional candidate defects and mode checks.

**00:36** Verified `6ca78b8`. **P0, stale cascades, fixed and verified.**
Restarting mid-flash awarded 1,375 points in the next match. A buffered hard drop
placed two pieces on the next press. Both cascade paths also ran obsolete callbacks.
`game.js` clears the pending drop on reset and checks the lock's combo object before
completing or recovering. `physics.js` checks the same ownership after each asynchronous
wait, including gravity. Normal snapshots preserve that object. Four reproductions
went green plus a no-clear promise race. 146 tests in 21 files passed via
`npm test -- --maxWorkers=3 tests/unit/physics- tests/unit/online-session-match-lifecycle tests/unit/ffa-cascade tests/unit/ffa-input-defer tests/unit/cascade- tests/unit/fixed-cascade tests/unit/game- tests/unit/lock-`.
The baseline suite needed additional bot scripts under reports, now checked out.
`npm test -- --maxWorkers=1 src/core/ai/gravity-bot.test.js` passed 29 tests at baseline.
Next check equal-score boards with missed garbage, cancellation and blind attacks.

**00:38** Verified `e04421a`. **P0, recovery disconnect after garbage, fixed
and verified in simulation.** Three captures failed for real normal or clean bodies.
With a missed attack, all three recovery attempts failed validation and the host
removed P1. `garbage.js` now puts the existing required type on both joined and single
garbage pieces. `ffa/resync-sidecar.js` accepts a settled garbage body up to the
20-row versus queue limit, keeps the old cap for other pieces and rejects 21 rows.
No wire field or rules change. `tests/unit/ffa-resync-sidecar.test.js` exercises
capture, JSON round-trip, validation, exact restore and oversize rejection.
`npm test -- --maxWorkers=3 tests/unit/ffa-resync tests/unit/garbage- tests/unit/ffa-garbage tests/unit/versus- tests/unit/online-session- tests/unit/ffa-two-peer-event-stream`
passed 274 tests in 21 files. Next complete peer board comparison and verify recovery.

**00:40** Verified `8a646d4`. **P0, silent divergence, fixed and verified on
serialized mock clients.** Seed 517564. An attack crossing a hard drop left 22 host
cells vs 4 peer cells at Z|SJTT, both 50 points, zero lines. The old comparison still
reported agreement after six frames. Blind piece ticks diverged 30 vs 0. In
`ffa/peer-board-agreement.js` remember occupied columns by row and the pending blind
duration per piece. Ignore pose, theme colour, IDs and running blind clocks. Preserve
the three-mismatch threshold and cooldown. Exclude stale rounds and pending starts.
Both races now converge by the sixth frame after exactly one recovery with matching
boards, next pieces and unlocked input. The ordered control needs zero recoveries.
Added `ffa-garbage-recovery` and history tests. Repeated the 00:33 command, 1,230
passes across 105 files. Archived catalog assets now present too, 45 baseline catalog
tests passed in isolation. Next inspect live-browser startup and delayed results.

**00:44** Verified `1065424`. **P0, stale results and double wins, fixed and
verified.** Withheld one serialized playing frame in FFA and Survivor. On delivery after
the result the phase became playing with the loop stopped. The final KO had no last
snapshot and remained alive. Two host updates sent three results for one top-out or four
for two simultaneous top-outs, including a false winner before the draw. In
`frag-tracker.js`, `ffa-round-policy.js` and `ffa-p2p-game-state.js`, decide after all
polled eliminations, stamp results with the existing generation, apply the last totals
and reject late frames, downloads and duplicate results. Allow a departure between
rounds to upgrade the outcome. Legacy results without the optional generation remain
readable and cannot be distinguished across rounds. Four red tests passed. 1,330
passes in 109 files via the 00:33 command plus `tests/unit/frag-tracker tests/unit/versus-`.
Added a legacy upgrade case, then 21 passes in `npm test -- tests/unit/ffa-round-over-beat tests/unit/online-session-match-lifecycle`.

First baseline suite completed in 827 s with 1,670 files passing, 4 setup failures
(31,646 tests passing, 8 failing, 3 skipped and 1 missing suite). The 10 CPU profile
and 8 skill contract checks both passed separately after including profiles and nested
docs. All four initial failures were missing sparse files. Rerun full baseline with
fixtures. `timeout 180 node scripts/mp-soak.mjs --chrome=/usr/bin/chromium --base=http://127.0.0.1:5174 --out=../mp-smoke-base --players=2 --seconds=35` at baseline
timed out waiting for both pages to start during the full suite. Next isolate browser
startup, then check stale respawns, round boundaries and long FFA histories.

**00:46** Verified `c3cab61`. **P1, duplicate life, fixed and verified.**
Replaying respawn 1 after the second knockout brought a peer back without a request.
It also worked in results, the lobby or Survivor. `ffa/respawn.js` now requires active
FFA and a newer sequence unless authority actually changed while the player was out.
The migration test now switches host identity, accepts its first matching count,
then drops a repeat. Also exercised an actual mock crash and election. Four red tests
became green. `npm test -- --maxWorkers=2 tests/unit/ffa-respawn tests/unit/ffa-resync tests/unit/online-session- tests/unit/host-migration` passed 165 tests in 14 files.
The instrumented baseline browser pair reached countdown and reported repeated Forest
restarts and WebGPU page errors. Next trace the restarts and validate browser transport.

**00:51** Verified `d372eff`. **P1, background restart loop, fixed and verified.**
The local BroadcastChannel pair reached countdown but started 24 s apart and both
returned to one-player lobbies. Reproduced the renderer failure in a single idle
menu. Headless Chromium 156 lost its software GPU on presentation (repo skill
gotcha #1208). A second issue was in the game. A parked BaseTheme is still active
and rebuilt on every restore. In `base-theme.js` distinguish pauses already in
effect from pauses caused by loss. Parked themes mark a rebuild for the next resume.
Four failing cases in `base-theme-context-loss-retirement` now pass. `npm test -- --maxWorkers=2 tests/unit/base-theme- tests/unit/theme-clean-switch tests/unit/theme-manager- tests/unit/gpu- tests/unit/forest- tests/unit/async-render-pipelines`
passed 1,067 tests across 25 files.

- 1280×720 High default Forest, 20 s dev menu with skipIntro=1. The broken headless
  environment still drops the first device. Repeated restarts fell from 3 to 0
  (one run, 51 vs 31 page errors, unsuitable for performance measurement). The
  separate forced WebGL pair stalled at startup and was stopped after 105 s.
- Extracted Debian xvfb 21.1.16 under scratch only. Headed Chromium on an isolated
  virtual display, SwiftShader WebGPU, 640×360. Inspected Forest at t=8 seed 419,
  High, 30 fps cap in the playground. Verified actual WEBGL_lose_context on the shared
  canvas in the game menu. The pending scene remained paused at generation 1, then
  resumed once at generation 3 with draw calls. No page errors or GPU validation
  errors. Menu still visible in both menu captures. Commands from repo with Vite
  on 5173 (5174 is baseline), prefix `PATH=/workspace/scratch/apt/pkg/usr/bin:$PATH xvfb-run -a -s "-screen 0 1600x1000x24"` then
  `node ../scratch/park-restore.cjs 5173 park-task` or
  `node ../scratch/play-runtime.cjs 5174 forest-swift-before quality=High`.
  Next exercise entry after loss, rerun full baseline and fix bounded match stats.

**00:53** Verified `65a8446`. **P0, mixed-build recovery, fixed and verified.**
The separate `match-compatibility` test flagged the changed versus digest (the earlier
network subset omitted this test). Paired a new host capture with the original validator
and apply path in `cd ../scratch/garbage-review && node_modules/.bin/vitest run mixed.test.js`.
Normal and clean 2-row cases passed. A legal joined 20-row attack failed on the old
reader's shape limit. Per ADR-0026 raise MATCH_COMPATIBILITY from 1 to 2, pin the
new digest, and check 1 explicitly. Old rooms stay visible with an update message.
Both builds must update to play together. No change to envelope or golden rules.
`npm test -- --maxWorkers=2 tests/unit/match-compatibility tests/unit/ffa-join-handshake tests/unit/online-lobby tests/unit/ffa-resync-sidecar tests/unit/online-session- tests/unit/golden-rule-fixtures` passed 135 tests in 10 files. Include this gate in related edits.
Next rerun full baseline and bound KO and attack histories while preserving totals.

**00:57** Verified `8aa3f0b`. **P0, FFA downloads after 512 knockouts and P1,
truncated results, fixed and verified.** Three red scenarios in `ffa-match-totals`.
The unbounded death log exceeded the reliable download validator's limit and the 50
recent attacks were used as full-match stats. Survivor also cleared them and the
spawn count while its match clock continued. Keep the last 64 deaths and 50 attacks
for diagnostics. Keep cumulative counts on each roster member, copy them through
host announcements and validated downloads, carry pieces over Survivor rounds,
and clear totals on a fresh match. Re-pinned the digest only. The optional counters
do not change gameplay rules or wire decoding. Seed 517564 with 513 simulated lives
spaced 1.1 s apart, peer and host both recorded 513 before and after the download.
Seventy triples to two opponents now show 70 attacks and 280 rows (was 50 and 200).
The test first sent all lives in one instant, exceeding packet limits. The final test
advances time through each respawn delay without overriding the limits. Piece totals
include the new spawn, consistent with `game.js`.
`npm test -- --maxWorkers=3 tests/unit/ffa- tests/unit/online- tests/unit/steam-networking tests/unit/snapshot- tests/unit/network- tests/unit/frag-tracker tests/unit/versus- tests/unit/match-compatibility tests/unit/golden-rule-fixtures` passed 1,377 tests, 112 files. After formatting, 11 passes
in `ffa-match-totals`, `ffa-round-carry`, `match-compatibility`.

Inspected 960×540 Single Player after context restoration via the 00:51 prefix and
`node ../scratch/park-entry.cjs 5173 park-entry '' 960 540`. Correct scene and HUD,
no page or console errors. Full baseline with fixtures running since 00:53.
Scoped direct ESLint comparison on work since main shows 4 new errors and 6 new
warnings from earlier checkpoints above the existing 49 errors and 33 warnings.
Next remove the introduced lint findings, then verify lobby and garbage colours.

**00:58** Verified `ee759ce`. Corrected formatting and serial test frame
delivery. `node_modules/.bin/eslint -f json` on all 33 changed JS files versus the
31 pre-existing ones at baseline now shows the same 49 errors and 33 warnings by
file, rule and message. No new lint issues. 57 passes via `npm test -- --maxWorkers=2 tests/unit/base-theme-context-loss-retirement.test.js tests/unit/ffa-garbage-recovery.test.js tests/unit/ffa-respawn.test.js tests/unit/odyssey-save-validation.test.js tests/unit/online-session-match-lifecycle.test.js`.
Next cover mixed-colour settled garbage in full and delta snapshots.

**01:00** Verified `098f40e`. **P1, garbage colours, fixed and verified.**
After real bursts with masks 257 and 513 settled together, one blue cell and eight
red were decoded as nine blue. The full snapshot used one colour per row and deltas
ignored colour-only changes. `binary-encoding.js` now writes the same row colour plus
four bytes per subsequent colour run, directly to the buffer. Indices 24–239 specify
a change within a row. Older readers ignore these indices and stay aligned. No size
change on uniform rows or protocol revision. 240 changes fit in the count byte.
Four failing regressions became green. `npm test -- --maxWorkers=2 tests/unit/binary- tests/unit/steam-networking-binary tests/unit/ffa-garbage tests/unit/ffa-two-peer tests/unit/ffa-resync tests/unit/network- tests/unit/snapshot- tests/unit/match-compatibility` passed 219 tests in
24 files. Direct lint unchanged versus baseline. `node ../scratch/colors.mjs`,
seed 517564, 1,000 generated 1–8-player packets, 329,115 occupied cells over eight
garbage rows with a 1/12 chance per cell to pick another palette entry. Wrong colours
68,572 → 0. Bytes 912,566 → 985,790 (+73,224, +8.02%) under this artificial mix.
Original decoder read all next queues. Separate `npm run typecheck` found one issue
from the previous fresh-match reset, undeclared lazy `_peerBoardHistory`. Next fix that
declaration, then check lobby colours, potato passes and host migration.

**01:01** Verified `cce172f`. Fixed the introduced TS2339 by declaring the peer's
optional history in the FFA constructor. It is still allocated on demand.
`npm run typecheck && npm test -- --maxWorkers=2 tests/unit/ffa-peer-board-agreement tests/unit/ffa-garbage-recovery tests/unit/online-session-match-lifecycle`
passed, including all 27 tests. Next reuse vacated player colours.

**01:04** Verified `90d1193`. **P2, duplicate lobby colours, fixed and verified.**
Removing P1 and joining P3 left both P2 and P3 green. FFA assigned by roster
size. It now reuses the first free colour, retaining the assignments of held seats.
New failure turned green on H0, P2 and P3. 144 passes via
`npm test -- --maxWorkers=2 tests/unit/online-session- tests/unit/ffa-join tests/unit/ffa-phase-a tests/unit/online-lobby tests/unit/ffa-garbage`.
Baseline suite still running. Next check host potato passes and promotion.

**01:06** Verified `30764cc`. **Baseline complete.** With the expanded checkout in
`../scratch/baseline`, `npm test -- --maxWorkers=3` on 07adf67 passed all 1,674
files, 31,683 tests, 3 skipped, 714.85 s. The earlier missing fixture failures did
not recur. No failures on the corrected baseline.

**P1, Hot Potato, fixed and verified.** Two-client seed 517564. Host discarded
two rows on pass, peer kept both. An older potato message also restored the former
holder. The router now includes its last snapshot sequence. Peer applies the pass
once, filters older rows and retains newer attacks even if the snapshot arrives
first. Generations start fresh each round. Optional sequence metadata preserves the
existing match rule and old readers ignore it, so refreshed the versus source digest
without another compatibility bump. Two red tests now pass plus an overtaking
snapshot during the next cycle. `npm test -- --maxWorkers=3 tests/unit/ffa- tests/unit/online- tests/unit/steam-networking tests/unit/snapshot- tests/unit/network- tests/unit/frag-tracker tests/unit/versus- tests/unit/match-compatibility tests/unit/golden-rule-fixtures` passed 1,382 tests.
Typecheck passed, no added lint findings, 43 checks passed on the focused rerun.
Next verify prediction before the peer spawns a piece after a counter or pass.

**01:09** Verified `5b3e049`. **P1, counter prediction, fixed and verified.**
The peer sent the attack but spawned before receiving the host's decision. In the
clear/spawn callback harness, two pending rows left 18 occupied cells after both
a full counter and a potato pass (expected 0) and 18 after a partial or five-seat
crowd cut (expected 9). Predict only local queue effects via the existing crowd
cut, oldest-first line cancellation and potato target. Remember spent rows to
ignore pre-clear frames. Host still owns routing and credit. Seven seeded cases
include disabled, below minimum and a short target. Exact occupied colours and
holes match with zero resyncs. No change to host rules or formats, updated the
source digest. `npm test -- --maxWorkers=3 tests/unit/ffa- tests/unit/online- tests/unit/steam-networking tests/unit/snapshot- tests/unit/network- tests/unit/frag-tracker tests/unit/versus- tests/unit/match-compatibility tests/unit/golden-rule-fixtures tests/unit/garbage- tests/unit/host-migration` passed 1,412 tests, typecheck clean and no new lint issues.
Next baseline production build and verify three-client host departure after play.

**01:13** Verified `bc3440e`. `cd ../scratch/baseline && npm run build` passed
in 50.98 s, Vite 7.3.7, boot closure 12 KB entry, 1,364 KB main. Existing chunk-size
warning includes Shifting Sands 1,971 KB and Odyssey reveal 2,272 KB minified.

**P0, post-election simulation, reproduced.** Before changing the packed format,
`cd ../scratch/garbage-review && node_modules/.bin/vitest run garbage.test.js -t 'host crash'`
fails on seed 517564. After two drops by P2, cut H0, elect P1, drop again. The
successor has no P2 generator (expected cursor 190145), eight one-cell fragments
instead of two pieces and no time to award the lock bonus. P1 deals Z vs T, scores
100 vs 150 and recovery overwrites P2 with the unseeded stream. This is absent from
the existing host-loss tests, which mainly check the election. ADRs 0013/14/26
reviewed. Next add a regression and test bounded continuation data in the existing
full and delta packets, with an explicit compatibility gate. Measure byte costs
and check both transport formats. Do not promise exact recovery of in-flight actions.
No pending edits at this pre-change checkpoint. Additional read-only checks in
scratch have identified a possible Infinity roof loss and stuck audio startup.

**01:16** Verified `65480e9` (last working code `bc3440e`). **WIP checkpoint.**
A new browser P1 takes precedence. Actual two-page baseline rematch throws
`snapshotStats.lastAt` on every peer frame, 197 exceptions over about seven
seconds. Next reproduce the callback in a unit test, repair its lifetime in
OnlineMultiplayerMode and retest via the private browser pair.

Migration work is intentionally unfinished. `npm test -- --maxWorkers=2 tests/unit/online-session-host-loss tests/unit/ffa-migration-epoch tests/unit/snapshot- tests/unit/binary- tests/unit/steam-networking-binary tests/unit/match-compatibility` has exactly
one new failure, the P2 cursor missing after election (94 passes). Draft
`src/core/network/board-continuation.js` is lint clean but unconnected and untested.
Resume with the codec and snapshot types, match and body gates, two-frame
delta and full round trips, malformed packets, measured overhead and promoting
the remote stream and grouped cells in the FFA simulation. Preserve the local
player's own prediction. Typecheck and related suites pending.

**01:18** Verified WIP `847e01d`. **P1, broken rematch updates, fixed and verified.**
In OnlineMultiplayerMode the listener belongs to the room, but cleanup nulls both
sets of match counters. Recreate them on each match before returning for an existing
listener. Ignore post-cleanup traffic and out-of-round frames at the UI boundary.
The new six-match test reproduced the null lastAt error and now passes.
`npm test -- --maxWorkers=2 tests/unit/online-match-stage-sessions tests/unit/online-match-endings tests/unit/online-garbage-event-bridge tests/unit/online-session-match-lifecycle tests/unit/snapshot-interpolation` passed 49 tests. Scoped lint unchanged.

Real Chromium 156, two separate pages in one disposable profile via BroadcastChannel,
Phaser and opponent mini-board draws, 800×480 each, CPU affinity 3,4, Xvfb, software
renderer, music muted. Functional isolation only. Dev menu background explicitly
paused in harness (the normal Forest pair timed out). Seeds 517564 and 517565.
`cd ../scratch/browser-pair && SHOT=1 ./run.sh 5174 base` (earlier baseline t3) vs
`SHOT=1 ./run.sh 5173 rematch-first`. Keyboard movement and drop, compare
authoritative, viewer and mini-board cells, host forced end and clicked rematch,
repeat play. Rematch generation 3 → 2. Peer errors 14 → 0 through the final shot.
A longer baseline recorded 752 exceptions in ~25 s, though the separate drawing
loop still displayed locks. Task peer counted 11 fresh frames. Reviewed both
screenshots. No live Steam. Migration WIP still outstanding, resume next.

**01:25** Verified `f0d5e54`. **P0, post-election simulation, fixed for
settled boards.** Completes WIP `847e01d`. Body v9, both protocols,
**match compatibility 3** (supersedes 2). New and older builds must update to
play together. See ADR-0013 amendment. A promoted remote board resumes from
the cursor at its preview, rebuilds connected pieces by group and blind ticks,
and earns the same lock bonus. Counts and crowd stamps follow the host. Peer
retains its own simulation. No new reliable packet per lock. Tested through
three more placements at seed 517564 with no corrective download. In-flight
cascades, unsent inputs and the full attack credit history remain risk areas.

- `npm test -- --maxWorkers=3 tests/unit/ffa- tests/unit/online- tests/unit/steam-networking tests/unit/snapshot- tests/unit/network- tests/unit/frag-tracker tests/unit/versus- tests/unit/match-compatibility tests/unit/golden-rule-fixtures tests/unit/steam-p2p-packet-codec tests/unit/repository-review-fixes tests/unit/binary- tests/unit/garbage- tests/unit/host-migration tests/unit/multiplayer- tests/unit/net- tests/unit/protocol-` passed 1,529 tests. Initially adjusted two pins
  after inspecting the changed wire trace (375 → 153 bytes) and the newly
  transmitted opponent deals (both sides now see one piece at start). Corrected
  an offset return type typo flagged by tsc. Focused 127 rerun plus
  `npm run typecheck` passed. No added lint violations.
- `node ../scratch/migration-cost.mjs 10` vs `24`, 1,000 packets each, seed
  517564, eight 10×24 grids with eight occupied columns and 2×2 labelled groups,
  change four cells on one board. Compared with detached v8 `f0d5e54`, no wrapper.
  10 rows full 1,445 → 1,117 B (−22.7%), lock delta 186 → 147 B (−21.0%).
  At 24 rows full 1,445 → 1,901 B (+31.6%), lock delta 186 → 245 B (+31.7%).
  Movement alone 65 → 65 B in both. All 546,000 groups preserved. These cases
  exclude pending garbage and blind cells. No inference about Steam throughput.
- `cd ../scratch/browser-pair && ./run.sh 5175 rem-wifi netImpair=badwifi`
  passed on the rematch checkpoint. 14 dropped, 5 reordered, 3 host validation
  drops (logs name stale match nonces for resync ACK and ping), 0 decoding or
  console errors. Next fix consecutive O locks not redrawing the opponent board.

**01:27** Verified `22284fe` (migration WIP resolved). **P1, opponent freeze,
fixed and verified.** In OpponentWatchManager the cell XOR cancelled a whole
O piece and ignored colour, type and group changes. Mix each in order, keep
the whole-cell interpolation and dirty check. Both new failing tests now pass.
`npm test -- --maxWorkers=2 tests/unit/opponent- tests/unit/online-opponent tests/unit/online-match-stage-sessions tests/unit/ffa-opponent tests/unit/online-spectat` passed 60 tests, no new lint issues.
`cd ../scratch/browser-pair && HASH=1 ./run.sh 5174 h1` then
`HASH=1 ./run.sh 5173 consecutive-new`. Same Chromium conditions as 01:18.
Seed 1630 starts with six O pieces. The last visible opponent canvas draw after
each watcher animation disagreed with the desired grid for 38, 43 and 42 frames
(734, 732 and 750 ms) in the baseline. Zero missed paints or errors in the new
five-lock run. Disabling dirty checking also removed misses on baseline, as a
control only. Next verify the extra loop on spectator pages and natural wins.

**01:32** Verified `9128353`. **P1, spectator churn, fixed and verified.**
Two red tests exposed the extra player loop after resync and extra render
events on every applied snapshot. In ffa-p2p-game-state skip both on watch-only
pages. The existing spectator driver already consumes interpolated snapshots.
`npm test -- --maxWorkers=2 tests/unit/ffa-spectator tests/unit/online-session- tests/unit/ffa-resync tests/unit/ffa-download tests/unit/online-opponent tests/unit/online-match tests/unit/opponent-watch- tests/unit/lobby-waiting-room-spectator tests/unit/online-mp-render-frame-sync`
passed 255 tests. Changed-file lint unchanged. Real three-page check from
`../scratch/browser-pair` on fresh Vite, `WATCH=1 SHOT=1 ./run.sh 5174 w3`
vs `WATCH=1 SHOT=1 ./run.sh 5173 spectator-v92` (same settings as 01:18,
pinned host ID after peer). Roster rebuilds 135 → 2 before results, 157 → 3
through rematch. With only the loop fixed, 54 before results. Discarded an
earlier run where Vite reloading bypassed the counter hooks. Both boards
visible, loop off, host-only rematch, zero errors. Five pool ownership warnings
on resync/restart remain. Next freeze this revision to check natural wins,
impairment, repeated matches and the full suite. Reproduce the reported
startup sound setting lock failure and damaged demo hangs.

**01:34** Verified `f164d09`. **P0, sound preference can block every hard
drop, fixed and verified.** index.html offered BloodMoon with no corresponding
profile. The audio constructor accepted any value, even inherited property
names. A throw after the bonus but before lock left the same piece active.
The menu now lists all 14 working sets, including Chromatic Impasto. Validate
at settings load/update, in SoundManager and in SoundEffectPlayer with the
existing Zen fallback. No new audio assets. `node ../scratch/audio-review/lock-sfx.mjs "$PWD"`
(silent stub) changed five throws and 250 points on one T to one lock,
50 points, zero errors for BloodMoon, Retired, null and constructor. Zen
control unchanged. Eight tests failed before, all pass now along with the
related suites (`npm test -- --maxWorkers=2 tests/unit/sound- tests/unit/settings- tests/unit/main-settings tests/unit/theme-music tests/unit/steam-cloud-`, 261 passed).
Typecheck and new-test lint clean, no extra lint findings in existing files.
The frozen `f164d09` worktree at ../scratch/v9 runs the two-worker suite and
`bash ../scratch/browser-pair/sequence.sh 5176 v9` on separate cores. Host
win passed. Peer win, respawn, impairment and repeats pending. Next examine
demo seek hangs and promotion during an unfinished clear.

**01:36** Verified `0cb74ab`. **P0, replay hangs, fixed and verified.**
A finite coordinate can fail to advance under +1 and a zero matrix never hits
the floor. Demo checkpoints now require a rectangular occupied active shape,
bounded integer coordinates and real next keys, retaining the padded Infinity I.
Ghost and hard-drop searches share a board-height bound even outside the loader.
`node ../scratch/core-review/damaged.mjs` with seed 17 stopped after 4,096
reads on empty, zero and -1e21 fixtures before the fix. All now seek from
the seed, land at 22 and spawn S like the intact control. The unknown next
piece also recovers. Eleven initial red cases and two added controls covered
by `npm test -- --maxWorkers=2 tests/unit/demo- tests/unit/game- tests/unit/fixed-tick tests/unit/fixed-cascade tests/unit/ghost tests/unit/hard-drop tests/unit/piece- tests/unit/rotation tests/unit/lock- tests/unit/infinity- tests/unit/match-compatibility` (407 passed). No lint delta.

Both natural one-frag matches passed on `f164d09` (seed 1630, 7 central locks,
five O placements at x 4, 0, 2, 6, 8). Both pages matched clean mask 72, normal
mask 3, source colour, 48 occupied cells, bottom masks 951 and 255, final
scores, deaths and frags, then rematched. Baseline peer had a live victim,
0 frags and sometimes 450 vs 500 points. Three matches passed with badwifi
(seed 9001, 80–240 ms plus reordering, 8% configured loss, 5% burst, 2%
duplicates). Combined counters 17 dropped, 4 reordered, zero actual duplicates.
Respawn test timed out because the sixth Space landed during 30 ms of hit stop,
no input sent. Retry with the existing input-ready gate and review buffering
separately. Next inspect mid-clear host loss and frag attribution.

**01:40** Verified `4988c9a`. **WIP checkpoint before another network
format change.** Six consecutive browser rounds passed (five host-only
rematches, seeds 517564–517569, zero errors). `RESPAWN=1 SHOT=1 ./run.sh 5176 v9-r2`
with control-ready guard passed two natural knockouts, two key-triggered
respawns, fresh locks and rematch. No live Steam. Frozen suite still running.
Three durable cases are intentionally red on `4988c9a`. Run
`npm test -- tests/unit/online-session-succession` (0/3). With a real host
cut during a loopback match the successor loses the last attacker's weight
(0 vs 1 frag after top-out), reuses r1-a1 for the next burst (an actual
40 vs 24 cell mismatch), and starts from 15 instead of 2 lines to level.
Next carry the attack sequence, credit and exact level progress across full
and delta packets, enforce ADR 0026 and rerun. No production edits pending
at this checkpoint. The P0 case of the host quitting mid-clear needs a
settled board, buffered inputs and pending attack handling. Reproducers
in ../scratch/mid-election (frozen pre-fix modules).

**01:44** Verified `ecb94cd`. **P0, attack ID reuse and P1, scoring and
progress after a host crash, fixed and verified.** See ADR 0013 amendment.
Both protocols carry body 10, compatibility 4. Remaining lines occupy free
cursor bits. Use byte 7 to signal sparse sequence and credit changes, with
no payload growth for unchanged motion. The successor restores the holder,
each active weight and the lock/clear counters when taking authority.
The test's first target also attacked the old host. The 2 vs 1 intermediate
result was correct per presence.js. The test now separately verifies the
departure award and the later top-out award, and weight 3 in between. The
second burst has a distinct ID and both clients have 40 cells. After 13
lines the next double reaches level 2 with equal score and fall speed.
Updated explicit body pins after the stale v9 frame fixtures failed.
`npm test -- --maxWorkers=2 tests/unit/ffa- tests/unit/online- tests/unit/steam-networking tests/unit/snapshot- tests/unit/network- tests/unit/frag-tracker tests/unit/versus- tests/unit/match-compatibility tests/unit/golden-rule-fixtures tests/unit/steam-p2p-packet-codec tests/unit/repository-review-fixes tests/unit/binary- tests/unit/garbage- tests/unit/host-migration tests/unit/multiplayer- tests/unit/net- tests/unit/protocol-`
passed 1,536 tests. Typecheck passed, no added lint findings against
baseline. WIP resolved. Next recover the exact pending clear and acknowledged
input without replaying an already accepted attack.

**01:46** Verified `3119619`. **P0, WIP before changing the clear
handoff.** `npm test -- tests/unit/online-session-succession` has 8 failures
and 5 passing controls. Tested seed 1630 after a perfect double and a two-wave
chain, loss at 20/170 and 20/175/300 ms. The peer keeps playing but its
promoted copy has no piece or physics. Cases include delayed acceptance,
acknowledged deferred movement and a hard drop, and the successor's own attack.
The settled controls (400/800 ms) pass. Next capture a compact immutable first
wave plus pending actions only while a clear runs. Recover through the existing
pure cascade resolver and board restore boundary, guard against rerouting.
No production edits in this checkpoint.

**01:51** Verified WIP `264bdf6`. **P0, freeze during host loss, fixed and
verified on serialized loopback.** Body 11, compatibility 5 for both protocols
(ADR 0013). Every online participant needs the same build. Capture only
the first wave for an active remote clear. Keep animation separate. Promotion
finishes the lost physics through resolveCascade and restoreBoardState, then
the normal spawn path. Preserve up to four moves/turns and one deferred drop.
Tag accepted reports by placement so an early, repeated or late attack cannot
be sent again at the handoff. A further red case caught cancellation on the
successor's own predicted board. Routing now uses the incoming rows and stamps
seen by the last authority before prediction spent them. That test went from
4 rows to the correct 2. Interrupted doubles, two-wave clears, full and delta
frames, malformed action counts and all truncations of the new section passed.
The 01:44 command passed 1,549 tests, 14 in online-session-succession. Typecheck
passed, no extra lint findings, 31 binary tests rerun after formatting.
Scope ends at the last delivered snapshot. No promise of recovering unsent
inputs or packets lost before the cut. Live Steam remains unverified.
WIP resolved. Next protect Stillfall, practice history and permanent grants.

**01:55** Verified `4406600`. Earlier frozen spectator build `f164d09` passed
`npm test -- --maxWorkers=2` (1,676 files, 31,753 passed, 3 skipped, 1,200.71 s).
**P0 Stillfall progress loss.** One failed read erased three prior solves on
the next solve. Migration also hid solves when over quota. Two red cases in
`npx vitest run tests/unit/stillfall-{rename-migration,hud}.test.js` now pass
(13 total). The HUD uses progression/stillfall-storage to re-read the list,
preserve session and retired solves and avoid overwriting an unreadable slot.
`node ../scratch/audio-review/stillfall-recovery.mjs "$PWD"` retained all IDs
across normal, transient, legacy quota and separate-tab writes. Next verify
cloud convergence for the same solves and fix the audio failure during a solve.

**01:57** Verified `24c79bc`. **P0 cloud progress loss fixed on mocked Steam.**
SteamCloudSyncManager merged disk and remote only, then could acknowledge a
partial union without uploading it. Reconcile all three sources at write time,
compare the live set in stable order and retain pending uploads on faults.
Four new failing cases now pass, including invalid and future files. Three
`node ../scratch/audio-review/cloud-stillfall.mjs "$PWD"` cases now converge on
both IDs after two syncs, previously one remote ID in two cases and loss of
the in-memory solve. `npx vitest run tests/unit/steam-cloud* tests/unit/cloud-record* tests/unit/stillfall-{mode,hud,rename-migration}.test.js tests/unit/theme-collection-cloud.test.js --maxWorkers=3` passed 158 tests, lint delta clean.
Next guard Stillfall outcome publication and audit breathing storage.

**01:58** Verified `6e093d4`. **P1 Stillfall end state fixed.** An injected
chime exception left second-wave internally solved with an open HUD and no
Undo. Publish before optional feedback. The small game-feedback helper logs
synchronous and asynchronous failures. Reproduction
`node ../scratch/campaign-review/stillfall-live.mjs "$PWD"` with accelerated
live physics now ends solved with Undo, including the exception. Passed
138 solves in 12 tiers, 568 locks, 430 hints, 138 undos/re-solves and 138
restarts. Typecheck and 28 tests in `npx vitest run tests/unit/stillfall-{mode,hud,rename-migration}.test.js`
passed. Next close the same failure window in Odyssey charm use, then breathing saves.

**01:59** Verified `a4680c4`. **P1 Odyssey charm accounting.** A lost sound
device left effects applied but unspent. `node ../scratch/campaign-review/charms.mjs "$PWD"`
went from 90 s, one charm left and ranked after three Long Breath presses to
30 s, zero left and unranked, matching healthy audio. Commit use before
presentation in odyssey-charm-use. Hearth still absorbs the top-out through
an effect failure. All five red tests now pass. `npx vitest run tests/unit/odyssey-{charm*,time-board*,*hearth*,bot-match*,victory-lap*,level-session*} --maxWorkers=3` passed 152,
typecheck passed, no new lint issues. Reran 30 charm tests after forwarding
sound promises to the guard. Next protect storage for the breathing collection.

**02:01** Verified `c5f5a9b`. Frozen checkout at ../scratch/v11 passed
`npm run build` (48.30 s Vite, existing large chunk warnings, boot check OK)
and `npm run check:boundaries` (2,654 modules). Lint running.
**P0 breathing grants.** Unreadable state looked like a new user and legacy
import replaced TIDE. Reconcile only persists against a readable collection,
merging permanent grants and seen markers, retrying quota failures. All six
red tests pass. `node ../scratch/campaign-review/breath.mjs "$PWD"` preserves
all four byte strings (was one), restores TIDE on the next readable visit
and passed all eight practice steps. The array-shaped chapter still grants
TIDE and needs a separate fix in the completion reader.
`npx vitest run tests/unit/breath* tests/unit/sukha* tests/unit/serenity-hub* tests/unit/slumber* --maxWorkers=3` passed 703. Reran 27 collection tests, no new lint issues.
Next guard both practice logs and legacy migration.

**02:03** Verified `1cc2d6a`. Frozen `c5f5a9b` passed `npm run lint:ci` with
321 errors versus the repo ceiling of 409, 2,817 warnings, no fatal findings.
This is a ratchet pass. The tree has existing lint debt.
**P0 practice loss.** All three stores (Sukha, legacy practice migration and standalone)
went from 1,800 to 60 seconds with a false success after one inaccessible read.
`node ../scratch/campaign-review/practice.mjs "$PWD"` now keeps 1,800, reports
failure and retains the old key. The next successful 60s append reaches
1,860. A blocked append itself is unsaved. Invalid or newer saves are left
intact. A successful migration survives a failed removal. Seven red tests
now pass. 710 passed in the 02:01 scope, 44 rerun, all touched files lint clean.
`bash ../scratch/browser-pair/sequence.sh 5177 v11` running, both host and peer
natural attack cases passed. Next address campaign completion aliases.

**02:07** Verified `a0767e4`. **P0 lost campaign clears, P1 wrong awards.**
Migrations collapsed 1 and 01 by insertion order. Cloud counted both. Theme
and breathing grants also accepted arrays that the game rejected. Resolve
valid literal records first, with alias fallback, before shifting IDs, during
load, grants and sync. Keep zero-star clears and archive identity. Six red
tests now pass. `npx vitest run tests/unit/odyssey-*.test.js tests/unit/theme-collection*.test.js tests/unit/steam-cloud*.test.js tests/unit/breath-collection.test.js tests/unit/thermal-bloom-collection.test.js --maxWorkers=3` passed 3,577, typecheck clean and
no new lint issues. Run `for f in legacy migrations awards breath; do node ../scratch/campaign-review/$f.mjs "$PWD"; done`.
Passed 298 v1–5 profiles, 8,594 active and 146 archived score markers,
15/15 duplicate-key cases now keep 3 stars and 900 pts (was 3/15), the
60-orb reward fixture kept 180 stars and 63 themes, and arrays no longer
grant TIDE or a theme. Next fix frontier after out-of-order migrated duels.
Frozen browser sequence finished. Both attack directions, respawn, three
badwifi rounds and six normal rounds passed, zero page errors, peak summed
browser PSS 1,204–1,325 MiB. Functional runs only. Three new independent
read-only checks on frozen worktrees cover mode teardown, rendering costs
and v11 fault cases. Only the primary agent edits and commits in this branch.

**02:08** Verified `eaf1397`. **P2 Odyssey map selection.** Advancing on
every later clear skipped earlier open orbs until reload. Advance only when
clearing the current one. Always open orb 1 in sparse saves. Nine tests went
red to green. The 02:07 migration probes now match before and after restart
in all eight chapters (previously zero), all 298 historical profiles pass.
`taskset -c 0,1 npx vitest run tests/unit/odyssey-{state-manager,save*,charm-save,v4-migration,frontier*,map-input*}.test.js tests/unit/steam-cloud-journey-and-records.test.js --maxWorkers=2` passed 138 with no new lint issues.
Next resolve same-tick duel top-outs and presentation exceptions.

**02:09** Verified `9a19766`. **P1 duel result.** A first-seat lock paused
the second well halfway through a 60 Hz tick. The last-orb seed 17 fixture
`node --single-threaded ../scratch/bot-review/duel.mjs` now advances both
wells by 16.67 ms and gives a 3–3 draw (was 2–3 defeat), with single KOs
unchanged. Defer the pause until both boards have stepped. Suppress further
bot inputs after a death. Three red tests passed. `taskset -c 0,1 npx vitest run tests/unit/odyssey-{bot*,duel*,charm-use*,*victory*,*versus*,*physics*} --maxWorkers=2`
passed 60 and `node ../scratch/campaign-review/duels.mjs "$PWD"` passed 24
matches, 120 rounds and 96 intermissions. Retained pieces +200 in 100
retired duels still open. Next protect visual callbacks, then revisit the
v11 host loss window after settling and simultaneous attacks.

**02:10** Verified `5c4130b`. **P1 victory and input loss.** Throwing visual
observers on KO, round win and victory could skip the death or make a 3–0
win fail with match-error. A broken chime also left a lap with no finish
input. Record the death first, guard the presentation and arm inputs before
feedback. `node ../scratch/campaign-review/feedback.mjs "$PWD"` now preserves
the victory, next rounds and lap controls. Four red tests now pass within
`taskset -c 0,1 npx vitest run tests/unit/odyssey-{gameplay-objectives,bot-match,*lap*,*showcase*,*announcement*,*presentation*}.test.js --maxWorkers=2` (89), lint delta clean.
Next reproduce a P0 split after 5.7s of isolated packet loss, with old and
new hosts still active. Check authority and rematch protections before edits.

**02:13** Verified `3a340f7` (last green checkpoint). **WIP P0 split sessions.**
Five newly red cases in `npx vitest run tests/unit/online-session-host-loss.test.js`
(10 passing controls). An isolated client past 5s or a single p2p_failed
event promotes itself while a healthy host plays on. Two winners in a duel.
P1 and P2 can also both promote after H0 loss. No production changes yet.
Next require corroboration from surviving peers before committing timeout
elections, keep verified departures fast, and handle an isolated host and
tied partitions separately. Preserve transport sender policy, match binding
and migration epochs. Run host loss, succession, departures, role policy,
compatibility and multiplayer suite. More cases in ../scratch/mid-election-11.

**02:20** Verified `0b1c457`. P0 election correction for isolated candidates.
Require a majority of the remaining roster to witness host silence in the
same round, epoch and ballot. Wait for the monitor on a lone P2P failure.
Keep a confirmed duel forfeit, exit an unconfirmed permanent loss after the
bounded election without a self-awarded win. The first fix still split two
rejoining pairs and missed a lost departure notice. Added both repros, a
single-candidate voting interval and longer announcement recovery. Match
compatibility 6 excludes peers that still claim on first suspicion. Body 11.
`taskset -c 0,1 npx vitest run tests/unit/{online-session*,ffa-host-authority,ffa-migration-epoch,ffa-respawn,steam-networking*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny}.test.js --maxWorkers=2` 548/548, including the seven new cases, typecheck clean,
changed-file lint delta 0. Extra simulated fault probes 31/39 in
../scratch/election-audit. One expects the old self-awarded timeout result.
Seven still split with an isolated original host, 2+2 or one-way loss.
Next bind final election messages to round and predecessor and exercise
recovery from those partitions. No live Steam coverage.

**02:22** Verified `5fb83d3`. P1 stale final election packets. Delayed
CLAIM and SYNC from the previous round both still changed the host after
3.5s of silence. Bind each to the election's original round and retired
authority. Check duplicate and stale witnesses separately. The same 29
files plus repository-review-fixes pass 562/562, reran host-loss 20/20,
lint delta 0. Fault probes still 31/39. Next verify actual drawing after
promotion and round restart, then recover original-host partitions.

**02:24** Verified `c7c2f0a`. P1 frozen boards and retained streams.
A promoted host drew the last peer snapshot (x=2) even after 30s at x=5.
Only peers now interpolate. Retire queued frames, snapshots and board
references at authority, round and stage boundaries. Search the live
roster for the local seat each draw. Previously watch→play missed both
syncs and a reorder drew B as A. Prune departed players on roster change.
Five red cases now pass in `taskset -c 0,1 npx vitest run tests/unit/{online-*,*opponent*,*watch*,*spectat*,*snapshot-interp*,*respawn*}.test.js --maxWorkers=2` (437/437), targeted rerun
13/13, lint down one error/one warning. Independent `taskset -c 0 node
--single-threaded --expose-gc ../scratch/frame-review/migration.mjs`
now draws matching boards 3, 4 and 5 at 10/20/30s. Same command with
churn.mjs, 256 seat replacements ×12 snapshots, forced GC. 2,580→20
retained frames during play, 2,580→0 on deactivation, old-room draws
1→0, post-exit JS heap 30.40→10.34 MiB (−20.06, −66%). Synthetic Node
relative to c7c2f0a. Next keep blind cells and pieces at the same instant,
bound ghost work, address original-host isolation and Phaser retention.

**02:25** Verified `8b9ff6a`. Defensive P1 hang in the opponent ghost
projection. Empty or all-zero shapes never collide, and large negative
coordinates need not advance. Binary v2 supplies known shapes, so this is
a renderer repro with malformed state, not evidence of ordinary wire data
causing a hang. Bound the search to board height plus entry space. Capped
`node --single-threaded ../scratch/frame-review/repro.mjs` now returns
y=4 in 20 probes (previously exceeded 1,000). Three red regressions now
pass within `taskset -c 0,1 npx vitest run tests/unit/{*opponent*,*watch*,*spectat*,*ghost*}.test.js --maxWorkers=2` (106/106), lint flat. Next verify
the opponent clear and blind-cell frame, then test the Phaser fix.

**02:26** Verified `641cbe3`. P1 opponent clears and blind-cell placement.
Respect an interpolated null piece and its hidden cells, including the
first draw of a revised roster. Metadata no longer writes a newer mask.
Distinguish hidden positions exactly by row and bit instead of count and
sum. The same repro.mjs at 33 ms snapshot spacing / 90 ms playback now
draws null and the correct two hidden cells rather than the next I piece.
[210,213]→[211,212] produces 2 paints instead of 1. Two red cases now pass
in the 43-file render set (442), 34 targeted rerun, lint flat on errors.
Next tackle P0 context loss on repeated Local starts and partition recovery.

**02:27** Verified `85a8a09`. P0 WebGL context exhaustion. The real
c5f5a9b 640×360 Minimal SwiftShader menu loop retained both local boards per
exit even through two forced GCs. Chrome lost the persistent background
and shared game contexts at entry eight. Heap paths lead through Phaser
4.2 Graphics.TargetCamera.renderList to WebGLRenderer and the detached
canvas. Bind each synchronous texture draw to a temporary camera and
restore ownership on errors too. In-memory control through six exits
retained 0 local contexts vs 12. Two new red tests now pass within
`taskset -c 0,1 npx vitest run tests/unit/{*phaser*,*board-host*,shared-effects*,*local-multiplayer*,*odyssey-opponent*}.test.js --maxWorkers=2` (297/297) and direct lint is clean.
Next run `cd ../scratch/verify-local && ./local.sh cam 5178 && ./sequence.sh
menu-cam 5178` against this commit, check separate visibility listener
growth, and continue the authority investigation.

**02:30** Verified `d4215d7`. P1 focus and visibility lifetime. Camera
fix confirmed on 10×2 real Local board starts (High, 640×360, Chromium
156 SwiftShader, GC, no context loss). Only the last board got window
focus, and Phaser added a permanent visibility listener per new board.
Use the persistent game's events through preBoot on auxiliary games
(Local, Odyssey duel, Online), retaining postBoot frame pacing. Same
10×2 test via `cd ../scratch/verify-local && W=640 H=360 Q=High SCALE=1
TO=220 GL=1 bash ./two.sh boards 5173 vis L 10` now blurs and refocuses
all three games, document listeners 44→44 through iterations 1–10 vs
46→64 before. Zero errors. Earlier local harness initially excluded
5178, reran with loopback port listed. One red test plus owner fallback,
Phaser set 299/299, presentation rerun 38/38, lint delta 0. d4215d7
menu sequence running separately. Next original-host partitions.

**02:33** Verified `fbad766`, last green. d4215d7 menu loop passed all
9 Local two-player starts and Single Player afterward, 640×360 Minimal,
0.5 scale, Chromium 156 SwiftShader, GC, seed 20261227. Local #9 live
temporary GL contexts 16→0, detached board canvases 18→0, exhaustion
warnings 4→0, shared context healthy, browser PSS 1436→848 MiB (−588,
−41%, one pair vs c5f5a9b, shared CPU). No page errors.
**WIP P0 overlapping authorities** before transport changes. Five red
cases and 19 passing in `taskset -c 0,1 npx vitest run tests/unit/online-session-host-loss.test.js --maxWorkers=1`. Host isolation 5.7/7.9s
declares a false win, 2+2 at 12.6s or outbound host silence 6.1s leaves
two hosts. In a duel, the old host finishes even when contact resumes.
Next protect a simultaneous majority loss with a bounded grace period.
Allow a provisional successor to check the original host only in this
session and round, retire temporary timers and resync on verified return.
Retest probes including stale messages and real departure controls.

**02:37** Verified `c213b31`. P0 partition recovery. During simultaneous
majority silence give the host the existing 15s idle grace. For 9s only
an in-round timeout successor can check whether its predecessor still hosts
that round. Strict session, protocol, transport peer, ordered sequence,
both host identities, round and election ID. No gameplay or claim route
changes. Repeat the proof and roster for stragglers, retire temporary
loops, transfers and timers, then request the original boards. Match
compatibility 7. First run left H0 marked disconnected until the roster
was resent, and one missed reply split off a follower. Both fixed. Corrected
new test's initial piecesPlaced expectation (counts spawns), adding locked
piece and score assertions. 571/571 in 30-file election set, lint flat and
typecheck clean. 38/39 external stress probes, only the previous 10s solo
duel win expectation differs. Verified a bounded no-winner exit at 18s
and confirmed leave wins separately. Tests use loopback and emulated P2P
ingress. Partitions outlasting the recovery window, round boundaries and
live Steam remain risks. Next broader network suite and delayed placement
reports during host loss.

**02:42** Verified `a115f22`, broader online/network regression
`taskset -c 0,1 npm test -- --maxWorkers=2 tests/unit/ffa- tests/unit/online- tests/unit/steam-networking tests/unit/snapshot- tests/unit/network- tests/unit/frag-tracker tests/unit/versus- tests/unit/match-compatibility tests/unit/golden-rule-fixtures tests/unit/steam-p2p-packet-codec tests/unit/repository-review-fixes tests/unit/binary- tests/unit/garbage- tests/unit/host-migration tests/unit/multiplayer- tests/unit/net- tests/unit/protocol-` 1,574/1,574. P1 simultaneous
clears. Two seed-1630 doubles interrupted 20ms in used to insert 16
occupied garbage cells one piece early on a restored board, force a
download and award a hit against the departed host. Preserve the last
attack sequence at the interrupted spawn on each side. Let the usual
counter rule apply, carry later rows forward, and exclude the retired
target on recovery. Match compatibility 8 with corresponding source digest.
Four red cases plus a full-counter control now pass in `taskset -c 0,1 npx vitest run tests/unit/{online-session*,ffa-*,*garbage*,match-compatibility,versus-*,golden-rule-fixtures}.test.js --maxWorkers=2`
(790). No forced download, 2 rows waiting per participant (0 on full
counter), 20 occupied cells after one further drop, no unearned frags.
Typecheck clean. Baseline lint lacked the new clear helper, reran against
d4215d7 with equal counts. External reports/migration/potato probes now
18/25 vs 14/25. Next delayed placement reports after a settled frame.

**02:52** Verified `9d942fa`. Additional browser evidence for the
P0 invisible Single board. Scratch mode-soak `TO=237 ./rendered.sh rendered`
(c5f5a9b) vs same harness with local 5178 allowed in recheck,
`GC=0 TIMERS=0 SHOTLAST=1 RENDERED=1 TO=260 ./sequence.sh cam-8 5178 LLLLLLLLS 8`
(d4215d7). Both 640×360 Minimal 0.5 Chromium SwiftShader, seed 20261227,
normal GC. After eight real Local launches, 16 vs 2 live local contexts,
shared context lost vs intact. Inspected both ninth-entry screenshots,
white broken canvas vs visible J. Both accepted Space. Fixed run 0 page
errors. This reproduces the failure independently of forced collection.

P1 attack delivery across elections. Delay a real seed-1630 double's report
50ms after its 200ms clear. Deliver a settled frame first and lose H0,
or deliver the report and frame first then retry. Previously 0 or 4 rows.
Preserve the accepted placement and up to four unreported host-observed
results per life in v12, compatibility 9. Normal reliable delivery and
match rules stay in force. Beyond four missing consecutive clear reports
or before any matching snapshot, recovery remains best effort. Tests now
give 2 rows exactly once (masks 72,3, colour and IDs match), including
attacker promotion and both crash and voluntary leave. In the initial
five red checks one assumed zero credit despite a hit delivered to H0
before leave. Corrected the expected frag to one for that case, zero
for undelivered hits. Tested snapshot immutability, truncation and reset.
`taskset -c 0,1 npx vitest run tests/unit/{online-session*,snapshot-*,repository-review-fixes,steam-p2p-packet-codec,binary-*,ffa-*,*garbage*,match-compatibility,versus-*,golden-rule-fixtures}.test.js --maxWorkers=2` 893/893, typecheck clean, scoped lint unchanged. Scratch
fault cases 22/25. Next the three Hot Potato timing/holder failures.

**02:55** Verified `ae76e9a`. P1 Hot Potato clock, compatibility 10.
The opening countdown spent the 2s wait by 9ms into play. A pass 1800ms
after the last host tick left 184ms after one 16ms tick, or selected the
next holder immediately on promotion. Rebase at actual play, pass and
promotion per ADR 0025. All three red session cases pass with the first
take at exactly 2s and 1984ms remaining after 16ms on either authority.
Updated two prior setups to advance to first eligibility and supplied the
turn's virtual time in the nine-draw rotation test. Verified changed
source digest with no golden changes. Broader network suite (02:42
command) first exposed two inactive router doubles with no clock method.
Scoped to enabled host play, 1,589/1,589. Typecheck and scoped lint clean
relative to d4215d7. External fault cases 24/25 after aligning setup time.
Next missed holder update, full and delta snapshots plus host changes.

**03:00** Verified `98c531a`. P1 lost Hot Potato turn. One missing
reliable update yielded two generation-1 holders after election. Normal
board frames omitted the state and a follower could also reject an older
authoritative turn after migration. Body 13, compatibility 11 restores
holder, target progress, draw order and residual wait. Emit HUD recovery
only on visible change, isolate nested pending attack masks and turn data
from mutable live snapshots. New checks in ffa-garbage-recovery,
snapshot-contract and binary-encoding-roundtrip cover dropped events,
authority rollback, exact 1275ms remainder, damage and an 8-seat timer
delta (+2 bytes, +0 for unchanged or disabled). The old timer-bomb
fixture in ffa-late-joiner-awaiting-spawn exposed an assumption that all
saved turns have order. Preserved that shape outside the modern codec.
Reran 02:42 command plus tests/unit/hot-potato, 1,595/1,595. Typecheck
clean, new helper lint clean, scoped lint unchanged. Scratch network
fault cases 25/25, simulated. Next full frozen suite alongside P0 Steam
Cloud work. In-memory read errors and future settings schemas both
reproduced remote overwrites. No live Steam or user profiles touched.

**03:05** Verified `1d8756a`. Frozen checkout scratch/v13 running
`taskset -c 2,3 npm test -- --maxWorkers=2` (suite-v13-full.log).
P0 Steam Cloud file index. An unrelated score save published this
device's default settings hashes after failed downloads, or stale hashes
after another device edited controls. The next sync missed the originals.
Now read the latest index when publishing, merge only confirmed uploads,
serialize concurrent batches and retry an unacknowledged index in memory.
No offline replay. Adjusted deferred-read doubles to distinguish the index
from the delayed document. Three red two-device cases now pass, plus
unconfirmed and overlapping index writes. In the real manager with a
mock service `node ../scratch/audio-review/cloud-manifest.mjs "$PWD"`,
transient attempts 1→2, reduceFlashing false→true and ArrowLeft→j on
retry. First broad Steam/settings/Stillfall run 934 passed. After write
serialization `taskset -c 0,1 npx vitest run tests/unit/steam-cloud- tests/unit/cloud-record- tests/unit/theme-collection-cloud tests/unit/settings- tests/unit/steam-service- tests/unit/stillfall-{mode,hud,rename-migration}.test.js tests/unit/controller-layout --maxWorkers=2` 187 passed, scoped lint 16→16
existing errors. A simultaneous remote change between final index read
and write still needs provider-side atomicity. Next guard the whole-file
settings/keybind uploads themselves. No real cloud operations.

**03:08** Verified `bc036dd`. P0 settings and bindings overwrites.
The read gate opened before validating or even receiving the document.
Uploads raced slow reads and overwrote invalid, unindexed and newer
documents. Re-arm on refresh, validate both wrapped and legacy layouts,
quarantine incompatible data, merge explicit edits after the read and
hold uploads through hashing. 12 initially failing cases expanded into 28
separate regressions. First patch blocked valid edits too, corrected
the success path and verified both halves. 03:05 focused command passed
215 tests. Scoped lint no additional errors. Real SettingsManager with
fake Steam via `node ../scratch/audio-review/cloud-conflict.mjs "$PWD"`
0/8→8/8 originals unchanged, all 8 quarantined and edits pending.
`node ../scratch/audio-review/cloud-read-failure.mjs "$PWD"` 2/8→8/8
remote choices preserved, 6 edits applied and 2 transient failures
correctly pending. Next fresh install marks 51 defaults as edited,
edits before listener registration, and a second device writing between
refreshes. Frozen full suite still running.

**03:10** Verified `a72ec4c`. P1 first settings save claimed 51
keys for one slider and overwrote custom controls, DAS and flashing
protection on a fresh install. Before deferred Cloud startup it lost
the local change instead. Compare the first save to normalized defaults,
retain emitted startup keys on SettingsManager until one listener takes
ownership. This covers the startup gap in memory, the existing pending
queue persists ownership once registered. Closing before registration
still risks losing edit attribution on next launch.
`node ../scratch/audio-review/cloud.mjs "$PWD"` fresh/existing profiles
before/after startup 1/4→4/4 preserving volume 0.2, reduceFlashing,
99ms DAS and Left J with one dirty key. Four failing cases now pass
including direct binding mutation, restart and no replay after ack.
03:05 focused command plus tests/unit/{keyboard-,gamepad-,das-,controls-}
390/390. Scoped lint unchanged errors. Next simulate one open device
saving after another upgrades or edits settings between refreshes.

**03:12** Verified `b9f1f7c`. P0 overrides between refreshes.
An open device could erase another's new choices or newer schema
during the 15-minute refresh interval, even on a cached retry.
Remember the last reconciled text of each preference document, compare
again before upload, keep the exact payload if unchanged and re-merge
the edited keys over a changed compatible copy. Defer on read failures,
incompatible formats and a changed copy during shutdown. Six new red
cases and a further edit during the comparison now pass. Two existing
retry fixtures initially simulated no readable document after a
successful write. Supplied their acknowledged bytes on read, kept
the original assertions. 03:05 focused command 227 passed, scoped lint
no added errors, scratch 03:08 outcomes preserved. Per-key ownership
for bindings is currently per binding map. No provider-side atomic
write. Next settings dialog state after a sync.

**03:15** Verified `814ebde`. P1 false accessibility indication.
An external update left Reduce flashing and Reduce motion checked after
full flash intensity returned (scale 0.08→1). Only volume and background
mode were being refreshed. Reflect the active choices, labels, range
fills and binding tiles, preserving a live capture. Timing sliders now
cover existing instant values and use 1ms increments. No simulation
timing changes here. Real Chromium with index.html controls, live Vite
SettingsManager and no game boot via `node ../scratch/cloud-ui-browser.cjs 5173`
previously showed 0/7ms as 50/5, then stale 50/5, Zen and Left arrow for
98/23, Retro and J. Live and reopened values now exact. Also verified
`node ../scratch/audio-review/cloud-ui.mjs "$PWD"` with mock Steam sync.
One red unit case before patch. An initial syntax error in the listener
replacement was caught by node --check and fixed. Reran syntax, both
runtime probes and `taskset -c 0,1 npx vitest run tests/unit/steam-cloud- tests/unit/cloud-record- tests/unit/theme-collection-cloud tests/unit/settings- tests/unit/steam-service- tests/unit/stillfall-{mode,hud,rename-migration}.test.js tests/unit/controller-layout --maxWorkers=2 tests/unit/keyboard- tests/unit/gamepad- tests/unit/das- tests/unit/controls- tests/unit/accessib tests/unit/photosensitiv tests/unit/reduced-motion tests/unit/reduce-flash tests/unit/pause-` 544/544, scoped lint unchanged.
Next input mapping and first-frame latency. Frozen full suite ongoing.

**03:19** Verified `070c73a` with clean status. The independent detached
`1d8756a` sweep finished in 1041.87s with 1,680 files, 31,895 passes,
3 skips, exit 0. P1 binding collisions. `node ../scratch/audio-review/bindings.mjs "$PWD"`
found 394/788 single conflicts leaving actions with shared inputs across
all eight layouts, e.g. Space on both Left and Hard Drop. Retain the
established first match, reserve free defaults, then fill displaced
actions with unused defaults. Apply the existing gameplay menu-button
rule to saved layouts too. UI capture still swaps both assignments.
Rerun 0/788. `npx vitest run tests/unit/settings-keybindings-sanitization.test.js tests/unit/keyboard-bindings-hold-up.test.js tests/unit/gamepad-hold-up.test.js --maxWorkers=2` 2 red → 27 passed including
chained conflicts and round trip. Same combined run as 03:15 passed
546 tests, scoped lint unchanged. Next first-frame DAS under stalls.

**03:21** Verified `f6fc59e`. P1 false repeat after stalled frames.
Live legacy keyboard and pad handlers started a hold then charged it
for the whole simulation advance, even time before the edge. At 100ms
DAS and 20ms repeat a 6ms press drew 11 extra calls on a 300ms update.
Bound the first step to each edge's age. Other holds still catch up,
and later advances, instant settings and fixed ticks keep their clocks.
`taskset -c 0,1 npx vitest run tests/unit/keyboard-bindings-hold-up.test.js tests/unit/das-engine.test.js --maxWorkers=2 tests/unit/gamepad-held-direction-run-boundary.test.js` 3 red on old code. `taskset -c 0,1 npx vitest run tests/unit/keyboard- tests/unit/gamepad- tests/unit/das- tests/unit/input- tests/unit/online-fixed- tests/unit/ffa-fixed- tests/unit/local-fixed- tests/unit/instant- tests/unit/soft-drop- tests/unit/player-input- tests/unit/single-player- tests/unit/controls- tests/unit/game-loop- tests/unit/local-multiplayer- --maxWorkers=2`
398 green with press/repress, two seats, soft drop and pad polls.
No scoped lint delta. Two local Chromium clients under the earlier
Xvfb functional setup, synthetic DOM tap after 240ms busy time in
the live online loop. `cd ../scratch/browser-pair && STALL=1 ./run.sh 5174 stall4`
8.8ms tap x4→3→0 versus `cd ../scratch/browser-pair && STALL=1 ./run.sh 5173 dasfixed` 7.6ms x4→3→3,
same delta 300ms, no page errors. Next replay input isolation.

**03:22** Verified `b73d589`. P1 replay accepts live controls. With
`node ../scratch/input-review/replay.mjs`, seed 17 at frame zero, an
ArrowLeft outside the recording moved the piece 4→3 and erased 10ms
of hit-stop even with external input suppressed. The dispatcher had
inferred command origin from the board's replay flag. Gate live input
before touching the clock or buffer. Only the recorded command callback
gets the hit-stop exception. Rerun x4 and 10ms unchanged. The new test
first needed a document stub, then failed as expected before the fix.
`npm test -- --maxWorkers=2 tests/unit/demo- tests/unit/game- tests/unit/fixed-tick tests/unit/fixed-cascade tests/unit/ghost tests/unit/hard-drop tests/unit/piece- tests/unit/rotation tests/unit/lock- tests/unit/infinity- tests/unit/match-compatibility tests/unit/single-player- tests/unit/keyboard- tests/unit/playback- tests/unit/replay-` 555 passed, scoped lint unchanged. Next
gamepad rescan, missed releases and chat ownership.

**03:24** Verified `14407b4`. P1 lost disconnect let a pad keep
playing. `node ../scratch/input-review/reconnect.mjs`, 60 polls with
the device gone, previously 20 phantom soft drops per clock. Rescan put
the replacement in seat two. B held at connect caused an immediate
drop. Reconcile missing or changed IDs, free old slots before reuse,
respect late disconnects for a different controller and latch wake
presses. Rerun 0 phantom inputs, replacement seat one, B held 0, B
pressed fresh 1 for both paths. `npx vitest run tests/unit/gamepad-held-direction-run-boundary.test.js tests/unit/gamepad-fixed-input-adapter.test.js tests/unit/gamepad-hold-up.test.js --maxWorkers=2` 5 red →
28 green. `taskset -c 0,1 npx vitest run tests/unit/keyboard- tests/unit/gamepad- tests/unit/das- tests/unit/input- tests/unit/online-fixed- tests/unit/ffa-fixed- tests/unit/local-fixed- tests/unit/instant- tests/unit/soft-drop- tests/unit/player-input- tests/unit/single-player- tests/unit/controls- tests/unit/game-loop- tests/unit/local-multiplayer- --maxWorkers=2 tests/unit/odyssey-gamepad tests/unit/odyssey-*-pad tests/unit/controller- tests/unit/focus-pause tests/unit/*-pad- tests/unit/serenity-` 748/748, scoped lint unchanged. Mocks
only. Identical models reusing an index without any visible absence
or browser events cannot be distinguished. Next menu and chat latches.

**03:26** Verified `e2c31ea`. P1 pad input during chat and menus.
`node ../scratch/input-review/check.mjs` left fixed movement running
through 60 hands-off chat polls, dropped on B held to leave on both
clocks, and ignored a fresh hold released previously during pause.
A first display via head closed stdout early. Complete file capture
and 3 new red tests confirmed the issues. Clear both repeat paths
when the pad changes owners and track releases on the covering surface.
Repeat probe passed, including first hold. `npx vitest run tests/unit/gamepad-held-direction-run-boundary.test.js tests/unit/gamepad-fixed-input-adapter.test.js tests/unit/gamepad-hold-up.test.js --maxWorkers=2 tests/unit/gamepad-menu-release-latch.test.js tests/unit/odyssey-gamepad-flow-input.test.js`
3 failed before patch. Same broad pad command as 03:24 now 751/751
with unchanged scoped lint. Next keyboard focus and live remapping.

**03:28** Verified `523c2e3`. P1 focus and repeated Enter. Existing
held movement survived entry into a field. A bound Enter moved and
opened chat, its repeat could submit an unfinished draft. Release on
focusin, honor explicit gameplay bindings, ignore composition and
repeat shortcuts, require a fresh Enter to send. `npx vitest run tests/unit/keyboard-text-entry-and-blur.test.js tests/unit/chat-moderation.test.js tests/unit/online-chat-routing.test.js --maxWorkers=2`
4 red. After fixing the new test's teardown name (cleanup),
`taskset -c 0,1 npx vitest run tests/unit/keyboard- tests/unit/gamepad- tests/unit/das- tests/unit/input- tests/unit/online-fixed- tests/unit/ffa-fixed- tests/unit/local-fixed- tests/unit/instant- tests/unit/soft-drop- tests/unit/player-input- tests/unit/single-player- tests/unit/controls- tests/unit/game-loop- tests/unit/local-multiplayer- --maxWorkers=2 tests/unit/ffa-chat- tests/unit/online-chat- tests/unit/chat- tests/unit/ime tests/unit/*keyboard* tests/unit/*chat* tests/unit/focus-pause tests/unit/game-mode-` 477 passed, scoped lint unchanged. First
browser probe at 800×480 with default settings could not focus a
hidden input. Matched reruns in local mock lobbies, disposable profiles
with chat enabled and host resized to 1366×850, seed 517564.
`cd ../scratch/browser-pair && CHATQA=1 bash keys.sh 5173 chatfixed2`
vs `CPUS=0,1 CHATQA=1 bash keys.sh 5174 chatold` using real DOM
dispatch and two forced 600ms repeat advances. x4→3→0 while focused
became x4→3→3. Enter rebound as Right kept play focused. Unbound Enter
opened chat and its repeat kept it open. Nothing sent externally.
Next key releases when a layout changes mid-hold.

**03:29** Verified `6709f84`. P1 mid-hold remapping.
`node ../scratch/input-review/rebind.mjs` left Left active and stopped
Right when Left was released after a swap. Releasing a newly unbound
key also left permanent repeat. Store the original seat assignments on
press in addition to the logical key. Retest both scenarios clean.
`npx vitest run tests/unit/keyboard- --maxWorkers=2` 2 red, 79 green before fix. Same related sweep
as 03:28 now 479 green. Scoped lint clean. Next grounded versus drop and
fixed-input traffic, then opponent rendering and mode transitions.

**03:31** Verified `5ac6eaf`. P1 grounded Down ignored online.
The input shortcut treated a blocked descent as a no-op even under
gravity locking, contrary to applyVersusFeel. Treat the locking step as
one meaningful send and end this repeat. Keep waiting and delay rules.
`node ../scratch/input-review/versus-drop.mjs`, O at y22, locked
local/host/peer 1/0/0 → 1/1/1. Direct drop already worked on all boards.
`npx vitest run tests/unit/online-input-hooks.test.js tests/unit/online-game-type.test.js tests/unit/online-fixed-keyboard-input.test.js --maxWorkers=2` one red before. `taskset -c 0,1 npx vitest run tests/unit/online- tests/unit/ffa- tests/unit/das- tests/unit/input- tests/unit/versus- tests/unit/match-compatibility tests/unit/player-input- tests/unit/soft-drop- tests/unit/lock- tests/unit/game- tests/unit/fixed-tick --maxWorkers=2`
1,138 green, scoped lint unchanged. No wire or rules format changes.
Next fixed-clock peer input and redundant prediction renders.

**03:33** Verified `82ee93a`. P1 optional fixed-clock peer repeated
into walls, enqueued and rendered each time. Share the local placement
test and existing four-move queue limit. Stop useless repeats at the
wall, during busy soft drop and after queue saturation. Preserve actual
gravity locks and judge jitter-buffered host moves on their scheduled
tick. `node ../scratch/input-review/instant.mjs`, 60 ticks, O from
x4→0, 120ms delay. At 0/5/40ms repeat, commands and prediction render
calls 531/178/24 → 4/4/4 (−99.2/97.8/83.3%). Serialized pending JSON
58,782/19,632/2,627 → 429/429/432 bytes, before batching and wire
encoding. First 03:31 command 4 red before, combined 03:31 command
1,143 green now, clean new-file and unchanged scoped lint, npm run
typecheck and npm run check:boundaries passed (2,657 modules, 10,053
dependencies). Next local versus remote meter colors at equal totals.

**03:35** Verified `5c1ca20` again after environment restart at
03:33:44. Branch, journal, installations, scratch and Git worktrees
survived clean. No running local servers persisted. Deadline unchanged.
P1 meter. `taskset -c 2 node --single-threaded ../scratch/frame-review/meter.mjs`
reproduced the local meter staying red for 120 paints after a blue row
replaced it. The opponent view was correct. The old cache skipped the
first signature, then ignored identity and color. Compare ordered
attacker and resolved color scalars on every queue, update number and
classes only on total changes and release references on exit. Reorder,
palette change and replacement correct. Two identical paints rebuilt
twice → once. `npx vitest run tests/unit/online-garbage-event-bridge.test.js tests/unit/opponent-watch-hud-performance.test.js tests/unit/online-mp-render-frame-sync.test.js --maxWorkers=2` 1 red → 38 green.
`taskset -c 0,1 npx vitest run tests/unit/online- tests/unit/opponent- tests/unit/ffa- tests/unit/garbage- tests/unit/*garbage* tests/unit/match-compatibility tests/unit/spectat tests/unit/versus- --maxWorkers=2` 1,055 green. Scoped lint 7 existing errors,
warnings 6→5 after fixing a new chained assignment. Next revival race.

**03:37** Verified `c12a156`. P1 opponent Out card race and
uninitialized HUD. `taskset -c 2 node --single-threaded ../scratch/frame-review/death.mjs`
delivered knockout and a valid revival 100ms apart after a client stall.
Previously the 500ms timer covered the live board for all 60 subsequent
renders across 3s. A revival on a new tile threw on missing HUD classes.
Initialize the HUD before revival. Cancel both animation timers on
revival, round reset, board rebuild and disposal. Rerun alive with no
card, fresh tile worked. `npx vitest run tests/unit/online-match-endings.test.js tests/unit/online-game-type.test.js tests/unit/opponent-watch-hud-performance.test.js --maxWorkers=2` 5 red before fix
after isolating the resize calls in the new DOM fixture. Combined 03:35
command 1,060 passed including two lives 100ms apart, no lint increase.
Next palette updates, preview canvases and resize invalidation.

**03:39** Verified `bac1795`. P2 static canvases kept a stale palette
or wrong resolution. `taskset -c 2 node --single-threaded ../scratch/frame-review/invalidation.mjs`
recorded tile/spotlight/preview draws 1/0/0 on theme and 0/1/0 on resize.
Invalidate all three on either event and refresh previews at the next
paint even if no snapshot arrives. Rerun 1/1/1 each, 0/0/0 unchanged.
`npx vitest run tests/unit/opponent-watch- tests/unit/online-opponent- tests/unit/online-versus- --maxWorkers=2` initially needed a frame selector in the
fixture, then two verified missed-paint failures. Combined 03:35 command
1,062 passed with those regressions, scoped lint unchanged. Next paired
CPU and drawing comparisons starting from this checkpoint.

**03:43** Verified `aa22412` and saved its A1 baseline (128 samples plus
24 command digests). P1 repeated online board scans. New five-frame
regression first counted 10 hashes and five separate counts per tile.
One visible-row pass at paint now covers occupancy, ordered appearance
and exact blind masks. Lock feedback compares presented states even if
multiple updates coalesce. The stock effect is silent. In-place edits,
dirty checking off and metadata-only updates remain supported.
`taskset -c 0,1 npx vitest run tests/unit/online- tests/unit/opponent- tests/unit/ffa- tests/unit/garbage- tests/unit/*garbage* tests/unit/match-compatibility tests/unit/spectat tests/unit/versus- --maxWorkers=2` 1,064 passed. Focused
`npx vitest run tests/unit/opponent-watch- tests/unit/online-opponent- tests/unit/online-versus- --maxWorkers=2` 92 passed after
isolating spotlight scratch data. Scoped lint delta 0 errors, −2 warnings.
`DIGEST=1 HZ=60,120,240,400 CASES=online4,online8 SCENARIOS=idle,play,fx SECS=3 WARM=1 REPS=1 taskset -c 2 node --single-threaded ../scratch/frame-review/probe.mjs`
matched all 24 digests covering 7,438,932 canvas calls in stub contexts.
8-seat FX at 400 Hz over 3 s dropped 16,800 hashes + 8,400 counts +
8,400 blind scans to 8,400 combined scans. Next measure perimeter tracing
and layout reads. No hardware FPS claim.

**03:44** Verified `afa25ae`. P2 repeated edge graph construction,
string keys and bounds passes on every component. Cache up to 256
small binary contours in cell space. Compute bounds during fill.
`taskset -c 0,1 npx vitest run tests/unit/canvas- tests/unit/next- tests/unit/opponent- tests/unit/online-versus- tests/unit/board-look tests/unit/tetromino-style --maxWorkers=2` 139 passed, including all 512 masks at two scales.
`taskset -c 0 node ../scratch/frame-review/geometry.mjs` on aa22412 and
here, seed 0xE121FA, 30,000 draws, 2,241,003 commands, digest 2983136161
both. 03:43 digest check identical too. Scoped lint unchanged.
`CPU=1 HZ=60,400 CASES=online4,online8 SCENARIOS=idle,play,fx SECS=12 WARM=5 REPS=4 taskset -c 2 node --single-threaded ../scratch/frame-review/probe.mjs`
one exploratory batch of median thread CPU µs/update ignoring run zero,
8 seats aa22412 → scan → rims. Play 60 Hz 244.4 → 237.1 → 188.1,
400 Hz 69.2 → 57.5 → 44.2. FX 60 Hz 333.3 → 333.3 → 227.7,
400 Hz 140.8 → 130.8 → 130.0. Idle 400 Hz 34.2 → 24.1 → 21.7.
Coarse CPU samples and noisy controls, paired verification pending.
Next avoid measuring known stage dimensions during individual paints.

**03:46** Verified `e066ccb`. P2 field canvas forced browser layout
during paint despite explicit 10×20 sizing. Use those dimensions directly,
keep spotlight and free-layout measurements and resize the effect overlay
with its canvas. Unit test failed against the old bounds (310 vs 170).
03:44 command 140 passed, scoped lint 0 new errors. 03:43 command matched
24 digests. Eight seats at 400 Hz with effects over 3 s, 324 → 0 rect reads,
324 paints both. Two real pages over local mock Steam, seed 1630, two O
locks, 800×480 → 1067×637 → 680×520 → 960×540 → 800×480, DPR 1.5.
`DIM=1 DPR=1.5 HASH=1 bash ../scratch/browser-pair/size.sh 5179 size-a`
against aa22412, repeat on port 5173 with AFTER=1 and label size-b.
All five host tile RGBA digests identical by viewport. CSS and canvas
dimensions agreed, one bounds read → zero each. Warm menu theme paused,
Xvfb Chromium SwiftShader, no console errors. Investigate why the fourth
sample still has 4px cells on both builds, then profile particle allocation.

**03:49** Verified `4ec6901`. Repeated `layout.sh` with 960×540
samples settled on 16px blocks and correct HUD key, no persistent 4px
sizing. The earlier discrepancy followed a screenshot. Cause unconfirmed.
P2 tile effects allocated survivor lists and CSS strings every tick. Keep
ordered arrays in place, lazily cache 8-bit fill colors for up to 32 tones.
First globalAlpha experiment matched mathematical fades but changed 598
of 120,000 sampled pixels (max premultiplied delta 2.20/255), discarded.
`bash ../scratch/frame-review/raster.sh` final matched **120/120**
Chromium 2D frame pixel digests vs aa22412. `node ../scratch/frame-review/mote-bytes.mjs`
matched 232,509 fills, 565,737 commands, digest 1776177854 and zero
retained particles at 60/120/240/400 Hz. 03:43 probe all 24 draw counts
matched, non-FX digests identical, FX commands now encode colors as hex.
03:44 tests initially confirmed replaced lists, then 141 passed, scoped
lint unchanged. Next paired A/B/B/A and tracked repeatable benchmark.

**03:53** Verified `1ed3596`. Paired CPU results against aa22412.
Node 24.22.3 Linux x64 AMD EPYC 9V45, core 2, one JS thread, default
palette High 1920×1080 layout, seed 0x5EED23, 82–83 settled cells,
alternating O locks, 30 Hz updates. FX adds two clears and one landing
per opponent per second. Run `taskset -c 2 node --single-threaded /absolute/path/to/scripts/bench-board-frames.mjs`
from A, B, B, A checkouts in that order. 5 s warm-up and 12 s sampled
per scenario, four repeats per process, drop rep 0, median of six.
Original scratch driver used for this run. Tracked script checks pool
cleanup, adds p999 and over-budget samples and reproduced all 24 canvas
digests per build with `--cases online4,online8 --warm 1 --seconds 3 --repeats 1 --digest`.
16 additional solo/local/host runs with `--cases solo1,local2,online2,online8 --sync --host --hz 60,400 --warm 1 --seconds 2 --repeats 1` passed.
Scoped ESLint clean. First summary failed on absent solo field block,
corrected the report reader. All 256 paired workload/draw counts agreed.

| FX seats × Hz | thread CPU µs A → B | change | wall mean µs | wall p50 | p95 | p99 |
|---|---:|---:|---:|---:|---:|---:|
| 4 × 60 | 152.8 → 77.8 | −75.0 (−49.1%) | 148.4 → 79.8 | 158.5 → 89.6 | 289.4 → 162.8 | 349.4 → 191.9 |
| 8 × 60 | 340.1 → 197.2 | −142.9 (−42.0%) | 347.5 → 192.6 | 329.6 → 184.6 | 607.2 → 347.4 | 1284.0 → 471.6 |
| 8 × 120 | 231.9 → 130.5 | −101.4 (−43.7%) | 230.9 → 131.9 | 127.9 → 67.4 | 528.1 → 321.4 | 639.9 → 435.6 |
| 8 × 240 | 165.7 → 89.0 | −76.7 (−46.3%) | 165.6 → 88.3 | 104.7 → 50.6 | 472.1 → 267.2 | 601.8 → 355.6 |
| 8 × 400 | 152.9 → 74.6 | −78.3 (−51.2%) | 152.7 → 74.3 | 103.1 → 48.9 | 381.6 → 206.5 | 605.6 → 311.6 |

Thread CPU ranges for 8-seat FX at 400 Hz 138.6–185.8 vs 70.8–80.8.
At 60 Hz control wall means solo 3.9 → 3.0 and local four 18.3 → 18.4
µs, small differences within variation. CPU counters occasionally read
zero on solo. Stub DOM, Canvas and Phaser command buffers, real updates,
interpolation, tile rendering and effects. Excludes browser layout,
packet decoding, game simulation, GPU and presentation. No FPS inference.
Task tree clean before benchmark files. Detached comparison trees have
only mission dependency symlinks. Next P0 settings read failure recovery,
Odyssey conflicts and staggered host rejoin reported in follow-up QA.

**03:56** Verified `4f6cfbb`. P0 a failed settings read allowed a
silent desktop policy or a volume edit to replace keys, input timing
and flashing protection with defaults. Pending cloud edits could then
overwrite both copies. Defer writes, Windows first-run policy and Cloud
adoption until the profile can be read. Recover the saved profile and
overlay only actual live changes, including individual bindings.
Invalid or future profiles stay untouched and changes remain in memory.
`taskset -c 2,3 npx vitest run tests/unit/settings-persistence-lifecycle tests/unit/steam-cloud-settings-coalescing --maxWorkers=2` 8 red
before. `taskset -c 2,3 npx vitest run tests/unit/settings- tests/unit/steam-cloud- tests/unit/controller- tests/unit/keyboard- tests/unit/gamepad- tests/unit/desktop- tests/unit/packaged- tests/unit/*binding* --maxWorkers=2` 400 passed, lint unchanged.
`taskset -c 0 node ../scratch/settings-audit.mjs "$PWD"` pending reload
now keeps volume 0.2, DAS 99, Reduce flashing and J/L locally and on mock
Steam. The original scratch reporter tried parsing a deliberately truncated
file after the fix preserved it. Updated the reporter in this copy only.
Next protect Odyssey profile imports, then reset, sync and migration risks.

**03:59** Verified `b352aea`. P0 Records → Import local records copied
a guest reset stamp into a different account. A normal 15-star account
fell to 1 star locally and in mock Steam after a restart, and a more
recently reset account ignored new guest clears. Merge into the account's
journey, validate guest dates and offer Retry when progress cannot be
applied. Keep the source intact. `taskset -c 2 node ../scratch/review-save2/import.mjs "$PWD"`
real modal handler with mock desktop and cloud, both valid scenarios now
15 → 15. Startup, invalid, future and quota cases preserve 15 and offer
Retry. `taskset -c 2,3 npx vitest run tests/unit/steam-guest-import tests/unit/high-scores-modal-records tests/unit/steam-cloud-journey --maxWorkers=2` seven
red on b352aea, then 45 passed on CPU 4 with one worker, including new
guest stars 6 → 8. Scoped lint 0 new errors. Wider suite in
`../scratch/guest-green.log` pending. Next protect New Journey itself.

**04:01** Verified `1b576b9`. `taskset -c 2,3 npx vitest run tests/unit/steam-cloud- tests/unit/steam-guest- tests/unit/steam-record- tests/unit/high-scores- tests/unit/odyssey-save- tests/unit/odyssey-state- tests/unit/odyssey-completion- tests/unit/odyssey-progress- tests/unit/theme-collection-cloud tests/unit/stillfall- --maxWorkers=2` exposed
one failure among 1,049 tests. The existing source migration check requires
the original cloud apply signature. Restored that entry point and split
guest/remote intake from the shared storage step. P0 malformed reset dates
previously won lexical ordering and erased valid progress. Validate exact
ISO timestamps and supported schema metadata on either side before merging,
and block autosave over unsupported local progress.
`taskset -c 2,3 npx vitest run tests/unit/steam-guest-import tests/unit/odyssey-save-migration tests/unit/steam-cloud-journey-and-records tests/unit/odyssey-v4-migration tests/unit/odyssey-completion-data-validation tests/unit/odyssey-new-journey --maxWorkers=2` 6 red including
migration, now 125 passed unchanged migration assertions, scoped lint flat.
`taskset -c 0 node ../scratch/review-save2/journey.mjs "$PWD"` preserved
each side independently and wrote zero generations on five incompatible
metadata cases. Wider rerun pending `stamp-broad.log`. Next reset atomicity.

**04:03** Verified `ee3da5f`. P0 New Journey removed the old document
before saving and could sort behind an already observed reset on another
clock. `taskset -c 1 node ../scratch/review-save2/reset.mjs "$PWD"`
before, 0 ms resurrected Orb 2, −1/−10000 ms restored both older results,
quota returned success after deleting the local copy. Now five offsets
(−10000, −1, 0, 1, 5000 ms) retain only the new three-star result, and
quota returns false with old disk and map intact. Advance at least
1 ms past the observed journey, replace in one write, roll back and
retain confirmation with a warning if saving fails. First pass delegated
persistence to UI. `stamp-broad.log` overlapped this edit and reported
two real regressions (1,056 passed). Direct reset must persist, and an
explicit reset may replace a damaged profile with no backup space.
Fixed both in state. Kept all existing assertions and used real state
spies in the UI test. Initial regression fixture needed a full UI stub
and a Date constructor clock, then 5 confirmed red. Final
`taskset -c 0,4 npx vitest run tests/unit/steam-guest-import tests/unit/odyssey-save-migration tests/unit/steam-cloud-journey-and-records tests/unit/odyssey-v4-migration tests/unit/odyssey-completion-data-validation tests/unit/odyssey-new-journey --maxWorkers=2 tests/unit/odyssey-state-manager tests/unit/odyssey-charm- tests/unit/odyssey-save-`
254 passed including both failed files. Scoped lint unchanged. Next
exercise unsaved progress during cloud refresh.

**04:06** Verified `f99e744`. 04:01 wider command frozen at f99e744
with VITE_CACHE_DIR=/workspace/scratch/cache-v16 passed 1,058/1,058.
P0 Odyssey mode entry and Cloud adoption could erase live clears after
a quota failure. Track unsaved state, include it alongside disk before
merging, and only reload it after writing that union. Also distinguish an
unavailable profile from a missing one so a read error cannot clear the
upload. `taskset -c 2 node ../scratch/review-save2/journey.mjs "$PWD"`
now retains orbs 1–4 on both devices and in memory after two failed
saves. Temporary read failures on read 1 or 4 leave the upload pending
and succeed next boot. Two red tests first, then 405 passed with
`taskset -c 0,4 npx vitest run tests/unit/steam-guest-import tests/unit/odyssey-save-migration tests/unit/steam-cloud-journey-and-records tests/unit/odyssey-v4-migration tests/unit/odyssey-completion-data-validation tests/unit/odyssey-new-journey --maxWorkers=2 tests/unit/odyssey-state-manager tests/unit/odyssey-charm- tests/unit/odyssey-save- tests/unit/steam-cloud- tests/unit/theme-collection-cloud`
and 41 file tests after formatting. Scoped lint unchanged. Permanent
storage failure still depends on keeping the session open. Next recover
saves made before subscriptions, then integrate migration fixes.

**04:09** Verified `6705853`. P1 Steam startup loss reproduced for
early writes, recovered run receipts and offline play. Even after two
boots the remote still had score 1000, one run and orb 1. Matching or
missing manifest entries bypassed the real data. Check scores, stats and
Odyssey once per launch, including edits during slow reads, keeping
unchanged profiles free of uploads. Recheck with
`taskset -c 4 node ../scratch/review-save2/records.mjs "$PWD"` and
`taskset -c 4 node ../scratch/review-save2/journey.mjs "$PWD"`.
Now both copies hold scores 2000 and 1000, two runs and orbs 1–2, or the
fresh New Journey when reset. Six failures reproduced, 58 targeted
passed, scoped lint unchanged. 237 passed with
`taskset -c 2,3 npx vitest run tests/unit/steam-cloud- tests/unit/steam-guest- tests/unit/steam-record- tests/unit/theme-collection-cloud tests/unit/odyssey-save- tests/unit/odyssey-new-journey --maxWorkers=2`.
Next protect unrecognized save versions, check duplicate uploads and
resume migration testing.

**04:10** Verified `4348344`. P1 failed startup read could defer
unrelated settings and P2 queued pairs caused a second stats and index
write. Separate an actual upload from a comparison using an old timestamp,
and consult the latest acknowledged index every iteration.
`node ../scratch/review-save2/startup-isolation.mjs "$PWD"` now
publishes volume 0.09 during an Odyssey outage where 0.4 persisted until
retry. Two red startup tests with `taskset -c 2,3 npx vitest run tests/unit/steam-cloud-records-sync.test.js tests/unit/steam-cloud-journey-and-records.test.js --maxWorkers=2`.
239 passed with the same 04:09 wider command excluding the next red
suite via `--exclude tests/unit/steam-cloud-record-schemas.test.js`. Lint unchanged
from 4348344. Next integrate cloud version checks (17/27 red in untracked
schema test) followed by local protection.

**04:11** Verified `a6497e0`. P0 older builds could use newer
formats to grant milestones, overwrite shared scores or contaminate
recovery slots. At the v15 checkpoint the disposable storage probe
lost 5/9 files with version 99 and put one incompatible Odyssey save
in rotation. Validate envelope, record and nested statistics metadata
before use, keep incompatible files quarantined with the upload pending,
retain fallback for damaged dates. `node ../scratch/review-save2/records.mjs "$PWD"`
now leaves all nine intact. `node ../scratch/review-save2/future.mjs "$PWD"`
leaves zero incompatible slots and unrelated settings sync. 17 of 27
new tests failed on 4348344 with `taskset -c 2,3 npx vitest run tests/unit/steam-cloud-record-schemas.test.js --maxWorkers=2`, 266 passed
with the 04:09 command after the fix. Scoped lint no increase. Steam
and IndexedDB simulated. Next protect local record transactions.

**04:11** Verified `34a8ca2`. P0 local counterpart. A transaction
could flatten an incompatible record book or treat an unknown receipt
as committed, deleting the pending run. Check metadata in the existing
read/write transaction before duplicate handling and on statistics import,
guest conversion and native publication. New runs with valid receipts wait
in writable local storage for a compatible build. No production callers of
the explicit replacement mode that bypasses merging. Seven red with
`taskset -c 2,3 npx vitest run tests/unit/local-score-save-transaction.test.js tests/unit/steam-record-recovery.test.js --maxWorkers=2`, 300 green with
`taskset -c 2,3 npx vitest run tests/unit/steam-cloud- tests/unit/steam-guest- tests/unit/steam-record- tests/unit/theme-collection-cloud tests/unit/odyssey-save- tests/unit/odyssey-new-journey --maxWorkers=2 tests/unit/local-score tests/unit/high-score tests/unit/score- tests/unit/record- tests/unit/steam-achievement tests/unit/steam-storage tests/unit/steam-integration`. No lint increase. Next check malformed Odyssey
versions, then timeout authority and held seats.

**04:12** Verified `282721d`. P0 a malformed explicit Odyssey
version such as `"unknown"` was migrated as v1, changing orb identity
and replacing the original. Validate before both local and cloud migration
and slot rotation, retain unversioned v1 and decimal integer strings.
Historical orb 42 still moves to 45. Seven reproduced with
`taskset -c 2,3 npx vitest run tests/unit/steam-cloud-record-schemas.test.js --maxWorkers=2 tests/unit/odyssey-state-manager.test.js tests/unit/odyssey-save-migration.test.js`. 391 passed using 04:11's wider scores
command plus `tests/unit/odyssey-state-manager tests/unit/odyssey-v4 tests/unit/odyssey-completion-data`.
Scoped lint no increase. Next exercise split results, staggered host
recovery and disconnected seats.

**04:13** Verified `bfbd4c2`. P0 H0 cut for 6.9s after P1's
seed-1630 perfect clear or a Survivor KO. P1 could commit a win or start
another round while H0 was alive. A staggered P2 could miss the final proof.
Six red of seven in `taskset -c 0,2 npx vitest run --maxWorkers=2 tests/unit/online-session-timeout-results.test.js`.
Capture first winning tick, defer publication only for the existing timeout
recovery ticket and cancel on verified return or disposal. Keep returning
proof through that window. Confirmed membership loss ends it early.
Timeout after a true crash costs up to 9s after promotion and up to six
additional proofs and roster pulses. No trust or deadline extension.
Compatibility 12, body 13. 1,133 passed across 83 files using
`taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js`.
`taskset -c 2 node_modules/.bin/tsc --noEmit` green, scoped lint unchanged.
SessionWire multi-client simulation. Long simultaneous partitions past
ticket expiry can still split. Next test provisional score carryover
into the next Survivor round, then held seats and live rejoin.

**04:16** Verified `bff3a50`. P1 follow-up. Mutating P1 during the
9s result hold left the host displaying 4050 vs result 3550 and one drop
plus a subsequent death charged Survivor round two 50 points, one death
and an extra piece. P2 leaving after either KO could restart P1 alone.
Restore the captured winning standings and carry totals on confirmation
and promote a sole survivor to match winner. A verified original host
return still discards that outcome. Four red with the 04:13 focused
command, then 1,136 passed with its wider command. No lint increase.
Re-pinned host bookkeeping under compatibility 12. Old and new peers
already accept authoritative carry totals. Next verify held seat expiry.

**04:16** Verified `b52ba26`. P1 a held P3 seat remained occupied
after 25s and two successions. Inherit the remaining 10s hold from the
first roster notice, cancel all timers on demotion, disposal or seat change,
avoid a second knockout. Delivery lag can extend the observed hold. Six
red in `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/online-session-departures.test.js`. 1,143 passed in the 04:13 wider
suite. Typecheck, `npm run check:boundaries` passed and lint unchanged.
17 of 33 additional exploratory probes still red
(`cd ../scratch/review-host2 && taskset -c 4 node_modules/.bin/vitest run --maxWorkers=1 --reporter=verbose live.test.js rejoin.test.js rematch.test.js seats.test.js goal.test.js`).
These include deliberately incomplete control implementations. Next
repair rapid relaunch at positive input acknowledgements, then missing
round events and spectator continuity.

**04:20** Verified `1ea8433`. P0 a freshly launched P2 ignored
PREPARE from generation 1, then acknowledged zero commands where H0
had executed three. The successor also lacked prior HELLO nonces.
Retire the previous barrier, send the live start with that seat's
input floor before the new barrier, and clear cooldown timers on disposal.
Four red with `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/online-session-relaunch.test.js`. After fixing new
drop-in and spectator fixture failures and type errors, all five including
rapid relaunch pass. The next drop advances ack 3 → 4 and score 50 → 100
on both boards. 1,148 green with 04:13's command, typecheck green, join
and new test lint clean. Seven passed via the 04:16 lab command with
`live.test.js rejoin.test.js -t 'as-is|fresh P2'`. Default simulation
only. Next try a fixed-step relaunch with buffered input and check lost
rematches and spectators.

**04:23** Verified `297057d`. P1 fixed60-v1 relaunch. Both new
fixed-step tests failed, one from stale client ordinal continuity and
another from a previously scheduled drop running between HELLO and READY.
Fence through the last scheduled command, ignore incomplete packets from
the retired producer and accept a new tick origin only after the old
commands drain. SessionWire uses real fixed ticks here. A first comparison
incorrectly sent a new drop during a captured one-tick hit stop. Advance
the prediction to the host's frame before comparing the next input. All
seven relaunch tests pass with 04:20's command and all 1,150 with 04:13's
wider command. Typecheck, boundaries green, lint unchanged. Next repair
lost results and round starts, including nonce changes during a rematch.

**04:26** Verified `1976ff2`. P0 losing GAME_MATCH_END left P2
playing indefinitely. W2 could also miss a Survivor win becoming final.
Piggyback round and outcome receipts on the normal ping. Replay the
same result and record ID to that peer only (2s rate limit). Two red
in `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/online-session-round-delivery.test.js`. Verified one original send per player,
one extra send to P2, none after receipt or to P1. Corrected initial
test assumption of a single broadcast packet. 1,152 passed with the
04:13 wider command. New files lint clean, scoped lint no increase,
typecheck and boundaries green. Match compatibility 13 covers both
receipts and relaunch floor. Next handle missed starts without admitting
old-session play or letting duplicate notifications reset the board.

**04:29** Verified `1066b60`. P0 losing a start within an
accepted session left a client one round behind. Both a dropped lobby
start and a 4s interruption through a Survivor restart reproduced with
`taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/online-session-round-delivery.test.js tests/unit/online-session-relaunch.test.js tests/unit/online-session-match-lifecycle tests/unit/ffa-sender-validation`.
On a stale receipt send only the affected peer current metadata, then
the regular authoritative recovery, retiring old results, pending start
and loop. Fence duplicate repairs after a normal restart. Added losing
both end and start, first resumed drop, exact score and grid, no replay
reset. 1,155 green with 04:13's wider command, typecheck and boundaries
green, no lint increase. Next cover missing or delayed session welcome
and cross-session stale notices.

**04:30** Verified `a6b1813`. P0 a 1.1s blackout or dropped
WELCOME held P2 in the previous session. A fresh envelope could also
replay the prior session token. Track a receipt for each welcome and
retry on the pulse after 1.5s then at most every 2s through 15s. Refuse
an older welcome without accepting out-of-session gameplay. Three red in
the 04:26 suite, now all ten green with no extra welcomes in a healthy
two-match session. Eight out of eight original fault probes pass with
the 04:16 lab command using just `rematch.test.js` (seven failed earlier).
1,160 passed with 04:13 wider tests. Typecheck and changed-file lint
passed. Next test long majority partitions with the new control traffic.

**04:31** Verified `5a31030`. P0 H0 isolation from 14.8s could
award H0 and P1 different wins. Use traffic validated for this authority
to distinguish a voter from traffic following a successor. Hold the
original winning tick after losing an electable majority. Repeated valid
pulses can release it, otherwise retire this side without a result after
about 19–25s depending on roster size. No demotion by unproven claims,
duel change or packet format change. Compatibility 14. Real simultaneous
multi-peer crashes can now produce no award. An early goal before
observable loss can still split, e.g. 6.8s into a one-way outbound outage.
A strong guarantee would need independent result agreement. Native last
packet delivery on exit unverified. 13 red including the exit message in
`taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/online-session-lost-majority.test.js tests/unit/online-session-exit.test.js`. 1,305 green with 04:13 plus
`tests/unit/*peer-liveness* tests/unit/*online-session* tests/unit/*migration*`.
Typecheck and boundaries passed, no new lint. 19 selected scratch
rematch/rejoin/goal probes passed. Extra diagnostic matrix and policy
notes in `../scratch/review-host2/PARTITIONS.md`. Next recover watch-only
streams after handoff, then return to core and lifecycle coverage.

**04:33** Verified `b91ab6d`. P1/P2 watcher teardown. Leaving and
crashing showed counts [1,2,2,2] and kicking retained a pending transfer
while physics held the sync point. Centralize permanent removal, release
join nonces, pending transfers and retries and broadcast counts on every
departure. Three red with 04:16 departure command, 1,178 passed with the
04:13 wider command and eight with `rejoin.test.js` in the 04:16 lab.
Typecheck green, scoped lint unchanged. Next keep viewers receiving
boards through election without giving them seats or votes.

**04:38** Verified `9d17c88`. P1 spectator continuity on host change.
Viewers were counted but both departure and crash probes found no
successor stream. Mirror validated viewer IDs from the current host,
include viewers in migration delivery and restore negotiated recipients
before promotion. Keep them outside the player roster and vote. Both
red tests green in `tests/unit/online-session-spectator-migration.test.js`, 62 focused,
1,181 passed with the 04:13 wider command, 28 passed with the 04:16 lab
(seats, rejoin, rematch, goal), simulated transport. Typecheck and
boundaries green, scoped lint unchanged. Next run the full suite on a
frozen snapshot and verify retained pieces across stops and restarts.

**04:41** Verified `d94279b`. Started `cd ../scratch/v18 && VITE_CACHE_DIR=/workspace/scratch/cache-v18 taskset -c 2,3 npm test -- --maxWorkers=2` on a detached snapshot. P1 active-piece ownership. Local top-outs, online prediction corrections and board restores replaced pooled objects without returning them. Non-pooled host poses also triggered invalid-release warnings. One shared replacement path returns owned pieces and invalidates cached ghosts. Four regression cases failed before, 30 focused and 1,892 passed with `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{piece-ownership,local-*,game-*,fixed-*,demo-*,infinity-*,physics-*,single-player-*,golden-rule-fixtures}.test.js`. Typecheck clean, scoped lint unchanged. `node ../scratch/core-review/pool.mjs 1000` repeated each path 1,000 times. After reset 3,000 retained → 0, 3,000 created → 40 (initial allocation), 1,000 warnings → 0. Next retire final pieces without harming result screens or playback.

**04:43** Verified `b729d15`. P1 final board ownership. Ending a session
left the last deal per player in the active set. Close the captured board
before async drains, preserving its final pose for replays and results
while returning the borrowed object. Handle roster removals, session
cleanup and the Odyssey goal flourish too. All five retirement cases red
before, eight focused tests green and 2,095 passed with the 04:41 command
plus `tests/unit/piece-retirement.test.js tests/unit/odyssey-{level-session*,goal-*,bot-*,duel*,benchmark-runtime*}.test.js src/core/ai/{gravity-bot,bot-ai}.test.js`.
Typecheck and boundaries green. Direct ESLint still reports seven existing
errors in game.js and ffa-p2p-game-state.js. In `node ../scratch/core-review/stop.mjs 100`
Single Player +100, Infinity +100 and local +400 → all zero, and
`node --single-threaded ../scratch/bot-review/duel.mjs` 100 duels +200 → zero.
These counts are active pool references. Next check roof clears and
cell conservation in Infinity.

**04:44** Verified `ba18f2a`. P1 Infinity false game-over. With a
1,000-row grid, rendering during the clear caused a loss even though
the roof emptied. `node ../scratch/core-review/roof.mjs` with and without
`--skip` now both clear one line, continue and spawn J. Defer the roof
test while physics owns the grid. Both new render tests failed before,
including the still-occupied control, then 380 passed with
`taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{infinity-*,odyssey-infinity-*,odyssey-*loop*,local-multiplayer-*,piece-*,game-*,golden-rule-fixtures}.test.js`. Scoped lint clean. Next prevent rotations that
lose cells beyond Infinity's roof and verify the AI pathfinders.

**04:46** Verified `a90f8fd`. P1 Infinity cell conservation. In
`node ../scratch/core-review/negative.mjs` a horizontal I rose by an
empty padding row, then a kick locked two occupied cells above the grid.
305 cells instead of 307 after the erroneous clear. Apply Infinity's
row-zero boundary to occupied cells. The blocked turn now stays horizontal
and locks all 317 cells with a real top-out. Keep standard rules unchanged.
Both cases red before, 1,003 passed with the 04:44 command plus
`tests/unit/{*rotation*,*spawn*,*collision*,*drop*,*board*,*bot*}.test.js src/core/ai/*.test.js`.
13 roof tests and test-file ESLint green after formatting. Next align
bot reachability and future spawn. Independent QA is stressing repeated
online rounds on the frozen d94279b checkout, scratch files only.

**04:49** Verified `00242fd`. P1/P2 Last Standing bot legality. On the
notched roof both finders offered 20 invalid poses in 34, and a tier-10
bot planned a future O through a tower despite its blocked deal. Mirror
the hard roof in both movement searches and their cache keys, use the
tower anchor and shape padding for future deals and constrain fast
estimates. Four red tests now green with two additional I controls.
`node ../scratch/roof-ai.mjs` seven legal endpoints each. In
`node --single-threaded ../scratch/bot-review/forecast.mjs` impossible O
forecasts 6 → 0. `forecast-risk.mjs` no avoidable KO against the tested
escape among 756 positions. 1,165 passed with 04:46 plus
`tests/unit/{stillfall-reach,stillfall-mode,stillfall-replay}.test.js`,
typecheck and boundaries green, scoped lint zero errors and ten existing
warnings. Next resolve contradictory outcomes in local simultaneous KOs.

**04:55** Verified `f27c743`. P0 rematch failure. Reproduced on the
task branch with eight independent production loops over simulated Steam,
65 ms each way, no loss, seed 1630. All dropped five O pieces at columns
4,0,2,6,8, the last at 59.1 s. At the one-minute limit all seven peers
had 8/9 chunks. Old retries ejected all seven in 3 s. A 96 ms restart
left peers downloading with stale boards. The round now releases transfer
timers, barriers and partial captures at stop, retires the download state,
ignores obsolete chunks and lets non-blocked live snapshots update during
a download. Handle a lost end before a new welcome and preserve explicit
cleanup. Three red cases, all four tracked cases green including every
seat's score and acknowledgment on rematch. Initial integration found
cleanup and borrowed-method regressions, fixed before commit. 1,185 green
with the 04:13 command, typecheck green. Direct ESLint clean on new test.
`cd ../scratch/join-lab && taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 --reporter=verbose race.test.js timer.test.js` timed, immediate, delayed and Survivor
restarts all live, no lifecycle errors. No live Steam. Next P0 stop
post-result cascade scoring, then stale counters and peer settle attacks.

**04:56** Verified `d64ab2e`. P1 loop ownership. A synchronous win
inside UnifiedMultiplayerLoop.start left the host driving RAF and sync
during results. Mark the loop running before its first tick, unwind failed
starts, and refuse to re-arm broadcasts after finish. Two red tests,
86 passed with `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/ffa-p2p-game-state-input-hooks.test.js tests/unit/{ffa-round*,ffa-countdown*,unified-game-loop*,online-session-round*}.test.js`, scoped lint unchanged. In the
04:55 lab with `late-cascade.test.js` host and peer win cases both now
leave loopRunning, isRunning, stateSync false. Both score assertions still
fail, 3,550 vs 800. Next preserve the winning tick through rematch.

**04:58** Verified `a0e3bec`. Frozen suite from 04:41 (`d94279b`)
finished 32,115 passed, three skipped in 1,688 files, 1,085.36 s.
P0 Survivor scoring. Two live simulation loops over mock Steam, seed
1630, one side topped out 50 ms into the other's perfect double, first
to 1,000. The delayed bonus and deal changed an already published 800
to 3,550 and ended round two before input. Reuse the reset's lock
retirement at results without clearing the visible board. Host and
peer winner cases now both carry 800 into active play, including
`late-cascade.test.js` in the 04:55 lab. Two red before, 2,031 passed
with `taskset -c 0,1,2 npx vitest run --maxWorkers=3 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{piece-ownership,local-*,game-*,fixed-*,demo-*,infinity-*,physics-*,single-player-*,golden-rule-fixtures}.test.js tests/unit/{piece-retirement,odyssey-benchmark-runtime,odyssey-level-session*,*cascade*}.test.js`. Typecheck and both test files' lint clean.
Next protect same-round totals during recovery and verify settle attacks.

**05:00** Verified `d33e523`. Four players over simulated impaired Wi-Fi
(seed 517564, link seed 35122, 80–240 ms, reordering, duplication and
burst loss) played three two-minute matches, 1,883 drop attempts. All
seats retained, no logged exceptions, zero pending timers after cleanup.
121 input progression and ten attack rejections require classification.
Run `cd ../scratch/join-lab && CASES=4 taskset -c 3 node_modules/.bin/vitest run --maxWorkers=1 --reporter=verbose natural.test.js`. P1 totals rollback.
Partial transfers captured before verified deaths or attacks overwrote
newer reliable totals. Preserve only confirmed counters for this player
from the same host, migration epoch and round. In the 04:55 lab,
`stale-count.test.js` two red at 120 ms, now two green. Reproduced
one attack and 14 rows reverting to zero and one death reverting to zero.
124 passed with `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/ffa-match-totals.test.js tests/unit/{ffa-resync*,ffa-download-join,online-session-*recovery*}.test.js`, typecheck green and scoped lint
unchanged. Next reproduce and repair peer garbage-settle parity.

**05:04** Verified `704b526`. P1 online settle parity. Seed 1630, four
independent production loops on a clean simulated wire. A perfect double
followed by two lines from settling six incoming rows scored 4,100 and
four lines at both seats. H0 sent 9 rows, P1 sent 6. P1 reported the
same placement twice and the host rejected its settle as a duplicate.
The host now routes every settle at insertion. The peer predicts its
counter only. Replay checks unchanged. Gate old reporters with match
compatibility 15 (binary body still 13). Both seats now send two attacks,
nine rows, zero drops on all four views. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-attack-parity.test.js`
one red before, two green after. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/versus-rules.test.js`
1,225 passed. Four additional lab checks passed via `cd ../scratch/join-lab && taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 --reporter=verbose late-cascade.test.js settle.test.js`.
New test clean in ESLint, scoped baseline unchanged. Next check reliable
Hot Potato totals through handoff.

**05:06** Verified `6c86460`. P2 Hot Potato totals. A holder passing
the potato, or an attacker between holders, got one attack at the host
and zero on peers. Both paths recorded history without a garbage event.
Include cumulative counts in the reliable potato update and accept them
under the same round and monotonicity checks even if the pass already
arrived via snapshot. No garbage notifications, no change to routing,
binary layout or rules. Updated the source digest. The previous test
command plus `tests/unit/{versus-attack-modes,hot-potato*}.test.js` passed
1,257. New case red before, three parity cases now passed. Typecheck
and test lint clean, existing lint count unchanged. In the join lab
`timer.test.js hold-clock.test.js teardown.test.js potato.test.js`
seven passed, confirming both expired Survivor restart and early cleanup
fixes in independent scenarios. Next separate repeated-piece comparisons
and check Survivor progress across rounds.

**05:07** Verified `04d952d`. P1 avoid false input freezes on repeated
previews. At 65 ms one way, seed 1630, one P1 column-four hard drop
made turn two overwrite turn one's O|OOOO history. Three comparisons
requested recovery even though the boards had converged before transfer.
With placement-indexed history, frozen input fell from 160 ms to 0.
Control seed 517564 stayed at 0. Keep a unique-preview fallback for
unnumbered boards and a 24-record bound. A same-placement wrong score
still triggers exactly one recovery. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/ffa-peer-board-agreement.test.js tests/unit/ffa-garbage-recovery.test.js` two red
then 32 green, `taskset -c 1 npx vitest run --maxWorkers=1 tests/unit/{ffa-resync*,online-session*,ffa-snapshot*,ffa-peer*}.test.js`
272 passed, scoped ESLint clean. Reproduced in
`cd ../scratch/join-lab && taskset -c 2 node_modules/.bin/vitest run --maxWorkers=1 --reporter=verbose alias.test.js`. Next repair the interrupted 15-line clock.

**05:08** Verified `c50882f`. P1 Survivor levelling. Starting level two
with progression, 13 clears before KO and two after restart left both
clients at level two. The reset restored level but dropped the remaining
line count. Use the same round carry at host and peer, prefer a valid
host clock (1–15), leave fixed levels, FFA respawns and full resets alone.
Compatibility 16 prevents divergent fall speeds. `cd ../scratch/join-lab && taskset -c 2 node_modules/.bin/vitest run --maxWorkers=1 --reporter=verbose survivor-level.test.js`
(seed 517564) red for H0 and P1, now level three on both simulations
with 15 total lines and 6,875 score. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/ffa-round-carry.test.js tests/unit/match-level-rule.test.js tests/unit/ffa-round-restart-reset.test.js` two red
then 21 passed. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/versus-rules.test.js tests/unit/{versus-attack-modes,hot-potato*}.test.js tests/unit/match-level-rule.test.js` 1,270 passed. Typecheck clean,
new line-length warning fixed and lint rechecked. Next rerun the full
v18 impairment matrix on this checkpoint and triage rejected inputs.

**05:13** Verified `3aa0468` (frozen v19). Replayed the independent
v18 probes via `cd ../scratch/soak19 && ./red.sh`, 13 failures and
four controls became 17 passes. `./replay.sh` running against that
same commit. The instrumented `cd ../scratch/dbg19 && CASES=4 ./run.sh natural.test.js`
compared timestamps, sequences, actions and data. All 134 rejected
legacy batches on v19 were recovery replays of already-applied inputs
in newer groups. Kept the duplicate check.
P1 abandoned recovery. Drop every transfer chunk except number zero
but keep both clients live past sender retry exhaustion. The default
mode accepted live frames but refused further recovery indefinitely.
With downloadJoin on the partial buffer leaked. Enforce the 15 s deadline
from the existing heartbeat even after a rejected assembly. A complete
snapshot awaiting a safe apply retains its own deadline. `taskset -c 2 npx vitest run --maxWorkers=1 tests/unit/online-session-round-recovery.test.js -t abandoned`
two red then two green, both able to apply a fresh snapshot. Initial
multiplayer pass 1,201. Final `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa-resync*,ffa-download-join,ffa-join*}.test.js`
316 passed. Typecheck green. Scoped lint comparison switched from v18
(which lacked the test file) to v19, no new issues. Next local
simultaneous knockouts and pause while an outcome is pending.

**05:16** Verified `b513836`. P1 contradictory local results. In
`node ../scratch/core-review/ko.mjs` both boards hit the roof on one
real animation frame. Legacy Survivor announced opposing wins or a
team win then a restart. Last Standing showed a win and a draw. Count
deaths once in the mode, collect same-turn callbacks, then judge the
same batch as fixed ticks. Respawning seats stay immediate. All four
individual/team scenarios now produce one fresh round or one Last
Standing draw. Ignore stale callbacks and hold the outcome over pause.
`node ../scratch/core-review/resume-async.mjs` (flush the decision
microtask before timers) now holds both y=18 and y=2 instead of dropping
one row in the result delay. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/local-multiplayer-match-rules.test.js -t 'legacy top-outs'` eight red then eight
green. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{local-*,multiplayer-*,versus-*,infinity-*,fixed-*,match-level-rule,main-*,*mode-pause*,repository-review-fixes}.test.js` 602 passed twice. Scoped ESLint 51 errors
to 43, 36 warnings to 35, no new issue. Next bot timing across pause
and held keys after a knockout.

**05:17** Verified `901c155`. P1 bot pause. The legacy controller
received the rAF timestamp even when the menu paused its scheduler.
Use the elapsed active deltas for its deadlines. Preserve ordinary raw
stall handling and real gamepad timestamps. `node ../scratch/bot-review/pause.mjs`
with seed 17, difficulty 2, 60 Hz and a 10 s pause at 100 ms in both
standard and Last Standing. The first move shifted from frame 7 to 43
(116.7 to 716.7 active ms), identical to both no-pause controls. One
new red in `taskset -c 1 npx vitest run --maxWorkers=1 tests/unit/local-multiplayer-frame-clamp.test.js`. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{local-*,multiplayer-*,versus-*,infinity-*,fixed-*,match-level-rule,main-*,*mode-pause*,repository-review-fixes}.test.js tests/unit/*bot*.test.js src/core/ai/{gravity-bot,bot-ai}.test.js`
683 passed after, scoped lint unchanged. Next held-key respawn.

**05:19** Verified `df08d66`. P1 online Free-for-All. A direction
pressed 100 ms into a knockout, held for 80 × 16 ms, generated host
requests at 1,044 and 1,316 ms without another press. Skip keyboard
and gamepad repeat polling while waiting to respawn. Fresh physical
presses still reach the respawn hook. `node ../scratch/input-review/respawn.mjs`
now zero until keyup and a single request at 1,880 ms on the next press.
Two red in `taskset -c 2 npx vitest run --maxWorkers=1 tests/unit/online-fixed-keyboard-input.test.js` then `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-*,ffa-respawn,ffa-fixed-input*,input-*,gamepad-*,keyboard-*,local-ffa-respawn}.test.js` 647 green,
scoped lint clean.

**Soak comparison** Local serialized wire, v18 `d94279b` vs v19
`3aa0468`, via `cd ../scratch/soak19 && ./replay.sh` (same scripts
as soak-review with frozen imports changed). 50 sessions, 108 → 117
matches because all timed rematches kept the roster (5 failures → 0).
143,382 → 153,464 drop attempts, 10,897 → 11,034 routed attacks. On v19
105,936 messages dropped, 42,383 duplicated, 113,559 reordered. Illegal
lifecycle errors 3,233 → 0, retry exhaustion 8 → 0. 306 timed result
payloads agreed, including both one-hour runs. Across suites 14 timers
at cleanup, zero after 20 s. Gaps under investigation include one rejected
recovery in natural-4, one later KO in endurance-3 changing two counters
and W1 missing both finishes in matrix-4. Next the invalid queue shape.

**05:21** Verified `850df08`. P1 a valid recovery was rejected with
`player P3 GameState.inputQueue must be a bounded array`. Physics stores
the first deferred move or turn as one object. Normalize the snapshot
copy only to the existing wire list. A hand-edited non-list is still
rejected. `taskset -c 2 npx vitest run --maxWorkers=1 tests/unit/ffa-resync-sidecar.test.js` one red, now 16 passed including one
move applied at exactly one spawn. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{ffa-resync*,ffa-download-join,ffa-input-defer,ffa-fixed-buffered-input,online-session*,match-compatibility,*input-buffer*}.test.js` 301 passed,
typecheck clean, no added lint issues. `cd ../scratch/net-active && CASES=4 ./run.sh natural.test.js` repeated the
three two-minute matches with no errors, 153/153 recoveries and zero
pending timers, previously one rejection. Next investigate the post-time
P3 death captured at simulated t=1,214,064 ms.

**05:24** Verified `45fedab`. P1 post-result input. The host could
retire old physics yet accept another peer command and begin a fresh
lock after publishing. A delayed hard drop added 50 points in a clean
duel. On v19, `cd ../scratch/dbg19 && CASES=3 MINUTES=10 MATCHES=2 SEED=129978 LINK=9251 OUT=debug ./run.sh natural.test.js` traced a late spawn after the
second ten-minute match that added a death and frag. Gate host batch
processing on active play before scheduling a lock. `taskset -c 2 npx vitest run --maxWorkers=1 tests/unit/online-session-round-recovery.test.js -t 'already in flight'`
red then green including rematch replay and fresh input. Moved the guard
from the listener to the processor after one listener ownership failure.
Two jitter fixtures then lacked the playing phase. Set it explicitly,
kept all assertions. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{multiplayer*,online-fixed*,online-game-type}.test.js` 1,230 passed, lint unchanged.
`cd ../scratch/net-active && CASES=3 MINUTES=10 MATCHES=2 SEED=129978 LINK=9251 OUT=debug ./run.sh natural.test.js` all eight final boards' score, lines, frags and deaths
matched their result. Next spectator loss during missed pings.

**05:25** Verified `733a8bb`. P1 viewer/idle player timeouts. A
viewer sent a ping each second. After five missed pings, the host saw
5,776 ms of silence and removed W1 at simulated second 31. W1 declared
host loss at 37 and missed both results. After two unanswered probes,
substitute one reliable presence ping. Keep normal packet count, leave
reliable probes out of RTT samples and preserve crash timeouts.
`cd ../scratch/net-active && CASES=4 ./run.sh matrix.test.js` seed 1630, link 1001, three players plus one viewer
now all eight results agree and W1 is still watching. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-departures.test.js`
one red then 22 green including 12 s of total outbound unreliable ping loss
and recovery. Previous 05:24 wider command 1,231 passed, typecheck green,
scoped lint unchanged. Next repeat the full soak on this revision
and challenge preference durability and cross-device accessibility.

**05:30** Verified `d897767`. P1 settings loss with Steam Cloud disabled.
On quit an unpublished index still triggered Cloud I/O and the early return
in queueUpload skipped local edit records. Two new tests failed on d897767.
Record the changed keys locally and suppress the timer, data and index writes
while disabled. Retained volume 0.2 and Right L across restart and re-enable
(previously 0.4 and the prior key), replicated to a second disposable profile.
`taskset -c 0,1 npx vitest run tests/unit/steam-cloud- tests/unit/steam-guest- tests/unit/steam-record- tests/unit/theme-collection-cloud tests/unit/odyssey-save- tests/unit/odyssey-new-journey --maxWorkers=2` passed 273, scoped lint unchanged. Offline fake storage
and transport only. The 50-session soak is running on frozen d897767.
Next handle a second device's slow clock reversing Reduce flashing.

**05:31** Verified `a956c46`. P1 accessibility and controls reverting
across device clocks. An acknowledged local copy won over actual changes
on a slower device, both after restart and in periodic sync. Two failures
at −1 ms before the fix. Re-read changed preferences under the same
upload hold as first launch and overlay only actual edits. In the two-profile
probe at +1,000, 0, −1 and −60,000 ms both devices and Cloud now keep
Reduce flashing on, volume 0.2 and Right L with no echo write. Previous
05:30 command 275 green, scoped lint unchanged. A legacy client can still
compare timestamps. Next test for unreadable pending-edit metadata.

**05:33** Verified `6457545`. P1 Steam Cloud restart after an unavailable
local list of pending edits. One failed read let an empty list replace
pending volume 0.2 and Right L, reverting both. Retry reads, merge new
changes with recovered keys, report unresolved storage and defer preference
sync only. Five red then green including another DAS change during failure,
malformed and newer formats preserved, scores still syncing.
`taskset -c 0,1 node_modules/.bin/vitest run tests/unit/steam- tests/unit/odyssey-save- tests/unit/theme-collection-cloud tests/unit/score- tests/unit/local-score-save tests/unit/high-score --maxWorkers=2` 806 passed, scoped lint unchanged. New edits made while
storage stays blocked are still vulnerable across process exit. Next tackle
independent reports of a short Survivor round losing results and simultaneous
local FFA deaths, then resume save-before-registration and concurrent remaps.

**05:37** Verified `00be1f4`. Frozen `d897767` full simulated soak
`cd ../scratch/soak20 && ./red.sh && ./replay.sh` passed 17 focused cases
and 50 sessions / 117 matches, 153,090 hard-drop attempts, 631,964 applied
inputs, 10,877 attacks, 46,650 target rows, 2,531 deaths. 104,272 drops,
42,592 duplicates, 112,998 reorderings and 36,062 reliable replays in the
impairment harness. All 530 sampled results agree, no missing seats,
late totals, frozen finishes, illegal lifecycle transitions, exhausted
recoveries, decoder failures or failed rematches. 2,976 of 2,980 transfers
completed. 14 timers at disposal drained to zero within 20 s. Duplicate
inputs and late attack reports were still rejected. Includes two one-hour
simulated sessions. Wall time 512.8 s. See earlier frozen failures for comparison.

**P1 Survivor missing the last restart** found in independent review after
the soak. A host finishing at 60,360 ms after a KO at 57,960 could not
repair a player or spectator stranded on round 1. The strict stale fence
also regressed the case where only the restart was lost. Receipt repair
now sends the result with seed and clamped host config to that peer only.
Fence late starts, cancel GO fallback and stop retries in the waiting room.
Five red plus two controls to seven green, seed 1630, isolated reliable loss
or 500/2,900 ms outages. Four committed regressions also red then green
via `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-round-delivery.test.js`. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{multiplayer*,online-fixed*,online-game-type}.test.js` 1,235 passed, typecheck
and scoped lint clean. Next close the late victory UI race, stale held-seat
sequence, simultaneous local deaths and settled Infinity roof regression.

**05:40** Verified `76ef1d9`. P1 repaired results reaching the UI late.
At 6.2 s drop the first GAME_MATCH_END, recover at 7 s, have the host
rematch at 8.8 s. The old victory timer at 9.4 s removed the next board
and reopened the previous modal. Lobby return could leave a peer simulating
unseen. Retire the previous stage, victory, connection check and automatic
return before the next stage, retire simulation and ready timers on return.
Three failing two-client scenarios and two controls all pass with real mode
lifecycle and drawing doubles. Four new failures then 14 green via
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-match-stage-sessions.test.js`, `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/online- tests/unit/ffa-round- tests/unit/multiplayer- tests/unit/steam-networking tests/unit/steam-lobby` 839 passed, no added lint.
Next fix the held-seat input sequence. Still to cover out-of-order lobby
return, asynchronous board creation and the local and Infinity reviews.

**05:42** Verified `911e48d`. P1 return during the seat hold. Rejoin
after 6.2 s with 10 inputs and 100 points. A new client sent input 1,
rendered 150 and left the host at 100. The held-seat shortcut bypassed
producer retirement. A fresh join now gets the authoritative input floor
before snapshot preparation, while a blip keeps existing input. Two
failing four-player scenarios plus three controls pass, now sequence 11
and 150 on both copies. New unit path red 0 vs 3, then green 4 after drop.
The original handshake expectation failed on the required extra start
notice. Split identical and new process cases and assert both exact packet
orders. 05:37 multiplayer command 1,237 passed, typecheck and scoped lint
green. Next fix respawn lifetime counts after a predicted last drop.

**05:44** Verified `90abcf4`. P1 peer ahead by one predicted placement
when a KO overtook a drop. The placement-specific history from c50882f
could then miss every comparison. Red with seed 720, fixed link, KO
32 ms after drop and 200 ms without fresh snapshots. Green late and
on-time, plus the natural case 15 Wi-Fi replay. At 59,995 ms both copies
now agree on 81 pieces, 17,590 points and 30 lines (peer had 82, 17,915,
31). Send pre-deal lifetime totals including the garbage sequence in the
reliable respawn, import valid fields only and clear previous-life history.
Compatibility 17 and updated rule pin, since placement and attack order
must agree. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/ffa-respawn.test.js tests/unit/match-compatibility.test.js` 24 green after the expected failed
pin and regression at 50 vs 0. 05:37 command 1,239 passed, typecheck and
scoped lint green. Next prevent local late credit, simultaneous FFA outcome
and mixed synchronous / asynchronous roof deaths deciding a match twice.

**05:46** Verified `25c683f`. P1 fallout from 901c155 in the local
legacy loop. Simultaneous one-frag FFA top-outs showed one card, one
death and a false Player 2 win. Survivor left a self-KO targetable by
a settle attack in the same frame, awarding two rows and a winning frag
after death. Account each knockout synchronously with the credit holder
at death and defer the legacy decision. The fixed barrier still judges
immediately. Two red then 605 green via `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{local-*,multiplayer-*,versus-*,infinity-*,fixed-*,match-level-rule,main-*,*mode-pause*,repository-review-fixes}.test.js`, scoped lint
unchanged. Real main callbacks now give two cards, one death and frag
each, draw in FFA and zero garbage / zero frags in the self-KO control.
Next fix remaining mixed-timing deaths in Last Standing and settled
roof escape in solo Infinity.

**05:48** Verified `12bcb37`. P1 capped Infinity and Last Standing.
Waiting for physics in a90f8fd let the spawn between renders deal an extra
O and a fast drop clear the losing row. Check settled row zero before
consuming the next piece or buffered input. This check reads the first
row only. Uncapped expansion still works. Two failures first. Fixed the
1,000-row fixture to grow in the engine's ten-row increments and assert
its actual height. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{infinity-*,odyssey-infinity-*,odyssey-*loop*,local-multiplayer-*,piece-*,game-*,golden-rule-fixtures}.test.js` 399 green. Scoped lint unchanged.
Standard RAF 40 and 1,000 row probes now stop at 79 and 1,999 deals
with one game over even with immediate input (formerly 81 and 2,001
and still playing). Both simultaneous roof locks draw. A stable roof and
a lock still completing in one frame remain seat dependent. Next resolve
that tie then revisit the historical Odyssey roof rule and benchmark.

**05:50** Verified `e15dbdc`. P1 Last Standing mixed roof decisions.
A seat already touching the roof was eliminated in the frame callback.
The opposing lock ran a promise later and the dead player won. Two
failures in opposite seat orders. Before awarding a possible last-player
or last-team result, let its in-flight locks finish. A third seat
still playing is never held waiting for someone else's clear. 05:46
command 610 passed, no lint increase. Six main-callback replays draw
with both deaths counted after draining the promise queue. At 1,000
rows a legal roof clear still removes its row and deals I. Independent
ordinary-play comparison found 320 matching locks and matching repeat
cadence. The earlier hard roof invalidated two survivable J paths on
one constructed tower and the historical Orb 4 conservation test.
Next preserve those moves and address the off-board cascade loss at source.

**05:55** Verified `2fd67bb`. P1. Both cascade paths rebuilt falling
bodies only from cells in the well. A row crossing a vertical I could
erase every remaining cell of that I. Reproduced six failures at rows
0 and 1 with and without nearby support. Include overhangs in the
component search, then return to well coordinates for gravity. Guard
negative row reads and writes. The well and replay snapshots stay at
the original height. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/infinity-roof-clears.test.js` 19 passed, including all
six, with clean shadow comparisons. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{*cascade*,physics-*,infinity-*,local-multiplayer-infinity,game-*,golden-rule-fixtures,board-*,garbage-*,stillfall-physics*}.test.js` 492 passed.
Boundary check passed, no lint increase. Full suite in progress on
frozen `2fd67bb`. Next restore legal roof movement and verify the
original Orb 4 benchmark and J survival cases.

**05:57** Verified `e23a85c`. P1 correction to `00242fd` and `f27c743`.
Blocking cells above row zero broke 404 legal Infinity paths. Two
previously survivable J slides on a supported 40-row tower became
impossible. Orb 4, seed 42 ended with 60 visible cells instead of 59
and one overhang. Restored legal kicks and planner transitions as
documented in LOCAL_MULTIPLAYER_INFINITY_AUDIT_2026-10. Keep the
tower-aware future spawn and only score representable final poses
inside the gravity search. Replaced the mission's hard-roof tests with
conservation and escape assertions. Original benchmark unchanged.
`taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{infinity-*,odyssey-infinity-*,odyssey-*loop*,local-multiplayer-*,piece-*,game-*,golden-rule-fixtures}.test.js tests/unit/{*rotation*,*spawn*,*collision*,*drop*,*board*,*bot*}.test.js src/core/ai/*.test.js tests/unit/{stillfall-*reach*,stillfall-*mode*,stillfall-*replay*,odyssey-benchmark-authored-construction}.test.js` 1,232 passed. Scoped lint unchanged.
`taskset -c 4 node --single-threaded ../scratch/regression-core/roof-paths.mjs --paths`
on 42 layouts × seven pieces, 8,280 Infinity and 5,389 standard paths,
zero planner disagreements or impossible paths. Infinity paths and
320 ordinary locks (seeds 42, 1234) byte-identical to baseline. Both
J routes survive, Orb 4 matches 59+1 again. I at x4 y−2 clears one
row and retains 306+1 of 307 expected cells. Both 1,000-row controls
pass. No avoidable blocked spawn found in 756 forecast cases. Next
rerun the multiplayer endurance matrix and guard delayed lobby returns.

**05:59** Verified `6bee032`. P1. A delayed result put a peer back
in the finished match after returning to the lobby. The lobby notice
had no round, so an old copy could close a new board. Handle the
host's stamped return in the session even during stage setup. Retire
that generation for incoming results, snapshots and downloads and
notify only its view. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-round-delivery.test.js tests/unit/online-match-stage-sessions.test.js tests/unit/online-session-match-lifecycle.test.js tests/unit/online-session-round-recovery.test.js` three red, 55 passed after.
`taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/online- tests/unit/ffa-round- tests/unit/multiplayer- tests/unit/steam-networking tests/unit/steam-lobby tests/unit/ffa-*resync* tests/unit/*event*contract*` 953 passed, scoped lint unchanged. First 17
focused soak checks passed on frozen `6bee032`, long matrix running.
Full suite on `2fd67bb` confirms Orb 4 failure corrected in `6bee032`.
Next recover a lost return on the existing presence pulse. Then fix
three architecture checks identified by `node scripts/architecture-fitness-check.mjs`
on `6bee032` (FFA 4,422/4,308 lines, online mode 2,806/2,766 and
188/182 nondeterministic reads, baseline passed).

**06:02** Verified `4c66f7e`. P1. Withhold RETURN_TO_LOBBY entirely
and a player missing the result kept playing while a watcher stayed on
results. The room now repairs that notice using the existing ping and
a two-second retry limit. An acknowledged return or a fresh arrival in
the waiting room needs no further notices. Only the host resets ready
seats. P2. A third player and a viewer missed both ready and unready
changes because the on-wire toggle only goes to the host. Relay changed
rosters when there are other observers. Duplicate toggles cause no
extra broadcasts. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-round-delivery.test.js tests/unit/{ffa-two-peer-event-stream,ffa-sender-validation,online-session-departures}.test.js` three failures reproduced, 65
passed including the unchanged two-client packet sequence. Five UI
replays passed in the disposable round-gap harness. Scoped lint
unchanged. Next check roster recovery across a complete outage and
address the architecture limits.

**06:03** Verified `b03b7fc`. Pre-extraction checkpoint. Two new
failing regressions in `tests/unit/online-session-round-delivery.test.js`. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-round-delivery.test.js -t 'entire return|old roster'`
shows a P2 outage during the return leaves P1 unready on that screen.
A roster from the prior round can mark a live P2 dead on P1. No
production edits since `b03b7fc`. Next extract lobby handling, send
the affected seat the latest roster on return recovery, stamp the
roster and ignore older generations. Rerun these, network regressions,
typecheck, boundaries and architecture gates.

**06:05** Verified `c1c4666`. P1 resolved the two pending failures.
Lobby handlers now share one roster builder in ffa/lobby-events.js.
Stamp it with the round, reject older rosters, and send a fresh copy
only to the returning seat on retry. The FFA game state drops to 4,278
lines against 4,308 allowed. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-round-delivery.test.js tests/unit/{ffa-two-peer-event-stream,ffa-sender-validation,online-session-departures}.test.js` 67 passed, including
the original packet sequence. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{multiplayer*,online-fixed*,online-game-type}.test.js` 1,246 passed.
Typecheck, scoped lint of the extracted module and boundary check
(2,660 modules) passed. Next consolidate timing for migration and
resolve the online stage lifecycle and size limit.

**06:08** Verified `f39687c`. P1. Adjust the simulated system clock
±3,600 seconds after losing a result, beginning a seat hold or electing
a replacement host. A rollback delayed settlement and retries, a
forward adjustment let holds expire early. Use local monotonic time
for these elapsed intervals only. Keep wire clocks and liveness in
their existing time domain. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-clock-adjustment.test.js` six red, six passed.
06:05 network command 1,252 passed. Typecheck and new file lint
clean, one existing host-migration lint error unchanged. Architecture
recheck leaves the online view file over budget by 35 lines.

`(cd ../scratch/soak22 && ./red.sh && ./replay.sh)` frozen `6bee032`
completed in 580 s including 17 focused passes. 50 cases, 117 matches,
152,570 drop attempts, 11,522 routed attacks, 107,165 dropped and
43,618 duplicated packets. All 530 reported outcomes agreed. Zero
lost rematches, illegal transitions or exhausted retries, 11 timers at
cleanup and zero after drain. Investigate the increase from 2,980
recovery starts on `d897767` to 5,626 (5,618 completed). Independent
offline review underway. The previous placement counters could drift
past every matching record after respawn. Next check cancelled board
loads and Phaser ready listeners.

**06:12** Verified `25d5c2c`. Full suite frozen at `2fd67bb` ended
with 32,196 passed, three skipped and only the previously identified
Orb 4 failure, 1,061.81 s. Its original assertion passes on `6bee032`.
P1. A delayed Phaser import, ready callback or earlier setup could
mount a second board, orphan a promise or activate controls after
leaving. Six red cases in `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-match-stage-sessions.test.js`. Tie setup to the room
and round, share an in-flight load, release the ready listener on
teardown, and recover to the menu if the active board fails to load.
The first extraction violated the headless core boundary. Moved board
creation and spectator markup into rendering/phaser/online-match-board.
`taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/online- tests/unit/ffa-round- tests/unit/multiplayer- tests/unit/steam-networking tests/unit/steam-lobby tests/unit/{*phaser*,online*,*spectator*,*opponent*,match-results*,*multiplayer-event*,*game-mode-lifecycle*,*game-mode-manager*}.test.js` 1,048 passed incl. seven new cases. Five result
UI replays passed. No lint increase. Boundaries pass at 2,662 modules.
All architecture limits pass with the original thresholds. Next
exercise the revised UI in independent Chromium pages and reproduce
the extra recovery pauses around incoming garbage.

**06:20** Verified `d3345f3`. Private Chromium QA on the detached build
`cd ../scratch/browser-pair && export CPUS=2,3 && bash sequence.sh 5178 v23 && WATCH=1 SHOT=1 bash run.sh 5178 v23-watcher`.
Both attack directions, revival, bad Wi-Fi, six games and third-page
spectator passed with zero browser errors. Peak aggregate browser
PSS 1,207–1,545 MiB. 800×480 DPR 1 Xvfb SwiftShader, paused themes,
mock Steam. Screenshots show a remaining spectator hub overlap with
the top match strip and narrow names. No hardware FPS inference.

P1. Reproduced silent lost keys when an attack crossed a lock.
A sampled 65 ms link dropped all three moves at +432 ms after drops
at 304/384/384 ms, while 144/224/224 ms lost none. The peer had
seen the queue after predicting the lock, and the host had inserted
it at spawn. Three differing grids triggered exact recovery each time.
The new late-garbage helper runs the real rules on detached locked
pieces only on disagreement. It checks the complete grid, garbage
colours and body partition plus life, turn, input, stream and stats
before replacing the well alone. No change to lock, gravity, scoring
or wire. Ambiguity still triggers full recovery. One new red case
before, then 36/36 in `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/ffa-garbage-recovery.test.js`. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{multiplayer*,online-fixed*,online-game-type}.test.js`
1,267 passed. Type check initially exposed a missing return annotation
for overflowCells. Corrected it in game.js, tsc and boundaries pass.

In scratch `(cd ../scratch/garbage-race && VERSION=new KEY=1 ASSERT_KEYS=1 SHIFTS=0,80,112,144,176,208,240,272,304,320,336,352,368,384,400,432,480 ./run.sh keys.test.js)` vs VERSION=23, seed 1630, four
players. Restored 17 of 19 lost moves across 51 presses (89% fewer
lost), 7/17 failing shifts down to 1/17. Shift 176 still loses two
moves when the queue never arrives. All compared grids agree.
Next replay the larger serialized soak and run the full suite on a
frozen checkout. Investigate input handling during exact recovery.

**06:25** Verified `33fd09a`. Frozen suite `(cd ../scratch/v24 && VITE_CACHE_DIR=/workspace/scratch/cache-v24-test taskset -c 2,3 npm test -- --maxWorkers=2)`
and `(cd ../scratch/soak24 && ./red.sh && ./replay.sh)` started 06:20, logs suite-v24-full.log
and soak24-run.log in scratch. Seventeen focused soak controls passed.
Additional read-only archive trials found 267/267 late corrections
matched body geometry, tint and group identity at the captured host
frame in two ten-minute matches. Nine short openings went from 206
to 104 transfers, 85,760 to 45,984 ms frozen (−46.4%). Heavy 8-seat
loss without attack scaling exposed a separate partial transfer
stalling P7 for 20.2 s in case 7. Diagnosis in progress.

P1. During exact downloads sendInput discarded every tap. Two red
tests with `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-round-recovery.test.js tests/unit/online-input-hooks.test.js`. Retain up to four movement or
rotation taps for 200 ms per live recovery. No sequence number,
packet or predicted movement while the host captures the board.
Issue them only after acknowledgment on the same life, piece,
generator and authority. Cancelled, timed-out and replaced requests
take their buffer with them. Never replay a delayed drop or fixed-tick
command. Stop instant auto-repeat and movement feedback while blocked.
The same 17-shift keys.test.js run now passes 51/51 taps (32/51 at
d3345f3). Duplicate prepare, cancellation, 100 repeats, throwing
renderer, expiry and rotation covered. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{multiplayer*,online-fixed*,online-game-type}.test.js tests/unit/online-input-hooks.test.js`
1,283 passed. tsc passed, scoped lint unchanged. Next prevent
loss of settings on early quit and independent control remaps.

**06:29** Verified `6e81ede`. P1. `taskset -c 0 node ../scratch/review-save2/settings.mjs "$PWD"`
confirmed music volume 0.2 and Right L reverted to 0.4 and Right
arrow after quitting before deferred registration on both new and
existing profiles. SettingsManager kept these edits only in memory.
Persist explicit shared preferences in their local profile write,
using the same list as Steam export. Recover them even after delayed
profile access. Clear only the confirmed key revisions on the exact
saved profile, leaving debounced edits and another window's writes
alone. Metadata stays off Cloud and out of the live settings API.
Five red tests on the prior code via `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/settings-persistence-lifecycle tests/unit/steam-cloud-settings-coalescing tests/unit/steam-cloud-first-read -t 'recovers changes after|retains newer slider'`.
During implementation a missing acknowledgment list caused twelve
failures, then four new fixtures exposed an extra device-only breathing
field supplied on load. Corrected the list and supplied that field
in the fixtures to compare all keys. `taskset -c 0 npx vitest run tests/unit/settings- tests/unit/steam-cloud- tests/unit/controller- tests/unit/keyboard- tests/unit/gamepad- tests/unit/desktop- tests/unit/packaged- tests/unit/*binding* --maxWorkers=1 tests/unit/steam-guest- tests/unit/steam-record- tests/unit/volcanic-fire-rename-migration` 484 passed,
no new scoped lint issues. The restart probes preserve 0.2 and L on
both copies with disposable Map profiles and simulated Steam IPC.
Independent actions in a binding map still overwrite one another.
Next resolve those merges and test the 800 ms resync delay boundary.

**06:32** Verified `c783360`. The 33fd09a scratch soak (562.85 s)
passed 17 controls plus 50 sessions, 117 matches, 151,645 drop attempts,
628,098 applied inputs, 11,739 attacks and 50,586 target rows. Dropped
106,223 packets, duplicated 42,413, reordered 113,072. All 530 results
agreed, no missing rematches, illegal transitions, decode failures or
players frozen on finish. Fourteen timers at cleanup, zero after +20s.
Recovery starts fell 5,626 to 3,088 (−2,538, −45.1%) vs 6bee032 with
the same seeds and profiles. Completed 3,085 with zero retry exhaustion.
The trajectories and message counts changed, no per-frame speed claim.

P1. Whole-map edit tracking replaced independent controls on another
device. Reproduced on keyboard and controller in `taskset -c 0 node ../scratch/review-save2/settings.mjs "$PWD"`.
Track changed actions in the local profile, combine them with current
remote choices after layout migration and keep explicit local choices
when two actions claim the same key. Old whole-layout edits still work.
All eight new tests red on c783360. Now 105 passed via `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/settings-persistence-lifecycle tests/unit/steam-cloud-settings-coalescing tests/unit/steam-cloud-first-read`.
492 passed with `taskset -c 0,1 npx vitest run tests/unit/settings- tests/unit/steam-cloud- tests/unit/controller- tests/unit/keyboard- tests/unit/gamepad- tests/unit/desktop- tests/unit/packaged- tests/unit/*binding* --maxWorkers=2 tests/unit/steam-guest- tests/unit/steam-record- tests/unit/volcanic-fire-rename-migration`.
Boundary check passed, no lint increase. After restart both devices
show Left K + Right L, and pad buttons 4 + 5. Next address the stalled
recovery window and a second seat waiting behind a duplicate READY.

**06:34** Verified `73e47d0`. P1. On a 1,200 ms peer uplink,
a repeated PREPARE got a second READY while the first transfer awaited
its final receipt. The already busy seat went back to the front, and
drainFfaPendingResyncs stopped before another player could recover.
Two new cases failed on the last checkout. In a separate eight-player
observer replay 27/117 active transfers requeued the same token.
Ignore READY only for an active transfer with that player and request.
Skip busy seats when draining and preserve genuine new requests.
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-round-recovery.test.js tests/unit/ffa-join-syncpoint.test.js tests/unit/ffa-resync-transfer.test.js tests/unit/ffa-resync- tests/unit/ffa-download-` 142 passed including a prompt move by the fast
peer before the slow one finishes. tsc and scoped lint passed.
Next address ACKs that arrive just after the last chunk retry.

**06:35** Verified `90d2d20`. P1. Seven-chunk burst-delay replay
in scratch soak-delta case 7 caught a 20,208 ms stall. The first
four ACKs arrived 196 ms after host abort. Three deterministic
cases failed locally with `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-round-recovery.test.js tests/unit/ffa-join-syncpoint.test.js tests/unit/ffa-resync-transfer.test.js tests/unit/ffa-resync- tests/unit/ffa-download- -t 'multi-window|backs off on a live'`.
Keep the same live transfer and input token, space retries at one,
two then three base intervals (300/600/900 ms by default). Still
at most five sends, a dead peer's window expires at 3.6 s. Passive
downloads unchanged. All 145 related checks pass, scoped lint clean.

Eight-seat loopback `(cd ../scratch/garbage-race && VERSION=new WIDE=1 CHUNK=16384 SEATS=8 DROPS=21 DELAYS=200,350,550,700,800,960,1200 DEADLINE=10000 ./run.sh ack-wide.test.js)` (new points to the
working tree), fake timers, seed source 5630, 21 drops each, five
16 KiB chunks including a short tail, four at a time. Before/after
on the four passing 200–700 ms one-way cases, 70→50 sends and
1,372,274→980,203 JSON chunk characters (−392,071 or −28.57%,
excludes envelope and native transport). Identical time frozen.
At 800/960/1,200 ms each way, three peers still stuck at 10 s before,
all now recovered in 3,212/3,852/4,812 ms of frozen time and accepted
the next move. Next repeat the broader soak on frozen code, review
any residual stalls and return to mode transitions and audio.

**06:39** Verified `5877c25`. Frozen 33fd09a suite completed at
32,242 passed, three skipped, no failures in 1,077.26 s (1,694 files).
In the extra unscaled eight-seat burst case the longest freeze fell
from 20,208 to 1,984 ms on 5877c25. All eight results agreed.
The 50-session run in scratch/soak25 started 06:35 CPU 1.
Timed cohorts v22→v24 across 1,118.02 peer-minutes each spent
1,912.896→1,084.848 s frozen (−43.3%). Final placement gap above
one fell from four to one among 233 peer results.

P1. `taskset -c 0 node ../scratch/campaign-review/finish-real.mjs "$PWD"` on orb 32 with the orb 2 setup,
17 prior chains and a real upright I clear, plus `taskset -c 0 node ../scratch/campaign-review/lap-clock.mjs "$PWD"`.
Exiting during physics fenced off the second wave of an already
earned lap, saving one star instead of two, despite 1,380 points and
two physical lines. Survival orbs 39 and 58 counted 500 ms of drain
toward a second star. Capture elapsed time before the first await,
let only the pending physics promise finish updating wave metrics,
then seal it. No further spawning, presentation or late callbacks.
Three red cases now pass. 18 chains, two stars on both exits.
Survival stays 179.75/119.75 s and one star with either delay.
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/odyssey-gameplay-objectives.test.js tests/unit/odyssey-level-session-lifecycle.test.js tests/unit/odyssey-deferred-finish.test.js tests/unit/odyssey-retry-cancellation.test.js` 83 passed, `taskset -c 2,3 npx vitest run --maxWorkers=2 tests/unit/odyssey-{gameplay*,level-session*,deferred-finish*,retry*,outcome*,goal*,victory*,bot*,modifier*,cascade*,charm*,objective*,fixed*,tide*,pause*,level-end*}.test.js` 405 passed, no new
scoped lint issues. Next fix a separate Finish immediately followed
by Stop losing the entire win, then a late-garbage overhang case.

**06:43** Verified `0d7b0c1`. P1. Exiting at Finish retired the
same attempt twice. The result screen correctly went away, but the
save was also cancelled after the lap flag fell. In
`taskset -c 0 node ../scratch/campaign-review/stop-win.mjs "$PWD"`, waits of 0–3 microtasks
lost the win, waits of 4–6 saved once. A later exit also let the
closed screen set the next map marker. Keep the pending result with
its attempt until exactly one of completion or stop claims it,
reserve it before notifying listeners, and check ownership again
after the receipt. The probe now saves once at all seven delays.
Five red regressions now green, including synchronous lap-end exit
and no-lap results. Unranked runs still write nothing.
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/odyssey-gameplay-objectives.test.js tests/unit/odyssey-level-session-lifecycle.test.js tests/unit/odyssey-deferred-finish.test.js tests/unit/odyssey-retry-cancellation.test.js` 89 passed,
`taskset -c 2,3 npx vitest run --maxWorkers=2 tests/unit/odyssey-{gameplay*,level-session*,deferred-finish*,retry*,outcome*,goal*,victory*,bot*,modifier*,cascade*,charm*,objective*,fixed*,tide*,pause*,level-end*}.test.js` 411 passed, both cascade and clock probes above
green, scoped eslint unchanged. Next verify the new six-player
overhang repro and preserve clear descents.

**06:46** Verified `c948fc2`. P1 regression in `33fd09a`.
At seed 1630 level 7, six seats, five rivals clear while P1
leaves a one-column ledge. With 224/288 ms delays the L fits at
peer y=8 and y=9, but a five-row lift blocks it at y=5, between
host and peer. Hard-drop landings y=4 vs 17. Candidate correction
had checked just the final two positions. Reject invalid heights
and require a clear path from the host. Five red checks green,
including malformed coordinates. The ledge goes through normal
authoritative recovery and agrees on the elimination. Moving the O
one column left retains the immediate correction. Eight-seat repro
also green. No obstructed paths among 1,277 prior samples.
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-attack-parity.test.js tests/unit/ffa-garbage-recovery.test.js tests/unit/online-session-round-recovery.test.js` 66 passed.
`(cd ../scratch/overhang-peer && VERSION=new AUDIT=1 MOTION=1 WARMUP=5000 SEATS=8 CLEANS=0 SUPPORT=2 DELAY=144 ./run.sh overhang.test.js overhang-regression.test.js overhang-control.test.js)` 3 passed.
`(cd ../scratch/garbage-race && VERSION=new KEY=1 ASSERT_KEYS=1 SHIFTS=0,80,112,144,176,208,240,272,304,320,336,352,368,384,400,432,480 ./run.sh keys.test.js)` 17 passed.
`taskset -c 2,3 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{multiplayer*,online-fixed*,online-game-type}.test.js` 1,287 passed.
Scoped eslint, `taskset -c 0 node scripts/architecture-fitness-check.mjs` and `taskset -c 1 node_modules/.bin/tsc --noEmit` passed.

`(cd ../scratch/soak25 && ./red.sh && ./replay.sh)` on `5877c25` ended 06:45 in 570 s.
17 controls and 50 simulated sessions, 117 matches, 530 results
agree, 151,997 attempts, 11,674 attacks, 2,920/2,920 recoveries,
zero stranded rematches or timers after cleanup. Timed v24→v25
1,084.848→1,002.800 frozen peer-seconds (−7.56%). Ending levels
agree for 233 peers. Two peers over one placement apart in natural
case 7 (+4, −3) under review. Next separate the expiry of each
recovery tap and rerun the input and full suites.

**06:48** Verified `84f4f0a`. P1. The first move in a recovery
expired a whole group. With a 320 ms reply, keys at 336/496 ms
and completion at 640 ms, the 144 ms old tap disappeared. Expire
each movement or turn separately at 200 ms and reclaim old slots
before applying the four-command cap. Two red tests now pass.
`taskset -c 1 npx vitest run --maxWorkers=1 tests/unit/online-session-round-recovery.test.js tests/unit/{ffa-resync*,online-fixed-input*}.test.js` 128 passed,
the previous 92-file multiplayer command 1,289 passed. Scoped
eslint and tsc clean. `(cd ../scratch/overhang-peer && VERSION=new ./run.sh taps.test.js tap-expiry-regression.test.js)`
7 passed, 496 ms tap now reaches both peers once.
`(cd ../scratch/overhang-peer && VERSION=new TAPS=64 CASES=3,4,7,13 MATCHES=1 MINUTES=2 NOCUT=1 OUT=tapNew ./run.sh natural.test.js)`
four seeded two-minute matches, 64 ms repeats during recovery.
Before, 26/127 candidate groups replayed nothing. After, 3/132.
All three changed piece after the tap and intentionally cleared
the old queue (P1 96→97, P5 76→77, P3 99→100). 2,353 synthetic
inputs in 181 recoveries, 284 turns and moves replayed, no drops,
order or fence errors. Different actions change subsequent game
states. Next freeze v26, run the full suite, and check a stalled
audio start and timeout recovery across clock changes.

**06:51** Verified `5feb94c`. Frozen v26 started at 06:48,
`(cd ../scratch/v26 && VITE_CACHE_DIR=/workspace/scratch/cache-v26-test taskset -c 2,3 npm test -- --maxWorkers=2)` and `(cd ../scratch/soak26 && ./red.sh && ./replay.sh)` running.
P0 stuck mode startup. `taskset -c 0 node ../scratch/audio-review/stuck.mjs "$PWD"`
with silent stub media held play indefinitely. Stop stayed unpaused,
selection stuck, modeStarted count 0 until the old promise settled.
Interrupt pending play immediately on replacement or teardown.
After 5 s without playback invalidate the request, notify once and
allow a later retry. Actual playback failures retain the normal
fallback. New selection now active and one modeStarted within the
150 ms probe, stop immediate, no resurrection on late settlement.
`node ../scratch/audio-review/pause.mjs "$PWD"` no longer restarts
music after an explicit pause during fade. Seven new red tests green
plus fade coverage. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/sound-manager-playback-readiness.test.js tests/unit/sound-manager-{performance-lifecycle,failed-load-retry,music-collection,device-change}.test.js` 63 passed.
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/{sound*,music*,*audio*,*music*,*mode-manager*,serenity-hub*,odyssey-chapter-music-follow,odyssey-music-context}.test.js` 302 passed. Scoped lint unchanged. Actual
media devices unverified. Next handle the confirmed Survivor KO
when a delayed hard drop crosses the host's automatic lock. Also
revisit immediate A→B→A selection during a fade.

**06:56** Verified `13dbcb3`. P0. A late hard drop could lock
two pieces in response to one tap and end Survivor incorrectly.
The peer locked O #10. At 128 ms the host had already locked it
by gravity, then dropped Z #11 and eliminated P1. Seed 1630 level
1, nine drops at column 4 every 304 ms, wait 2544 ms, tap once.
Both now alive on Z with 500 points. Add an optional placement to
variable-clock predicted inputs before simulation. During physics
the target is the next spawn. The host consumes and acknowledges
outdated stamps without touching a new piece. No protocol gate or
fixed-clock change. Older unstamped peers retain legacy behavior
including this risk. Adds 14 bytes at one digit, 17 at four, per
stamped JSON input. Updated the pinned packet test for the one new
field after inspecting its failure, retained exact comparison and
added an old-client case. The mixed batch test initially assumed
x=3 spawn for Z. The clean probe spawns at 4, now asserted, then
moves left to 3.
`(cd ../scratch/overhang-peer && VERSION=new SEED=1 LEVEL=7 DELAYS=0,16,32,48,64,80,96,112,128,144,160,224,288,320,400,480,544 ./run.sh drop-race.test.js)` v25→working
5/17→17/17 at level 7, with all 12 failures from 80 to 544 ms fixed.
`(cd ../scratch/overhang-peer && VERSION=new FENCE=checkout ./run.sh phase-probe.test.js)` 54/54.
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-placement.test.js tests/unit/{ffa-input-defer,ffa-input-batching,online-session-match-lifecycle,online-session-attack-parity,online-session-round-recovery,ffa-garbage-recovery}.test.js` 131 passed before adding
compatibility. `taskset -c 0 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{multiplayer*,online-fixed*,online-game-type}.test.js`
1,297 passed. Scoped lint unchanged, new test clean, architecture
and tsc passed. Next test a peer one spawn ahead under falling
latency. v26 full and soak still running.

**07:03** Verified `600d35c`. `(cd ../scratch/soak26 && ./red.sh && ./replay.sh)`
finished at 07:00 in 702.5 s, 17 controls and summary byte-for-byte
equal to v25 (`cmp ../scratch/soak{25,26}/summary.log`).
`(cd ../scratch/soak27 && ./red.sh && ./replay.sh)` CPU 1 started 06:57.
P1 inverse timing. Level 7 seed 1, drop at zero, outbound delay
128→32 ms at 320 ms, drop T at 1680 ms. The host dropped Z instead,
leaving it a piece and 50 points behind. A chain 48 ms apart
reached two pieces ahead. Hold validated early commands at the
host for their actual piece in order, outside the board, before
acknowledging. This keeps a recovery from skipping a queued action.
Bound to 20 per seat, four placements ahead and 500 ms. Never carry
across death, respawn, replacement, round change or promotion.
`(cd ../scratch/overhang-peer && VERSION=new FENCE=checkout PAUSE=48 LAST=32 FENCE_TRACE=1 ./run.sh inverse.test.js)`
and `(cd ../scratch/overhang-peer && VERSION=new FENCE=checkout PAUSE=48 LAST=32 CHAIN=3 SPACE=48 ./run.sh inverse.test.js)`
each 3/6→6/6. `(cd ../scratch/overhang-peer && VERSION=new FENCE=checkout ./run.sh phase-probe.test.js)` 54/54.
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-placement.test.js tests/unit/{ffa-input-defer,ffa-input-batching,online-session-match-lifecycle,online-session-attack-parity,online-session-round-recovery,ffa-garbage-recovery}.test.js` 142 passed including recovery mid-hold.
93-file multiplayer pass before the last boundary cases, 1,299
tests. No new scoped lint, architecture and tsc passed. Next freeze
this state for comparison, check clock correction during recovery
and continue audio and mode lifecycle work.

**07:07** Verified `3440751`. P1. An hour backward with a lost
READY left an active barrier after 26 s. A clock step also blocked
the next request or expired an in-flight completion. Use the local
monotonic clock for recovery deadlines, request cooldowns, transfers
and download exclusions. Keep wall time in wire metadata. Zero is
a real start time. Move the old boundary tests to their new clock.
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-round-recovery.test.js -t 'clock adjustment'` control passed and three failures fixed.
`taskset -c 3 npx vitest run --maxWorkers=1 tests/unit/{online-session-round-recovery,online-session-clock-adjustment,ffa-download-join,ffa-resync*,ffa-desync*,ffa-clock-warp-recovery,steam-networking-resync-request}.test.js` 182 passed.
93-file multiplayer command 1,312 passed. No new scoped lint,
architecture and tsc passed.
v26 full suite completed 1,096.10 s, 32,287 passed, three skipped
and one failure. My cloud preferences extraction moved a key list
out of the file scanned by reduce-flashing.test.js. Verify the
actual exported payload. v27 soak finished 590.5 s, 530 results
agree, 152,253 attempts, 3,124/3,126 recoveries, no exhaustion or
residual timers. Investigate the two interrupted transfers.
`(cd ../scratch/soak28 && ./red.sh && ./replay.sh)` CPU 1 started 07:07.
Next fix confirmed recovery starvation after a future input expires,
verify the cloud export and investigate predicted locks after top-out.

**07:09** Verified `698bc14`. P0 regression in `3440751`.
After a delay spike a command expiring could leave the peer so far
ahead that the same-piece check never matched. Seed 1 level 5,
576→16 ms lag, three drops at 224 ms. Four commands acknowledged
with host #3 and peer #6. Request a fenced recovery on a live
expiry or overrun, sharing the existing cooldown and never stacking
barriers. The 448 ms control still recovers without a freeze.
`(cd ../scratch/overhang-peer && VERSION=new ./run.sh expiry-regression.test.js)` failing case covered in
online-session-placement including a fresh move and drop.
`(cd ../scratch/overhang-peer && VERSION=new ./run.sh expiry-train.test.js)` 10/16→16/16.
With six taps both now at #4/150 when settled, #9/400 six seconds
later. The host discards expired commands, so a correction can undo
predicted locks. `taskset -c 2,3 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{multiplayer*,online-fixed*,online-game-type}.test.js` 1,315 passed.
Scoped eslint clean. v27 missing completions are in natural-13
(one sync_stopped) and natural-10 (no abort reason captured).
Neither retained a transfer or timer after cleanup. Next repair the
cloud test, verify that blocked spawns stay retired through late
frames and follow up on the second transfer.

**07:12** Verified `a4bb718`. v26 full run (5feb94c)
32,287 passed, 3 skipped, one failure in 1,694 files, 1,096.10 s.
The settings list moved in `c783360` and reduce-flashing still
searched the old file. Reproduced with `taskset -c 3 npx vitest run --maxWorkers=1 tests/unit/reduce-flashing.test.js`
(92/93). Now exercise both switches independently through default,
write, reload and the real cloud payload builder using disposable
storage. Initial fixture lacked dispatchEvent, corrected.
93/93 and `taskset -c 2,3 npx vitest run tests/unit/settings- tests/unit/steam-cloud- tests/unit/controller- tests/unit/keyboard- tests/unit/gamepad- tests/unit/desktop- tests/unit/packaged- tests/unit/*binding* --maxWorkers=2 tests/unit/reduce-flashing.test.js tests/unit/cloud- tests/unit/theme-collection-cloud` 595/595. No added lint errors or
warnings. Cloud payload only, no Steam service. Next test delayed
elimination and incorrect local top-outs, then repeat the suite.

**07:14** Verified `3d23b00`. P1 blocked spawn. A delayed
playing frame cleared the local game-over flag on a blocked piece
before host elimination. The peer could lock it again. Level 5,
seed 1630, 11 central hard drops spaced 144 ms, 160 ms host delay
gave 600 points and 12 locks on the peer vs 550 and 11 on host.
Preserve the stopped prediction, reject inputs on that piece, and
use the three-frame recovery if the host has acknowledged the
inputs and can play that turn or a later one. Ignore snapshots
before the last respawn. Death and respawn stay host-owned.
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-placement.test.js -t 'blocked local'` 1/3→3/3 including a falsely predicted top-out
and a real respawn. `(cd ../scratch/overhang-peer && VERSION=new ./run.sh topout.test.js)` levels 1,5,7 × outbound
0/64/128/192/240/336 × return 0/160 ms, 3/36→36/36. 19 cases with surplus
placements (1–4 each) across 36 cases before, zero cases now.
`taskset -c 2,3 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{multiplayer*,online-fixed*,online-game-type}.test.js` 1,318 passed, then 163 focused after fixing
a lint shadow. No new scoped issues, tsc --noEmit and architecture
passed. Independent trace found natural-10's passive snapshot to a
dead player began 131 ms before results. The host retired it at
results, the peer applied both chunks and the ACK arrived after
teardown. No leaked barrier. Next freeze this revision, run the
suite and session matrix, then verify audio transitions.

**07:16** Verified `1fa7b50`. Detached full rerun v29
started at 07:14 (`(cd ../scratch/v29 && VITE_CACHE_DIR=/workspace/scratch/cache-v29-test taskset -c 2,3 npm test -- --maxWorkers=2)`).
P2 music selection. `taskset -c 0 node ../scratch/audio-review/switch.mjs "$PWD"`
in a media stub, immediately and during fade, returning A→B→A
left B playing with A selected. The skip for already audible tracks
left the queued switch alive. Invalidate the obsolete request and
restore the active volume, keeping the playback position. Four
new failures under `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/sound-manager-playback-readiness.test.js tests/unit/sound-manager-{performance-lifecycle,failed-load-retry,music-collection,device-change}.test.js`, now `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/{sound*,music*,*audio*,*music*,*mode-manager*,serenity-hub*,odyssey-chapter-music-follow,odyssey-music-context}.test.js`
306 passed including Web Audio, element fallback and silent
selection. Both stub cases keep A with zero new play() calls.
No added lint issues. Next run v29 session matrix and verify gain
continuity, late track endings and rest. Separate read-only check
of quota and cloud recovery underway.

**07:18** Verified `a09fcd9`. v28 `(cd ../scratch/soak28 && ./red.sh && ./replay.sh)`
9 controls plus 50 scenarios / 117 matches, 152,256 attempts,
11,771 routed attacks, 50,492 rows, 2,482 deaths, 530/530
final reports agree. No frozen finishes or timers after drain.
3,043 transfer starts and 3,042 completions, sole exception the
passive natural-10 retirement above. v29 rerun in progress.
P1 settings loss. Fail the first live profile write during
cloud adoption and 0.2 + moveRight 'l' became the older 0.4 +
ArrowRight even after retry. The silent save absorbed both
categories. Defer applying either document if a flush leaves
dirty keys or blocked storage, preserving queued retries when a
remote copy changed. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js -t 'unavailable profile writes'` 0/3→3/3. With
`taskset -c 0 node ../scratch/save-integrity/quota.mjs "$PWD"`, four edit sets × five failure patterns,
all three copies retained the edit after recovery in 5/20 before,
20/20 now. `taskset -c 0 node_modules/.bin/vitest run tests/unit/steam- tests/unit/odyssey-save- tests/unit/theme-collection-cloud tests/unit/score- tests/unit/local-score-save tests/unit/high-score --maxWorkers=1 tests/unit/settings- tests/unit/reduce-flashing` 943 passed, no added lint issues.
Disposable storage and simulated Steam only. Next capture the real
false top-out sequence and verify gain after device changes.

**07:19** Verified `8333187`. Real wrong top-out on seed 1630,
level 1. With 96/128 ms outbound delay a Z moves to x3 on the peer
while the host locks at x1, so the peer thinks the L cannot spawn.
`(cd ../scratch/overhang-peer && VERSION=28 ./run.sh false-restore-regression.test.js)` 0/2. With `1fa7b50` both reject a stray drop,
restore the L within 400 ms and land the next drop at column 7 for
600 points and no deaths. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/online-session-placement.test.js tests/unit/{ffa-input-defer,ffa-input-batching,online-session-match-lifecycle,online-session-attack-parity,online-session-round-recovery,ffa-garbage-recovery}.test.js` 154 passed, focused
5/5 after wrapping a long assertion, test lint clean. Added as a
real input counterpart to the synthetic blocked-flag test.
Next address a stale preference replay after a failed disk write
during cloud import or acknowledgment.

**07:21** Verified `a5b10eb`. P1 stale cloud import replay.
`taskset -c 0 node ../scratch/save-integrity/two-devices.mjs "$PWD"` first failed silent profile write made a
download of 0.2 into a local edit that overwrote the next device's
0.8 after restart. Publish imported settings only after persisting
them. On failure restore the previous settings and binding
normalization, leave the document unreconciled and preserve retry
ownership. No transient UI change or queued stale edit. Settings
and keybind failures reproduced in `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js tests/unit/steam-cloud-first-read.test.js tests/unit/settings-persistence-lifecycle.test.js` (108/110).
`taskset -c 0 node_modules/.bin/vitest run tests/unit/steam- tests/unit/odyssey-save- tests/unit/theme-collection-cloud tests/unit/score- tests/unit/local-score-save tests/unit/high-score --maxWorkers=1 tests/unit/settings- tests/unit/reduce-flashing` 945 passed. After lint fixes 143/143 with
the focused command plus tests/unit/steam-cloud-lifetime and
tests/unit/steam-cloud-records-sync. Architecture passed, scoped
lint unchanged. The import and two clean controls now retain 0.8.
Next resolve two other failures when a successful upload's local
acknowledgment is only partially written.

**07:24** Verified `e4f3564`. P1 acknowledgment replay.
`taskset -c 0 node ../scratch/save-integrity/two-devices.mjs "$PWD"` now 5/5 keep the newer device's 0.8,
up from 2/5 before `e4f3564`. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js -t 'failed (ledger|profile)'` two red on
`e4f3564` when one key stayed unwritable until exit. The upload
list duplicated field ownership, so clearing only one copy could
replay the older choice. Keep profile-owned edits only in the
profile. When a write to that profile fails, keep one small receipt
of acknowledged keys scoped to that saved revision. No values in
the receipt or metadata in Cloud. Another edit gets a new revision.
A device that cannot write either record can still retry an older
choice after restart. `taskset -c 0 node_modules/.bin/vitest run tests/unit/steam- tests/unit/odyssey-save- tests/unit/theme-collection-cloud tests/unit/score- tests/unit/local-score-save tests/unit/high-score --maxWorkers=1 tests/unit/settings- tests/unit/reduce-flashing` 947 passed, then
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js tests/unit/steam-cloud-first-read.test.js tests/unit/settings-persistence-lifecycle.test.js tests/unit/steam-cloud-write-ownership.test.js tests/unit/steam-cloud-lifetime`
143 passed including a later offline choice of the same value,
partial category confirmation and a damaged receipt. No new lint
issues. Music re-entry probe `taskset -c 0 node ../scratch/save-integrity/music-reentry.mjs "$PWD"`
also 3/4→4/4 after import ordering. Next resolve synchronous observer
saves and final online level agreement.

**07:26** Verified `f0a9b48`. P2. Suppression around the
entire settings import swallowed an independent synchronous local
save from an observer. Limit suppression to legacy adapters and
read edited fields again after notifying the UI. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js -t 'settings observer'`
0/2→2/2. `taskset -c 0 node ../scratch/save-integrity/ui-concurrent.mjs "$PWD"` 200/208→208/208 immediately,
208/208 on restart. The original v29 snapshot scored 182 and 196.
Includes immediate and delayed controls, settings and bindings,
startup and refresh with and without outstanding local edits.
`taskset -c 0 node_modules/.bin/vitest run tests/unit/steam- tests/unit/odyssey-save- tests/unit/theme-collection-cloud tests/unit/score- tests/unit/local-score-save tests/unit/high-score --maxWorkers=1 tests/unit/settings- tests/unit/reduce-flashing` 951 passed. Scoped lint unchanged.
Next preserve an explicit remap during a transient profile outage.

**07:26** Verified `7dc8b30`. P1. If the profile was unreadable
and the player reassigned Right to J, the older Left=J could
claim it back during recovery. Give remapped actions priority
when normalizing the recovered layout. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/settings-persistence-lifecycle.test.js -t "binding choices"`
and `taskset -c 0 node ../scratch/save-integrity/late-conflict.mjs "$PWD"` 1/6→6/6 across P1/P2 keyboard, pads
and Serenity, including simulated cloud copies. `taskset -c 0 npx vitest run tests/unit/settings- tests/unit/steam-cloud- tests/unit/controller- tests/unit/keyboard- tests/unit/gamepad- tests/unit/desktop- tests/unit/packaged- tests/unit/*binding* --maxWorkers=1 tests/unit/reduce-flashing.test.js tests/unit/cloud- tests/unit/theme-collection-cloud`
612 passed. No new lint issues. v29 `(cd ../scratch/soak29 && ./red.sh && ./replay.sh)` 576.66 s,
117 matches, 154,294 drops attempted, 636,173 applied inputs,
11,978 attacks, 51,146 rows, 2,469 deaths, 530/530 results agree.
103,982 drops, 42,482 duplicates and 112,205 reordered packets.
No frozen finishes, exhaustion, decode errors or residual timers
after drain. Checking five missing completions out of 3,079 starts.
Next verify unreadable profile acknowledgments and the level display.

**07:27** Verified `0816483`. P1 partial acknowledgment
follow-up. A failed profile read during confirmation also needs
the saved revision's receipt. An actual mismatch still leaves a
newer window's profile untouched. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js -t 'failed read acknowledgments|different window'` 1/2→2/2.
`taskset -c 0 node ../scratch/save-integrity/ack-matrix.mjs "$PWD"` 96/120→108/120 across live and quit,
fresh edits, settings and remaps. Both read failure groups fixed.
The 12 remaining cases cannot write the profile or its receipt
and have no newer local edit. An older upload can replay at the
next start in that situation. 152 passed via `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js tests/unit/steam-cloud-first-read.test.js tests/unit/settings-persistence-lifecycle.test.js tests/unit/steam-cloud-lifetime tests/unit/steam-cloud-write-ownership`,
no added lint issues. Next bound invalid random theme timers
and finish level correction.

**07:29** Verified `bd51b7e`. `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/random-theme-rotation tests/unit/theme-manager tests/unit/theme-unlock-enforcement tests/unit/settings- tests/unit/steam-cloud- tests/unit/main-settings tests/unit/theme-music tests/unit/theme-transition`
caught a test regression from `e4f3564` (409/410). An isolated
music ownership test invoked _applySettings on a plain object
without the new commit helper. Give its existing adapter fixture
the real sync prototype and keep all ownership and silent
write assertions. 410/410 including the timer changes tested in
the working tree. Fixture lint clean. Next commit timer fix.

**07:29** Verified `f0ffef8`. P1 excessive theme loads.
`taskset -c 0 node ../scratch/save-integrity/theme-interval.mjs "$PWD"` showed 98–102 calls to the switch stub
in 110 ms per malformed interval (1e-20, 1e10 or '0.001' seconds)
from either profile source. Node made the delay 1 ms. Share the
10–300 second range between loading, editing and scheduling,
using 60 seconds for invalid values. All 12 paths now make zero
early calls. 10 s and 120 s unchanged. `taskset -c 1 npx vitest run --maxWorkers=1 tests/unit/random-theme-rotation.test.js` 8/15
before, 15/15 in 410 related passes after. Includes first tick
timing and in-range fractions. No added lint issues. Timing
evidence uses real Node timers, no draw calls. Next reconcile
the final level and check repeated profile recovery.

**07:32** Verified `9bffe44`. P2. Results could precede a
15th-line clear or fly for 160 ms while the peer predicted
another lock and a blocked spawn. Scores reconciled but level
2 vs 1, progress 15 vs 1 and gravity 320 vs 720 ms, or 12 vs 11
pieces and an erroneous game-over flag, persisted on the finished
board. Report optional host placement, level and progress and
apply the match rule and alive status on finish. No grid transfer.
`taskset -c 1 npx vitest run --maxWorkers=1 tests/unit/online-session-placement.test.js -t 'keeps the host level|retires an extra local'` 1/3→3/3. First related run 1,353 passed and
one expected rule fingerprint change. Updated the pin for frag-tracker.
Keep compatibility 17, older packets still work, no gameplay change.
`taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js tests/unit/{multiplayer*,online-fixed*,online-game-type}.test.js tests/unit/online-results tests/unit/online-steam-stats tests/unit/team- tests/unit/match-level` 1,356 passed, 12 policy and compatibility
checks repeated after lint formatting. No new lint issues.
No lingering sessions in v29. Three active recoveries retired
at results, two passive ones cleared. Two partial transfers in
endurance-4 cancelled on result. Next protect independent settings
during disk recovery and debounced slider writes.

**07:33** Verified `3fc4297`. Frozen v29
(`1fa7b50`, command above) 32,325 passed, 3 skipped,
1,695 files, 1,100.71 s. P1 remap recovery follow-up.
If the player's explicit choice already matched the old disk,
the upload missed it. A fallback for a displaced action could
also obscure an independent remote choice. Keep a comparison
baseline for the recovered edits separate from the durable
snapshot until the next successful save. Compare explicit
actions against what the player saw, and automatically repaired
ones against their new assignments. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js tests/unit/steam-cloud-first-read.test.js tests/unit/settings-persistence-lifecycle.test.js -t 'explicit choices on recovery'` 0/3→3/3.
`taskset -c 0 node ../scratch/save-integrity/late-matrix.mjs "$PWD"` all 2,418 deliberately conflicting
keyboard, pad and Serenity combinations now preserve both
choices. 2,196 lost remote actions and 222 lost local actions
before. `taskset -c 0,1 npx vitest run tests/unit/settings- tests/unit/steam-cloud- tests/unit/controller- tests/unit/keyboard- tests/unit/gamepad- tests/unit/desktop- tests/unit/packaged- tests/unit/*binding* --maxWorkers=2 tests/unit/reduce-flashing.test.js tests/unit/cloud- tests/unit/theme-collection-cloud` 616 passed,
lint unchanged. Next isolate live slider previews from uploads.

**07:34** Verified `ed7ba81`. P1 volume changed after restart.
`taskset -c 0 node ../scratch/save-integrity/slider-real.mjs "$PWD"` used a real DAS save then started dragging
music volume 40→10 at 1,440 ms, held through the 1,500 ms upload
and released back at 40 around 1,562 ms. The upload included
the live preview. Disk stayed 40 but simulated Cloud and restart
were 10. Export settled settings and bindings for queued uploads
and retries. Leave ordinary exports live. Now 40 throughout except
the requested preview. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js tests/unit/steam-cloud-first-read.test.js tests/unit/settings-persistence-lifecycle.test.js -t 'live slider drag'` 0/2→2/2 and
`taskset -c 0 node ../scratch/save-integrity/slider-leak.mjs "$PWD"` 4/6→6/6 on restart. All 208 concurrent
cases still pass. `taskset -c 1,2 node_modules/.bin/vitest run tests/unit/steam- tests/unit/odyssey-save- tests/unit/theme-collection-cloud tests/unit/score- tests/unit/local-score-save tests/unit/high-score --maxWorkers=2 tests/unit/settings- tests/unit/reduce-flashing` 963 passed. No added lint
issues. Next align the flashing protection and UI for malformed
profiles, then retest audio gain and run another full snapshot.

**07:35** Verified `80e419c`. P1 accessibility on malformed
profiles. Truthy non-booleans checked Reduce flashing but
effects still used 1 instead of 0.08. Normalize both visual
switches from booleans, 0/1 and their string forms and keep the
previous setting on unreadable values. `taskset -c 0 node ../scratch/save-integrity/flash-ui.mjs "$PWD"`
8/18→18/18 agree. `taskset -c 3 npx vitest run --maxWorkers=1 tests/unit/reduce-flashing.test.js -t 'normalizes|malformed cloud'` seven red before,
all pass in `taskset -c 0,1 npx vitest run --maxWorkers=2 tests/unit/random-theme-rotation tests/unit/theme-manager tests/unit/theme-unlock-enforcement tests/unit/settings- tests/unit/steam-cloud- tests/unit/main-settings tests/unit/theme-music tests/unit/theme-transition tests/unit/reduce-flashing tests/unit/reduced-motion tests/unit/*photosens* tests/unit/*motion*` (610). Lint unchanged.
Separate five-device stress on 80e419c,
`for seed in 73342 329967 1107721; do STEPS=2000 DEVICES=5 SEED=$seed taskset -c 4 node ../save-integrity/roundtrip.mjs "$PWD"; done`, 6,000 cycles, 17,912 choices,
3,503 one-shot faults including 1,185 blocked initial reads,
1,191 temporarily disabled sessions, 2,946 logged warnings
or errors with injected faults and zero final mismatches
across 32 fields. Disposable mock only. Next check playback gain,
device hotplug and track completion.

**07:38** Verified `43293ff`. P2 audio gain. The analyser
attached after first play left the media element and Web Audio
both attenuating. Reconnect could also reuse stale gain or
disconnect the only speaker path. Transfer the live level when
the graph changes, preserve ramps and keep the direct path if
wiring fails. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/sound-manager-device-change.test.js` six red. `taskset -c 0,3 npx vitest run --maxWorkers=2 tests/unit/{sound*,music*,*audio*,*music*,*mode-manager*,serenity-hub*,odyssey-chapter-music-follow,odyssey-music-context}.test.js`
314 passed after including a ramp ending during detachment.
`taskset -c 0 node ../scratch/audio-review/gain.mjs "$PWD"` simulated device change edits at 30%
yielded 15%→30% signal. No new lint issues.

Chromium 156 muted calibration noise, five RMS windows on 4,096
samples every 60 ms, relative to unity in the same run, three
runs each. Vite frozen v30 port 5178 vs working tree 5173.
`(for port in 5178 5173 5173 5178 5178 5173; do taskset -c 2,3 timeout 35 node ../scratch/browser-gain.cjs "$port" || exit 1; done)` median ratios for 20%, 50%, 80%
0.0405→0.2018, 0.2565→0.4980, 0.6430→0.7839. 50% ranges
0.2521–0.2591 vs 0.4976–0.4985. Unity varied 0.932–0.988
with the sample windows. No page errors. Graph measurement,
no physical speaker, loudness or device hardware claim. Next
protect concurrent independent controls during a binding upload,
then verify end events and wake from rest.

**07:42** Verified `d28d883`. P1. While a Left binding was uploading,
a newer Right edit prevented acknowledgment of Left. A later upload
could replace another device's newer Left even after a restart. Track
individual binding revisions and let a partial receipt clear only
confirmed actions, including after a locked profile write. A deliberate
change away and back keeps its newer revision. `taskset -c 0 node ../scratch/save-integrity/slot-ack.mjs "$PWD"`
8/12 → 12/12, `taskset -c 0 node ../scratch/save-integrity/slot-ack-matrix.mjs "$PWD"` 640/2,560 →
2,560/2,560 across eight timing points, eight layouts, retries and
reloads. `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js tests/unit/steam-cloud-first-read.test.js tests/unit/settings-persistence-lifecycle.test.js -t 'acknowledgment for one binding'` initially 1/2. Afterward
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js tests/unit/steam-cloud-first-read.test.js tests/unit/settings-persistence-lifecycle.test.js tests/unit/steam-cloud-write-ownership.test.js`
143 passed including locked receipt and repeat selection.
`taskset -c 1,2 node_modules/.bin/vitest run tests/unit/steam- tests/unit/odyssey-save- tests/unit/theme-collection-cloud tests/unit/score- tests/unit/local-score-save tests/unit/high-score --maxWorkers=2 tests/unit/settings- tests/unit/reduce-flashing` 972 passed. Scoped ESLint against v30
unchanged at 14 errors and 20 warnings. Local mock storage only.
Independent v29 check `../scratch/soak-delta/placement-checks.sh verified`
750 passed including all 570 eligible buffered taps. Replaying the
seven affected scenarios through the final standings patch agreed
on all legacy fields across 18 matches. Next reproduce desktop
adaptive scale persistence during a slider change and a stale theme
catalog during a preference upload.

**07:43** Verified `c28bde3`. P1. Persisting a stable desktop render
scale (also the packaged first-run defaults) silently cleared a volume
or DAS edit mid-drag or after a failed write. The settings manager
now joins the pending debounce, or retries a failed edit with its event.
An isolated automatic adjustment stays silent. `taskset -c 4 node ../scratch/save-integrity/policy-slider.mjs "$PWD"`
6/12 → 12/12 through restarted profiles, actual policy tick with
simulated desktop. `taskset -c 0 node_modules/.bin/vitest run tests/unit/settings-persistence-lifecycle.test.js -t 'automatic|resolution'` 1/3 → 3/3.
`taskset -c 0,2 npx vitest run --maxWorkers=2 tests/unit/{desktop*,main*,settings*,steam-cloud*,performance*,theme-music*}.test.js` 400 passed. Scoped lint unchanged 30 errors /
32 warnings, `taskset -c 0 node scripts/architecture-fitness-check.mjs` passed. Independent save stress
repeated on c28bde3 with 6,000 five-device cycles, 17,912 edits,
3,503 injected faults and no final mismatches. Next protect stored
theme and music selection while waiting for unlocks to arrive.

**07:45** Verified `9aaff6c`. P2. An automatic local Forest fallback
could overwrite another device's newly selected world and song if
preferences arrived before the unlocks. Keep the last confirmed account
choices on unrelated uploads. Retry local adoption through normal
ownership checks when grants catch up even with an unchanged settings
hash. Clean startup repair is silent. `taskset -c 4 node ../scratch/save-integrity/stale-collection.mjs "$PWD"`
12/18 → 18/18, `taskset -c 4 node ../scratch/save-integrity/startup-collection.mjs "$PWD"` 12/16 → 16/16.
`taskset -c 0 node_modules/.bin/vitest run tests/unit/steam-cloud-settings-coalescing.test.js -t 'waiting for a collection'` 1/3 → 3/3 and added an explicit edit control.
`taskset -c 1,2 node_modules/.bin/vitest run tests/unit/steam- tests/unit/odyssey-save- tests/unit/theme-collection-cloud tests/unit/score- tests/unit/local-score-save tests/unit/high-score --maxWorkers=2 tests/unit/settings- tests/unit/reduce-flashing tests/unit/theme-collection- tests/unit/theme-music- tests/unit/development-collection- tests/unit/main-` 1,130 passed, `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js tests/unit/steam-cloud-first-read.test.js tests/unit/settings-persistence-lifecycle.test.js` 138
passed after formatting. Scoped ESLint unchanged 14 errors / 16 warnings.
Next preserve unsent old-format remaps through upgrade.

v30 at `43293ff` ran `(cd ../scratch/soak30 && ./red.sh && ./replay.sh)` then
`(cd ../scratch/soak-delta && node end-summary.cjs 30)`. 50 deterministic simulated scenarios, 117 matches
including 67 rematches and two one-hour simulated games. All 530 result
views agreed with 154,294 drops, 636,173 inputs applied, 11,978 attacks,
51,146 targeted rows, 103,982 drops of packets, 42,482 duplicates and
112,205 reorderings. 3,074/3,079 transfer receipts (same five teardown
cases as v29). No frozen players, leftover timers or result metadata
disagreements. At cutoff 68 predicted final grids and 37 input sequence
positions still differ. Separate from the verified standings.

**07:46** Verified `0a64073`. P1 upgrade regression. The previous
release recorded pending bindings only as entire layouts. Remapping
a second action before the first sync replaced the old upload marker
and lost prior offline edits. Preserve the original layout claim until
its document is confirmed, then resume per-action merging.
`taskset -c 0 node ../scratch/save-integrity/upgrade.mjs "$PWD"` loads the two actual adapters from starting Git
with current dependencies and disposable storage. 16/64 → 64/64 across
eight layouts, offline, restarts and read recovery. Same result with
`taskset -c 4 node ../scratch/save-integrity/legacy-ledger.mjs "$PWD"`. `taskset -c 0 node_modules/.bin/vitest run tests/unit/steam-cloud-settings-coalescing.test.js -t 'upgrading with a whole'` 0/3 before,
all passed in `taskset -c 1,2 node_modules/.bin/vitest run tests/unit/steam- tests/unit/odyssey-save- tests/unit/theme-collection-cloud tests/unit/score- tests/unit/local-score-save tests/unit/high-score --maxWorkers=2 tests/unit/settings- tests/unit/reduce-flashing tests/unit/theme-collection- tests/unit/theme-music- tests/unit/development-collection- tests/unit/main-` (1,133 passed).
`taskset -c 0 node ../scratch/save-integrity/slot-ack-matrix.mjs "$PWD"` still 2,560/2,560, scoped ESLint unchanged.
Next check unsent selections during a damaged collection recovery.

**07:48** Verified `48622ce`. P2. A pending song or world selected
before quitting could still be lost if local grants were later missing.
Save the two pending selections with their values, read older Boolean
markers and keep the playable fallback separate. Locally unavailable
music and worlds remain gated. `taskset -c 0 node ../scratch/save-integrity/pending-collection.mjs "$PWD"`
20/32 → 32/32, startup and stale cases 16/16 and 18/18. Further
`taskset -c 0 node ../scratch/save-integrity/pending-collection-matrix.mjs "$PWD"` 216/216 including three offline restarts,
newer choices and recovery. `taskset -c 0 node_modules/.bin/vitest run tests/unit/steam-cloud-settings-coalescing.test.js -t 'collection refresh'` 2 failures before,
then 1,135 passed in the previous broad command, 155 passed with
`taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/steam-cloud-settings-coalescing.test.js tests/unit/steam-cloud-first-read.test.js tests/unit/settings-persistence-lifecycle.test.js tests/unit/steam-cloud-write-ownership.test.js`.
Scoped ESLint unchanged. Next protect upgrade acknowledgments when the
old upload list is locked. Then broad replay and audio transition probes.

**07:50** Verified `a446347`. P2. An upgrade upload succeeded while
the old upload list was locked, then restart could revive the whole
layout over a newer remote action. Store one receipt for that exact old
entry. Current actions still use the profile. `taskset -c 0 node ../scratch/save-integrity/legacy-ack-matrix.mjs "$PWD"`
1,040/1,280 → 1,280/1,280 including concurrent writes and retries.
`taskset -c 0 node_modules/.bin/vitest run tests/unit/steam-cloud-settings-coalescing.test.js -t 'upgraded remaps'` 1/2 → 2/2, 64/64 upgrade scenarios, 1,137
related tests passed, same scoped ESLint count. Persistent inability
to write all available receipts remains a limitation. Next freeze v31,
run all tests, and reproduce a missing winning drop on opponent boards
during the victory hold.

**07:56** Verified `37405c9`, frozen v31 passed `taskset -c 1 node_modules/.bin/tsc --noEmit`,
full suite `(cd ../scratch/v31 && VITE_CACHE_DIR=/workspace/scratch/cache-v31-test taskset -c 2,3 npm test -- --maxWorkers=2)` underway. P1 visible stale winning
board on a clean link. Seed 1630 FFA first to two lines, three seats
and a watcher, O at columns 0, 2, 6, 8 then 4. The last normal snapshot
predated the winning drop. `(cd ../scratch/paint && VERSION=checkout ./run.sh paint-win.test.js)` measured the actual
watch paint arguments at 1.3 s. Host showed rows 1023/1023 without a
piece, both guests and the spectator showed 975/975 and the O still at
(4,2). All four now show 1023/1023, no active piece. Includes a guest
win in tracked `taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/online-session-final-boards.test.js`, 2 failing → 8 passing with malformed
fallback and eight full mixed-colour blind boards. The host captures an
optional packed frame at the winning tick, before a deferred election.
Rendering bypasses stale interpolation and queued draws. No simulation,
record or per-frame traffic change. `taskset -c 1 node ../scratch/result-size.mjs`
measured the JSON field envelope at 413 bytes (3×2 rows), 2,017 (8×10)
and 18,069 (8×24, alternating colours, all hidden). Legacy consumers
can ignore it. `taskset -c 0,1 node_modules/.bin/vitest run --maxWorkers=2 tests/unit/online- tests/unit/ffa- tests/unit/frag- tests/unit/binary- tests/unit/opponent- tests/unit/round-delivery tests/unit/network- tests/unit/host-migration` first exposed six failures gating
live drawing on a HUD flag. Restricted to actual results. Then 1,199
passed including 70 focused. Type check, fitness and new-file lint
passed, existing lint counts unchanged. Next cover reordered spectator
respawns then repeat the network endurance checks.

**07:58** Verified `399835c`. Independent simulated
`(cd ../scratch/soak-delta && VERSION=checkout ./run.sh paint-finish-regression.test.js)`
0/7 on v30 → 7/7 with winning boards across clean, fixed delay, Wi-Fi
and lossy links and reversal of a predicted clear at the buzzer.
P1. Spectators could switch spotlight during respawn. A late delta from
the old life removed the new seat, or a cached snapshot presented it as
dead after the respawn. Keep the host roster intact. Draw the reliably
revived seat at its original position while excluding the stale sample
from interpolation. `(cd ../scratch/paint && VERSION=checkout ./run.sh spectate-reset.test.js)` 0/2 → 2/2 across
both orders with six 16 ms frames held, correct life and spotlight.
`taskset -c 0 node_modules/.bin/vitest run tests/unit/online-mp-render-frame-sync.test.js -t 'spectator seat'` 0/2 → 2/2, `taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/online-session-final-boards.test.js tests/unit/online-{mp-render-frame-sync,opponent-board-writer,match-endings,session-round-recovery}.test.js` 72 passed.
Existing scoped lint counts unchanged. Next freeze v32 and repeat the
network soak while testing stale media events and Serenity rest.

**07:59** Verified `76c18b4`, frozen v32 ran 17/17 initial controls
in `(cd ../scratch/soak32 && ./red.sh && ./replay.sh)`. Wider replay running, v31 full suite underway.
P2. A completion callback for a fading song skipped past the user's new
choice. A late callback after stop restarted playback. Check the source,
selection, end state and pause intent, cleared on a real play request.
`taskset -c 0 node ../scratch/audio-review/ended.mjs "$PWD"` 1/3 → 3/3 and `taskset -c 0 node_modules/.bin/vitest run tests/unit/sound-manager-playback-readiness.test.js -t 'completion'` four failures
before, `taskset -c 0 npx vitest run --maxWorkers=1 tests/unit/{sound*,music*,*audio*,*music*,*mode-manager*,serenity-hub*,odyssey-chapter-music-follow,odyssey-music-context}.test.js` 320 passed after including Odyssey's
authored music and resume. Scoped ESLint unchanged, one error and two
warnings. Stub media only. Next exercise Serenity rest and startup mute.

**08:00** Verified `5a93cd2`. P2. Serenity resumed music on wake even
when the player had paused it. Remember what the rest timer actually
interrupted. `taskset -c 0 node ../scratch/audio-review/rest-mode.mjs "$PWD"` paused case 1 unwanted play → 0,
playing case still resumes once. `taskset -c 0 node_modules/.bin/vitest run tests/unit/serenity-mode-keys.test.js -t 'through rest'` 3/5 → 5/5 including
pause during fade, early wake and quiet departure. `taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/serenity- tests/unit/sound-manager- tests/unit/odyssey-music-`
428 passed, scoped ESLint zero errors and one prior warning. Next test
an actual startup with saved zero volume and delayed renderer startup.
Independent watcher replay reported all 17 temporary roster removals
gone in 12 matches over 333,058 live samples. In the first 18 matches,
336/336 final displays matched host occupancy and pose.

**08:03** Verified `7be606a`. P1. The intro could start on full
volume before loading the profile behind Phaser. Bootstrap now reads
it first, including effects volume, and hands the same manager to the
app. A blocked read keeps the intro at zero until initialization can
retry. `taskset -c 0 node_modules/.bin/vitest run tests/unit/main-settings-and-results-wiring.test.js -t 'intro audio'` 0/3 → 3/3, `taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{startup*,main-*,sound-manager-*,*intro*,settings-*,desktop-*,theme-music*}.test.js`
490 passed, scoped lint unchanged. `taskset -c 0 timeout 110 node ../scratch/startup-audio.cjs 5173` Vite
development, headless Chromium 156, 640×360 Minimal 0.5, disposable
profile. Stubbed media play, muted browser, measured requested
element × gain before settings exposure, one run per case. Saved 0
without extra delay peaked 0.2933 → 0. With 1,400 ms extra on Phaser,
saved 0 peaked 0.9246 → 0. Saved 0.2 peaked 0.9408 → 0.1879 then
settled at 0.2. No page errors. Gain observations only. Next inspect
offscreen Phaser work across Infinity, Serenity and solo menu exits.

**08:07** Verified `391041f`. P2. Infinity cleared its scene pointer
before deactivation could stop the shared board. Serenity resumed that
scene for its theme without stopping it on exit. Stop the scene when
leaving the mode, preserving the results hold and checking ownership in
case the next game has taken over. `taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/infinity-result-lifecycle.test.js tests/unit/serenity-mode-keys.test.js -t 'hidden board'` 2/4 → 4/4.
`taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/infinity- tests/unit/serenity- tests/unit/game-mode- tests/unit/phaser- tests/unit/single-player-` 650 passed, scoped lint unchanged at 3 errors /
5 warnings. Private Chromium v32 `(cd ../scratch/mode32 && TO=380 ./transition.sh v32-before 5178)` confirmed
the active scene offscreen on all three Infinity exits with updates
on 16/16 observed Phaser menu frames and 34 GL draws. First attempt
from mode-soak blocked loopback port 5178. The mode32 copy permits
the two private Vite origins 5178 and 5173. Check stalled eighth
transition, release retained grid references and replay after changes.

**08:10** Verified `1b257d3`. P2 even after shutdown the base scene
held the last Infinity board through two rendering caches. Clear both
references at shutdown. `taskset -c 0 node_modules/.bin/vitest run tests/unit/phaser-core-presentation.test.js -t 'long grid'` failed before the fix.
`taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/phaser- tests/unit/infinity-result- tests/unit/serenity-mode- tests/unit/*board-scene* tests/unit/odyssey-board-` 263 passed after, scoped lint held at 32 errors and
3 warnings. Eighth mode entry finished after ~45 s. All nine completed
without exceptions. `(cd ../scratch/mode32 && node verify.cjs hidden v32-before)`
confirmed hidden updates on 16/16 observed main frames in Infinity,
1/1 in Serenity and zero in solo across nine 1.2 s samples. Repeat on HEAD.

**08:13** Verified `8582be4`. `(cd ../scratch/mode32 && TO=380 ./transition.sh v32-after 5173)`
and `(cd ../scratch/mode32 && node verify.cjs stopped v32-after)` passed.
Nine menu returns, zero hidden updates or draws in 24 Infinity / Serenity
and four solo main frames. Solo's ninth sample had no main frame and
still showed an active scene. The 6 s follow-up found it stopped
(status 8, no state, children or tweens). No exceptions, six placements
and three breathing toggles. These are work counts, not a speed estimate.

- P2 local effects. Two players, seed 20261227, T over a one-hole
  bottom row with a real Space drop. `(cd ../scratch/mode32 && SETUP=clear ROUND=3 ./sequence.sh v32-tint 5178 LL 2 && node verify.cjs tint v32-tint)`.
  In the first match the first clear of three new rounds read 1, 2, 3
  despite resetting lines. Cached visual callbacks kept old state after
  deactivation. Clear the map then and reset the tracker and effect
  counter only for a newly spawning board, including a single FFA return.
  `taskset -c 1 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/local-ffa-respawn.test.js tests/unit/local-multiplayer-loop-ownership.test.js` 49/51 → 51/51.
  `taskset -c 1 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/local- tests/unit/board-effect- tests/unit/combo-tracker tests/unit/*shared-effects*` 380 passed. Scoped lint unchanged 17 errors /
  11 warnings. Next check all six clears after and inspect compact online screens.

- `(cd ../scratch/v31 && VITE_CACHE_DIR=/workspace/scratch/cache-v31-test taskset -c 2,3 npm test -- --maxWorkers=2)` at `37405c9` passed 32,401 tests in 1,695 files,
  3 skipped, 1,254.82 s. `(cd ../scratch/soak32 && ./red.sh && ./replay.sh)` at `76c18b4`
  passed 17 controls, 50 scenarios / 117 matches including 67 rematches,
  530/530 result views agreed. `(cd ../scratch && node equal-soaks.cjs 30 32
  && cd soak-delta && node end-summary.cjs 32)` reproduced the v30 numbers,
  including five interrupted receipts at teardown, 68 owner prediction and
  37 sequence differences. Deep equality except board payload and generated
  ID, also on a separate two-match trace. The display fix leaves predictions
  intact. No frozen players, illegal outcomes or timers after teardown.
- v30 versus `76c18b4` in ../scratch/soak-delta, `taskset -c 4 bash
  screen-check.sh 30 checkout` (10 red then green), `VERSION=checkout taskset -c 4
  nice -n 8 ./run.sh look.test.js` (five passed), `bash eye-campaign.sh`,
  `bash confirm-final.sh && bash confirm-rest.sh && node screen-pair.cjs`.
  In 53 matches, 35 rematches, 254 result views, 209 observed renderers
  and 932 displayed boards, wrong occupancy fell 155 → 0 and wrong pose
  382 → 0. Final boards settled within 16 ms of receipt. Payload 240–1,192
  bytes (median 732). Roster drops 17 → 0. Simulated renderer arguments,
  no pixels or Steam. An in-play 1,408 ms stall under 8% WiFi loss followed
  three retransmissions. `VERSION=30 CASES=4 OBSERVE=P3 AT=302872 OUT=bursty
  taskset -c 4 nice -n 8 ./run.sh choppy.test.js && node burst-summary.cjs`.
  Keep transport risk open.

**08:16** Verified `80c7d4e`. `(cd ../scratch/mode32 && SETUP=clear ROUND=3 ./sequence.sh v32-reset 5173 LL 2 && node verify.cjs reset v32-reset)` passed.
All six first clears after 0 → 1, before 1 through 6 in sequence.
Two players per match, direct seeded round restarts after each clear,
real hard drops. After GC the tagged local player and match states
went from 3 to 0. Browser reports are private scratch files.

P2 an eight-player spectator got a seven-board layout from two count
caps. On 3840×1080 the last board wrapped to an unbudgeted second row.
Allow eight through both the HUD and layout solver. `taskset -c 1 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/online-versus-{hud,layout}.test.js`
37/39 → 39/39 with coverage through eight players.
`taskset -c 2,3 node_modules/.bin/vitest run --maxWorkers=2 tests/unit/online-versus- tests/unit/opponent-watch- tests/unit/keystone-ui- tests/unit/online-match-board tests/unit/play-rail tests/unit/local-versus-layout` 174 passed. Scoped ESLint unchanged at one warning.
Next address the short landscape crop, spectator stats and tray overlap.
`(cd ../scratch/browser-pair && CPUS=2,3 SWEEP=1 WATCH=1 SHOT=1 timeout 160 bash watch.sh 5178 peek-v32 > peek-v32.log 2>&1)` plus
`(cd ../scratch/browser-pair && node summary.cjs peek-v32)` used two
players and a watcher, private Chromium from 360×700 to 1280×720,
mock Steam, paused background, DPR 1. At 640×360 the host station ended at
411 and the spotlight canvas extended above and below its stage. At
800×480 the first-runs tray obscured 146 px of the match bar and
the spectator's own empty stats overflowed by 23 px.

**08:19** Verified `e00ea1d`. P1 the layout always returned at least
8 px per block even where the field above it left too little height.
Use adjacent columns there. In very short rooms fit smaller cells to
the available space. No changes to effects, simulation or quality.
`bash ../scratch/layout-sweep.sh` and `(cd ../scratch/v32 && bash ../layout-sweep.sh)`.
In 75,968 computed layouts (16 px steps from 320 to 1920 × 320 to
1080, long side ≥480, both tile sizes, 1–8 opponents), 5,156 stacked
and 3,504 centered height overruns → 0. Initial attempt had 79
oversized opponents, next had 30 empty grids. Corrected both.
`taskset -c 1 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/online-versus-{hud,layout}.test.js` six red cases, all 47 passed after extending
to 768×320 and 960×360. `taskset -c 2,3 node_modules/.bin/vitest run --maxWorkers=2 tests/unit/online-versus- tests/unit/opponent-watch- tests/unit/keystone-ui- tests/unit/online-match-board tests/unit/play-rail tests/unit/local-versus-layout` 182 passed.
Resolved formatting lint and reran scoped ESLint clean.
`(cd ../scratch/browser-pair && CPUS=2,3 SWEEP=1 WATCH=1 SHOT=1 timeout 160 bash wide.sh 5173 split-a > split-a.log 2>&1)` rematch and 12-size sweep passed with no
browser errors. At 640×360 the station bottom moved 411 → 345
and the spotlight fits. Next improve name, score and tray legibility.

Independent timed confirmation `(cd ../scratch/soak-delta && taskset
-c 4 bash winning-window.sh && taskset -c 4 node window-verify.cjs &&
VERSION=checkout taskset -c 4 nice -n 8 ./run.sh scene-window.test.js)`.
28 sessions, 73 matches including 45 rematches, both simulated hours,
306 outcomes agreed. All 1,468 visible grids matched at +1,600 and
+3,400 ms from the first post-end poll including the 68 divergent
owner predictions and all 14 affected winners. Graphics doubles passed
14,946 cells and 268 active / queue and shadow checks.

**08:22** Verified `8d32aca`. P2 retiring the spotlight left a 290 px
inline width on the reusable online card after resize, overwriting
both default sizing and a test width of 240 px. Release both observers
and restore the original width on replacement and disposal while
respecting a newer width. `taskset -c 2 node_modules/.bin/vitest run tests/unit/opponent-watch-hud-performance.test.js` 28/30 → 30/30 including
late disposal and re-registration. Previous layout regression command
185 passed including 120 stable frames without new reads. Reran after
fixing lint formatting. Scoped ESLint 23 → 21 errors, five warnings.
Next size the spectator panel to the actual online stage.

**08:23** Verified `3ddf301`. P2 the spectator panel inherited a
fixed global board width, its card was left-aligned, the empty local
stats rule won on specificity and the hint pointed left even with the
field above. Keep the panel between the field and rail, center its
card, give narrow headers two lines, hide player-only stats and use a
direction-independent prompt. `(cd ../scratch/browser-pair && CPUS=0,1,2,3 SWEEP=1 WATCH=1 SHOT=1 timeout 160 bash wide.sh 5173 focus-b > focus-b.log 2>&1)`
and `(cd ../scratch/browser-pair && node verify-screen.cjs focus-b)`.
50 host / spectator samples, 78 geometry violations in split-a → 0 in
focus-b. Includes idle and forced tray states, repeat 800×480, actual
rematch and screenshots at 360×568, 640×360 and 800×480. First check
at 46/50 samples rejected the incomplete capture. Completed run had
zero browser errors. The separate tray check with `peek` still found
17 bar overlaps. `taskset -c 2,3 node_modules/.bin/vitest run --maxWorkers=2 tests/unit/online-versus- tests/unit/opponent-watch- tests/unit/keystone-ui- tests/unit/online-match-board tests/unit/play-rail tests/unit/local-versus-layout tests/unit/board-walls tests/unit/online-lifecycle`
198 passed. Scoped lint unchanged, one error and 52 warnings. Next
prevent onboarding labels covering the match bar.

**08:25** Verified `3cef4af`. P2 the match bar reserved just the
collapsed tray width. On smaller windows align the bar to the left
and keep the shortcuts beside the icons while the tray unfolds on
phones. Hover and focus names unchanged when folded.
`(cd ../scratch/browser-pair && CPUS=0,1,2,3 SWEEP=1 WATCH=1 SHOT=1 timeout 160 bash wide.sh 5173 tray-c > tray-c.log 2>&1)` and
`(cd ../scratch/browser-pair && node verify-screen.cjs tray-c top)`.
The same 50 samples now had zero overlaps (17 previously) including
the natural first-run prompt and forced expanded and collapsed states.
The verifier rejected intermediate logs during capture. Full run
passed, host-only rematch, no browser errors. Inspected 360×568 and
800×480. Prior layout regression command 198 passed. Next check
score and queue legibility, then freeze for broader verification.

**08:29** Verified `2e139bb`. P2 short online wells made the
score plate, stats and preview queue as narrow as 63 px. Reserve
180 px where possible, center the unchanged well in the wider
station, and fit the tray at 320 px. `taskset -c 1 node_modules/.bin/vitest run --maxWorkers=1 tests/unit/online-versus-{hud,layout}.test.js`
four red cases. First pass still failed on 568×320 at seven or
eight players. Pick a second row there if it preserves a readable
queue. `taskset -c 2,3 node_modules/.bin/vitest run --maxWorkers=2 tests/unit/online-versus- tests/unit/opponent-watch- tests/unit/keystone-ui- tests/unit/online-match-board tests/unit/play-rail tests/unit/local-versus-layout tests/unit/board-walls tests/unit/online-lifecycle`
202 passed. ESLint clean and prior 75,968-case sweep still clear.
`(cd ../scratch/browser-pair && CPUS=0,1,2,3 SWEEP=1 WATCH=1 SHOT=1 timeout 160 bash station.sh 5173 station-d > station-d.log 2>&1)` showed 2 overlaps out of 54 samples at the
new 320×568 size. `(cd ../scratch/browser-pair && CPUS=0,1,2,3 SWEEP=1 WATCH=1 SHOT=1 timeout 160 bash station.sh 5173 station-e > station-e.log 2>&1)` and
`(cd ../scratch/browser-pair && node verify-station.cjs station-e top)`
54 clean. Inspected the phone, 640×360 and 768×320 player screenshots.
Both matches and rematch controls passed, no page errors. One transport
validation failure on the host to trace separately. Freeze for the
starting SHA comparison and broad suite.

**08:42** Verified `cfc833a`. The one station-e reject was an old-match
spectator `net:ping` at 44.504s after rematch. Correct nonce rejection.
Full run `(cd ../scratch/v33 && VITE_CACHE_DIR=/workspace/scratch/cache-v33-test taskset -c 2,3 npm test -- --maxWorkers=2)` active. On this SHA
`(set -e; cd ../scratch/v33; export VITE_CACHE_DIR=/workspace/scratch/cache-v33-ci; for c in "npm run typecheck" "node scripts/ts-ratchet-check.mjs" "node scripts/architecture-fitness-check.mjs" "npm run check:boundaries" "npm run audit:theme-lifecycle" "npm run perf:budgets:gate" "npm run lint:ci" ; do echo "Checking $c"; taskset -c 1 $c; done)` all passed, 2,665 modules, 10,122 edges.
Lint gate 311 existing errors vs 409 allowed, 2,808 warnings and no fatal.
Pragma coverage 242 vs 218. Baselines unchanged.

- `bash ../scratch/release-cpu/run.sh v33 v33 && python3 ../scratch/release-cpu/summary.py v33 > ../scratch/release-cpu/v33/summary.log` against `07adf67` in A B B A order.
  Same VM, pinned CPU 2, Node --single-threaded, tracked script
  `scripts/bench-board-frames.mjs` run from each checkout, defaults
  High, 1920×1080 layout, 0x5EED23, incoming 30 Hz, 5s warm, 12s measurement,
  four repeats per process. Drop repeat zero, compare six-sample medians.
  All 256 configurations/repetitions matched per side. Eight-seat FX
  (two clears and landings per opponent per second) thread µs/frame
  at 60/120/240/400 Hz 538.8 → 199.9, 295.9 → 133.3, 209.3 → 89.6,
  161.1 → 74.5 (−62.9/54.9/57.2/53.7%). Wall p50/95/99 at 60 Hz
  511/1,042/1,917 → 185/361/507 µs. Four seats 60 FX 222.1 → 83.3.
  Eight idle 22.2 → 22.1, solo 5.6 → 5.6 and four local 16.7 → 16
  within variation. 96/256 paint counts differ. Eight FX at 60 stays
  1,176, at 120/240 rises 1,176 → 1,260, at 400 1,212 → 1,296.
  Six-build isolation `(set -e; root=/workspace/scratch; script=$PWD/scripts/bench-board-frames.mjs; for v in baseline rematch v9 v13 v14 v33; do cd "$root/$v"; echo "$v $(git rev-parse --short HEAD)"; taskset -c 4 node --single-threaded "$script" --seconds 12 --warm 5 --repeats 1 --hz 60,120,400 --cases online8 --scenarios play,fx > "$root/release-cpu/$v-paints.jsonl"; done)`
  shows 84 extra repaints from the stale O fix `9128353` (7 × 12 locks).
  See 03:53 for like-for-like work. Commands recorded to buffers. No GPU.
- `(cd ../scratch/pacing && W=640 H=360 THEME=forest WARM=3 MEASURE=8 SHOT=1 TO=115 ./run.sh fps 5178 pilotA > pilotA.log 2>&1)` and `(cd ../scratch/pacing && W=640 H=360 THEME=forest WARM=3 MEASURE=8 SHOT=1 TO=115 ./run.sh fps 5173 pilotB > pilotB.log 2>&1)` A and B respectively.
  Dev Vite, Xvfb Chromium 156 SwiftShader, 640×360, DPR 1,
  High Forest WebGPU, 400×800 Phaser WebGL, 60 Hz cap, muted, seed 20261227.
  Three and five postrenders in 8.818/8.007s, both one lock, multi-second
  stalls, no GPU timer. Insufficient for meaningful percentiles or FPS.
  `(cd ../scratch/pacing && bash isolated.sh control)` then `cd ../scratch/pacing && python3 metrics.py control*.json`
  isolated foreground by suspending the theme (intentional readiness timeout).
  Same settings, ABBA, 8s warm and 48s measured, alternating trusted left/right
  0.8/2.2s, Space 4s every 8s. Each 18/18 actions, 8 locks, ISOLZI drops,
  11 points, 0 lines, no errors. A1,A2 → B1,B2 average 59.73,59.81 → 59.65,59.86
  FPS, 1% lows 32.11,33.10 → 30.76,39.27 and 0.1% 18.84,15.36 → 15.81,20.28
  (reciprocal of mean slowest intervals). p50 all 16.7 ms, p95 17.7,17.6 →
  18,17.5, p99 20,19.8 → 21.6,18.7, >50 ms 3,2 → 4,1. Keydown to changed
  postrender median 7.2,5 → 6.1,3.1, p95 24.3,27.1 → 38.9,29.5 ms.
  GL draws/frame 1.11 → 1.12, heap growth 2.65,0.50 → 3.19,3.48 MiB,
  PSS fell each run. Menu ready 3962,3286 → 3235,3326 ms. CPU contention
  possible on A1/B2. Within run variation, too few inputs to claim a change.
- Disposable Xvfb profile, official Linux Electron 44.9.3 archive matched
  installed checksums. `npm run steam:qa-renderer` passed file-origin guest
  import, simulated online/offline and account switch on real IndexedDB.
  DBus warnings. Fresh npm ci with --ignore-scripts in detached v33p.
  `(set -e; cd ../scratch/v33p; export VITE_CACHE_DIR=/workspace/scratch/cache-v33-package; taskset -c 0 npm run check:release-gates && taskset -c 0 npm run build && taskset -c 0 npm run check:pages-artifact && taskset -c 0 npx --no-install electron-builder --linux --x64 --dir --publish never --config.electronDist=/workspace/scratch/desktop33/electron-v44.9.3-linux-x64.zip)` passed test gates, build, artifact checks and packaging,
  1,252 files checked. `(set -eu; cd ../scratch/v33p; test -x release/linux-unpacked/serenity-blocks; d=$(mktemp -d /tmp/serenity-packed.XXXXXX); echo "$d"; cp -R release/linux-unpacked/resources/native_modules "$d/native_modules"; taskset -c 0 npm run steam:qa -- verify-native "$d/native_modules")` passed as did source
  `npm run steam:qa -- verify-native` (44 client + 11 relay symbols).
  No live Steam. `SERENITY_RELEASE=1 taskset -c 1 npm run check:release-gates` blocked on missing production AppID
  and privacy contact. Owner values required. `npm audit --omit=dev`
  zero, full npm audit 8 moderate, 1 high, 2 critical. Next test compatible
  development tool updates and investigate playback timing divergence.

**08:44** Verified `e99a2a9` (code `cfc833a`). P1 development dependency
maintenance. Vite 7.3.7 → 7.3.8 and cross-spawn 7.0.6 → 7.1.2 in
the lockfile. Reproduced 2 critical npm advisories → 0. In isolated v34
with just this manifest and lock change, `(set -eu; cd ../scratch/v34; taskset -c 0 npm ci --ignore-scripts --no-audit --no-fund; taskset -c 0 npm audit --audit-level=critical; taskset -c 0 npm run check:boundaries; taskset -c 0 npm test -- --maxWorkers=1 --bail=1 tests/unit/*replay* tests/unit/*demo*; (set -e; export VITE_CACHE_DIR=/workspace/scratch/cache-v34-package; taskset -c 0 npm run check:release-gates && taskset -c 0 npm run build && taskset -c 0 npm run check:pages-artifact && taskset -c 0 npx --no-install electron-builder --linux --x64 --dir --publish never --config.electronDist=/workspace/scratch/desktop33/electron-v44.9.3-linux-x64.zip); (set -eu; test -x release/linux-unpacked/serenity-blocks; d=$(mktemp -d /tmp/serenity-packed.XXXXXX); echo "$d"; cp -R release/linux-unpacked/resources/native_modules "$d/native_modules"; taskset -c 0 npm run steam:qa -- verify-native "$d/native_modules"))`
passed including 196 replay tests, 11 gate tests and Linux addon check.
Build-time advisories remain, 8 moderate and 1 high. Disposable
`npm audit fix --package-lock-only --ignore-scripts` touched 863 lines,
left 7 moderate and 1 high. Even tar 7.5.24 still affected. Patched
8.0.2 outside app-builder-lib ^7.5.7. No forced overrides or downgrades.
Refresh shared installation after v33 suite exits. Next isolate a
last-frame gravity omission and legacy demo quantization.

**08:45** Verified `50e3fd3`. P1/P2. Legacy playback discarded a final
gravity lock after the last command and never ended an instant demo.
`taskset -c 1 node ../scratch/final-replays/last-slice.mjs 1 1 17 400` seed 17 level 1, 20 legal soft drops at zero,
record at 400 Hz. Formerly 487.5 ms score 0 at 400. Finish at the
clamped duration after draining inputs. 1/5 → 5/5 final boards match across
30,60,144,240,400 Hz. Old timing still scores 34 vs 35 at 60 Hz.
`taskset -c 0 npx --no-install vitest run --maxWorkers=1 tests/unit/demo-replay-clock.test.js` both red. Adjusted the test clock to include the
actual 500 ms lock (skipping to 503 earns 34) and assert exact bonus
plus end. `taskset -c 0,1 npx --no-install vitest run --maxWorkers=2 tests/unit/{*replay*,*demo*,single-player-*,game-loop*,physics-*,golden-rule-fixtures}.test.js src/core/__tests__/replay-proof.test.js` 290 passed. Scoped lint unchanged.
Next preserve gravity timing in new recordings without changing play.

**08:53** Verified `290433c`. P1. New solo variable-clock recordings
include optional v1 motion timing in v2 files. The old 60 Hz command bins
and nominal animation waits could move a lock across an input or change
its bonus. Capture precise command and spawn times, ordered gravity rows
and grounded locks. Replay these through the normal collision, scoring
and cascade paths. Live rules and experimental fixed-clock exclusion are
unchanged. Old recordings cannot recover lost timing. Validate tracks,
drop inconsistent optional seek cursors and retire capture on stop.
Seed 17 L40, drop at 0, move right and drop at 900 ms. All five rates
failed before, 73 or 122 instead of 123, plus a reproduced damaged cursor.
`taskset -c 1,4 npx --no-install vitest run --maxWorkers=2 tests/unit/{*replay*,*demo*,single-player-*,game-*,fixed-*,physics-*,*gravity*,golden-rule-fixtures}.test.js src/core/__tests__/replay-proof.test.js` 409 passed. `(set -eu; taskset -c 0 node_modules/.bin/eslint src/core/demo/motion-track.js tests/unit/demo-motion.test.js; taskset -c 0 node_modules/.bin/tsc --noEmit; taskset -c 0 node scripts/architecture-fitness-check.mjs; taskset -c 0 npm run check:boundaries)`
passed, existing lint 3 errors and 1 warning unchanged.

- Independent QA in `../scratch/final-replays` on `07adf67` and
  `cfc833a`, Node CPU 4. `bash campaign.sh && python3 summarize.py`
  seeds 17,8088,2135, solo, Infinity and four independent local boards.
  52/52 fixed canonical histories agree at 30,60,144,240,400 Hz, 63,475
  locks per build, no attacks. Async fixed-runner cascades change scores
  in 52/52, 8 active poses differ. `bash run-variable.sh` natural L1
  starts, 300s, 6,169 commands, 1,197 reference locks, boards, RNG and
  lines equal, score spreads 40/30. `bash run-deep.sh` 9/9 per build,
  1,997 locks each and 96 Infinity expansions to 1,000 rows.
  `bash run-live.sh && python3 live-summary.py` injected live input
  changed 20/20 boards before `14407b4`, zero after.
- `taskset -c 1 node ../scratch/final-replays/fullplay.mjs 120 40,80,100,1,9,20,50` and `taskset -c 1 node ../scratch/final-replays/progression.mjs 2750 1 17,8088 60,144,240`
  JSON round trips and public player with simulated RAF. Short sample
  70 recordings, 1× boards 306 → 350 of 350, scores 2 → 350, exact
  new results including 2×/4× and seeks 560/560. Six L1 to top-out runs
  through L43–48, 1,618–1,811 spawns, 1× boards 26 → 30 of 30, scores
  0 → 30, missed commands 85 → 0. All 48 new outcomes match.
- `taskset -c 4 node ../scratch/final-replays/jump.mjs 300 1,40,100 17,8088 60,400` 12 recordings with jitter, 263 ms stalls
  every 487 updates, score, lines, spawn, digest, next piece and pose
  checked after 1,390 out-of-order seeks. 1,050 mismatches → zero vs
  v33. Final playback including 4× and seeking 44/48 wrong → zero.
  `(taskset -c 4 node ../scratch/final-replays/size.mjs 2750 1 17,8088 60,144,240 && cd ../scratch/v33 && taskset -c 4 node ../final-replays/size.mjs 2750 1 17,8088 60,144,240)` six long games 6,145,151 → 8,834,607
  JSON characters (+43.8%). Next reduce recording overhead losslessly
  and correct seek checkpoint rounding.

**08:55** Verified `5cd6312`. Repeated all 88 recordings and 656
playbacks with cursor validation, zero differences. P2 checkpoint selection.
Frame flooring skipped an exact second or restored a future snapshot,
and wall time from menus cost a gravity update on restore. Compare actual
sim time, allow rounding only at the fully consumed terminal, retain that
ending when caching the same frame and rebase lastTime to simulation time.
`taskset -c 0 npx --no-install vitest run --maxWorkers=1 tests/unit/demo-replay-clock.test.js` reproduced both errors, terminal replacement and
the missed row. Assert elapsed ms to nine decimal places for accumulated
60 Hz steps. `taskset -c 0,1 npx --no-install vitest run --maxWorkers=2 tests/unit/{*replay*,*demo*,single-player-*,game-loop*,physics-*,golden-rule-fixtures}.test.js src/core/__tests__/replay-proof.test.js` 307 passed. Scoped lint no delta.
`(taskset -c 4 node ../scratch/final-replays/seek-boundary.mjs && taskset -c 4 node ../scratch/final-replays/seek-compare.mjs 120 1,9,20,40,50,80,100 17,8088 30,60,144,240,400)` 70/70 correct end seeks. `((cd ../scratch/baseline && MAKE_FIXTURE=1 taskset -c 4 node ../final-replays/seek-legacy.mjs 120 1,9,20,40,50,80,100 17,8088 30,60,144,240,400) && taskset -c 4 node ../scratch/final-replays/seek-legacy.mjs 120 1,9,20,40,50,80,100 17,8088 30,60,144,240,400)`
loads 70 old JSON files made by the starting SHA. Terminal chosen
49 → 70, exact scores 52 → 70, boards 69 → 70. Next compact common falls.

**08:57** Verified `11c56ea`. The frozen v33 full run on `cfc833a`
ended in 1,180.86s with 32,448 passed, 3 skipped and one mission
regression. `taskset -c 1 npx --no-install vitest run --maxWorkers=1 tests/unit/match-compatibility.test.js` reproduced the stale
versus digest after `399835c`. Since the last pin `3fc4297` only
frag-tracker imports and passes through the optional winning-board image.
`(cd ../scratch/mixed17 && taskset -c 4 ../v31/node_modules/.bin/vitest run --maxWorkers=1)` 4/4, simulated
three players and one watcher, v31 vs current with both host directions,
host and guest wins. Same result ID, standings, winner and phase.
Older hosts omit the field, older guests ignore it, body 13 unchanged.
Retain compatibility 17 and update the expected code digest per the test.
`taskset -c 0,1 npx --no-install vitest run --maxWorkers=2 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js` 1,306 passed. Next complete the separate
replay storage experiment, reinstall the tested development lockfile
and rerun the full suite during verification.

**08:59** Verified `265ee1a`. Shared checkout `(set -eu; taskset -c 0,1 npm ci --ignore-scripts --no-audit --no-fund; node -e "console.log(require('vite/package.json').version,require('cross-spawn/package.json').version)"; taskset -c 1 npm audit --omit=dev && taskset -c 1 npm audit --audit-level=critical)`
clean install passed, Vite 7.3.8, cross-spawn 7.1.2, production audit
clean, previous dev limitations unchanged. P2 store one timestamp for
a single-row fall before any command at the same time. Preserve explicit
tuples for ambiguity, long frames and locks. Two red storage checks.
`taskset -c 2,3 npx --no-install vitest run --maxWorkers=2 tests/unit/{*replay*,*demo*,single-player-*,game-*,fixed-*,physics-*,*gravity*,golden-rule-fixtures}.test.js src/core/__tests__/replay-proof.test.js` 418 passed. `(set -eu; taskset -c 0 node_modules/.bin/eslint src/core/demo/motion-track.js tests/unit/demo-motion.test.js; taskset -c 0 node_modules/.bin/tsc --noEmit; taskset -c 0 node scripts/architecture-fitness-check.mjs; taskset -c 0 npm run check:boundaries)`
green. `((taskset -c 4 node ../scratch/final-replays/size.mjs 2750 1 17,8088 60,144,240 && cd ../scratch/v33 && taskset -c 4 node ../final-replays/size.mjs 2750 1 17,8088 60,144,240) && (set -e; taskset -c 4 node ../scratch/final-replays/fullplay.mjs 120 40,80,100,1,9,20,50 && taskset -c 4 node ../scratch/final-replays/progression.mjs 2750 1 17,8088 60,144,240 && taskset -c 4 node ../scratch/final-replays/jump.mjs 300 1,40,100 17,8088 60,400))` six long
games 8,834,607 → 8,076,130 JSON characters (−758,477, −8.6% vs
first fix, +31.4% vs baseline). Timing section alone 1,462,502.
12 jitter sessions 2,608,937 → 2,455,065. All 88 recordings unchanged
in play, all 656 final outcomes and 1,390 seek samples matched. Two
end seeks differed only in the final fractional millisecond after
`11c56ea` correctly rejected a future nonterminal checkpoint. Next
use precise recording duration when available. No old data rewritten.

**09:00** Verified `cd90b0f`. P2. For new motion recordings prefer a
finite live duration that agrees with the rounded display time. Cover
the last actual command, fall and spawn. Three red fractional cases in
`taskset -c 0 npx --no-install vitest run --maxWorkers=1 tests/unit/demo-motion.test.js` (1000.25, 1007.5 and 1010.125 ms).
`taskset -c 0,1 npx --no-install vitest run --maxWorkers=2 tests/unit/{*replay*,*demo*,single-player-*,game-loop*,physics-*,golden-rule-fixtures}.test.js src/core/__tests__/replay-proof.test.js` 312 passed. Scoped ESLint clean.
`taskset -c 4 node ../scratch/final-replays/jump.mjs 300 1,40,100 17,8088 60,400` all 12 end times now exact, 0/1,390 intermediate
differences. `(taskset -c 4 node ../scratch/final-replays/seek-boundary.mjs && taskset -c 4 node ../scratch/final-replays/seek-compare.mjs 120 1,9,20,40,50,80,100 17,8088 30,60,144,240,400)` 70/70 precise end seeks.
Next cross-check network compatibility documentation and final diagnostics.

**09:04** Verified `92d9391`. P1/P2 large Steam record recovery.
`taskset -c 2 npm run steam:qa -- size N` two simulated writers and
7 stats files, N = 10k/50k/100k/200k/300k. 4,820,876 / 24,129,908 /
48,305,065 / 96,677,371 / 145,042,989 bytes. Last two exit 1 on
the script's 64 MiB budget, unrelated to live Steam quota. Keep all
verified copies, review quota before release. Compressed payloads were
decoded through an iterable of characters on every verification.
Use typed-array base64 when available and one pre-sized buffer otherwise.
`taskset -c 4 npx --no-install vitest run --maxWorkers=1 tests/unit/steam-record-compression.test.js` two red after correcting a fixture that
assumed which slot was written first. `(set -eu; taskset -c 3 node_modules/.bin/eslint tests/unit/steam-record-compression.test.js src/core/steam/cloud-record-generations.js; taskset -c 2,3 npx --no-install vitest run --maxWorkers=2 tests/unit/{steam-*,*cloud*,*statistics*,*records*,settings-*,score-*}.test.js; taskset -c 2 npm run steam:qa -- size 100000)`
922 passed, 3 existing warnings, 100k size still exact.

- `taskset -c 0,1 node ../scratch/bench-cloud.cjs ABCCBACBAABCBACCAB 30000` Chromium 156 headless CPU 0,1,
  in-memory store, seed 727565, 30k UTF-8 runs, 3,693,532 JS code units,
  real gzip, digest and readback. A starting SHA, B native, C forced
  fallback. Four repeats each block, discard first. 18 measurements per
  path. Each of 72 trials returned the original text and exactly the
  same 1,524,479-character envelope. Median read 89.30 → 39.05 ms
  (−50.25, −56.3%), ranges 78.8–131.5 → 29.8–57.8. Median longest
  4 ms timer gap 55.0 → 18.85 ms. Fallback 36.25 / 19.35. Two-copy
  verified writes 280.4 → 150.85 ms (−129.55, −46.2%), fallback
  175.75. Write gap median still 61 ms, ranges overlap. Cloud tests
  on separate cores overlapped part of the run. No live Steam latency.
  Next verify remaining match number changes against the ADR and rehearse
  final hardware checks.

**09:05** Verified `edcd595`. Updated ADR 0012 to describe
motion-track ordering and ADR 0013 to document compatible result frames
and versions 12–17. `taskset -c 0,2 npx --no-install vitest run --maxWorkers=2 tests/unit/{demo-*,match-compatibility,ffa-join-handshake,online-lobby-kind,online-session-*,ffa-respawn,frag-tracker*,binary-*,protocol-catalog-default-deny,single-player-result-compatibility}.test.js` 511 passed.
`(cd ../scratch/mixed17 && taskset -c 4 ../v31/node_modules/.bin/vitest run --maxWorkers=1)` 4 passed again on the installed lockfile.
Next reproduce an independent report of a pre-pause queued input being
replayed after the live board dropped it.

**09:07** Verified `5b1fd4d`. P1 independent pause finding on
`92d9391`. `taskset -c 1 node ../scratch/final-replays/finalreview-pause.mjs` seed 17, move right buffered at
4333.33 ms in a clear. `taskset -c 3 node ../scratch/final-replays/finalreview-min.mjs` seed 8, I, flipped L,
flipped J, queue right for O at 150 ms, pause 500 ms. The live deal
canceled the move while paused, replay executed it. Remove only the
matching unconsumed recorded tail on a paused deal or terminal stop.
Resume before the deal still plays the queue. Two tests red in
`taskset -c 0 npx --no-install vitest run --maxWorkers=1 tests/unit/demo-motion.test.js`. Both scenarios now match 4/4 paused
(previously 0/4) and 4/4 uninterrupted. `taskset -c 3 node ../scratch/final-replays/finalreview-das.mjs 100 1,40,80 17,8088 60,144`
12 sessions with jitter and input polling during gravity. 7,637
accepted, 1,581 buffered, 1,862 falls coincident with inputs, 48/48
playbacks and 252/252 seek points exact. `taskset -c 1,2 npx --no-install vitest run --maxWorkers=2 tests/unit/{*replay*,*demo*,single-player-*,game-*,fixed-*,physics-*,*gravity*,golden-rule-fixtures}.test.js src/core/__tests__/replay-proof.test.js`
424 passed, `(set -eu; taskset -c 0 node_modules/.bin/eslint src/core/demo/motion-track.js tests/unit/demo-motion.test.js; taskset -c 0 node_modules/.bin/tsc --noEmit; taskset -c 0 node scripts/architecture-fitness-check.mjs; taskset -c 0 npm run check:boundaries)` passed. Next prepare final
verification, reproducible probes and review outstanding gaps.

**09:09** Verified `cc27596` including independent 24/24
replays with a full four-action buffer. P2 damaged demo timelines.
`taskset -c 1 node ../scratch/final-replays/finalreview-damage.mjs` changed one timestamp from a half-second game
to 86,400,000 ms. The loader silently extended it to a day. Reject
events beyond an exact duration and clocks that overflow before starting a seek. Two red regressions in `taskset -c 0 npx --no-install vitest run --maxWorkers=1 tests/unit/demo-motion.test.js`,
`taskset -c 0,1 npx --no-install vitest run --maxWorkers=2 tests/unit/{*replay*,*demo*,single-player-*,game-loop*,physics-*,golden-rule-fixtures}.test.js src/core/__tests__/replay-proof.test.js` 317 passed and scoped lint clean.
Both damaged out-of-time variants now refused. Next check teardown
during a cascade and structurally impossible deals.

**09:12** Verified `4514ca3`. P2 stopped solo replay.
`taskset -c 3 node ../scratch/final-replays/finalreview-stop.mjs` seed 8, quit during the first clear at 150 ms,
running and paused. Settling the cascade used to deal an extra O in
8/8 playbacks. Cap the final deal by recorded spawns and keep score 421,
three pieces, board 8b162486 and no active piece in all eight. Validate
spawn counts and row limits. All seven malformed variants rejected,
clean and legal soft-drop lock accepted. Two red tests in
`taskset -c 0 npx --no-install vitest run --maxWorkers=1 tests/unit/demo-motion.test.js`, then 426 green in
`taskset -c 1,2 npx --no-install vitest run --maxWorkers=2 tests/unit/{*replay*,*demo*,single-player-*,game-*,fixed-*,physics-*,*gravity*,golden-rule-fixtures}.test.js src/core/__tests__/replay-proof.test.js`. Scoped lint clean,
typecheck, fitness and boundaries green. Combined replay run
`(taskset -c 3 node ../scratch/final-replays/finalreview-stop.mjs && taskset -c 3 node ../scratch/final-replays/finalreview-cadence.mjs 100 1,80 17,8088 60,144 && taskset -c 3 node ../scratch/final-replays/finalreview-damage.mjs && (set -e; taskset -c 3 node ../scratch/final-replays/fullplay.mjs 120 40,80,100,1,9,20,50 && taskset -c 3 node ../scratch/final-replays/progression.mjs 2750 1 17,8088 60,144,240 && taskset -c 3 node ../scratch/final-replays/jump.mjs 300 1,40,100 17,8088 60,400))` matched 696/696 playbacks
of 98 histories, 1,520/1,520 seeks. Next freeze the working commit for
the scheduled final suite, network endurance, packaging and measurements.

**09:15–09:22** Final verification on `2040aa635af4e920e100ce29343003c5e7087f8b`.
Checked clean local task branch before long runs. No remaining WIP.
Reviewed the aggregate patch against `07adf67` alongside the per-commit
reviews. At the code freeze, 244 files changed including 118 under src,
117 under tests, 47 new files, no removed files or mode changes. Rechecked
replaced assertions against expanded behavior tests, command validation,
recording order and the optional victory screen format. No new skip,
only or todo markers. `git diff --check 07adf67..HEAD` clean. Retired 16
obsolete detached test checkouts after checking their contents. The
isolated v34 manifest and lock were identical to the versions committed
in `50e3fd3`. Frozen v35 has the shared npm dependency symlink,
v35p its own `npm ci --ignore-scripts --no-audit --no-fund`.

- At 09:15 launched `(cd ../scratch/v35 && VITE_CACHE_DIR=/workspace/scratch/cache-v35-test taskset -c 2,3 npm test -- --maxWorkers=2)` and
  `(cd ../scratch/soak35 && ./red.sh && ./replay.sh)` in parallel, both in progress.
  Separately `(cd ../scratch/mixed17 && taskset -c 0 ../v31/node_modules/.bin/vitest run --maxWorkers=1)` passed the four mixed compatibility-17
  cases against `37405c9`. `taskset -c 0 npx --no-install vitest run --maxWorkers=1 tests/unit/{online-session*,ffa*,online-departure-win,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes}.test.js` passed 1,306 in 92 files.
- `(set -e; cd ../scratch/v35; export VITE_CACHE_DIR=/workspace/scratch/cache-v35-ci; for c in "npm run typecheck" "node scripts/ts-ratchet-check.mjs" "node scripts/architecture-fitness-check.mjs" "npm run check:boundaries" "npm run audit:theme-lifecycle" "npm run perf:budgets:gate" "npm run lint:ci" ; do echo "Checking $c"; taskset -c 4 $c; done)` passed. 243 typed files measured by the ratchet
  against 218, 2,666 modules and 10,126 edges. Existing lint debt unchanged
  at 311 errors, 2,808 warnings and 0 fatal. No changes to limits.
  Performance gate self-tests passed but missing Odyssey idle baseline
  and GPU candidate data skip actual comparisons.
- `(set -e; cd ../scratch/v35p; export VITE_CACHE_DIR=/workspace/scratch/cache-v35-package; taskset -c 0 npm run check:release-gates && taskset -c 0 npm run build && taskset -c 0 npm run check:pages-artifact && taskset -c 0 npx --no-install electron-builder --linux --x64 --dir --publish never --config.electronDist=/workspace/scratch/desktop33/electron-v44.9.3-linux-x64.zip)` passed 11 preflight cases, production Vite
  7.3.8 build (2,467 modules, 1m48 under parallel load), boot closure,
  web artifact and Linux Electron 44.9.3 unpacked build. 1,252 packaged
  files checked. Large chunk notices remain, including Shifting Sands
  1,971 kB and Odyssey reveal 2,273 kB. `(set -eu; cd ../scratch/v35p; test -x release/linux-unpacked/serenity-blocks; d=$(mktemp -d /tmp/serenity-packed.XXXXXX); echo "$d"; cp -R release/linux-unpacked/resources/native_modules "$d/native_modules"; taskset -c 0 npm run steam:qa -- verify-native "$d/native_modules")` resolved
  44 client and 11 relay symbols. With a private profile and Xvfb,
  `npm run steam:qa-renderer` again passed guest import, online, offline
  and other-account cases. `SERENITY_RELEASE=1 taskset -c 0 npm run check:release-gates` exited 1 for
  missing release AppID and privacy contact. No production Steam session.
- Dev Vite on 127.0.0.1, `VITE_CACHE_DIR=/workspace/scratch/cache-v35-browser taskset -c 0,4 node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort`.
  `(cd ../scratch/qa35/browser && PATH="/workspace/scratch/apt/pkg/usr/bin:$PATH" CPUS=0,4 SWEEP=1 WATCH=1 SHOT=1 timeout 160 bash station.sh 5173 station35 > station35.log 2>&1 && node verify-station.cjs station35 top)` passed. Chromium 156 under Xvfb, SwiftShader,
  DPR 1, theme parked for this interface check. Three pages in one
  disposable context, mock Steam via BroadcastChannel. Both games
  (517564 and 517565), 54 layout samples, one spectator loop, zero page,
  send, validation or decode errors. Peak browser PSS 1,604 MiB.
  Inspected 320×568, 640×360 and 568×320 captures.
- Recovery rehearsal with a local incremental bundle. Fetching into a
  checked-out branch was refused. A full local copy of the sparse
  starting history also required absent historical artifact blobs.
  A depth-one tree-only starting ref with an independent object store
  restored all 201 commits. Matching tree ID and `git fsck --no-dangling`
  clean. Repeat with the final report included.
- Next investigate the production browser's first post-resume press
  during remaining impact freeze. Continue monitoring both suites,
  check display transitions and perform the final CPU comparison in
  isolation.

**09:30** Verified `1c46870`, code `2040aa6`. Added a coverage
index above the chronological record and checked that the 87 cited
commit IDs are ancestors. Frozen online campaign complete.

- `(cd ../scratch && node equal-soaks.cjs 32 35 && cd soak35 && node ../qa35/soak/end-summary.cjs final && node ../qa35/soak/verify.mjs)`. All 17 controls passed. Reproduced
  50 scenarios with the same outcomes and event counts as `76c18b4`
  (plus a separate two-match trace, compared without generated IDs
  and display payload). 117 matches, 67 rematches, two 60-minute
  simulations, 530/530 views in agreement including 28 watcher views.
  154,294 hard drop attempts, 636,173 applied inputs, 11,978 attacks,
  51,146 target rows and 2,469 deaths. 103,982 packets dropped,
  42,482 duplicated, 112,205 reordered, 37,377 reliable replays.
  No send or decode failures or exhausted recoveries. 4,136 matched
  frames across the matrix and raw packet reruns. Exclude 30 one-piece
  owner leads and 10 dead grids, 4,096 comparable samples and no
  physical differences. Raw path parity in all six cases. Final local
  predictions still differ by 68 grids and 37 sequence positions before
  applying the result view. No disagreement in the actual standings.
- 3,074/3,079 acknowledgments on the host. `(cd ../scratch/qa35/audit-transfers && QA_CPU=4 nice -n 5 ./receipts.sh ../../soak35)`
  replayed natural 4/10, mixed 13 and endurance 4 while tracing transfer
  lifetime. Identical to the uninstrumented files except generated record
  IDs. Three active transfers ended with sync_stopped and two passive ones
  cleared at the finish, including the 4/5 chunk case. No frozen client
  or timer after drain. The full campaign had eight timers immediately
  at cleanup, zero after 20 simulated seconds.
- `(cd ../scratch/qa35 && for rows in 2 10 16 24; do echo "$rows rows"; taskset -c 0 nice -n 10 node wire-size.mjs "$rows" || exit 1; done)` against `07adf67`, 1,000 packets per height,
  seed 517564, eight players, eight filled columns of 2×2 groups,
  no queued garbage, blind or active clear. Baseline body 1,445 B
  full / 186 B lock. Now 669/91, 1,117/147, 1,453/189 and 1,901/245 B
  at 2/10/16/24 rows. Movement stays 65 B. Decoded all 836,000 groups.
  Excludes transport, replication and retransmission. No claim for Steam.
- `(cd ../scratch/qa35 && QA_CPU=4 nice -n 12 bash soak/red.sh && taskset -c 4 nice -n 12 bash replays/replay.sh)` checked the portable scripts, 17 controls,
  696/696 exact viewings including all result fields, no missed commands,
  1,520 seeks and 8 validation cases. Intentional rejection logs for
  seven malformed tracks. Next complete display checks, the extra
  eight-player lossy hour and full suite, then measure with CPUs free.

**09:31** Production site checks on the same code. Vite preview
`cd ../scratch/v35p && VITE_CACHE_DIR=/workspace/scratch/cache-v35-preview taskset -c 0,4 node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5178 --strictPort`, baseline on port 5180. Chromium 156, Xvfb,
SwiftShader, disposable settings, skipped intro and theme warm-up.
800×480, Minimal at 0.5 scale, muted. Functional tests only.

- `(cd ../scratch/qa35/browser && PATH="/workspace/scratch/apt/pkg/usr/bin:$PATH" CPUS=0,4 W=800 H=480 Q=Minimal SCALE=0.5 SHOTS=1 TO=300 timeout 315 bash play.sh production 5178 prod35 > prod35.log 2>&1)` timed out after a Space press 350 ms
  after Resume. The instrumented repeat with input.cjs confirmed
  delivery with all 30 ms hit-stop still pending. `(cd ../scratch/qa35/browser && export PATH="/workspace/scratch/apt/pkg/usr/bin:$PATH" CPUS=0,4 W=800 H=480 Q=Minimal SCALE=0.5 TO=255 && (timeout 270 bash play.sh hitstop 5180 impact-base > impact-base.log 2>&1; a=$?; timeout 270 bash play.sh hitstop 5178 impact-game > impact-game.log 2>&1; b=$?; echo "baseline $a candidate $b"; test "$a$b" = "00"))`
  on the starting and current web builds confirmed an identical rule.
  The simulation had advanced zero ticks. Both discarded the key and
  accepted a new press once active again. It took 2.42 / 0.82 s after
  the ignored press for the board to advance on this software GPU.
  Preserved the live input rule. Timing during software stalls remains
  a risk. No performance conclusion from these two observations.
- `(cd ../scratch/qa35/browser && PATH="/workspace/scratch/apt/pkg/usr/bin:$PATH" CPUS=0,4 W=800 H=480 Q=Minimal SCALE=0.5 SHOTS=1 TO=460 timeout 475 bash play.sh ready 5178 ready35 > ready35.log 2>&1)` checked input after hit-stop. First two modes
  passed, then the harness expected a single Escape to leave Serenity
  with guided breathing open. The first Escape ends the guide.
  `(cd ../scratch/qa35/browser && PATH="/workspace/scratch/apt/pkg/usr/bin:$PATH" CPUS=0,4 W=800 H=480 Q=Minimal SCALE=0.5 SHOTS=1 TO=460 timeout 475 bash play.sh modes 5178 modes35 > modes35.log 2>&1)` verified both steps, two separate solo entries,
  Infinity and two-player Local. Each board test used real keys, checked
  locked cells and pose during pause and a second lock after resume.
  Five returns to menu, zero page errors, peak browser PSS 993 MiB.
  AscentSky and BreathStage logged WebGPU timeouts and WebGL2 fallback.
- `(cd ../scratch/qa35/browser && PATH="/workspace/scratch/apt/pkg/usr/bin:$PATH" CPUS=0,4 DPR=1.5 W=800 H=480 Q=Minimal SCALE=0.5 SHOTS=1 TO=460 timeout 475 bash play.sh display 5178 display35 > display35.log 2>&1)` passed with DPR 1.5. Two full browser
  fullscreen cycles using Serenity F and four Infinity minimap drags,
  800×480 → 430×780 → 960×540 → 800×480. Verified backing-store
  dimensions, pause, camera release, post-drag lock and removal on exit.
  Inspected landscape and portrait screenshots. Zero page errors.
  Browser fullscreen state changed, the emulated viewport stayed fixed
  until resized explicitly. Native window transitions need hardware QA.

**09:38** Verified `6abdcb8`. Code remains `2040aa6`.
The final frozen suite launched at 09:15 passed 32,481 tests in 1,698
files, 3 skipped, 1,355.45 s. Baseline 31,683 passed in 1,674 files
with 3 skips. Net +798 passing tests. Different worker counts and
parallel workloads preclude timing comparisons. Confirmed all three
conditional skips with `taskset -c 0 npx --no-install vitest run --reporter=verbose --maxWorkers=1 tests/unit/{crystal-cave-shaders,three-precompile-live-restore}.test.js`, 20 passed.
Two target Three without precompile hooks and one is High-only in the
Minimal Crystal Cave case. No ratchet or check relaxed.

- `taskset -c 0 nice -n 10 bash ../scratch/qa35/replays/physics.sh` then
  `python3 ../scratch/qa35/replays/verify-physics.py` matched the same
  build against `07adf67`. Long and variable outputs byte identical.
  Each build processed 63,475 locks per clear policy, 52/52 canonical
  comparisons equal. All 52 with asynchronous clears differ in at least
  one field. The same variable-time inputs also have an existing level
  40 exception. Seed 8088, 500 ms cadence. The first timing difference
  occurs at lock 17, command 111 accepted at 60 Hz is refused at 30,
  lock 24 changes board db8547d9 → ca9c9c7c. Both builds top out after
  59 vs 51 locks. This is live simulation, distinct from faithful
  playback of a recorded session. At level 1, two seeds, identical
  board and random state with 40/30 point spreads. All nine Infinity
  stress traces per build reached 1,000 rows, 96 expansions, 1,997 locks,
  digest 16896105 and 7,968 cells after the last double.
- `(set -eu; p=../scratch/qa35/storage; taskset -c 0 node "$p/ack-matrix.mjs" "$PWD" > "$p/checks.jsonl"; taskset -c 0 node "$p/slot-ack-matrix.mjs" "$PWD"; taskset -c 0 node "$p/legacy-ack-matrix.mjs" "$PWD"; for seed in 73342 329967 1107721 27122026; do STEPS=2000 DEVICES=5 SEED="$seed" taskset -c 0 node "$p/roundtrip.mjs" "$PWD"; done)` passed both binding matrices,
  2,560 and 1,280 checks. Four 2,000-step histories on five simulated
  devices, 23,857 edits, 4,708 injected faults and no final mismatch.
  Separate `(cd ../scratch/qa35 && taskset -c 0 nice -n 5 bash storage/run.sh)`
  intentionally keeps the unresolved double-failure check red. Exit 1,
  12/120 fail, six each for profile-and-ack and storage-unavailable with
  no newer local edit. In-memory stores only.
- `(cd ../scratch/qa35/soak && V2=1 RATES=33,7,16,32,17,4,10,20 CASES=7 MINUTES=20 MATCHES=3 SEED=271226 LINK=122709 OUT=extended QA_CPU=1 nice -n 8 ./run.sh --testTimeout=780000 natural.test.js)` and
  `(cd ../scratch/qa35/soak && node verify-extended.cjs)`. Extra raw
  eight-seat hour, 3×20 minutes, 8% loss plus bursts, 80–240 ms base
  delays, 15% reorder. All 24 result views agreed, 161,199 applied
  inputs, 44 routed attacks, 108,696 drops, 8,398 duplicates and 63,052
  reordered packets. No participant left, zero decode or send failures,
  one sync_stopped out of 597 starts, four timers drained to zero.
  Longest observed resync freeze 1,968 ms and live action gap 2,256 ms.
  Delayed commands can be rejected. 3,105 stale placements and eight
  expired commands among the rejections. This is simulated time.
- `(cd ../scratch/qa35/browser && PATH="/workspace/scratch/apt/pkg/usr/bin:$PATH" CPUS=0,4 WATCH=1 MATCHES=8 timeout 165 bash station.sh 5173 eight35 netImpair=badwifi > eight35.log 2>&1)`. Then
  `(cd ../scratch/qa35/browser && PATH="/workspace/scratch/apt/pkg/usr/bin:$PATH" CPUS=0,4 WATCH=1 TRACE_REJECTS=1 MATCHES=8 timeout 165 bash station.sh 5173 traced35 netImpair=badwifi > traced35.log 2>&1)` and
  `(cd ../scratch/qa35/browser && PATH="/workspace/scratch/apt/pkg/usr/bin:$PATH" CPUS=0,4 WATCH=1 TRACE_REJECTS=1 MATCHES=4 timeout 165 bash station.sh 5173 seq35 netImpair=badwifi > seq35.log 2>&1)`. All 20 browser matches passed, 17 host
  rematches, 800×480, Xvfb SwiftShader, paused theme, separate player
  and spectator pages. Host forced ends, real keyboard and result button.
  `(cd ../scratch/qa35/browser && python3 inspect-packets.py eight35 traced35 seq35)`.
  Zero page or decode errors. 16/24/12 rejected packets by run, including
  late pings and readiness from a different round. Only seven nonce
  warnings in the uninstrumented first run. The third run captured
  sequence numbers and classified all 12 as nine delayed or repeated
  snapshots and three other-round packets. Do not extrapolate those
  proportions to the partially instrumented runs.
- Next compare isolated CPU samples and browser pacing, check the QA kit
  from a fresh extraction and verify the final branch and bundle.

**09:42** Code still `2040aa6`, tree changes confined to this report.
`bash ../scratch/release-cpu/run.sh v35 v35 && python3 ../scratch/release-cpu/summary.py v35 > ../scratch/release-cpu/v35/summary.log` passed.
Pinned CPU 2, Node 24.22.3 single threaded on AMD EPYC 9V45, Linux VM
with four CPUs of quota. High board fixture, seed 0x5EED23, 1920×1080
layout, staggered 30 Hz motion including squares, simulated 5 s warm-up,
12 s measured, scheduling 60/120/240/400 updates per second in A B B A
order. Use the current probe in both checkouts. A is `07adf67`, B is
`2040aa6`. Per process drop repeat 0 of 4 for each of the 32 scenarios.
256 samples per build, six retained repeats per scenario. Time per update
in µs, command generation only. Excludes packet generation, real drawing,
the game loop, compositor, themes and GPU. No frame-rate inference.

- Eight online with effects, 60 Hz, median thread time 552.8 → 194.4
  (−358.4, −64.8%, ranges 522–756 and 183–265). Median of run means
  for elapsed time 555.8 → 194.6, median/p95/p99 537.0/1,067/1,816.9
  → 187.2/351.6/455.9. Same 1,176 paints, 1,498,260 board commands and
  587,196 overlay commands, half as many hash computations. 400 Hz
  thread time 176.7 → 80.8 (−54.2%). At 120–400 Hz about 7% more
  board paints in active runs with the square repaint fix. A few p99.9
  values move the other way, e.g. eight-player 120 Hz play without
  added effects 1,261 → 1,450. Command counts at other rates and full
  ranges are included in the separate QA kit.
- Next complete production pacing at 60 Hz and independently rerun the
  CPU matrix through the portable scripts. Preserve the double-storage
  failure in the kit. Review handoff and recovery after verification.

**09:49** Verified `d87aeb2`. Only report updates since `2040aa6`.
`(cd ../scratch/qa35 && QA_CPU=2 bash cpu/run.sh game release && python3 cpu/summary.py release > results/board-cpu-repeat.txt)` on the identical CPU as the first run,
through the kit. 256 samples per side again. 60 Hz online eight with
effects thread medians 527.8 → 193.4 µs (−63.4%). 400 Hz 175.6 → 74.6
(−57.5%). Combined 60 Hz median across twelve retained repetitions
541.65 → 193.4 µs. Ranges do not overlap for this case.

- `(set -eo pipefail; cd ../scratch/qa35/browser && PATH="/workspace/scratch/apt/pkg/usr/bin:$PATH" CPUS=0,1,2,3 bash isolated.sh final && python3 metrics.py final*.json | tee final.txt)`, same production previews as 09:31. Baseline
  and candidate reached 59.836 and 59.869 FPS, median of two runs each.
  1% lows 35.43 → 36.39, 0.1% lows 21.49 → 20.80. P99.9 intervals
  40.45 → 45.55 ms. Median keydown to changed Phaser postrender
  6.2 → 8.85 ms with ranges 3.8–8.6 and 4.6–13.1. All 72 trusted
  presses accounted for. Foreground only, see final table for combined
  results. Stopped both private Vite previews after the first series.
  Reverse run first exited 126 before launching a browser. Restored
  executable bits on the QA shell scripts, restarted both previews and
  repeated in B A A B order with `REVERSE=1 ./isolated.sh reverse`.
- P0 separate disputed-winner diagnostic on the final game.
  `(cd ../scratch/qa35/soak && QA_CPU=4 ./run.sh partition.test.js)`. Real serialized session and migration code,
  fake clock, stopped board loop, three players, seed 1630. Inject a
  1,300 point goal at H0 after 1,000–12,500 ms, another at P1 after
  16,000 ms, restore the link at 25,100 ms, then let 20 s elapse.
  Seven of 20 fail single-winner safety. In the one-way case at
  7,900 ms H0 awarded itself the round and P1 and P2 awarded P1.
  At 8,000 ms H0 retired and only P1 won. This boundary depends on
  packet history. Six such splits outbound, one with both directions
  lost. The 117-match run tests different failures. No change to
  authority rules during verification.
- Initialized a new local repository with just the starting commit and
  its trees. `git fsck --no-dangling` passed. Next compare partitions across builds,
  finish reversed pacing, rerun all 115 changed test files with the
  independent install, validate a fresh copy of the QA kit and transfer
  the final local bundle.

**09:54** Verified `63741b3`. Same code `2040aa6`. Reversed pacing
completed with `(cd ../scratch/qa35/browser && CPUS=0,1,2,3 REVERSE=1 ./isolated.sh reverse && python3 metrics.py reverse*.json)` on the earlier Xvfb path and both previews.
All eight runs returned the same six dropped shapes ISOLZI and the
same end state. All 144 trusted presses showed a change at postrender.
The performance section reports the combined results. Both previews stopped.

- Compared `bash soak/partition.sh game` and `bash soak/partition.sh baseline`
  in the QA kit using identical transport cuts via the host mock channel
  because the old helper lacks dropOutgoing. Both commands exit 1.
  Baseline split all 20 times. Candidate split on outbound loss at 1,000,
  3,200, 4,900, 6,800, 7,500 and 7,900 ms, and two-way loss at 1,000 ms.
  No split in 13 other probes. See `results/partition-*.json`.
- Independent v35p packaging installation, `git diff --name-only 07adf67..HEAD -- 'tests/*.test.js' > ../scratch/changed-files35.txt`
  followed by `(cd ../scratch/v35p && mapfile -t files < ../changed-files35.txt && taskset -c 0,1 node_modules/.bin/vitest run --maxWorkers=2 "${files[@]}")`.
  115 files, 2,105/2,105 passed in 34.70 s.
- Prepared the 115-entry QA zip outside Git including seven screenshots
  and a checksum manifest. Verified `unzip -t`, extracted into a new
  directory and ran `sha256sum --quiet -c SHA256SUMS`, `python3 review.py`
  and shell syntax checks. Linked the local game and original detached
  checkout using `./link-game.sh`. Reran `QA_CPU=4 ./soak/red.sh`,
  `bash replays/replay.sh`, `bash replays/physics.sh` and
  `node wire-size.mjs 10`. 17/17 former failures passed. Same 696
  viewings and 1,520 seeks. Matched stored physics summary byte for byte,
  same 1,117,000 full packet bytes over 1,000 synthetic frames.
  Both partition outcome files reproduced byte for byte. Storage
  results matched including the 12 failures. Byte comparison of the
  detailed acknowledgments failed on timestamps. Field comparison
  found only queuedAt differences, 32 settings and 32 keybinding records.
- Reran the separate-page browser tests against the dev server
  from the fresh extraction. `STALL=1 ./station.sh 5173 tap` showed
  a 240 ms injected pre-press stall, 300 ms tick, x = 4 → 3 on
  keydown and 3 after the whole tick. `HASH=1 ./station.sh 5173 paint`
  had zero missed opponent paints at seed 1630. Zero page errors.
  Stopped the dev server and retired the last four detached test trees
  after their checks. The 22-case matrix rerun uses the main task checkout.
- Next compare the matrix with the 09:15 campaign including the result
  boards and verify the final Git transfer.

**09:56** Final verification. Verified `b564177` on
`codex/serenity-overnight-2026-12-27`. Last tested code
`2040aa635af4e920e100ce29343003c5e7087f8b`. Main stayed at
`07adf67062f663e7f3c50d79a8511f5ea3a1430a`. The closing checkpoint
adds this entry to the tracked report. Use the branch tip for its hash.
The local handoff manifest records it after creation.

- In the freshly extracted QA kit's soak folder, reran
  `QA_CPU=2 ./run.sh matrix.test.js` and
  `QA_CPU=2 V2=1 CASES=0,2,3,10,11,15 OUT=raw ./run.sh matrix.test.js`.
  16/16 and 6/6 passed. Deep comparison of the 22 JSON records against
  the 09:15 campaign, excluding only generated recordId, matched all
  44 rounds including all 44 final board payloads. These are repeats,
  excluded from the campaign totals. QA zip SHA-256
  `4d9feeda2e90b8543da33e700199e350cf9f5580b9d5a1a7eaaf311991395812`.
- `GIT_NO_LAZY_FETCH=1 git fsck --no-dangling`, `git diff --check 07adf67..HEAD`
  and handoff commit reference checks passed. Reviewed all 244 changed
  paths. No binary patch or added skip, only or todo test markers.
  No task servers, browsers or test workers running. This container's
  PID 1 leaves defunct processes listed, including exited browser and
  build helpers. They cannot be reaped by the game. No service restart.
- Initial log `904aeb3` at 00:24:07. Largest gap between commits through
  the handoff 12m53s. All six intermediate WIP checkpoints resolved,
  `847e01d → 22284fe`, `ecb94cd → 3119619`, `264bdf6 → 4406600`,
  `0b1c457 → 5fb83d3`, `c213b31 → a115f22`, `c1c4666 → f39687c`.
  No failed commit or remaining WIP. Checked staged and unstaged
  diffs and untracked paths, clean before this entry. Only the task
  checkout remains. No pushes or publication. Final local checks after
  this commit are bundle restore, matching tip and tree, and clean status.
  First engineering follow-up is the disputed-winner probe above.
