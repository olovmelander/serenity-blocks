# Multiplayer recovery during overlapping cascades

Started 2026-12-29 15:16:24 +01:00 Europe/Stockholm on
`codex/serenity-performance-2026-12-29` at
`04f4e248c2be16e6a21cb58113198ce96184bb41`. This follow-up has no new
overnight deadline. Earlier windows in OVERNIGHT_AUDIT.md have closed.
No staged, unstaged or untracked changes at entry. The last verified game
change was 28e879e7. The published baseline remains 4153bd41.
Keep the checkpoints local. Resume from Git history and this journal.

## Initial coverage and next action

- Exercising the previous slowest eight-player recovery, link 731921,
  seed 11953, case 7, three two-minute rounds. Compare the host wait,
  input fence, transfer and final results with MULTIPLAYER_INPUT.md.
- Inspect why the peer needs recovery, when the controls freeze, and
  when the host can send a safe snapshot. Keep the complete world,
  contiguous input and authority checks in ADR-0014.
- Pending a reproduced cause, test a small fix on matched links including
  251227. Check the tail, total held time, requests, bytes and rematches.
- Pending regression, migration, endurance, source and production checks.
  Real Steam relay timing and gaming GPU measurements remain unavailable.

## 15:26 CET. Reproduction and rejected pilot

Verified 6ba9a423. Runtime unchanged. The control reproduced the input
timing, wire, mismatch and blocked-host logs byte for byte on link 731921
in a fresh copy. At 177,616 ms the host was waiting for P5's move 257.
The reliable packet retried, holding the next hard drop until 178,080.
The optional drop copy reached the host at 177,824, one piece too late.
The resulting 1,872 ms active hold included 1,444 ms waiting for every
other board to finish physics. The three rounds had 24 agreed results.

I tested an extra no-delay copy for lateral moves off a ledge in a
disposable checkout. One such copy at 160 ms prevented that mismatch.
With ordinary impairment the same three matches worsened overall from
11,424 to 13,456 ms held. With independent packet draws on nine
two- and four-seat links, 81 matches, stale inputs fell 1,335 to 1,257
but total held time rose 332,384 to 335,984 ms. Discarded the change.
The first diagnostic read the missing delivery array of a dropped packet.
After fixing that probe the timing, wire and board reports matched an
uninstrumented rerun. No runtime change or relaxed assertions.

Next inspect a different confirmed stall. On link 251227, case 4, round
one, the host consumed attack 31 between queue snapshots. P1 saw the
notice while one lock ahead. At placement 92 the score, lines, input
sequence and active piece agreed, but the well lacked a single row.
Three differences at 62,824–62,872 ms led to a 1,792 ms hold. Check if
the earlier frame can prove the missing lift without assuming any holes.

## 15:32 CET. Separate host timing from the need for a snapshot

Verified ddd8e0aa. The control is still clean. Two further isolated
experiments used the same frame schedules, snapshot protocol and link
settings as the previous session. No change to lock or cascade speed.

- The four-player host showed the missing burst while one lock behind
  its owner. Removing that last lock on a copy and proving the complete
  lift on both snapshots avoided the first 1,792 ms hold on 251227.
  Across 117 four-player games (20 poor Wi-Fi, 19 lossy links, three
  matches each), holds went from 530,608 to 538,752 ms. Holds over
  a second went from 27 to 34. Discarded this pilot too.
- P5 on 731921 had a stronger signal. At 178,016 ms the last two
  unacknowledged commands were a move and hard drop for piece 63.
  On a detached board, landing that same S at the earlier column
  reproduced the complete host well. No clear, garbage or RNG change.
  Both simulations were already playing piece 64. The prototype
  corrected the single lock before the backstop. Held time went
  from 11,424 to 9,024 ms and the longest hold from 1,872 to 1,008 ms.
  On 60 two-player games it went from 187,392 to 184,064 ms, with
  two versus three holds over a second. Individual links vary.

Next test a contiguous run of horizontal taps before the drop. Keep all
unproven cases on the original full recovery path. Add regression tests
for real serialized sessions, including malformed and stale evidence,
before committing any runtime change. Temporary experiments are outside
the repository. No unfinished game edits.

## 15:37 CET. P1 gravity lock on the previous piece

02d69924 is the last verified checkpoint. This change reconstructs the
two legal landings from a contiguous run of unacknowledged horizontal
taps and one hard drop on the previous piece. It requires the complete
host well, body grouping, garbage colours, empty queues, unchanged attack
sequence, piece cursor, preview, score, progression and safe falling pose.
No new messages or timing changes. The peer keeps the real current piece,
its fall clock and input history until the ordinary acknowledgements.
The original whole-world recovery and its idle requirement are unchanged.

