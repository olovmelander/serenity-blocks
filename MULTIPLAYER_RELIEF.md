# Multiplayer recovery during unrelated cascades

Started 2026-12-29 18:46:32 +01:00 Europe/Stockholm on
codex/serenity-performance-2026-12-29 at
b8ee10c75f2db593a8f5c7a2e842dce8d589d041. Index, tracked and
untracked files clean. The overnight deadlines remain unchanged.
This is a new local follow-up to MULTIPLAYER_TRANSFER.md.

- Reproduce the 1,808 ms pause on 2 Mbps link 840341 and 1,680 ms
  on link 437. Compare the host, client and input fence at each step.
- Find a safe way for one player to recover while others cascade.
  Keep exact global transfers idle, preserve gameplay and visuals.
- Verify authority, garbage, input sequence, disconnects, migration,
  mixed versions, rematches, repeated links, build and test suite.
  Live Steam and gaming GPU testing remain unavailable here.

Next trace the two unmodified replays and review the recovery contract.

## 19:00 CET | P1 live recovery, d7d1c0f5

Started at d7701734 (log only). Replayed both hangs on b8ee10c7.
Node 24.22.3, Linux, simulated independent clients, seed 517564,
level 1, three two-minute games per link. Wi-Fi model uses 80–240 ms,
8% loss with bursts, 2% duplication and 15% reordering. Link 840341
adds a serialized 2 Mbps uplink per sender. Held time excludes the
player's own unavailable gameplay. No rendering, quality or rules changed.

A complete input prefix still waited behind unrelated physics in
join-syncpoint.js. A regression test on unchanged code still had P1
frozen after 128 ms with P2 clearing. The negotiated one-board repair
uses the existing reliable transfer and an exact isolated capture.
See ADR 0014 for scope and exclusions. Old clients still get the full
idle window, including the original adjacent-lock regression.

| P1, simulated ms | Held before / after | Host wait | Delivery |
| --- | ---: | ---: | ---: |
| 840341 at 347384 | 1808 / 304 | 1188 / 64 | 524 / 144 |
| 437 at 204112 | 1680 / 560 | 1044 / 212 | 492 / 204 |

These paired runs delayed the capability offer in a disposable copy
until just before the incident. Dispatch and READY times were identical.
Changing earlier recoveries changes later traffic. Compare unrestricted
runs separately. No Steam or GPU measurements.

- 683/683 targeted checks across 28 files passed, including 17 new
  board cases, full and scoped placement, transfers, rematches and
  migration. Run `npx vitest run tests/unit/online-session-board-recovery.test.js tests/unit/online-session-placement.test.js`.
- `npm run typecheck`, TS ratchet and architecture fitness passed.
  Scoped ESLint has zero errors and 12 existing line-length warnings.
  Earlier test iterations caught an extra argument passed on the full
  path and the need for distinct old/new capability cases. Both resolved.
- Next compare 40 original links and 8 capped links against b8ee10c7,
  inspect delayed packets and run compatibility, stress, full suite and build.

## 19:09 CET | P1 placement recovery and failure handling

Verified log 422743f1, fix 03bd336d and tests 5a93b4ab. The latter
only adds test coverage. No pending source edits.

The host can reject expired or excessively advanced placement batches
before the usual same-piece comparison. Both cases left controls frozen
after three rejected inputs in the new production-loop tests. They now
use the same isolated repair once the contiguous prefix is complete.
Link 831284 at 234832 ms showed 1008 → 864 ms of held time. Only one
such fully playable case occurred in the first 120-game pass. Later
traffic changed and the three games on that link had 1904 ms more
total held time than d7d1c0f5. No claim of an aggregate placement win.

- The two new tests failed before the change and passed afterwards,
  including the next move at sequence four. The related run passed
  685/685. A further 58/58 checks include three new tests for a changed
  life followed by full retry, receiver physics, and capture interrupted
  by owner physics. The expected failed apply is asserted.
- A separate trial also scoped eligible repairs when all boards were
  idle. In 24 capped four-player games that reduced recovery traffic but
  increased aggregate held time from 160976 to 171456 ms relative to
  d7d1c0f5. Discarded that trial. Normal idle transfers stay unchanged.
- Replayed both original incidents from the portable scripts on the final
  source. Every recorded pre-incident comparison frame, recovery packet,
  impairment decision for those packets, event and freeze span matched
  the controls. Both paired timing results were identical to the first run.

Next validate unrestricted replays on 03bd336d, final boards, mixed
versions, partitions, long sessions, source gates, production and suite.
