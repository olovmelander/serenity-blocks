# Late multiplayer inputs

Started 29 December 2026 at 14:00:03, Europe/Stockholm (UTC+01:00).
Continuation of PERFORMANCE_SESSION.md on the same local branch.
The earlier overnight windows have ended. No deadline was extended.

- Branch codex/serenity-performance-2026-12-29
- Start 69f9199ed754e242dfcb21cf29d7e5bd5f54881f
- No staged, unstaged or untracked work. No changes to main or remote.
- Inspect the staged diff and check Git history and status at each save.
  Resume at the latest verified checkpoint with this file and git log.

## 14:01 CET. Reproduction and plan

Verified the original kit checksums. Replayed link 2704, case 10, two
players on simulated poor wifi at level 9. Two independent copies of
the starting game produced the saved command trace byte for byte.
Input 17 was retried. Drop 18 queued behind it. The host locked before
either arrived. Both commands were stale at 10,536 ms. The peer requested
the authoritative board at 10,680 ms and lost 336 ms of active play.

```bash
QA_CPU=1 bash "$kit/input-check.sh"
python3 "$kit/trace-stale.py"
```

1. Investigate getting a missing input to the host before the lock.
   Preserve reliable delivery, contiguous ordering, validation and host
   authority. No changes to gravity, lock delay or visual quality.
2. Check original and new peers, duplicates, reordering, loss, migration,
   rematches, stale inputs, fixed tick and the recovery handshake.
3. Compare seeded rooms and traffic, run regression and production checks
   and save a local handoff with limitations. No live Steam or gaming GPU.

Next action is an isolated transport experiment and protocol review.

## 14:09 CET. Isolated experiments

Verified 5c28630d with a clean index. Last verified game code is 69f9199e.
Kept both experimental copies outside the checkout. The transport already
has a no-delay send mode for the READY fence. Input 17 was unacknowledged
at drop 18, so the drop can carry a short copy on the same logical lane.

- Holding the original reliable deliveries fixed, a single copy with
  160 ms delay reached the host before lock. The host needed only 17
  and 18. The first mismatch moved from 10,680 to 23,896 ms. This single
  intervention increased active recovery time over all three matches
  from 11,792 to 14,560 ms. Dropping every copy preserved the entire
  original command trace. Later game decisions depend on delivery order.
- Compared a broad prototype against the saved starting build on six
  link seeds (2704, 1217, 6637, 35122, 27, 84003), cases 10, 4, 0 and
  3, three two-minute matches each. Active holds fell from 295,952 to
  226,224 ms with natural simulated loss and retries. Stale placements
  fell from 1,289 to 937. This also added 32.8% to input envelope
  bytes and 8,838 useless copies in clean rooms. Copies arriving second
  generated rejection noise. Discarded that prototype.
- An 80 ms outstanding-input gate avoided all clean-room copies in
  the first two links. Keep the reliable batch unchanged, skip any
  hint that would cross an input gap and measure a bounded version.
  Use the original join nonce, round, migration epoch, life and placement.
  Keep genuine stale rejections visible.

Next action is implementation with serialized-wire regressions. New
baseline runs are under way. No changes to the runtime yet.
