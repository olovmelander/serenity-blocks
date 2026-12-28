# Serenity Blocks · second pass engineering report

27 December 2026, 12:01:28–22:01:28 CET (Europe/Stockholm).
Task branch `codex/serenity-overnight-2026-12-27`.
Started clean at `9950a30a98336658de3b04cb523653919b2895e5`.
The [overnight audit](OVERNIGHT_AUDIT.md) records the first pass, the original
7/20 partition failures and their fixes, and the eight ESLint fixes.

**Release assessment.** The most important fixes protect progress, keep games playable
after device and clock failures, and bring repeated multiplayer rounds into agreement.
Verify on live Steam and target GPUs before release. Simulated poor Wi-Fi can still
interrupt input for seconds. A faster opponent drawing path alone does not establish
a higher frame rate in a full match.

The [journal](SECOND_PASS.md) records failed attempts, scope, commands and measurements.
`CHANGES.md` in the companion QA kit maps each implementation commit to source and test files.
Use `git show <hash>` for the individual fix. Evidence below comes from the revision
named or the corresponding isolated trial, with final reruns listed separately.

## Follow-up after the GitHub backup

The [GitHub task branch](https://github.com/olovmelander/serenity-blocks/tree/codex/serenity-overnight-2026-12-27)
was backed up at `8293d8b4b9fe784fcaa4f3cefd1ec94f074c8b52`.
Main stayed at `07adf67062f663e7f3c50d79a8511f5ea3a1430a`.
The following changes are local. The last game change is
`102d9b89dc814ce170b8f317424bb370dedf30e7`.

**Final verification.** The uninterrupted suite on these sources passed
33,145 tests in 1,715 files, with three conditional skips and no failures
in 1,180.16 s. This adds 21 passing tests to the GitHub checkpoint.
An earlier run at `5f3204a` exposed one intermittent scheduler failure
under load. The fix in `a1555ee` is included in the final run.

The checkout production build passed in 7 m 17 s during the full suite.
All 1,215 files matched the Linux packaging build after normalizing paths
in the manifest. Boot, Pages artifact, IP, type, architecture, dependency,
lint ceiling and 11 standard release checks passed. The performance
gate checked its own logic and configuration. It skipped measured Odyssey
budgets because the repository lacks idle baselines. The strict store gate
still requires a Steam AppID and privacy contact.

| Priority | What changed and how it was verified | Commits and files |
| --- | --- | --- |
| P1 · waiting room | Ready could vanish during negotiation. Keep a press for the current attempt, discard it on cancellation or rejection, echo a changed roster in a duel and show already-ready players to spectators and late joiners. Four reproduced failures, six new tests and an updated packet trace. | `4ba5ac6` · ffa/join-handshake.js, lobby-events.js, presence.js, online-session-round-delivery.test.js and ffa-two-peer-event-stream.test.js |
| P1 · graphics startup | A missing context left a partial background renderer. Board creation errors were swallowed. Stop initialization, release the background on board failure and show graphics recovery advice with Restart. Two unit failures now pass. Chromium verified missing background and board contexts separately before and after reload. | `102d9b8` · main.js, rendering/renderer.js, ui/startup-error-box.js and startup-error-box.test.js |
| P2 · browser checks | A fixed delay could start the probe before the lobby existed. Missing clients and unusable traces could pass. Wait for actual readiness, fail incomplete recordings, seed bots and measure peer freezes through completion. 12 tests passed. | `5f3204a` · scripts/mp-soak.mjs, mp-soak-recovery.mjs and mp-soak.test.js |
| P2 · test reliability | In Node, Three r187 could yield after an 8 ms compile slice without a frame clock or scheduler. Supply a scheduler inside this test and force a 16 ms node build. All 16 cases passed eight consecutive runs, including timeouts and late completion. | `a1555ee` · webgpu-compute-pipeline-async.test.js |
| P2 · regression limits | Locked in 247 type-checked modules (was 218), nine lower architecture limits and the 286-error source lint ceiling (was 304). No rules disabled. There are still 286 errors and 2,796 warnings in the source scan. | `a551954`, `b871d39`, `6ef9170` · ts-ratchet.json, architecture-fitness.json and lint-ratchet.json |

**Ready before acceptance.** Two Chromium pages over the local mock transport,
1280×720, DPR 1, themes suspended, link seed 35122 and 900 ms added per
reliable send. The development join helper presses Ready once after 800 ms.
On the backup, both players saw the visitor as unready five seconds after
negotiation. The updated client held the press until acceptance and both
pages then showed Ready. No second user action or page exception.

**Multiplayer regression.** All 2,514 tests in 160 files passed.
All 17 attack offsets, 20 partitions, 84 migrations and 17 archived cases
passed. The 42-game sweep reproduced the backup's 186/186 agreed results,
290/290 completed recoveries and 996/996 matching render inputs at the
deciding frame. All 28 rematches ran. The same 530 internal grids differed
after confirmation. At cutoff 41 row and 21 acknowledgment comparisons
still differed. Nine freezes lasted at least a second, the longest 1,648 ms.
Total frozen player time held at 125,104 ms. Four-player mixed-version
tests against the backup covered both host directions and protocols, 48
matches, 32 rematches, 192/192 agreed results and 312/312 completed
recoveries. No timers left, failed sends or decoder failures in these
simulations. Live Steam remains unverified.

**Browser measurements.** Under concurrent test load, software Chromium
ran four playing pages for 90 s with the poor Wi-Fi preset and suspended
themes. All 64 movement probes applied during keydown. No observed returns
to older remote boards. Some changes were never shown and the longest
matched observation took 2,188 ms. Frame gaps reached 1,383 ms. The run
included 277 validation rejections, including replayed snapshots, with
no decode failures. A separate three-page run applied all 48 probes during
keydown. Two requested recoveries completed in 624 and 437 ms. These
are diagnostic samples, unsuitable for estimating hardware FPS or the
frequency of real-world stalls.

**P1 · themed lobby startup remains open.** On the latest sources,
two software-rendered Chromium pages used the same poor Wi-Fi preset,
seed 517564 and link seed 35122. On one CPU core with prewarming off,
the peer failed to receive the roster within 60 s. With themes suspended
the same check passed, including 32/32 in-event movements and one 388 ms
resync. The longest matched board delay in that control was 2,917 ms.

On two cores with normal theme warm-up, the host failed to reach active
play within 60 s. In a traced repeat, both pages showed both players
ready for round one, then the peer lost the session before play. The trace recorded
one WebGPU device loss, four WebGL context losses, 112 page errors in
GPU error scopes and compilation reporting, and a 16,833 ms host task.
Forcing only Forest to WebGL avoided those errors in one trial but
produced 42,989 ms host and 44,525 ms peer tasks. The roster timed out.
This exceeds the roughly ten-second join window in ffa/join-handshake.js.
No renderer defaults or deadlines were changed. The follow-up kit has
the trace generator, summary and commands. Reproduce on a native GPU
with a second machine to separate local renderer stalls from link delays.

**Packaged desktop.** The unsigned Linux x64 build passed the 1,253-file
package check. Its native modules resolved 44 client and 11 relay symbols.
Electron Builder warned about paths for eventemitter3 and @types/node.
In an isolated Xvfb profile, the WebGL-disabled launch displayed the
expected advice and reloaded through Restart after the warning cleared.
With ANGLE SwiftShader, the menu appeared after 68.5 s and play after
111.7 s. Two hard drops and pause, hold and resume passed. A prior
single-core trial hit Forest loading timeouts. Neither measurement is
representative of a desktop GPU. The normal renderer still needs WebGL.

## Player-facing fixes and coverage

| Priority and area | Fault, repair and evidence | Representative commits and files |
| --- | --- | --- |
| P0 · startup and audio | Stalled catalog requests or unavailable Web Audio could block launch or the next piece. Bound loading, keep silent playback safe and retry after recovery. Tested timeouts, mute, chapter reversal and production browser drops with no device. | `3f4c6a9`, `00fe0b2`, `58bde53`, `e47af9d` · music-loader.js, sound-manager.js, main.js |
| P0 · launch and countdown | Browser policy could throw on gamepad access. A backwards wall clock could trap input under the loading cover. Slow graphics initialization could trigger false wins before queued heartbeats were handled. Guard pad reads, use elapsed time and allow one bounded catch-up during a stalled countdown. Three games after a 37 s block passed eight board checks including rematches. | `b5606b3`, `2d36d8f`, `86fca16` · gamepad-access.js, cinematic-loading-overlay.js, session-time.js |
| P0 · Odyssey | A stale visit could overwrite a later save when a player left during loading. Scope callbacks and persistence to the loaded visit, keep retries and remove a duplicate write. Preserved level 2 and 43,750 points through the reproduced early exit. | `dd460a3`, `61bb7eb`, `b7dda62` · OdysseyMode.js, OdysseyStateManager.js |
| P1 · online attacks and movement | Garbage could arrive on either side of the lock or board delta. Verify exact masks and reachable moves on detached boards. Retain recovery when evidence is incomplete. Keep deferred moves and award validated clears once. In 64 overtaking cases all 32 valid notices avoided a pause and all 32 missing or wrong masks still triggered recovery. | `34cca5b`, `301f283`, `cf855ef`, `3884d28`, `7fb8448` · ffa/late-garbage.js, attack-request.js, input-defer.js |
| P1 · online results, migration and timing | Predictions could hide winners, change the rail order or count a draw as a win. Hold the deciding board, reconcile standings and combat totals, and limit personal records. Separate session time from dates for liveness, elections, respawn, Hot Potato and time limits. Opposite one-hour shifts previously eliminated a connected peer. | `98bba6c`, `ddf9739`, `595b947`, `0b3078d`, `e4924d8`, `8afd959`, `7e2f98f` · result-boards.js, online-steam-stats.js, match-clock.js |
| P1 · online display and Steam | Late repairs could replace fresher grids. Spectators could keep a prior round. Validate before painting, preserve live data, redraw on recovery, isolate lobby reads and serialize invites. Tested mock pages, both protocols and Electron preload with a synthetic relay. | `2cc33fb`, `1b55eab`, `acc9654`, `677adf3`, `82878ce`, `429a466` · steam-networking.js, OnlineMultiplayerMode.js, opponent-watch-manager.js |
| P1 · saves and settings | Partial acknowledgments, full disks and overlapping writes could leave stale retries or replace newer choices. Reconcile individual revisions and verified deliveries. The original 12 failures in 120 cases cleared. Checked legacy mappings, concurrent edits and 8,000 five-device history steps on disposable stores. | `837aad7`, `3313ecc`, `ebeb8da`, `3fa82c8`, `016d19d` · settings.js, cloud-preferences.js, steam-cloud-sync.js |
| P1 · solo, local and Infinity | Gravity, lock, impact and clear completion followed render boundaries. Use scheduled residual time or simulation ticks as appropriate. Fixed local goal ordering, same-tick targeting, seat-specific release, paused timers and stale rematch callbacks. Exercised scoring, replay seeks, collision, cascades, FFA, respawns and team rules. | `89c376a`, `8fc1171`, `223f57f`, `cea394c`, `e077f7b`, `777bf1c`, `48c0624` · game.js, physics.js, fixed tick runners, LocalMultiplayerMode.js |
| P1–P2 · controls and lifecycle | Blur, reconnect or menus could leave input held or drop a piece. Cancel superseded loads and stale replay choices. Restore Serenity pause intent and release its listeners. Stillfall left 256 callbacks after 256 synchronous restarts. Fixed run reached 10,000 restarts with a single loop and none after exit. | `e358f2d`, `cb814f4`, `5f15804`, `3614497`, `22a9fc5`, `908a8ee` · controls.js, gamepad-controller.js, GameModeManager.js, SerenityMode.js |
| P2–P3 · HUD and rendering | Hid blind cells in Last Standing minimaps until reveal, refit resized panels, restored compact solo and Infinity HUDs, parked hidden pointer work and reused settled opponent fields. Checked browser layouts, redraw, context recovery paths, draw digests and resource disposal. | `f5af84c`, `721bea5`, `599cf99`, `596aed1`, `3da2b0f`, `70e0129`, `f5f1838` · InfinityMinimap.js, keystone-solo.css, custom-cursor.js, opponent-watch-manager.js |

## Final verification and known gaps

The ten-hour pass ended on game and test code `32c683b1a10e83094909aaad11f36d5962342b19`.
The following table describes that checkpoint. After the two Cloud outages,
the uninterrupted run on those sources at `8293d8b` passed 33,124 tests
in 1,714 files, with three conditional skips, in 1,302.04 s.

| Final check on `32c683b` | Result |
| --- | --- |
| Multiplayer suite | 2,508/2,508 passed in 160 files, including both previous failures |
| Session simulations | 17/17 attack offsets, 20/20 partitions, 84/84 v2 migration cases and 17/17 archived regressions |
| Production build | Passed in 2 m 14 s. Boot closure, artifact and IP checks passed. Large chunks and mixed import warnings remain |
| Code checks | Typecheck, architecture fitness, ESLint ceiling and dependency boundaries passed |
| Standard release checks | 11/11 passed, 64 palettes checked. Strict store gate failed on missing Steam AppID and privacy contact |
| Integrity | Matched 5,135 files in the tested copy to Git, and rechecked the 5,128-file suite manifest |

**Ten-hour browser check.** Six rounds on the same connection passed 14/14
remote board checks, plus watcher draws and both standings clocks. With
opposite one-hour clock changes, mock poor Wi-Fi and concurrent tests,
the harness recorded 53 drops, 4 duplicates, 48 reordered packets and
31 reliable resends. All 33 rejections were explained by old round or
sequence numbers. No page errors. Median host-to-peer key-to-canvas time
was 739 ms, peer-to-host 432 ms. PSS after collection fell from 1,437 to
1,391 MiB between rounds 2 and 6. Document, node and listener counts held
steady on all three pages. See the combined browser check in the QA README,
with `MATCHES=6` and `python3 retained.py shiftedWifi 6`.

- A fresh page can lock a piece at elapsed time zero. Earlier code also used
  zero for no recent lock after a respawn. The cascade check became sensitive
  to runner uptime. Use the same no-lock value as a fresh round. The new
  test confirms that a real lock at zero holds the predicted board at 249 ms
  and adopts the host board at 250 ms. A late-join test checks the reset.
- The broad multiplayer rerun at `bc7b262` found this issue and an out-of-date
  rule-source fingerprint. It passed 2,505 of 2,507 tests. After the correction,
  all 67 focused checks passed. Two clients on the original code and two on
  the new code agreed on 192/192 results in 48 mixed-version games, including
  32 rematches across v1 and v2 and both host directions. The time source and
  bookkeeping changes preserve the match contract. Compatibility stays at 19.
- Performance gate self-tests passed but the measured Odyssey comparison
  was skipped because committed idle baselines were absent.
- The original winner-fix ESLint scope retained zero errors and 13 warnings
  with inline configuration disabled. The wider source scan dropped from
  304 to 286 errors and from 2,802 to 2,796 warnings. This remains lint debt.
- Earlier complete run `cb814f4` passed 32,957 tests with three conditional
  skips. A later run exposed Odyssey and audio failures, fixed in `b7dda62`
  and `7bdcf0c`. On `908a8ee`, 33,060 passed, three skipped and a 300 ms
  bake check took 388.5 ms. Three isolated reruns passed. The threshold is
  unchanged. Two interruptions to the Cloud machine disrupted final testing.
  No interrupted run counts as a pass.

## Replays, load and endurance

**Gameplay timing.** An early 30 Hz replay of seed 8088 at level 40 rejected
command 111 and ended at 51 locks against 59 at 60 Hz. In the later wide
variable-step control, 844 end-state comparisons differed. The corrected
runner at `223f57f` had zero across the same comparisons. Each physics
variant executed 2,417,904 commands and 457,128 locks. Inputs after frame
microtasks match the tested event-driven model. At level 20 seed 1 an
artificial burst of eight synchronous inputs inside one JS task still
exceeds the four-action buffer on both revisions.

The corrected deadline can change the score of a new run. One test now
locks at 890 ms. The command at 900 ms earns 122 total points, or 123 if
issued at 890 ms. The saved 900 ms recording still plays to 123 points
at 30, 60, 144, 240 and 400 Hz (`tests/unit/demo-motion.test.js`).

On fixed ticks, solo seed 271226 previously reached 1,856 placements at
144 Hz and 5,729 at 30 Hz. Tests after `cea394c` matched boards, spawns,
RNG, scores and inputs on 108 mode, rate and seed combinations, including a
0–298 ms burst schedule. Per schedule, six seeds covered 33,014 solo,
52,772 Infinity and 21,482 local placements. These are isolated deterministic
runners. The local timing test omits opponent attacks.

The repeat at level 40, seed 8088, ran 1,200 simulated seconds at 30, 60,
144, 240 and 400 Hz plus irregular bursts. All six output hashes matched
per mode. Each schedule covered 5,713 solo, 2,195 local and 5,717 Infinity locks.

**Mode coverage.** Production browser tests played solo → Infinity →
Serenity breathing → local against a bot → solo using keyboard input.
Solo layout passed 52 sizes at DPR 2 and 18 with the background active
at DPR 1. Team outcomes, blind and Last Standing rules, Odyssey transitions,
gamepad failures and save recovery have focused automated coverage. The
mission did not complete every campaign level or inspect every theme on
physical hardware.

**Browser endurance.** The 48-round development test used separate host, peer
and spectator pages, mock transport, simulated poor Wi-Fi, seeds starting
at 517564 and suspended heavy backgrounds. All 98 remote updates appeared
in 745 s. The harness counted 451 drops, 26 duplicates, 279 reorders and
238 reliable retries. Rejected packets had stale round or sequence stamps.
Driver-observed response reached 4.38 s with only one animation frame at
each endpoint. A later clean-link sample took 7.58 s from key to paint.
These remain real responsiveness risks on constrained hardware.

After forced collection, browser PSS was 1,485 MiB in round 2 and
1,396 MiB in round 48. Page listeners held at 734 / 720 / 695. Individual JS
heaps changed by +1.96 / +1.32 / −0.09 MiB. Opponent-tile disposal passed
364 cycles. Samples do not establish a bound for longer sessions or GPU memory.

## Performance evidence

Linux VM, AMD EPYC 9V45, four CPU quota, 16 GiB limit, Node 24.22.3,
Chromium 156 with software graphics and Electron 44.9.3 under Xvfb.
Each row compares matched runs for that change. Changes across rows are
not additive. Timing variation includes concurrent tests.

| Scenario | Before → after | Absolute and relative change |
| --- | --- | --- |
| 42 simulated games, total frozen player time | 182,960 → 125,104 ms | −57,856 ms (−31.6%) |
| Same, alive with a movable piece | 168,512 → 116,576 ms | −51,936 ms (−30.8%) |
| Eight link seeds, 144 games, active frozen time | 1,166,608 → 818,304 ms | −348,304 ms (−29.9%) |
| Electron, 32 × 4 KiB raw poll mean | 3.414 → 1.372 ms | −2.042 ms (−59.8%) |
| Electron, snapshot writer mean per packet | 30.89 → 14.23 µs | −16.66 µs (−53.9%) |
| Seven opponent canvases, solid play JS mean | 1.521 → 0.868 ms | −0.653 ms (−42.9%) |
| Same, lock burst JS mean | 3.645 → 0.996 ms | −2.649 ms (−72.7%) |
| Burst samples over 2.5 ms | 932 → 52 out of 1,800 | −880 (−94.4%) |

**Multiplayer.** Simulated hosts and peers used production handlers,
matching seeds and schedules, 16 ms sampling, adaptive inputs, loss,
latency, reordering and duplication. Pauses sum across players. In the
42-game sweep (`9950a30` to `bc7b262`), all 186 results agreed, including
28 rematches. Pauses fell from 418 to 274. Games with a pause ≥1 s went
from seven to three, but 20 games still reached 500 ms and peak duration
rose from 1,616 to 1,648 ms. At the cutoff, 41 row and 21 acknowledgment
comparisons differed on predicted local state, versus 26 and 17 before.
Those are comparisons of internal state.

The separate display pass measured the actual render inputs. All 996/996
presentations matched the host's deciding frame for visible occupancy and
piece pose. The same test also passed on the starting revision. By the
time confirmation completed, 530 of the 996 internal boards had different
occupancy from that earlier frame, including 15 of 42 host boards. The
test does not compare pixels. Peer frame age p50/95/99 held at 144/336/560 ms.
On the poor Wi-Fi profile, samples older than a second rose from
1,023/1,278,141 to 1,192/1,280,303. Late updates still matter.

The broader 144-game comparison (`9950a30` to `bc7b262`) sampled six
profiles with each of eight link seeds, with 720/720 results in agreement.
The eighth seed was rerun on the same frozen revision after a disconnect.
Games with a pause ≥1 s went from 61 to 49. Pause p50/95/99 went from
480/1,072/1,424 to 496/1,072/1,376 ms. Once a pause differs,
the bots' next inputs can change. Neither sample estimates the incidence
of pauses on live connections. Three additional 20-minute simulated
eight-seat matches on the timing trial ended with 24/24 agreed results,
477 completed transfers and zero cleanup timers. Rejections still occurred.

**Rendering and transport.** The renderer comparison used High, Forest,
1920×1080 at DPR 1, seven 14 px fields, 120 warm-up frames and 900
measured frames twice per side, in both orders. Burst JS p95/p99 went
from 7.6/22.3 to 1.7/8.2 ms. Frame rate held at 57.27 → 57.33 FPS.
The 1% / 0.1% lows changed from 11.37 / 5.71 to 11.25 / 5.00 FPS.
No sustained FPS improvement is established. Desktop polling used
2,560 samples. The encoder test used two ABBA sets of 96-snapshot
batches, 40 warm-ups and 180 measured batches. The separate text decoder
comparison changed by +0.9%, within variation. Electron loopback delivered
3,072/3,072 snapshots per protocol in simulated time and 256/256 per
protocol on real timers. Steam traffic, GPU execution and 400 FPS on High
remain unmeasured.

**Production sample.** Two paired blocks (ABBA and BAAB) compared
`9950a30` and `908a8ee` under concurrent test load. Four runs per build,
High, Forest suspended, 640×360, scale 1, 60 FPS cap, 12 s warm-up, 48 s
measurement and matching inputs, seed 20261227. FPS rose 53.63 → 53.80
(+0.32%). The 1% and 0.1% lows changed from 6.95 / 3.54 to 7.69 / 3.69
FPS. Median frame interval stayed at 16.7 ms.
Frame p95/p99 worsened from 25.85/63.1 to 27.55/67.2 ms (+6.6%/+6.5%).
Frames over 50 ms rose from 29.5 to 36.5 (+23.7%). Key-to-draw p95 rose
from 64.55 to 72.7 ms (+12.6%). CPU task time fell from 9,320 to 8,204 ms
(−12.0%) and ending PSS from 580 to 578.5 MiB. Draw calls/frame went from
1.118 to 1.114. Menu time rose from 7,846 to 8,149 ms (+3.9%).
The ranges overlapped on every measure. No reliable speedup.

## Reproduce the checks

Use disposable profiles. Run the following in the game repository with its
dependencies installed. The original host exposed CPU IDs 0–4. Adapt affinity
to the machine. Keep source and tests fixed for the entire suite.

```bash
taskset -c 1,3,4 npm test -- --maxWorkers=3 --no-cache --reporter=verbose
shopt -s nullglob
taskset -c 0 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{online-*,ffa*,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes,*peer-liveness*,*round*,*versus*,*multiplayer*,network*,host-migration*,*result-*}.test.js
node_modules/.bin/eslint --no-inline-config --report-unused-disable-directives \
  $(git diff --name-only 3bc87fd 1e9bbea -- '*.js') tests/unit/ffa-countdown-lifecycle.test.js
npm run typecheck
npm run lint:ci
npm run check:boundaries
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run build
npm run check:pages-artifact
npm run check:ip-strings
npm run perf:budgets:gate
npm run check:release-gates
SERENITY_RELEASE=1 npm run check:release-gates
```

For the network diagnostics start `npm run dev -- --host 127.0.0.1 --port 5198 --strictPort`.
Use an installed Playwright and a Chromium binary. Run the following in a
second shell from the checkout. The follow-up kit also contains the early
Ready comparison and the independent graphics and packaged startup checks.

```bash
shared=(--base=http://127.0.0.1:5198 --chrome=/usr/bin/chromium --extra=noThemeWarm=1 --impair="netImpair=badwifi&netSeed=35122")
node scripts/mp-soak.mjs "${shared[@]}" --players=4 --seconds=90 --seed=517564 --suspendTheme --out=/tmp/serenity-four
node scripts/mp-soak.mjs "${shared[@]}" --players=3 --seconds=13 --seed=0 --probeResync --suspendTheme --out=/tmp/serenity-recovery
node scripts/mp-soak.mjs --report=/tmp/serenity-recovery
```

In a fresh QA extraction outside the checkout, use two installed checkouts
at the candidate and `9950a30`. The mock soak uses actual session handlers
in one process. The browser test uses separate pages over local mock transport.

```bash
sha256sum --quiet -c SHA256SUMS
bash setup.sh /absolute/path/to/candidate /absolute/path/to/baseline
export QA_CPU=2
bash smoke.sh verify
bash fixture.sh duration current
(cd duration/soak && bash extended.sh)
(cd duration/storage && bash run.sh)
EXACT=1 bash edge/overtake.sh valid current 2
bash edge/clock-stream.sh shifted current 2
bash wire.sh sweep current 2
node aggregate.cjs sweep
bash eyes.sh deciding current sweep 2
bash cross.sh newHost current P1,P3 1
bash cross.sh oldHost current H0,P2 3
node controls-verify/puzzle.mjs ../current fixed 10000
kit="$PWD"
(cd current && BURSTS=1 VERIFY=1 taskset -c 2 node "$kit/cadence-review/clock-activation.mjs" 8088 1200 40 solo,local,inf)
```

See the QA README for browser dependencies, production paired runs, memory,
Electron, GPU and Steam procedures. The journal includes individual trial
seeds, exact commands and previous revisions. Historical scratch names identify
copies of those revisions.

## Remaining priorities

1. **P0 for store release** Supply the production Steam application ID and approved
   privacy contact. Repeat the strict release check and verify a signed package.
2. **P1** Trace Forest prewarming, context loss and admission to a cold lobby
   on separate machines with native GPUs. Run real Steam sessions and verify
   both protocols, authority loss, late joins, time corrections, rematches,
   the next lobby, cloud quotas and recovery.
3. **P1** Investigate the remaining one-second-plus pauses. Record input,
   host queue, reply, render and display times on native machines. Include
   late placement, simultaneous attacks and a host leaving during a clear.
4. **P1** Capture CPU and GPU timelines during cold WebGL startup, extended
   High-quality play, context recovery and resize. Compare solo and eight-seat
   sessions under identical settings on a target GPU.
5. **P2** Exercise physical controllers, device loss, remapping, audio
   recovery, fullscreen and long theme changes on packaged desktop builds.
   Verify the input burst limit against actual device traces before changing it.

## Recovery

The GitHub backup contains both earlier passes. For this checkout use
`git log -12 --oneline` and
`git status --short --branch`, then inspect both `git diff` and
`git diff --cached`. The newest commit is authoritative. Read both logs,
preserve their fixed deadlines and retain any subsequent user edits.
The timing checkpoint `734a4ea` was completed in `8fc1171`, `3db246f` and
follow-ups. No history rewrite is needed.

The incremental recovery bundle contains the local work after the backup.
In a separate repository containing the backup at `8293d8b`, use a fresh branch name.

```bash
bundle=/absolute/path/to/Serenity-Blocks-Lobby-Followup-2026-12-27.bundle
git bundle verify "$bundle"
git bundle list-heads "$bundle"
git fetch "$bundle" refs/heads/codex/serenity-overnight-2026-12-27:refs/heads/review-serenity-2026-12-27
git log -1 --oneline review-serenity-2026-12-27
```