The serialized ledge regression failed on the original code at board
equality while the host still acknowledged zero inputs. All 25 new cases
passed here. They include two taps, duplicates, malformed and stale
evidence and the full recovery fallback. The related suite passed 557
tests across 28 files. Fixed the first draft's lint errors and line
length warnings. Targeted ESLint, typecheck and the 255-file TypeScript
ratchet passed. Fresh paired control runs have started.

```bash
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{online-session-gravity-recovery,online-session-drop-hint,online-session-placement,online-session-input-handoff,online-session-round-*,ffa-input-*,ffa-fixed-*,ffa-join-handshake,ffa-resync*,ffa-peer-board*,ffa-*garbage*,ffa-*blind*,ffa-desync*,match-compatibility,*host-migration*,*rematch*}.test.js
node_modules/.bin/eslint src/core/multiplayer/ffa/gravity-lock.js src/core/multiplayer/ffa/late-garbage.js src/core/multiplayer/ffa/peer-board-agreement.js tests/unit/online-session-gravity-recovery.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
```

Next verify this checkpoint across room sizes, the original trace,
mixed peers, partitions, rematches, longer rounds, suite and build.

## 15:45 CET. Isolated reproduction on 14c1228c

Verified 14c1228c on a clean branch. The peer agreement check calls
replayGravityLock in src/core/multiplayer/ffa/gravity-lock.js. The
existing late-garbage.js compares the well and falling piece for both
repairs. The replay is limited to one to nine consecutive lateral taps
in one direction. No rollback of an attack, score or active cascade.

- Repeated all 88 control cases against the prior build's measurements.
  Timing, board and transfer reports matched byte for byte. Only the
  random session and handshake nonces differed in sampled input copies.
- Ran the kit's one-lock.sh against the checked-in change. A test spy
  permits only the P5 correction in the three matches. Earlier repairs
  would change the later inputs and obscure this trace. The first probe
  expected one host frame at 178,016 ms. There were two. Now assert that
  the first (placement 63) only acknowledges input 256. On the second
  (64), the S moves from (8,8) to the host's (7,7). The L is still the
  same object at y=5, 39 ms into its fall. Inputs 257 and 258 remain
  pending. The 1,872 ms hold never starts. This isolates the cause.
  Unrestricted paired results follow separately.
- lock-fuzz.sh seed 29122026 used an independent cell-by-cell landing
  calculation across all shapes and rotations. Of 11,089 valid local
  locks, 5,253 legal alternatives matched, 5,708 paths were blocked
  and 128 host alternatives cleared a line. Each removal of an input
  also prevented repair. The initial counter grouped clears with blocked
  paths. Counting clears first fixed the coverage check.
- cross-verify.sh passed 20 winner partitions, 84 election checks and
  both sets of 17 timing and lifecycle tests. Mixed 04f4e248 and 14c1228c
  hosts and peers agreed on 192/192 results in 48 games, 32 rematches.
  Both snapshot protocols ran. All networking here is simulated.

Next finish unrestricted comparisons and endurance. In an isolated copy
two tests exposed that the peer log omits even successful local repairs.
Keep the gameplay build unchanged throughout its paired comparison,
then verify the diagnostic-only change and the Steam instructions.

## 15:47 CET. Keep geometric coverage in the regular test suite

Verified d622e5fd, game code 14c1228c. The new ffa-gravity-lock test
draws 64 stacks per orientation per shape. It calculates landings by
stepping down a row at a time and checks the entire lateral path.
Cases where the peer would clear a line are outside this model.
The two gravity recovery test files passed 32 tests after correcting
formatting reported by ESLint. The new file passes targeted ESLint.

```bash
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{ffa-gravity-lock,online-session-gravity-recovery}.test.js
```

Matched comparison and the eight-seat hour are in progress. No further
game changes during these paired runs.

## 15:51 CET. P2 diagnose stalls on the joining machine

Verified 702040cb. The 264 games per build finished on gameplay
04f4e248 and 14c1228c. Switched on the diagnostic fix only after the
primary comparisons finished. The joining client previously discarded
local repair, freeze, completion and cancellation entries in its event
log. Two tests reproduced empty logs. Added a narrow allowlist in the
existing bounded buffer. No new traffic. Host-only events stay private.

