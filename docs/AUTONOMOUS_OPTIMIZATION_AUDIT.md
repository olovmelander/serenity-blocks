# Autonomous optimization audit

- Session start 2026-12-29T23:52:20+01:00 Europe/Stockholm
- Fixed deadline 2026-12-30T09:00:00+01:00 Europe/Stockholm
- Current phase 3, implementation
- Current item Checkpoint 1 · replay and Infinity workload
- Last verified code commit 150cb614
- Next action Reuse offline single-player replay drivers and check scope before engine work
- Remaining time 7h 37m 03s at 2026-12-30T01:22:57+01:00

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
N03 | Breathwork | BreathworkChimes.bell, tone and _partial | 5 failing assertions including thrown bus lookup and retained voice after oscillator error | session interruption, retained gain graph and callback | A | low | own nodes before configuring them and release on failure or completion | breathwork-chimes injected Web Audio failures | verified 150cb614
N02 | Local controls | GamepadController.rescan, poll, setRuntimeFocused | 4 failures after transient SecurityError | controls remain dead after focus or manual rescan | A | low | reinitialize hotplug listener on manual retry, rescan stopped loop on focus | gamepad-controller-ux with injected faults | verified 1849e497
N01 | Odyssey | OdysseyStateManager.load and _keepUnreadableSave | 5 red cases including lost partial records and repeated backup writes | loss on autosave or re-entry | A | low | compare clear counts across migration including archives, guard backups and correct warning | odyssey-save-validation and migration tests | verified a74614cc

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

### 2026-12-30T00:17:41+01:00 · N01

Baseline checkpoint d4468901 verified clean. Five red cases in the focused set of 81. A valid document with unreadable clears bypassed the existing raw backup in the parse exception handler. Re-reading malformed text writes multiple backups and two different errors can collide in the same millisecond. Intact v3 retired clears must stay unflagged. No chapter or campaign edits.

- 2026-12-30T00:39:01+01:00 · a74614cc passed all offline gates (v01). 82/82 focused tests, including malformed archive, current, legacy, full quota, reload, frozen clock. Seven new cases. 33,839 passed, same three skips in 1,007 s, build 63 s. Lint unchanged. Main closure 1,403 KB. Transport interruption while waiting for Vitest, reattached to the foreground process and verified its successful completion. Read the report for scope.
- Valid saves retain the existing schema, intact v3 archives produce no warning. Damaged records are preserved verbatim under numbered `.unreadable-` keys. An unavailable backup blocks autosaving. The existing user-confirmed reset remains explicit.

### 2026-12-30T00:40:10+01:00 · N02

A temporarily inactive document can deny getGamepads. Polling correctly stops, but no fresh connection event is guaranteed on return. Manual rescan after boot denial also missed the original event subscriptions. Four failing tests across browser, visibility, Electron focus signals and hotplug.

- 2026-12-30T01:00:05+01:00 · 1849e497 passed all offline gates (v02). 134/134 focused tests, including a zero-valued frame handle and the normal release latch after reconnection. 33,843 passed, three existing skips in 975 s, build 70 s. No changes to DAS, ARR or frame timing. Synthetic EventTarget and navigator only.

### 2026-12-30T01:01:08+01:00 · N03

The bus was looked up outside the exception guard. Failure to start the second oscillator retained the failed voice, volume subscription and six nodes in the stub. An ended oscillator also had no explicit disconnect. Keep synthesis parameters and scheduling unchanged.

- 2026-12-30T01:22:57+01:00 · 150cb614 passed v03. 120/120 targeted including device loss and recovery. Chime probe with 1,000 pairs of bell and breath under Node stubs, alternating bell then tone. On normal end 14,000 of 24,000 explicit disconnects before, 24,000 after. Fail the second oscillator start of each strike and inspect before silence. 2,000 voices and volume callbacks retained before, zero after, 0 → 12,000 explicit disconnects of 12,000 allocated. Explicit disconnect counts do not measure browser leaks or prove device audio quality.

#### Checkpoint 1

All three full gates passed on their respective new changes. v03 at 01:22:36 had 33,848 passed, three existing skips, 1,049 s of tests and a 65 s build. Main closure 1,403 KB. Existing lint errors and warnings unchanged. Reattached after a tool connection interruption. No reversions. Tier B count zero. Next rank deep board scans, deterministic fixtures, local HUD work, scene lifecycle, data persistence and boot.
