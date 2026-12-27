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
