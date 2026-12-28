# Multiplayer stability · 28 December 2026

Started 15:36 CET in Europe/Stockholm. The earlier overnight deadlines
are complete and unchanged. This follow-up has no new deadline.

- On codex/serenity-overnight-2026-12-27 at
  ac4f8ddac61712cb6c7827ea5c153c5d51a16819. No pre-existing staged,
  unstaged or untracked changes. Already 22 local commits past bc01895.
  Keep new commits local and leave main untouched.
- Read AGENTS.md, the architecture index, relevant decisions and prior
  journals. See [the preceding report](MULTIPLAYER_RESPONSE.md).
- Scratch replay fixtures in /workspace/scratch/sb-repair-28. The base
  copy contains the starting sources. Profiles and traces stay outside Git.
  Node 24.22.3, four CPU equivalents and 16 GiB. Mock links and software
  rendering here. Live Steam, native GPUs and controllers remain untested.

## Initial checklist

1. Reproduce resyncs and measure time with controls blocked. Identify
   the cause before changing prediction or recovery.
2. Count host bytes on matched workloads. Preserve the cadence of
   visible changes, acknowledgements, keyframes and late-join recovery.
3. Stress rematches with a watcher. Check retained heaps, listeners,
   timers and board history.
4. Repeat multiplayer, mixed-build and full regression checks and build.
   Check the branch, diff and local recovery bundle before handoff.

Next start the long-session control and trace impaired games at the
same seeds as the preceding audit. No fixes claimed yet.

## 15:52 CET · P1 late garbage and unnecessary recovery

Initial checkpoint b805fa3. Last verified code af91d46. A host that
lifted a board one lock before its owner could send three snapshots of
that older position after the peer had already caught up. The comparison
against the original history froze controls for an exact repair. On
seed 1630, 320 ms upstream and either 96 or 160 ms downstream, two
tests observed one unnecessary request apiece before the fix. Both now
see zero. Moving the holes on the peer still triggers exactly one repair
and restores the host board.

- In ffa/garbage-insert.js and ffa/peer-board-agreement.js, remember only
  the placement and row count of a clean local lift. Check the original
  well shifted by that count, matching holes, new garbage colours and
  four added cells of the expected type. No changed thresholds, timers,
  simulation writes, attack routing or protocol. The usual comparison
  runs on the next placement. New coverage in online-session-attack-parity.
- The targeted selection below passed 286 tests across 13 files. Types
  passed and ESLint found only an existing long line in garbage-insert.js.
- In the first 12 matches requests fell 136 → 107, total input holds
  71,616 → 57,824 ms. Holds over a second rose 7 → 8. Repeated on four
  additional link seeds before assessing duration.

### Five link seeds, 60 games and 210 final views per arm

| Profile | Requests before → after | Sum of peer holds in ms | Holds over 1 s |
| --- | ---: | ---: | ---: |
| 4-seat clean, level 1 | 10 → 10 | 640 → 640 | 0 → 0 |
| 4-seat lossy, level 1 | 138 → 115 | 51,216 → 44,928 | 1 → 0 |
| 4-seat Wi-Fi, level 1 | 378 → 284 | 235,264 → 182,944 | 35 → 32 |
| 2-seat Wi-Fi, level 9 | 169 → 147 | 84,480 → 77,776 | 5 → 6 |
| All | 695 → 556 (−20%) | 371,600 → 306,288 (−17.6%) | 41 → 38 |

All final views agreed. Requests fell on all five seeds. Recorded holds
fell 670 → 537. Duration of the remaining holds was mixed, p95 1,024 →
1,040 ms and max 1,712 → 1,760 ms. Requests when owner and live host
agreed on placement, score, lines and occupancy fell 64 → 2. That
diagnostic cannot alone prove a request is false. Snapshot bytes rose
375,607,930 → 378,410,329 (+0.75%). Both runs recorded 143,062 inputs
applied. Each simulated link used independent production loops, mock
transport, three timed two-minute games per case. Starting seeds 517564
(4 seats) and 7938 (2 seats). The bots react to the game, so subsequent
inputs and impairment draws can diverge after a changed recovery.

Run from the root with d pointing to the configured QA tools. Use
control for ac4f8dd and lift for af91d46, with unique output names.

```bash
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{ffa-peer-board-agreement,online-session-attack-parity,online-session-placement,online-session-input-handoff,online-session-round-recovery,online-session-final-boards,ffa-peer-local-sim,*garbage*}.test.js
for arm in control lift; do
  for link in 35122 27 1217 84003 192331; do
    CASES=10,4,0,3 QA_CPU=2 LINK=$link bash "$d/observe.sh" "$arm$link" "$arm"
  done
  python3 "$d/summary.py" "${arm}35122,${arm}27,${arm}1217,${arm}84003,${arm}192331"
done
```

The Chrome control completed 48 rounds with no validation errors.
Next check traffic between moves and CPU allocation on receive. Then
repeat the browser, compatibility, full-suite, matrix and build gates.
