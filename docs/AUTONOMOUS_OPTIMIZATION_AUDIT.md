# Autonomous optimization audit

- Session start 2026-12-29T23:52:20+01:00 Europe/Stockholm
- Fixed deadline 2026-12-30T09:00:00+01:00 Europe/Stockholm
- Current phase 1–2, safety and discovery
- Current item Save protection and local deterministic fixtures
- Last verified code commit 5f7c1100 (starting baseline)
- Next action Review existing recovery paths, isolate a failing case
- Remaining time 8h 45m 03s at 2026-12-30T00:14:57+01:00

## Night of 29–30 December 2026

Started at 2026-12-29T23:52:20+01:00 on codex/serenity-performance-2026-12-29 at 5f7c11007facb2071fcbe716e098465e3f1e236d.
Stockholm local calendar deadline 2026-12-30T09:00:00+01:00. Final verification
begins by 08:15 on 30 December or earlier as measured gates require.
No staged, unstaged or untracked changes at entry. Work stays local on
this branch. Earlier multiplayer work is out of scope. Run shared tests unchanged.

### Scope and constraints

Standard and Journey, Odyssey, Infinity, Stillfall, Serenity, Breathwork,
local versus, input, data, audio, UI, core, rendering, startup and desktop.
Gameplay and visual fidelity are fixed. No direct theme or chapter edits
without the required visual checks. Use disposable profiles and no downloads.
No online, Steam networking or matchmaking investigation.

### History

- 2026-12-29T23:53:22+01:00 Read governance, architecture index and selected decisions,
  Pages workflow, package scripts, earlier audits and Git state. ADR 0016
  requires matched content and a verified instrument. Treat timing differences
  below 10% or within observed variance as noise. No GPU claims.
- The checkout has a pre-existing dist and limited disk space. Use an isolated
  materialized source copy for builds. The locally cached Pages study matches
  Git blob 65d6422da2e49408ee776355b5fb0f13dbcf2b76. Node dependencies
  are present. No Electron runtime or package caches. No online audit step.

### Findings

ID | Subsystem | File or symbol | Evidence | Impact | Tier | Risk | Proposed fix | Verification | Status
---|---|---|---|---|---|---|---|---|---

### Baseline on 5f7c1100 · 2026-12-30T00:14:57+01:00

Started 23:54:08. Finished 00:14:17. Node 24.22.3, Vitest 4.1.12,
Linux x64, 4 CPU quota, 16 GiB cgroup memory, offline. Existing node_modules.
Every command below returned zero. Elapsed wall seconds are for planning.
No comparison of build speed based on one run.

| Command | Seconds | Observations |
| --- | ---: | --- |
| npm run typecheck | 13 | Pass |
| node scripts/ts-ratchet-check.mjs | 1 | Pass |
| npm run lint:ci | 82 | 56 errors at baseline, 2,773 warnings, 0 fatal |
| node scripts/architecture-fitness-check.mjs | 1 | Pass |
| npm run audit:theme-lifecycle | 3 | Static checks passed |
| npm run check:boundaries | 7 | Pass |
| npm test -- --maxWorkers=2 --no-cache --reporter=verbose | 1029 | 1,753 files, 33,832 passed, 0 failed, 3 skipped |
| npm run perf:budgets:gate | <1 | Self-test and schema passed, no committed steady-state baseline |
| npm run check:release-gates | <1 | Missing release AppID and privacy contact warnings |
| npm run build | 62 | 2,485 modules, 614,888,646 bytes after CI asset copy |
| npm run check:boot-closure | <1 | Entry 3 chunks 12 KB, main 4 chunks 1,402 KB |
| CI=true npm run check:ip-strings | 5 | Pass |
| npm run check:pages-artifact | 1 | Pass |

Main JS 1,413.40 kB (gzip 406.64). Largest JS Odyssey gameplay reveal 2,274.09 kB
and Shifting Sands 1,971.19 kB. Twelve mixed import warnings and large chunks.
Two older Three.js binding cases and a Crystal Cave Minimal shader case skipped.
Runs use CPUs 0,2,3 for tests, 0,1 for builds and a 4 GiB Node build heap.
No install, package audit, deployment or native packaging. Electron 44 binary
and builder caches absent. Existing distribution is untouched.

### Ranked starting points

1. Reproduce storage, restore and interrupted-write failures in local progression.
2. Check keyboard, controller and focus cancellation, audio and Breathwork exits.
3. Establish deterministic high refresh and tall board workload evidence.
4. Check Phaser ownership, local versus churn, UI updates and hidden work.
5. Check menu, boot and desktop lifecycle, accessibility and maintenance gaps.

Use Tier A for proved logic fixes. Preserve normal timing. Tier B count 0.
Defer GPU and gameplay changes to proposals. Use the same offline gates on
each code change. Reuse those results for documentation-only checkpoints.
