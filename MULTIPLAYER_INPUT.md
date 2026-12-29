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