Targeted Vitest passed 307 tests in 18 files, including rematch, host
migration, resync, garbage, event log and both gravity tests. Ran
the commands in section E of TWO_MACHINE_STEAM_VALIDATION.md with mock
sessions. Both boot modes, 16 impairment checks and 26 tests passed.
Scoped ESLint showed 0 errors and the same 12 line length warnings in
ffa-p2p-game-state.js before and after. Typecheck, ratchet and
architecture checks passed.

```bash
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/online-session-gravity-recovery.test.js tests/unit/ffa-net-event-log.test.js tests/unit/{ffa-gravity-lock,ffa-resync*,ffa-*garbage*,online-session-drop-hint,ffa-peer-board*,*host-migration*,*rematch*}.test.js
QA_CPU=1 bash "$kit/steam-examples.sh"
```

Next check four more eight-player links, the hour soak, the mixed-build
and migration matrices and the full release checks.

## 15:57 CET. Paired games, timer cleanup and the deciding frame

Verified c133b402a635d0db4f9960cfc09a19a3ac8c054c, clean checkout.
The joining machine now records repairs. All simulation changes are in
14c1228c. The main 264 games used that code. The additional 24 games
also included the new diagnostics. Both used 04f4e248 as the control.

The Linux x64 runner used Node 24.22.3 on an AMD EPYC 9V45 with four
CPUs of quota. The tests drive separate instances of the actual game
loop with fake clocks and serialized mock traffic. No rendering, warm-up
or FPS measurement. Two and four seats use 16 ms ticks. Eight use V2
snapshots with frame intervals of 33, 7, 16, 32, 17, 4, 10 and 20 ms.
The main runs repeated 20 links at two and four seats, four links at
eight seats, then four more at eight. Three two-minute matches per
profile and link. The bot policy, initial seeds, settings and schedules
match. After a different outcome, later moves and packet draws can vary.
Lossy adds 50–150 ms delay, 5% loss, 5% duplication and 10% reordering.
Poor Wi-Fi adds 80–240 ms, 8% loss, 2% duplication, 15% reordering and
bursts of three drops. See the review kit for seeds and transport code.

Each active hold measures time spent frozen during recovery while alive
with a controllable piece and no local cascade. Samples are 16 ms apart.
Both arms played 288 games including 192 rematches. The 1,224 results
per build agreed exactly with that game's host. Zero send or decode
failures, stuck holds at exit or leftover timers.

| Recovery metric | 04f4e248 | New | Difference |
| --- | ---: | ---: | ---: |
| Active hold time | 804,096 ms | 787,856 ms | −16,240 ms (2.02% less) |
| Per remote seat minute | 429.51 ms | 420.84 ms | −8.67 ms |
| Holds affecting control | 1,854 | 1,818 | −36 |
| Median / p95 | 384 / 848 ms | 384 / 848 ms | 0 |
| p99 / maximum | 1,152 / 1,872 ms | 1,120 / 1,792 ms | −32 / −80 ms |
| Over one second | 34 | 31 | −3 |
| Stale placement rejections | 4,211 | 3,783 | −428 |
| Sampled input, snapshot and recovery bytes | 2,337,671,742 | 2,337,876,820 | +0.009% |

The byte counts exclude other traffic and Steam packet overhead.
Of 1,897 freezes on the new code, 1,887 completed at or above the
required input sequence. Ten ended with sync shutdown. Control had
1,937 freezes, 1,926 completed and 11 shutdowns. No unmatched freeze.
111 locks were corrected locally. One correction need not save one
freeze. Both arms include rejected inputs and interrupted transfers.
See expired.json for totals.

- On 731921 case 7, unrestricted recovery reduced total time held
  11,424 → 6,464 ms, maximum 1,872 → 864 ms. On the main 264 games the
  total fell 765,664 → 749,024 ms. On the additional 24 eight-seat
  games it rose 38,432 → 38,832 ms, with 3 → 1 holds over a second.
- Two-seat poor Wi-Fi improved 5.81% with 13 better and seven worse
  links. Holds over a second rose from two to three. Four-seat clean
  stayed at zero. Four-seat lossy improved 0.74%. Four-seat poor Wi-Fi
  was unchanged, including 1,792 ms on 251227.
- Across 96 three-game comparisons 22 improved, 12 worsened and 62
  tied. Excluding 731921 still saves 1.11% overall. Resampling the 26
  distinct link seeds as groups 10,000 times gave a central 95% range
  of −5.20% to +0.83%. This is a sensitivity check on selected links.
  The overall change is within sample variation.

