# Serenity Blocks · preflight · 28–29 December 2026

Started 2026-12-28 19:34 CET. Finish by **2026-12-29 08:00:00 +01:00**
in Europe/Stockholm (07:00 UTC), earlier if complete. This is a new
session. Earlier overnight logs and their deadlines remain historical.

- Clean working tree and index on codex/serenity-overnight-2026-12-27
  at 82b3f9c4, same tree as the merged main. No user edits or untracked
  files. Read AGENTS.md, architecture index and prior reports.
- Fresh local branch codex/serenity-preflight-2026-12-28 from origin/main
  6cf8def240cc2ccb824608b3122109063509dbfd. Leave the published site and
  main alone. Commit only scoped, reviewed changes here.
- Start with MULTIPLAYER_STABILITY.md and the matching QA kit. Node
  24.22.3, four CPU equivalents, Chromium software graphics. Use disposable
  profiles. Live Steam, native GPU and controller tests need hardware.
- On interruption, inspect log, branch, status and both diffs. The latest
  verified commits are in Git. Scratch work in /workspace/scratch/sb-flight-28.

## Coverage plan

1. Reproduce the long input holds, trace delivery and safe capture.
   Recheck partitions, migrations, rematches, CPU and remote latency.
2. Run long stability, placement, mode and theme lifecycle exercises.
   Check timing, seeded replays, game rules, bot decisions and cost.
3. Investigate touch startup and layouts, dependency and lint debt.
4. Prepare a repeatable native performance run and validate its reports.
5. Verify the integrated diff, suite, gates, web build and recovery copy.

Initial evidence from the merged release includes 29 long active input
holds, 33,431 passing tests, three conditional skips, 261 lint errors
and nine development dependency advisories. Next isolate the baseline
and start the endurance workloads. No fixes claimed yet.
