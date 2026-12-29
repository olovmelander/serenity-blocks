# Multiplayer recovery transfer review

Started 2026-12-29 16:26:27 +01:00 Europe/Stockholm.
Continuing codex/serenity-performance-2026-12-29 at
420f00583bd2f04026bdda468e33c784e1b7d458. Clean index, working
tree and untracked list. No new overnight window. The deadlines in
OVERNIGHT_AUDIT.md are unchanged. Keep commits local.

## Coverage and first action

- Reproduce the 1,792 ms hold on four-player link 251227 and the
  long READY wait on duel link 770383. Compare event and packet times
  with MULTIPLAYER_CASCADE.md. Separate network waits from physics.
- Check whether a client can avoid an unnecessary freeze or get a safe
  recovery sooner. Keep host authority, contiguous input handling,
  reliable recovery, round fences and ADR-0014 capture rules.
- Pending paired simulations, negative cases, migration, rematches,
  regression suite, production checks and handoff. No live Steam or
  gaming hardware available in this session.

First run the unmodified build in independent simulated rooms. Resume
from the latest verified commit and this log.

## 16:33 CET. Reproduction and rejected first attempt

Verified 5599e109. Node 24.22.3 on Linux x64, four CPU quota, fake
clocks with real multiplayer loops and serialized mock transports.
Fresh runs of links 251227 and 770383 matched the previous timing,
board report, transfer, queue and input logs byte for byte.

- 251227 case 4. At 62,824 ms the host acknowledged all 387 inputs
  and showed one extra row from attack 31. P1 still had the Z from
  placement 92. A mismatch led to a freeze at 63,096 ms. The host
  accepted READY after 528 ms, waited 416 ms for a safe world and
  spent 848 ms on delivery. A 10,413-byte packet retried twice and
  the game retry waited behind it. The freeze lasted 1,792 ms.
- 770383 case 10. P1 froze at 282,952 ms. READY took 1,104 ms and
  delivery 272 ms. The host captured immediately after READY.
- In an isolated copy I tested a second snapshot confirming the same
  reliable notice after the host had been one lock behind. On 251227
  it avoided that freeze. Across 60 poor Wi-Fi games the total went
  from 429,072 to 434,096 ms and holds over a second from 26 to 29.
  Rejected this version. No change to the working game.

Next inspect disagreements on an older piece while the last drop is
in flight. Also measure actual encoded recovery sizes. Keep real Steam
delivery separate from simulated packet and CPU costs.