The final local grids differed from the host at loop exit in 274 control
and 260 new views. These are inactive boards. They can advance during
result confirmation. On 1217, case 3, round three, P2 retained four
deaths locally while the confirmed result had three on both versions.
The first display replay used the wrong bot streams. Replaying with
the exact same streams and rematch seeds reproduced all seat metrics
and final states. Both scoreboards showed three on all four clients.
All 48 board presentations matched the deciding frame per build.

Next check the independent duel seeds, wider multiplayer matrix and
full suite. The simultaneous-cascade wait itself is still possible.
Do not reduce the host's consistency requirements to shorten it.

## 16:00 CET. Keep the final free step in the safety check

Verified 5cb9447f. Another input stream exposed one 128 ms recovery
even with no artificial latency. On link 35122, seed 517564, case 0,
the first match reached placement 50 with input 204 fully acknowledged
at 45,640 ms. Three garbage rows had grounded the host's I piece.
On P3 the same piece at (3,2) was still falling. Both builds correctly
chose full recovery at 45,704 ms. The boards agreed by 45,880 ms.
The test kit reproduces this with clean-case.sh on both versions.

Added a gravity lock regression that exercises the same guard. Copying
a legal pose alone would be unsafe. Removing the extra free step on
a disposable copy made the test fail with an incorrect agreement.
The real game passed all 92 tests in the four related files and scoped
ESLint passed. No runtime change.

```bash
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{ffa-gravity-lock,online-session-gravity-recovery,online-session-attack-parity,ffa-net-event-log}.test.js
```

Next record the 36 new seed pairs and finish the display and mode
checks. Last game code c133b402.

## 16:03 CET. Additional duels, endurance and production checks

Verified f7bcb7d5. Runtime unchanged since c133b402. Additional evidence
from the same runner, using separate scenarios and counts.

- **New seeds.** An extra 108 poor Wi-Fi duels per build varied both
  game and link seeds over 36 sets. All 216 results per build agreed.
  Active holds fell from 717 to 679, total from 305,552 to 284,992 ms
  (−6.73%). 19 sets improved, 12 worsened and five tied. p95 fell
  768 → 752 ms, p99 rose 928 → 944 ms. Both had three holds over a
  second and a 1,376 ms maximum. The resampled range included zero
  again (−14.05% to +0.55%). 97 gravity repairs. All 695 freezes ended,
  three with sync shutdown. No overall speed claim.
- **Long holds.** Across both paired sets the new build had 34 active
  holds over a second. Transfer dominated 16, host capture 14 and
  READY four. In 710 of 712 two- and four-seat samples where the host
  had all inputs but still waited, physics was active. On 251227 the
  1,792 ms hold included 528 ms for READY, 416 ms to capture and 848 ms
  for delivery. One 10,413-byte recovery sent at 64,040 ms incurred two
  transport retries. The game resent it at 64,640. The first arrived
  with the next observed completion at 64,888. Retain the reliable
  ordering until real Steam timing is measured.
- **Endurance.** Three 20-minute games with eight seats, case 7, V2,
  poor Wi-Fi link 1217, seeds 281229, 386484 and 33209. 24/24 agreed,
  167,852 inputs applied, 1,976 rejected, 161 attacks rejected, one
  request on cooldown. All 297 input barriers completed at or above
  their input fence. 30 gravity and 55 garbage corrections. No send or
  decode failures, errors or remaining simulation timers.
- **Network and presentation.** After c133b402 both host directions
  passed again against 04f4e248. 192/192 results including 32 rematches
  across 48 games, both snapshot formats. All 20 partitions, 84 election
  and two sets of 17 timing and lifecycle cases passed. In a separate
  42-game sweep all 186 results and all 996 final board presentations
  matched the deciding frame. 569 inactive grids differed. Poor Wi-Fi
  opponent state age stayed at 240 / 528 / 752 ms (p50 / p95 / p99).
  1,534 of 1,278,155 timestamped samples exceeded one second, none
  exceeded two. No missing grids. These checks observe draw arguments.
  No physical display timing. Sweep holds rose 65,328 → 67,760 ms
  against the previous session. Five rematch seeds differed. The
  comparable first games changed 21,520 → 21,552 ms.
- **Build.** At c133b402 typecheck, ratchet, boundaries, architecture,
  theme lifecycle and release gates passed. The repository lint gate
  passed at its prior 56 errors and 2,773 warnings, no fatal errors.
  Isolated production build passed with 2,485 modules and existing
  chunk warnings above 1,700 kB. Startup, Pages and IP checks passed.
  Compared with the previous build at 5562001d (identical to 04f4e248
  in source and build inputs), online-fixed-input grew from 563,593
  to 565,486 bytes (+1,893, 0.34%). Gzip level six grew 162,850 to
  163,513. Main stayed at 1,413,401 bytes.
