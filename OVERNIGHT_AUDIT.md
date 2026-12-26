# Serenity Blocks overnight audit

**Fixed deadline** 2026-12-27 10:00:00 +01:00 (Europe/Stockholm, CET, 09:00 UTC).
Reserve 09:15–10:00 local for verification and handoff. First clock reading
2026-12-26 23:21:13 UTC (00:21:13 local). Never roll this window forward.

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
