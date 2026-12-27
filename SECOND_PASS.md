# Serenity Blocks second engineering pass

**Fixed window** 2026-12-27 12:01:28 to 22:01:28 +01:00 Europe/Stockholm
(11:01:28 to 21:01:28 UTC). The final hour starts at 21:01:28 local.
This is a new ten-hour pass. Preserve the original deadline and findings in
[OVERNIGHT_AUDIT.md](OVERNIGHT_AUDIT.md). Do not extend either deadline.

Starting point on `codex/serenity-overnight-2026-12-27` is
`9950a30a98336658de3b04cb523653919b2895e5`. The last verified code
change was `1939a1c`. Index, working tree and untracked file list clean.
Keep commits local. On resume read this log, check time, recent commits,
status and both diffs. The latest commit is authoritative. Record any
unfinished changes, tests and next step at least every 20 minutes during work.

## Coverage plan

- Multiplayer input freezes and prediction at round end — prior results
  inspected. Separate active play, death and respawn. Preserve the 20
  partition cases, host migration, match timing and rematches.
- Cross-rate gameplay — reproduce seed 8088 level 40 and asynchronous
  clear timing. Check lock, input, scoring and replay invariants.
- Save safety — reproduce the 12 failing combinations in the 120-case
  acknowledgment matrix, then exercise account, quota and device failures.
- Performance — measure draw work, input, packet costs, rendering and
  frame-time outliers at unchanged quality. Keep hardware gaps explicit.
- Endurance and UX — long impaired sessions, Infinity, mode and theme
  changes, resizing, input, audio, resource retention and teardown.
- Verification — freeze the final candidate for full tests, build, targeted
  suites, benchmark comparisons and Git review. Use disposable profiles.

## Journal, Stockholm time

**12:02** Read repo instructions and verified the starting point. Linux VM,
Node 24.22.3, Vitest 4.1.12, four CPU quota. Next freeze a baseline, reproduce
the clean and Wi-Fi four-seat pauses and start an extended eight-player run.
The existing QA kit is `../Serenity-Blocks-QA-2026-12-27.zip`. Scratch evidence
and commands live under `../scratch/sb-pass2/` outside the repository.