- **Repeatability.** A new kit installation reproduced the isolated
  731921 proof, timings and randomized lock results byte for byte.
  Steam guide rerun passed both boot modes, 16 impairment checks and
  27 mock session checks including the new grounding guard.

Next finish the mode and spectator matrix. Run full Vitest on the
clean tree without any other CPU-heavy work. No changes pending.

## 16:24 CET. Final checks and handoff

The full run started and ended on the clean commit
8b9649011a523c12389a568d1561b56d864774c5. The last runtime change was
c133b402. The last regression test was f7bcb7d5. This handoff changes
only this file. Find its SHA with `git log -1 --oneline` or read
LOCAL_HEAD.txt in the review kit.

**Vitest passed.** 33,736 tests in 1,752 files, 1,112.62 seconds.
34 more passing checks than the previous session. No failures. The
same three conditional skips were two Three.js r187 checks and Crystal
Cave at Minimal. The multiplayer subset passed all 3,727 tests in 240
files. Direct ESLint on all eight changed JavaScript files had zero
errors and the same 12 line length warnings. No rules disabled.

**Integration passed.** The 86-match mode matrix includes the 42-game
sweep. 410/410 results agreed, 28 spectator views and 50 rematches.
Standard, Blind, Full Blind, Hot Potato, cancellation and Survivor ran.
Both formats retained the same comparison counts as the prior build.
Of 3,844 board comparisons, 15 were a piece ahead and 12 were inactive
grids. No unexplained physical differences remained. On the fixed 65 ms
link, four death counters showed the same two as the live host while
snapshot 1818 was 85 ms old and still showed one. Reproduced on the
prior build. 548 of 549 transfers completed. One was stopped on sync
shutdown in natural case 4 on both builds. No failed rematch, exhausted
retry budget, send or decode failure, or remaining simulation timer.

### Reproduce

See README.md in the local review kit for the exact commits, worktree
setup, additional seed pairs, comparison scripts, packaging checks and
full commands. The kit includes scripts and summaries outside Git.
From the candidate checkout after configuration, choose available CPUs.

```bash
qa="$kit/qa-tools"
export QA_CPU=1
bash "$kit/one-lock.sh"
bash "$kit/lock-fuzz.sh" trial1
bash "$kit/steam-examples.sh"
bash "$kit/clean-case.sh"
bash "$qa/cross-verify.sh" candidate Final "$QA_CPU"
bash "$qa/coverage-matrix.sh" candidate Verified "$QA_CPU"
bash "$kit/room-pairs.sh"
bash "$kit/eight-seats.sh" fixed
bash "$kit/extra-seats.sh" 23 4096 7049 121229
python3 "$kit/report-recovery.py" --extra
bash "$kit/hour.sh" hourDrop candidate 281229 1217
python3 "$kit/terminal.py"
bash "$kit/new-duels.sh"
python3 "$kit/report-recovery.py" --fresh
CHECK_CPUS=2 bash "$qa/verify-source.sh" stable
npm run check:release-gates
node scripts/ts-ratchet-check.mjs
CPUS=0,2,3 WORKERS=3 bash "$qa/full.sh" final
npm run build
install -Dm644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:pages-artifact
CI=true npm run check:ip-strings
```

### Remaining work in priority order

1. **P1.** Measure reliable delivery on Steam using the updated
   docs/TWO_MACHINE_STEAM_VALIDATION.md section E. Record transfer
   size, retransmissions and control holds across a rematch. Start
   with 251227 and the 770383 duel delayed at READY. Avoid guessing
   at retry thresholds from mock data.
2. **P1.** Keep testing overlapping cascades with independent input
   streams. Candidate four-player Wi-Fi still has 26 holds above one
   second. Unproven repairs must still wait for safe world capture.
3. **P2.** Run the High preset and native GPU benchmark on a gaming
   machine. This session did not measure hardware FPS, controller
   latency, display quality or real Steam transport. No changes to
   graphics, effects, scoring or speed.

All checkpoints are local to codex/serenity-performance-2026-12-29.
Starting SHA and prior published baseline are at the top. Reviewed
all 11 changed files and ran `git diff --check 04f4e248 HEAD`. No
failed checkpoint, unresolved edit or WIP. No push or deployment.
